import { createAdminClient } from '@/lib/supabase/admin';
import { BILLING_PLANS, BillingPlanConfig, BillingPlanSlug } from './plans';

export type SubscriptionStatus =
  | 'free'
  | 'created'
  | 'authenticated'
  | 'active'
  | 'pending'
  | 'halted'
  | 'paused'
  | 'cancelled'
  | 'completed';

export interface WorkspaceSubscriptionRecord {
  workspace_id: string;
  plan_slug: BillingPlanSlug;
  subscription_status: SubscriptionStatus;
  razorpay_customer_id: string | null;
  razorpay_subscription_id: string | null;
  razorpay_plan_id: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at_cycle_end: boolean;
  last_payment_error: string | null;
  updated_at: string;
}

export interface WorkspaceEntitlements {
  workspace_id: string;
  plan: BillingPlanConfig;
  effective_plan: BillingPlanConfig;
  subscription: WorkspaceSubscriptionRecord;
  is_grace_period: boolean;
  is_halted: boolean;
  usage: {
    inboxes_used: number;
    inboxes_max: number;
    active_leads_used: number;
    active_leads_max: number;
    monthly_emails_used: number;
    monthly_emails_max: number;
  };
  features: {
    ai_unibox_triage: boolean;
    ai_reply_copilot: boolean;
    sales_crm: boolean;
    priority_support: boolean;
  };
}

const ENTITLED_STATUSES = new Set<SubscriptionStatus>(['active', 'authenticated', 'pending']);

export async function syncWorkspaceQuotasRow(
  workspaceId: string,
  effectiveSlug: BillingPlanSlug
): Promise<void> {
  const plan = BILLING_PLANS[effectiveSlug] || BILLING_PLANS.free;
  const admin = createAdminClient();
  const tierMap: Record<BillingPlanSlug, 'free' | 'starter' | 'growth' | 'scale'> = {
    free: 'free',
    basic_monthly: 'starter',
    pro_monthly: 'growth',
    enterprise_monthly: 'scale',
  };

  await admin
    .from('workspace_quotas')
    .upsert(
      {
        workspace_id: workspaceId,
        plan_tier: tierMap[plan.slug],
        max_email_accounts: plan.maxInboxes === -1 ? 999999 : plan.maxInboxes,
        max_active_leads: plan.maxActiveLeads,
        max_monthly_sends: plan.maxMonthlyEmails,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'workspace_id' }
    );
}

export async function getWorkspaceEntitlements(
  workspaceId: string
): Promise<WorkspaceEntitlements> {
  const admin = createAdminClient();
  const now = new Date();
  const monthStartIso = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0)
  ).toISOString();

  const [subRes, inboxRes, leadRes, sentRes] = await Promise.all([
    admin
      .from('workspace_subscriptions')
      .select('*')
      .eq('workspace_id', workspaceId)
      .maybeSingle(),
    admin
      .from('email_accounts')
      .select('id', { count: 'exact', head: true })
      .eq('workspace_id', workspaceId),
    admin
      .from('leads')
      .select('id', { count: 'exact', head: true })
      .eq('workspace_id', workspaceId),
    admin
      .from('sent_emails')
      .select('id', { count: 'exact', head: true })
      .eq('workspace_id', workspaceId)
      .gte('sent_at', monthStartIso),
  ]);

  const subscription: WorkspaceSubscriptionRecord = subRes.data || {
    workspace_id: workspaceId,
    plan_slug: 'free',
    subscription_status: 'free',
    razorpay_customer_id: null,
    razorpay_subscription_id: null,
    razorpay_plan_id: null,
    current_period_start: null,
    current_period_end: null,
    cancel_at_cycle_end: false,
    last_payment_error: null,
    updated_at: now.toISOString(),
  };

  const subscribedPlan = BILLING_PLANS[subscription.plan_slug] || BILLING_PLANS.free;
  const hasPaidEntitlement = ENTITLED_STATUSES.has(subscription.subscription_status);
  const effectivePlan = hasPaidEntitlement ? subscribedPlan : BILLING_PLANS.free;

  return {
    workspace_id: workspaceId,
    plan: subscribedPlan,
    effective_plan: effectivePlan,
    subscription,
    is_grace_period: subscription.subscription_status === 'pending',
    is_halted: subscription.subscription_status === 'halted',
    usage: {
      inboxes_used: inboxRes.count || 0,
      inboxes_max: effectivePlan.maxInboxes,
      active_leads_used: leadRes.count || 0,
      active_leads_max: effectivePlan.maxActiveLeads,
      monthly_emails_used: sentRes.count || 0,
      monthly_emails_max: effectivePlan.maxMonthlyEmails,
    },
    features: {
      ai_unibox_triage: effectivePlan.features.aiUniboxTriage,
      ai_reply_copilot: effectivePlan.features.aiReplyCopilot,
      sales_crm: effectivePlan.features.salesCrm,
      priority_support: effectivePlan.features.prioritySupport,
    },
  };
}

export async function assertCanAddInbox(workspaceId: string): Promise<void> {
  const ent = await getWorkspaceEntitlements(workspaceId);
  if (
    ent.usage.inboxes_max !== -1 &&
    ent.usage.inboxes_used >= ent.usage.inboxes_max
  ) {
    const err: any = new Error(
      `Plan limit reached: ${ent.usage.inboxes_used}/${ent.usage.inboxes_max} inboxes on ${ent.effective_plan.name}. Upgrade your plan to connect more inboxes.`
    );
    err.statusCode = 402;
    err.code = 'PLAN_LIMIT_EXCEEDED';
    throw err;
  }
}

export async function assertCanImportLeads(
  workspaceId: string,
  netNewCount: number
): Promise<{ allowed: boolean; code?: 'PLAN_LIMIT_EXCEEDED'; error?: string }> {
  const ent = await getWorkspaceEntitlements(workspaceId);
  const projected = ent.usage.active_leads_used + Math.max(0, netNewCount);
  if (projected > ent.usage.active_leads_max) {
    return {
      allowed: false,
      code: 'PLAN_LIMIT_EXCEEDED',
      error: `Plan limit reached: importing ${netNewCount} leads would reach ${projected}/${ent.usage.active_leads_max} active leads on ${ent.effective_plan.name}.`,
    };
  }
  return { allowed: true };
}

export async function canDispatchForWorkspace(
  workspaceId: string
): Promise<{ allowed: boolean; code?: string; reason?: string }> {
  const ent = await getWorkspaceEntitlements(workspaceId);
  if (ent.subscription.subscription_status === 'halted') {
    return {
      allowed: false,
      code: 'SUBSCRIPTION_HALTED',
      reason: 'Subscription payment halted — update payment method in Billing to resume sending.',
    };
  }
  if (ent.usage.monthly_emails_used >= ent.usage.monthly_emails_max) {
    return {
      allowed: false,
      code: 'PLAN_LIMIT_EXCEEDED',
      reason: `Monthly email limit reached (${ent.usage.monthly_emails_used}/${ent.usage.monthly_emails_max}) on ${ent.effective_plan.name}.`,
    };
  }
  return { allowed: true };
}

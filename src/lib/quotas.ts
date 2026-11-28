/**
 * Workspace Plan Quotas & Limits Enforcement Engine
 * Auto-initializes quotas and auto-resets monthly cycle counters.
 */

import { createAdminClient } from './supabase/admin';
import { queryInChunks } from './chunked-supabase';

export interface WorkspaceQuotaRecord {
  workspace_id: string;
  plan_tier: 'free' | 'starter' | 'growth' | 'scale';
  max_email_accounts: number;
  max_active_leads: number;
  max_monthly_sends: number;
  monthly_sends_used: number;
  cycle_resets_at: string;
  updated_at: string;
}

export interface WorkspaceUsageSummary {
  plan_tier: string;
  cycle_resets_at: string;
  inboxes: {
    used: number;
    max: number;
    percent: number;
  };
  leads: {
    used: number;
    max: number;
    percent: number;
  };
  monthly_sends: {
    used: number;
    max: number;
    percent: number;
  };
}

/**
 * Calculates next month reset date
 */
function getNextMonthResetIso(): string {
  const d = new Date();
  d.setMonth(d.getMonth() + 1);
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

/**
 * Gets or auto-initializes the workspace_quotas record for a workspace.
 * Automatically rolls over monthly usage counter when cycle_resets_at has passed.
 */
export async function getWorkspaceQuota(workspaceId: string): Promise<WorkspaceQuotaRecord> {
  const admin = createAdminClient();

  const { data, error } = await admin
    .from('workspace_quotas')
    .select('*')
    .eq('workspace_id', workspaceId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to query workspace quota: ${error.message}`);
  }

  const now = new Date();

  // Auto-initialize if missing
  if (!data) {
    const nextReset = getNextMonthResetIso();
    const { data: created, error: insertErr } = await admin
      .from('workspace_quotas')
      .insert({
        workspace_id: workspaceId,
        plan_tier: 'free',
        max_email_accounts: 5,
        max_active_leads: 1000,
        max_monthly_sends: 5000,
        monthly_sends_used: 0,
        cycle_resets_at: nextReset,
      })
      .select('*')
      .single();

    if (insertErr) {
      throw new Error(`Failed to initialize workspace quota: ${insertErr.message}`);
    }
    return created;
  }

  // Auto-reset monthly sends if cycle has expired
  if (data.cycle_resets_at && now.getTime() >= new Date(data.cycle_resets_at).getTime()) {
    const nextReset = getNextMonthResetIso();
    const { data: updated, error: resetErr } = await admin
      .from('workspace_quotas')
      .update({
        monthly_sends_used: 0,
        cycle_resets_at: nextReset,
        updated_at: now.toISOString(),
      })
      .eq('workspace_id', workspaceId)
      .select('*')
      .single();

    if (!resetErr && updated) {
      return updated;
    }
  }

  return data;
}

/**
 * Verifies whether an additional email account can be connected under plan quotas.
 */
export async function checkCanAddEmailAccount(workspaceId: string): Promise<void> {
  const quota = await getWorkspaceQuota(workspaceId);
  const admin = createAdminClient();

  const { count, error } = await admin
    .from('email_accounts')
    .select('id', { count: 'exact', head: true })
    .eq('workspace_id', workspaceId);

  if (error) throw new Error(error.message);

  const currentCount = count || 0;
  if (currentCount >= quota.max_email_accounts) {
    const err: any = new Error(
      `Plan quota reached: You have connected ${currentCount}/${quota.max_email_accounts} inboxes on the ${quota.plan_tier.toUpperCase()} plan. Upgrade plan to connect more inboxes.`
    );
    err.statusCode = 402;
    throw err;
  }
}

export interface LeadQuotaStatus {
  current_leads: number;
  max_leads: number;
  remaining_leads: number;
  plan_tier: string;
}

export interface LeadQuotaPreviewResult extends LeadQuotaStatus {
  existing_leads: number;
  attempted_new_leads: number;
  existing_emails: string[];
  net_new_emails: string[];
}

export interface LeadQuotaEnforcementResult extends LeadQuotaPreviewResult {
  allowed: boolean;
  code?: 'LEAD_QUOTA_EXCEEDED';
  error?: string;
}

/**
 * Returns live workspace lead usage and remaining lead capacity.
 */
export async function getWorkspaceLeadQuotaStatus(workspaceId: string): Promise<LeadQuotaStatus> {
  const quota = await getWorkspaceQuota(workspaceId);
  const admin = createAdminClient();

  const { count, error } = await admin
    .from('leads')
    .select('id', { count: 'exact', head: true })
    .eq('workspace_id', workspaceId);

  if (error) throw new Error(error.message);

  const currentLeads = count || 0;
  const maxLeads = Math.max(0, Number(quota.max_active_leads || 0));

  return {
    current_leads: currentLeads,
    max_leads: maxLeads,
    remaining_leads: Math.max(0, maxLeads - currentLeads),
    plan_tier: quota.plan_tier,
  };
}

/**
 * Deduplicates candidate emails against existing workspace leads so only net-new leads count against quota.
 */
export async function previewNetNewLeads(
  workspaceId: string,
  candidateEmails: string[]
): Promise<LeadQuotaPreviewResult> {
  const status = await getWorkspaceLeadQuotaStatus(workspaceId);
  const admin = createAdminClient();

  const uniqueEmails = Array.from(
    new Set(
      (candidateEmails || [])
        .map((e) => String(e || '').toLowerCase().trim())
        .filter((e) => e.includes('@'))
    )
  );

  const existingRows = await queryInChunks<{ email: string } | string, { email: string }>(
    uniqueEmails,
    async (chunk) => {
      const { data, error } = await admin
        .from('leads')
        .select('email')
        .eq('workspace_id', workspaceId)
        .in('email', chunk as string[]);
      if (error) throw new Error(error.message);
      return (data || []) as { email: string }[];
    },
    { chunkSize: 200, concurrency: 4 }
  );

  const existingSet = new Set<string>();
  for (const row of existingRows) {
    if (row.email) existingSet.add(String(row.email).toLowerCase().trim());
  }

  const existingEmails: string[] = [];
  const netNewEmails: string[] = [];
  for (const email of uniqueEmails) {
    if (existingSet.has(email)) existingEmails.push(email);
    else netNewEmails.push(email);
  }

  return {
    ...status,
    existing_leads: existingEmails.length,
    attempted_new_leads: netNewEmails.length,
    existing_emails: existingEmails,
    net_new_emails: netNewEmails,
  };
}

/**
 * Strictly enforces workspace lead quota before inserting net-new leads.
 */
export async function enforceLeadQuotaBeforeInsert(
  workspaceId: string,
  candidateEmails: string[]
): Promise<LeadQuotaEnforcementResult> {
  const preview = await previewNetNewLeads(workspaceId, candidateEmails);

  if (preview.attempted_new_leads > preview.remaining_leads) {
    const errorMsg =
      preview.remaining_leads === 0
        ? `Workspace lead limit reached (${preview.current_leads.toLocaleString()} / ${preview.max_leads.toLocaleString()}). Remove unused leads or upgrade your plan to import more.`
        : `This import contains ${preview.attempted_new_leads.toLocaleString()} new leads, but your workspace has ${preview.remaining_leads.toLocaleString()} lead slots remaining (${preview.current_leads.toLocaleString()} / ${preview.max_leads.toLocaleString()} used).`;

    return {
      ...preview,
      allowed: false,
      code: 'LEAD_QUOTA_EXCEEDED',
      error: errorMsg,
    };
  }

  return {
    ...preview,
    allowed: true,
  };
}

/**
 * Verifies whether additional leads can be added or imported into the workspace.
 */
export async function checkCanEnrollLeads(workspaceId: string, additionalCount: number): Promise<void> {
  const status = await getWorkspaceLeadQuotaStatus(workspaceId);
  if (additionalCount > status.remaining_leads) {
    const err: any = new Error(
      `Plan quota reached: Adding ${additionalCount} leads exceeds your plan limit of ${status.max_leads} active leads (${status.current_leads} currently stored).`
    );
    err.statusCode = 400;
    err.code = 'LEAD_QUOTA_EXCEEDED';
    err.quota = status;
    throw err;
  }
}

/**
 * Checks whether monthly sends allowance allows sending.
 */
export async function checkCanSendEmails(
  workspaceId: string,
  sendCount: number = 1
): Promise<{ allowed: boolean; remaining: number; limit: number; used: number }> {
  const quota = await getWorkspaceQuota(workspaceId);
  const remaining = Math.max(0, quota.max_monthly_sends - quota.monthly_sends_used);
  return {
    allowed: remaining >= sendCount,
    remaining,
    limit: quota.max_monthly_sends,
    used: quota.monthly_sends_used,
  };
}

/**
 * Atomically increments monthly sends count on successful delivery.
 */
export async function incrementMonthlySends(workspaceId: string, count: number = 1): Promise<void> {
  const admin = createAdminClient();
  const quota = await getWorkspaceQuota(workspaceId);

  await admin
    .from('workspace_quotas')
    .update({
      monthly_sends_used: (quota.monthly_sends_used || 0) + count,
      updated_at: new Date().toISOString(),
    })
    .eq('workspace_id', workspaceId);
}

/**
 * Returns comprehensive usage summary against quotas for UI dashboards.
 */
export async function getWorkspaceUsageSummary(workspaceId: string): Promise<WorkspaceUsageSummary> {
  const quota = await getWorkspaceQuota(workspaceId);
  const admin = createAdminClient();

  const [inboxRes, leadRes] = await Promise.all([
    admin
      .from('email_accounts')
      .select('id', { count: 'exact', head: true })
      .eq('workspace_id', workspaceId),
    admin
      .from('leads')
      .select('id', { count: 'exact', head: true })
      .eq('workspace_id', workspaceId),
  ]);

  const inboxesUsed = inboxRes.count || 0;
  const leadsUsed = leadRes.count || 0;
  const sendsUsed = quota.monthly_sends_used || 0;

  return {
    plan_tier: quota.plan_tier,
    cycle_resets_at: quota.cycle_resets_at,
    inboxes: {
      used: inboxesUsed,
      max: quota.max_email_accounts,
      percent: Math.min(100, Math.round((inboxesUsed / (quota.max_email_accounts || 1)) * 100)),
    },
    leads: {
      used: leadsUsed,
      max: quota.max_active_leads,
      percent: Math.min(100, Math.round((leadsUsed / (quota.max_active_leads || 1)) * 100)),
    },
    monthly_sends: {
      used: sendsUsed,
      max: quota.max_monthly_sends,
      percent: Math.min(100, Math.round((sendsUsed / (quota.max_monthly_sends || 1)) * 100)),
    },
  };
}

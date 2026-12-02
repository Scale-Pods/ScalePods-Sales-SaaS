import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getActiveWorkspace, handleWorkspaceError } from '@/lib/workspace';
import {
  getRazorpayClient,
  getRazorpayPlanId,
  isPaidPlanSlug,
} from '@/lib/billing/plans';
import { enforceBillingRateLimit, isWorkspaceOwner } from '@/lib/billing/security';
import { recordAuditLog } from '@/lib/audit-log';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const CREATE_LOCKS_KEY = '__scalepods_rzp_create_locks__';
function getCreateLocks(): Set<string> {
  const g = globalThis as any;
  if (!g[CREATE_LOCKS_KEY]) g[CREATE_LOCKS_KEY] = new Set<string>();
  return g[CREATE_LOCKS_KEY];
}

export async function POST(request: NextRequest) {
  let acquiredLockWsId: string | null = null;
  try {
    const { supabase, user } = await getSessionUser(request);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const workspace = await getActiveWorkspace(supabase, user, request);
    if (!isWorkspaceOwner(workspace, user.id)) {
      return NextResponse.json(
        { success: false, error: 'Only the workspace owner can manage billing subscriptions.' },
        { status: 403 }
      );
    }

    const rateLimited = enforceBillingRateLimit('rzp_create_sub', workspace.id, request);
    if (rateLimited) return rateLimited;

    const body = await request.json().catch(() => ({}));
    const planSlug = body.plan_slug;

    if (!isPaidPlanSlug(planSlug)) {
      return NextResponse.json(
        {
          success: false,
          error: 'Invalid plan_slug. Must be basic_monthly, pro_monthly, or enterprise_monthly.',
        },
        { status: 400 }
      );
    }

    const locks = getCreateLocks();
    if (locks.has(workspace.id)) {
      return NextResponse.json(
        { success: false, error: 'Subscription creation already in progress. Please wait.' },
        { status: 409 }
      );
    }
    locks.add(workspace.id);
    acquiredLockWsId = workspace.id;

    const planId = getRazorpayPlanId(planSlug);
    const admin = createAdminClient();
    const keyId = (
      process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ||
      process.env.RAZORPAY_KEY_ID ||
      ''
    ).trim();

    const { data: existingSub } = await admin
      .from('workspace_subscriptions')
      .select('*')
      .eq('workspace_id', workspace.id)
      .maybeSingle();

    if (
      existingSub &&
      ['active', 'authenticated', 'pending'].includes(existingSub.subscription_status)
    ) {
      return NextResponse.json(
        {
          success: false,
          code: 'SUBSCRIPTION_ALREADY_ACTIVE',
          error: 'Workspace already has an active subscription. Cancel or wait for cycle end before starting a new one.',
        },
        { status: 409 }
      );
    }

    // Reuse recent unpaid 'created' subscription for the exact same plan_slug
    if (
      existingSub &&
      existingSub.subscription_status === 'created' &&
      existingSub.plan_slug === planSlug &&
      existingSub.razorpay_subscription_id &&
      Date.now() - new Date(existingSub.updated_at).getTime() < 30 * 60 * 1000
    ) {
      return NextResponse.json({
        success: true,
        subscription_id: existingSub.razorpay_subscription_id,
        key_id: keyId,
        plan_slug: planSlug,
        reused: true,
      });
    }

    const razorpay = getRazorpayClient();

    let customerId = existingSub?.razorpay_customer_id || null;
    if (!customerId) {
      const customer = await razorpay.customers.create({
        name:
          String(user.user_metadata?.full_name || workspace.name || 'ScalePods User').slice(0, 50),
        email: user.email || `${workspace.id}@scalepods.local`,
        fail_existing: 0,
        notes: {
          app: 'sales_saas',
          workspace_id: workspace.id,
        },
      } as any);
      customerId = customer.id;
    }

    const subscription = await razorpay.subscriptions.create({
      plan_id: planId,
      total_count: 120,
      customer_notify: 1,
      notes: {
        app: 'sales_saas',
        workspace_id: workspace.id,
        plan_slug: planSlug,
      },
      ...(customerId ? { customer_id: customerId } : {}),
    } as any);

    const { error: upsertErr } = await admin
      .from('workspace_subscriptions')
      .upsert(
        {
          workspace_id: workspace.id,
          plan_slug: planSlug,
          subscription_status: 'created',
          razorpay_customer_id: customerId,
          razorpay_subscription_id: subscription.id,
          razorpay_plan_id: planId,
          cancel_at_cycle_end: false,
          last_payment_error: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'workspace_id' }
      );

    if (upsertErr) {
      console.error('[razorpay/create-subscription] DB upsert error:', upsertErr);
      return NextResponse.json(
        { success: false, error: 'Failed to save subscription state. Please try again.' },
        { status: 500 }
      );
    }

    await recordAuditLog({
      workspaceId: workspace.id,
      actorUserId: user.id,
      actorEmail: user.email,
      action: 'billing.subscription_created',
      resourceType: 'workspace_subscription',
      resourceId: subscription.id,
      request,
      metadata: { plan_slug: planSlug },
    });

    return NextResponse.json({
      success: true,
      subscription_id: subscription.id,
      key_id: keyId,
      plan_slug: planSlug,
    });
  } catch (err: any) {
    const wsErr = handleWorkspaceError(err);
    if (wsErr) return wsErr;
    console.error('[razorpay/create-subscription] Error:', err);
    return NextResponse.json(
      { success: false, error: 'Unable to initiate subscription checkout. Please try again.' },
      { status: 500 }
    );
  } finally {
    if (acquiredLockWsId) {
      getCreateLocks().delete(acquiredLockWsId);
    }
  }
}

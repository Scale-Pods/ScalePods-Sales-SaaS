import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getActiveWorkspace, handleWorkspaceError } from '@/lib/workspace';
import { getPlanSlugByRazorpayPlanId, getRazorpayClient } from '@/lib/billing/plans';
import { SubscriptionStatus, syncWorkspaceQuotasRow } from '@/lib/billing/quotas';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const VALID_RZP_STATUSES = new Set<string>([
  'created',
  'authenticated',
  'active',
  'pending',
  'halted',
  'paused',
  'cancelled',
  'completed',
]);

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getSessionUser(request);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const workspace = await getActiveWorkspace(supabase, user, request);
    const admin = createAdminClient();
    const { data: subRow } = await admin
      .from('workspace_subscriptions')
      .select('*')
      .eq('workspace_id', workspace.id)
      .maybeSingle();

    if (!subRow?.razorpay_subscription_id) {
      return NextResponse.json({
        success: true,
        synced: false,
        subscription_status: subRow?.subscription_status || 'free',
      });
    }

    const razorpay = getRazorpayClient();
    const fetched: any = await razorpay.subscriptions.fetch(subRow.razorpay_subscription_id);

    if (
      fetched?.notes?.app !== 'sales_saas' ||
      fetched?.notes?.workspace_id !== workspace.id
    ) {
      return NextResponse.json(
        { success: false, error: 'Subscription isolation check failed.' },
        { status: 403 }
      );
    }

    const nextStatus: SubscriptionStatus = VALID_RZP_STATUSES.has(fetched?.status)
      ? (fetched.status as SubscriptionStatus)
      : subRow.subscription_status;

    const nextPlanId = fetched?.plan_id ? String(fetched.plan_id) : subRow.razorpay_plan_id;
    const nextPlanSlug = getPlanSlugByRazorpayPlanId(nextPlanId);
    const periodStart = fetched?.current_start
      ? new Date(Number(fetched.current_start) * 1000).toISOString()
      : subRow.current_period_start;
    const periodEnd = fetched?.current_end
      ? new Date(Number(fetched.current_end) * 1000).toISOString()
      : subRow.current_period_end;

    const effectiveSlug = ['active', 'authenticated', 'pending'].includes(nextStatus)
      ? nextPlanSlug
      : 'free';

    await admin
      .from('workspace_subscriptions')
      .update({
        plan_slug: nextPlanSlug,
        subscription_status: nextStatus,
        razorpay_plan_id: nextPlanId,
        current_period_start: periodStart,
        current_period_end: periodEnd,
        last_payment_error:
          nextStatus === 'active' || nextStatus === 'authenticated'
            ? null
            : subRow.last_payment_error,
        updated_at: new Date().toISOString(),
      })
      .eq('workspace_id', workspace.id);

    await syncWorkspaceQuotasRow(workspace.id, effectiveSlug);

    return NextResponse.json({
      success: true,
      synced: true,
      subscription_status: nextStatus,
      plan_slug: nextPlanSlug,
    });
  } catch (err: any) {
    const wsErr = handleWorkspaceError(err);
    if (wsErr) return wsErr;
    console.error('[razorpay/sync] Error:', err);
    return NextResponse.json(
      { success: false, error: 'Unable to sync subscription status right now.' },
      { status: 500 }
    );
  }
}

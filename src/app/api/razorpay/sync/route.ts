import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getActiveWorkspace, handleWorkspaceError } from '@/lib/workspace';
import { getPlanSlugByRazorpayPlanId, getRazorpayClient } from '@/lib/billing/plans';
import { SubscriptionStatus, syncWorkspaceQuotasRow } from '@/lib/billing/quotas';
import { enforceBillingRateLimit } from '@/lib/billing/security';
import { extractSafePaymentMetadata, upsertWorkspaceInvoice } from '@/lib/billing/invoices';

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
    const rateLimited = await enforceBillingRateLimit('rzp_sync', workspace.id, request);
    if (rateLimited) return rateLimited;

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
    const rawPlanSlug = getPlanSlugByRazorpayPlanId(nextPlanId);
    const nextPlanSlug = nextStatus === 'cancelled' ? 'free' : rawPlanSlug;
    const periodStart = fetched?.current_start
      ? new Date(Number(fetched.current_start) * 1000).toISOString()
      : subRow.current_period_start;
    const endedOrEndTs = fetched?.ended_at || fetched?.current_end;
    const periodEnd = endedOrEndTs
      ? new Date(Number(endedOrEndTs) * 1000).toISOString()
      : subRow.current_period_end;

    const cancelAtCycleEnd =
      nextStatus !== 'cancelled' && Boolean(fetched?.ended_at || subRow.cancel_at_cycle_end);
    const autopayEnabled =
      ['active', 'authenticated', 'pending'].includes(nextStatus) && !cancelAtCycleEnd;

    const effectiveSlug = ['active', 'authenticated', 'pending'].includes(nextStatus)
      ? nextPlanSlug
      : 'free';

    // Backfill recent paid invoices & payment method label safely
    let paymentMethodUpdates: Record<string, any> = {};
    let backfilledCount = 0;
    try {
      const invRes: any = await razorpay.invoices.all({
        subscription_id: subRow.razorpay_subscription_id,
        count: 5,
      } as any);
      const items: any[] = Array.isArray(invRes?.items) ? invRes.items : [];
      for (const inv of items) {
        if (inv.status === 'paid') {
          await upsertWorkspaceInvoice({
            workspaceId: workspace.id,
            planSlug: rawPlanSlug !== 'free' ? rawPlanSlug : subRow.plan_slug,
            razorpayInvoiceId: inv.id,
            razorpayPaymentId: inv.payment_id || null,
            totalPaise: typeof inv.amount_paid === 'number' ? inv.amount_paid : inv.amount,
            status: 'paid',
            hostedUrl: inv.short_url || fetched?.short_url || null,
            issuedAtIso: inv.paid_at
              ? new Date(Number(inv.paid_at) * 1000).toISOString()
              : undefined,
          });
          backfilledCount++;
          if (!paymentMethodUpdates.payment_method_type && inv.payment_id) {
            try {
              const p: any = await razorpay.payments.fetch(inv.payment_id);
              const meta = extractSafePaymentMetadata(p);
              if (meta.payment_method_type) {
                paymentMethodUpdates = {
                  payment_method_type: meta.payment_method_type,
                  payment_method_label: meta.payment_method_label,
                };
              }
            } catch {
              // ignore individual payment fetch failures
            }
          }
        }
      }
    } catch {
      // ignore if invoices endpoint returns empty or unavailable in sandbox
    }

    // Reconcile initial charge invoice if Razorpay paid_count > 0 but no workspace invoice row exists yet
    if (backfilledCount === 0 && Number(fetched?.paid_count || 0) > 0) {
      const { count: existingInvCount } = await admin
        .from('workspace_invoices')
        .select('id', { count: 'exact', head: true })
        .eq('workspace_id', workspace.id);
      if ((existingInvCount || 0) === 0) {
        const reconciledSlug = rawPlanSlug !== 'free' ? rawPlanSlug : subRow.plan_slug;
        await upsertWorkspaceInvoice({
          workspaceId: workspace.id,
          planSlug: reconciledSlug,
          razorpayInvoiceId: `sync_${subRow.razorpay_subscription_id}_1`,
          status: 'paid',
          hostedUrl: fetched?.short_url || null,
          issuedAtIso: fetched?.current_start
            ? new Date(Number(fetched.current_start) * 1000).toISOString()
            : new Date().toISOString(),
        });
      }
    }

    await admin
      .from('workspace_subscriptions')
      .update({
        plan_slug: nextPlanSlug,
        subscription_status: nextStatus,
        razorpay_plan_id: nextPlanId,
        current_period_start: periodStart,
        current_period_end: periodEnd,
        cancel_at_cycle_end: cancelAtCycleEnd,
        scheduled_plan_slug: nextStatus === 'cancelled' ? null : subRow.scheduled_plan_slug,
        autopay_enabled: autopayEnabled,
        retry_count: nextStatus === 'active' ? 0 : subRow.retry_count || 0,
        razorpay_short_url: fetched?.short_url || subRow.razorpay_short_url || null,
        ...paymentMethodUpdates,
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
      cancel_at_cycle_end: cancelAtCycleEnd,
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

import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getActiveWorkspace, handleWorkspaceError } from '@/lib/workspace';
import { getRazorpayClient, BillingPlanSlug } from '@/lib/billing/plans';
import { syncWorkspaceQuotasRow } from '@/lib/billing/quotas';
import { enforceBillingRateLimit, isWorkspaceOwner } from '@/lib/billing/security';
import { recordAuditLog } from '@/lib/audit-log';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getSessionUser(request);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const workspace = await getActiveWorkspace(supabase, user, request);
    if (!isWorkspaceOwner(workspace, user.id)) {
      return NextResponse.json(
        { success: false, error: 'Only the workspace owner can verify billing payments.' },
        { status: 403 }
      );
    }

    const rateLimited = enforceBillingRateLimit('rzp_verify_sub', workspace.id, request);
    if (rateLimited) return rateLimited;

    const body = await request.json().catch(() => ({}));
    const paymentId = String(body.razorpay_payment_id || '').trim();
    const signature = String(body.razorpay_signature || '').trim();

    if (!paymentId || !signature) {
      return NextResponse.json(
        { success: false, error: 'razorpay_payment_id and razorpay_signature are required' },
        { status: 400 }
      );
    }

    const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
    if (!keySecret) {
      return NextResponse.json(
        { success: false, error: 'Billing verification is unavailable.' },
        { status: 503 }
      );
    }

    const admin = createAdminClient();
    const { data: subRow, error: subErr } = await admin
      .from('workspace_subscriptions')
      .select('*')
      .eq('workspace_id', workspace.id)
      .maybeSingle();

    if (subErr || !subRow?.razorpay_subscription_id) {
      return NextResponse.json(
        { success: false, error: 'No pending subscription found for workspace' },
        { status: 404 }
      );
    }

    const storedSubId = subRow.razorpay_subscription_id;
    const expectedDigest = crypto
      .createHmac('sha256', keySecret)
      .update(`${paymentId}|${storedSubId}`)
      .digest('hex');

    const a = Buffer.from(signature, 'utf8');
    const b = Buffer.from(expectedDigest, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return NextResponse.json(
        { success: false, error: 'Invalid payment signature' },
        { status: 400 }
      );
    }

    // Authoritative cross-check against Razorpay API before activating
    const razorpay = getRazorpayClient();
    const fetched: any = await razorpay.subscriptions.fetch(storedSubId);
    if (
      fetched?.notes?.app !== 'sales_saas' ||
      fetched?.notes?.workspace_id !== workspace.id ||
      (subRow.razorpay_plan_id && fetched?.plan_id !== subRow.razorpay_plan_id)
    ) {
      return NextResponse.json(
        { success: false, error: 'Subscription verification mismatch.' },
        { status: 400 }
      );
    }

    const nextStatus: 'authenticated' | 'active' =
      fetched?.status === 'active' ? 'active' : 'authenticated';
    const periodStart = fetched?.current_start
      ? new Date(Number(fetched.current_start) * 1000).toISOString()
      : subRow.current_period_start;
    const periodEnd = fetched?.current_end
      ? new Date(Number(fetched.current_end) * 1000).toISOString()
      : subRow.current_period_end;

    await admin
      .from('workspace_subscriptions')
      .update({
        subscription_status: nextStatus,
        current_period_start: periodStart,
        current_period_end: periodEnd,
        last_payment_error: null,
        updated_at: new Date().toISOString(),
      })
      .eq('workspace_id', workspace.id);

    await syncWorkspaceQuotasRow(workspace.id, subRow.plan_slug as BillingPlanSlug);

    await recordAuditLog({
      workspaceId: workspace.id,
      actorUserId: user.id,
      actorEmail: user.email,
      action: 'billing.subscription_verified',
      resourceType: 'workspace_subscription',
      resourceId: storedSubId,
      request,
      metadata: { plan_slug: subRow.plan_slug, subscription_status: nextStatus },
    });

    return NextResponse.json({
      success: true,
      subscription_status: nextStatus,
      plan_slug: subRow.plan_slug,
    });
  } catch (err: any) {
    const wsErr = handleWorkspaceError(err);
    if (wsErr) return wsErr;
    console.error('[razorpay/verify-subscription] Error:', err);
    return NextResponse.json(
      { success: false, error: 'Unable to verify subscription payment. Please click Refresh.' },
      { status: 500 }
    );
  }
}

import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getActiveWorkspace, handleWorkspaceError } from '@/lib/workspace';
import { getRazorpayClient, BillingPlanSlug } from '@/lib/billing/plans';
import { syncWorkspaceQuotasRow } from '@/lib/billing/quotas';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getSessionUser(request);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const workspace = await getActiveWorkspace(supabase, user, request);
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
        { success: false, error: 'RAZORPAY_KEY_SECRET is not configured' },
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

    let nextStatus: 'authenticated' | 'active' = 'authenticated';
    let periodStart: string | null = subRow.current_period_start;
    let periodEnd: string | null = subRow.current_period_end;

    try {
      const razorpay = getRazorpayClient();
      const fetched: any = await razorpay.subscriptions.fetch(storedSubId);
      if (fetched?.status === 'active') {
        nextStatus = 'active';
      }
      if (fetched?.current_start) {
        periodStart = new Date(Number(fetched.current_start) * 1000).toISOString();
      }
      if (fetched?.current_end) {
        periodEnd = new Date(Number(fetched.current_end) * 1000).toISOString();
      }
    } catch {
      // Fall back to authenticated if Razorpay fetch is transiently unavailable
    }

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

    return NextResponse.json({
      success: true,
      subscription_status: nextStatus,
      plan_slug: subRow.plan_slug,
    });
  } catch (err: any) {
    const wsErr = handleWorkspaceError(err);
    if (wsErr) return wsErr;
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to verify subscription' },
      { status: 500 }
    );
  }
}

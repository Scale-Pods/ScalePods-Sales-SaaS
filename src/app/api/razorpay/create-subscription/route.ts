import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getActiveWorkspace, handleWorkspaceError } from '@/lib/workspace';
import {
  getRazorpayClient,
  getRazorpayPlanId,
  isPaidPlanSlug,
} from '@/lib/billing/plans';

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

    const planId = getRazorpayPlanId(planSlug);
    const razorpay = getRazorpayClient();
    const admin = createAdminClient();

    const { data: existingSub } = await admin
      .from('workspace_subscriptions')
      .select('razorpay_customer_id')
      .eq('workspace_id', workspace.id)
      .maybeSingle();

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
      return NextResponse.json(
        { success: false, error: `Failed saving subscription: ${upsertErr.message}` },
        { status: 500 }
      );
    }

    const keyId = (
      process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ||
      process.env.RAZORPAY_KEY_ID ||
      ''
    ).trim();

    return NextResponse.json({
      success: true,
      subscription_id: subscription.id,
      key_id: keyId,
      plan_slug: planSlug,
    });
  } catch (err: any) {
    const wsErr = handleWorkspaceError(err);
    if (wsErr) return wsErr;
    return NextResponse.json(
      { success: false, error: err?.error?.description || err?.message || 'Failed to create subscription' },
      { status: 500 }
    );
  }
}

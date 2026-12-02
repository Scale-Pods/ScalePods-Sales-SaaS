import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getActiveWorkspace, handleWorkspaceError } from '@/lib/workspace';
import { getRazorpayClient } from '@/lib/billing/plans';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getSessionUser(request);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const workspace = await getActiveWorkspace(supabase, user, request);
    if (workspace.owner_id !== user.id) {
      return NextResponse.json(
        { success: false, error: 'Only the workspace owner can cancel billing subscriptions.' },
        { status: 403 }
      );
    }

    const admin = createAdminClient();
    const { data: subRow } = await admin
      .from('workspace_subscriptions')
      .select('*')
      .eq('workspace_id', workspace.id)
      .maybeSingle();

    if (!subRow?.razorpay_subscription_id) {
      return NextResponse.json(
        { success: false, error: 'No active Razorpay subscription found.' },
        { status: 404 }
      );
    }

    const razorpay = getRazorpayClient();
    await razorpay.subscriptions.cancel(subRow.razorpay_subscription_id, true);

    await admin
      .from('workspace_subscriptions')
      .update({
        cancel_at_cycle_end: true,
        updated_at: new Date().toISOString(),
      })
      .eq('workspace_id', workspace.id);

    return NextResponse.json({
      success: true,
      cancel_at_cycle_end: true,
    });
  } catch (err: any) {
    const wsErr = handleWorkspaceError(err);
    if (wsErr) return wsErr;
    return NextResponse.json(
      { success: false, error: err?.error?.description || err?.message || 'Failed to cancel subscription' },
      { status: 500 }
    );
  }
}

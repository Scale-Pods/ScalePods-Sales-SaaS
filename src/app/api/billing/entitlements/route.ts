import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/supabase/server';
import { getActiveWorkspace, handleWorkspaceError } from '@/lib/workspace';
import { BILLING_PLANS } from '@/lib/billing/plans';
import { getWorkspaceEntitlements } from '@/lib/billing/quotas';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { supabase, user } = await getSessionUser(request);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const workspace = await getActiveWorkspace(supabase, user, request);
    const entitlements = await getWorkspaceEntitlements(workspace.id);

    return NextResponse.json({
      success: true,
      entitlements,
      plans: Object.values(BILLING_PLANS),
      is_owner: workspace.owner_id === user.id,
    });
  } catch (err: any) {
    const wsErr = handleWorkspaceError(err);
    if (wsErr) return wsErr;
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to load billing entitlements' },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/supabase/server';
import { getActiveWorkspace } from '@/lib/workspace';
import { recordAuditLog } from '@/lib/audit-log';

export const dynamic = 'force-dynamic';

/**
 * Revokes all active sessions for the signed-in user across all devices.
 */
export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getSessionUser(request);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    try {
      const workspace = await getActiveWorkspace(supabase, user);
      await recordAuditLog({
        workspaceId: workspace.id,
        actorUserId: user.id,
        actorEmail: user.email,
        action: 'auth.signout_all_devices',
        resourceType: 'session',
        resourceId: user.id,
        request,
      });
    } catch {
      // Non-fatal if workspace lookup fails during signout
    }

    const { error } = await supabase.auth.signOut({ scope: 'global' });
    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      message: 'Signed out of all devices successfully',
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to sign out of all devices' },
      { status: 500 }
    );
  }
}

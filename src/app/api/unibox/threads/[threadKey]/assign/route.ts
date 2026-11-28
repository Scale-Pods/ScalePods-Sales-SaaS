import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/supabase/server';
import { getActiveWorkspace, handleWorkspaceError } from '@/lib/workspace';
import { assignUniboxThread } from '@/lib/supabase-unibox';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ threadKey: string }> }
) {
  const params = await context.params;
  try {
    const { supabase, user } = await getSessionUser(request);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const workspace = await getActiveWorkspace(supabase, user, request);
    const threadKey = decodeURIComponent(params.threadKey);
    const body = await request.json().catch(() => ({}));
    const assignedToUserId = body.assigned_to_user_id ? String(body.assigned_to_user_id).trim() : null;

    const outcome = await assignUniboxThread({
      workspaceId: workspace.id,
      workspaceOwnerId: workspace.owner_id,
      threadKey,
      assignedToUserId,
      actorUserId: user.id,
      actorEmail: user.email,
      request,
    });

    return NextResponse.json(outcome.body, { status: outcome.status });
  } catch (err: any) {
    const wsErr = handleWorkspaceError(err);
    if (wsErr) return wsErr;
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to assign thread' },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getActiveWorkspace, handleWorkspaceError } from '@/lib/workspace';
import { requirePlanFeature } from '@/lib/billing/quotas';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ taskId: string }> }
) {
  try {
    const params = await context.params;
    const { supabase, user } = await getSessionUser(request);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const workspace = await getActiveWorkspace(supabase, user, request);
    const featureGate = await requirePlanFeature(workspace.id, 'sales_crm');
    if (featureGate) return featureGate;

    const admin = createAdminClient();
    const body = await request.json().catch(() => ({}));

    const { data: existing, error: findErr } = await admin
      .from('crm_tasks')
      .select('*')
      .eq('id', params.taskId)
      .eq('workspace_id', workspace.id)
      .maybeSingle();

    if (findErr || !existing) {
      return NextResponse.json({ success: false, error: 'Task not found' }, { status: 404 });
    }

    const nowIso = new Date().toISOString();
    const updatePayload: Record<string, any> = { updated_at: nowIso };
    if (typeof body.completed === 'boolean') {
      updatePayload.completed = body.completed;
      updatePayload.completed_at = body.completed ? nowIso : null;
    }
    if (typeof body.title === 'string' && body.title.trim()) {
      updatePayload.title = body.title.trim().slice(0, 240);
    }
    if (body.due_at !== undefined) {
      updatePayload.due_at = body.due_at || null;
    }

    const { data: task, error: updErr } = await admin
      .from('crm_tasks')
      .update(updatePayload)
      .eq('id', existing.id)
      .eq('workspace_id', workspace.id)
      .select()
      .single();

    if (updErr || !task) {
      return NextResponse.json(
        { success: false, error: updErr?.message || 'Failed to update task' },
        { status: 500 }
      );
    }

    if (typeof body.completed === 'boolean' && body.completed !== existing.completed) {
      await admin.from('crm_activities').insert({
        workspace_id: workspace.id,
        deal_id: existing.deal_id,
        actor_user_id: user.id,
        activity_type: 'task_completed',
        summary: body.completed
          ? `Completed task: "${task.title}"`
          : `Reopened task: "${task.title}"`,
      });
    }

    return NextResponse.json({ success: true, task });
  } catch (err: any) {
    const wsErr = handleWorkspaceError(err);
    if (wsErr) return wsErr;
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to update task' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ taskId: string }> }
) {
  try {
    const params = await context.params;
    const { supabase, user } = await getSessionUser(request);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const workspace = await getActiveWorkspace(supabase, user, request);
    const featureGate = await requirePlanFeature(workspace.id, 'sales_crm');
    if (featureGate) return featureGate;

    const admin = createAdminClient();

    const { error } = await admin
      .from('crm_tasks')
      .delete()
      .eq('id', params.taskId)
      .eq('workspace_id', workspace.id);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    const wsErr = handleWorkspaceError(err);
    if (wsErr) return wsErr;
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to delete task' },
      { status: 500 }
    );
  }
}

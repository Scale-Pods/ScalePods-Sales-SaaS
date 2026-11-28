import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/supabase/server';
import { getActiveWorkspace } from '@/lib/workspace';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const params = await context.params;
  try {
    const { supabase, user } = await getSessionUser(request);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const workspace = await getActiveWorkspace(supabase, user);
    const body = await request.json();

    const statusMap: Record<string, string> = {
      approved: 'approved',
      edited: 'edited',
      discarded: 'discarded',
      rejected: 'discarded',
      auto_sent: 'auto_sent',
    };
    const updateData: Record<string, any> = {};

    if (body.status && statusMap[body.status]) {
      updateData.status = statusMap[body.status];
    }
    const newBody = body.suggested_body ?? body.edited_body_text;
    if (newBody !== undefined) {
      updateData.suggested_body = newBody;
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json(
        { success: false, error: 'No valid update fields provided' },
        { status: 400 }
      );
    }

    const { data: updated, error } = await supabase
      .from('ai_reply_drafts')
      .update(updateData)
      .eq('id', params.id)
      .eq('workspace_id', workspace.id)
      .select('*')
      .single();

    if (error || !updated) {
      return NextResponse.json(
        { success: false, error: error?.message || 'Draft not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      draft: updated,
    });
  } catch (error: any) {
    console.error('PATCH /api/ai/drafts/[id] error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to update draft' },
      { status: 500 }
    );
  }
}

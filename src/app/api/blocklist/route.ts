import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/supabase/server';
import {
  getActiveWorkspace,
  handleWorkspaceError,
  requireWorkspaceRole,
} from '@/lib/workspace';
import { recordAuditLog } from '@/lib/audit-log';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { supabase, user } = await getSessionUser(request);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const workspace = await getActiveWorkspace(supabase, user, request);
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search')?.toLowerCase().trim();
    const type = searchParams.get('type');

    let query = supabase
      .from('global_blocklist')
      .select('*')
      .eq('workspace_id', workspace.id)
      .order('created_at', { ascending: false });

    if (type && type !== 'all') {
      query = query.eq('type', type);
    }

    if (search) {
      query = query.ilike('value', `%${search}%`);
    }

    const { data: items, error: sbErr } = await query;
    if (sbErr) {
      return NextResponse.json({ success: false, error: sbErr.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      items: (items || []).map((i) => ({
        id: i.id,
        workspace_id: i.workspace_id,
        value: i.value,
        type: i.type,
        reason: i.reason,
        created_at: new Date(i.created_at).getTime(),
      })),
      count: (items || []).length,
    });
  } catch (err: any) {
    const wsErr = handleWorkspaceError(err);
    if (wsErr) return wsErr;
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to get blocklist' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getSessionUser(request);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const workspace = await getActiveWorkspace(supabase, user, request);
    const json = await request.json();
    const { value, type, reason } = json;

    if (!value || typeof value !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Value is required and must be a string' },
        { status: 400 }
      );
    }

    const cleanValue = value.trim().toLowerCase().replace(/^@/, '');
    const detectedType = type || (cleanValue.includes('@') ? 'email' : 'domain');
    const cleanReason = reason || 'manual';

    const { data: item, error: insErr } = await supabase
      .from('global_blocklist')
      .upsert(
        {
          workspace_id: workspace.id,
          value: cleanValue,
          type: detectedType,
          reason: cleanReason,
        },
        { onConflict: 'workspace_id,value' }
      )
      .select('*')
      .single();

    if (insErr || !item) {
      return NextResponse.json(
        { success: false, error: insErr?.message || 'Failed to add item to blocklist' },
        { status: 500 }
      );
    }

    await recordAuditLog({
      workspaceId: workspace.id,
      actorUserId: user.id,
      actorEmail: user.email,
      action: 'blocklist.added',
      resourceType: 'blocklist',
      resourceId: item.id,
      request,
      metadata: { value: item.value, type: item.type, reason: item.reason },
    });

    return NextResponse.json({
      success: true,
      item: {
        ...item,
        created_at: new Date(item.created_at).getTime(),
      },
    });
  } catch (err: any) {
    const wsErr = handleWorkspaceError(err);
    if (wsErr) return wsErr;
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to add to blocklist' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { supabase, user } = await getSessionUser(request);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const workspace = await getActiveWorkspace(supabase, user, request);
    const id = request.nextUrl.searchParams.get('id');

    if (!id) {
      return NextResponse.json({ success: false, error: 'Item ID is required' }, { status: 400 });
    }

    const guard = await requireWorkspaceRole(
      supabase,
      workspace,
      user.id,
      ['owner', 'admin'],
      'Deleting global blocklist entries'
    );
    if (!guard.authorized) return guard.response;

    const { error: delErr } = await supabase
      .from('global_blocklist')
      .delete()
      .eq('id', id)
      .eq('workspace_id', workspace.id);

    if (delErr) {
      return NextResponse.json({ success: false, error: delErr.message }, { status: 500 });
    }

    await recordAuditLog({
      workspaceId: workspace.id,
      actorUserId: user.id,
      actorEmail: user.email,
      action: 'blocklist.removed',
      resourceType: 'blocklist',
      resourceId: id,
      request,
    });

    return NextResponse.json({ success: true, message: 'Removed from blocklist' });
  } catch (err: any) {
    const wsErr = handleWorkspaceError(err);
    if (wsErr) return wsErr;
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to remove from blocklist' },
      { status: 500 }
    );
  }
}

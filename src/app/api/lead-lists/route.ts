import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/supabase/server';
import { getActiveWorkspace } from '@/lib/workspace';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { supabase, user } = await getSessionUser(request);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const workspace = await getActiveWorkspace(supabase, user);
    const { data: lists, error } = await supabase
      .from('lead_lists')
      .select('id, workspace_id, name, created_at, lead_list_members(count)')
      .eq('workspace_id', workspace.id)
      .order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    const formatted = (lists || []).map((l: any) => ({
      id: l.id,
      name: l.name,
      member_count: l.lead_list_members?.[0]?.count ?? 0,
      created_at: l.created_at,
    }));

    return NextResponse.json({ success: true, lists: formatted });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to load lead lists' },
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

    const workspace = await getActiveWorkspace(supabase, user);
    const body = await request.json();
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) {
      return NextResponse.json({ success: false, error: 'List name is required' }, { status: 400 });
    }

    const { data: created, error } = await supabase
      .from('lead_lists')
      .insert({ workspace_id: workspace.id, name })
      .select('*')
      .single();

    if (error || !created) {
      return NextResponse.json({ success: false, error: error?.message || 'Failed to create list' }, { status: 500 });
    }

    return NextResponse.json({ success: true, list: created }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to create lead list' },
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

    const workspace = await getActiveWorkspace(supabase, user);
    const id = request.nextUrl.searchParams.get('id');
    if (!id) {
      return NextResponse.json({ success: false, error: 'List ID is required' }, { status: 400 });
    }

    const { error } = await supabase
      .from('lead_lists')
      .delete()
      .eq('id', id)
      .eq('workspace_id', workspace.id);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to delete lead list' },
      { status: 500 }
    );
  }
}

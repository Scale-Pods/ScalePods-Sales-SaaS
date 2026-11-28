import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/supabase/server';
import { getActiveWorkspace } from '@/lib/workspace';

export const dynamic = 'force-dynamic';

export async function POST(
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
    const { data: list } = await supabase
      .from('lead_lists')
      .select('id')
      .eq('id', params.id)
      .eq('workspace_id', workspace.id)
      .single();

    if (!list) {
      return NextResponse.json({ success: false, error: 'Lead list not found' }, { status: 404 });
    }

    const body = await request.json();
    const leadIds = Array.isArray(body.leadIds)
      ? body.leadIds.map((x: any) => String(x)).filter(Boolean)
      : [];

    if (leadIds.length === 0) {
      return NextResponse.json({ success: false, error: 'leadIds array is required' }, { status: 400 });
    }

    const { error } = await supabase.from('lead_list_members').upsert(
      leadIds.map((lead_id: string) => ({ list_id: params.id, lead_id })),
      { onConflict: 'list_id,lead_id', ignoreDuplicates: true }
    );

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, added: leadIds.length });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to add leads to list' },
      { status: 500 }
    );
  }
}

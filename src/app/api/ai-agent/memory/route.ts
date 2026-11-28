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
    const { data: memory, error } = await supabase
      .from('workspace_ai_memory')
      .select('*')
      .eq('workspace_id', workspace.id)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      memory: memory || {
        workspace_id: workspace.id,
        business_description: '',
        offerings: [],
        icps: [],
        case_studies: [],
        guidance_rules: '',
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed loading workspace AI memory' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { supabase, user } = await getSessionUser(request);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const workspace = await getActiveWorkspace(supabase, user);
    const body = await request.json();

    const payload = {
      workspace_id: workspace.id,
      business_description:
        typeof body.business_description === 'string' ? body.business_description.trim() : null,
      offerings: Array.isArray(body.offerings) ? body.offerings : [],
      icps: Array.isArray(body.icps) ? body.icps : [],
      case_studies: Array.isArray(body.case_studies) ? body.case_studies : [],
      guidance_rules: typeof body.guidance_rules === 'string' ? body.guidance_rules.trim() : null,
      updated_at: new Date().toISOString(),
    };

    const { data: saved, error } = await supabase
      .from('workspace_ai_memory')
      .upsert(payload, { onConflict: 'workspace_id' })
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, memory: saved });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed saving workspace AI memory' },
      { status: 500 }
    );
  }
}

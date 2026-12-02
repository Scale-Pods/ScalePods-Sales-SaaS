import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/supabase/server';
import { getActiveWorkspace } from '@/lib/workspace';
import { generateReplyDraft } from '@/lib/supabase-ai-copilot';
import { requirePlanFeature } from '@/lib/billing/quotas';

export const dynamic = 'force-dynamic';

export async function GET(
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
    const featureGate = await requirePlanFeature(workspace.id, 'ai_reply_copilot');
    if (featureGate) return featureGate;

    const threadKey = decodeURIComponent(params.threadKey);

    const { data: draft, error } = await supabase
      .from('ai_reply_drafts')
      .select('*')
      .eq('workspace_id', workspace.id)
      .eq('thread_key', threadKey)
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      draft: draft || null,
    });
  } catch (error: any) {
    console.error('GET /api/unibox/threads/[threadKey]/ai-draft error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to fetch AI draft' },
      { status: 500 }
    );
  }
}

export async function POST(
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
    const featureGate = await requirePlanFeature(workspace.id, 'ai_reply_copilot');
    if (featureGate) return featureGate;

    const threadKey = decodeURIComponent(params.threadKey);
    const body = await request.json().catch(() => ({}));

    const tone = body.tone || 'concise';
    const customInstruction = body.customInstruction;

    const draft = await generateReplyDraft({
      workspaceId: workspace.id,
      threadKey,
      tone,
      customInstruction,
    });

    return NextResponse.json({
      success: true,
      draft,
    });
  } catch (error: any) {
    console.error('POST /api/unibox/threads/[threadKey]/ai-draft error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to generate AI draft' },
      { status: 500 }
    );
  }
}

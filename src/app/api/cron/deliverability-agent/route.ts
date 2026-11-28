import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { runDeliverabilityCycle } from '@/lib/deliverability-agent';
import { isAuthorizedCronRequest } from '@/lib/cron-auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    if (!isAuthorizedCronRequest(request)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const admin = createAdminClient();
    const { data: activeAgents, error } = await admin
      .from('workspace_agents')
      .select('id, workspace_id')
      .eq('agent_type', 'deliverability_agent')
      .eq('status', 'active');

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    const results: Array<{ workspaceId: string; agentId: string; healthScore?: number; error?: string }> = [];
    for (const ag of activeAgents || []) {
      try {
        const res = await runDeliverabilityCycle(ag.workspace_id, ag.id);
        results.push({
          workspaceId: ag.workspace_id,
          agentId: ag.id,
          healthScore: res.cycle.health_score,
        });
      } catch (err: any) {
        results.push({
          workspaceId: ag.workspace_id,
          agentId: ag.id,
          error: err?.message || 'Cycle failed',
        });
      }
    }

    return NextResponse.json({
      success: true,
      processed: results.length,
      results,
    });
  } catch (err: any) {
    console.error('POST /api/cron/deliverability-agent error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Deliverability cron failed' },
      { status: 500 }
    );
  }
}

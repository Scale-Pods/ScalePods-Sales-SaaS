import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/supabase/server';
import { getActiveWorkspace } from '@/lib/workspace';
import { requirePlanFeature } from '@/lib/billing/quotas';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { supabase, user } = await getSessionUser(request);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const workspace = await getActiveWorkspace(supabase, user, request);
    const featureGate = await requirePlanFeature(workspace.id, 'webhooks_api');
    if (featureGate) return featureGate;

    const webhookId = request.nextUrl.searchParams.get('webhookId') || undefined;
    const limit = parseInt(request.nextUrl.searchParams.get('limit') || '50', 10);

    let query = supabase
      .from('webhook_deliveries')
      .select('*, webhooks(name, url)')
      .eq('workspace_id', workspace.id)
      .order('delivered_at', { ascending: false })
      .limit(limit);

    if (webhookId) {
      query = query.eq('webhook_id', webhookId);
    }

    const { data: deliveries, error } = await query;

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      deliveries: deliveries || [],
      count: deliveries?.length || 0,
    });
  } catch (error: any) {
    console.error('GET /api/webhooks/deliveries error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to fetch deliveries' },
      { status: 500 }
    );
  }
}

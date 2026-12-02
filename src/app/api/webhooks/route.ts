import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { getSessionUser } from '@/lib/supabase/server';
import {
  getActiveWorkspace,
  handleWorkspaceError,
  requireWorkspaceRole,
} from '@/lib/workspace';
import { validateWebhookUrl } from '@/lib/ssrf';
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

    const guard = await requireWorkspaceRole(
      supabase,
      workspace,
      user.id,
      ['owner', 'admin'],
      'Viewing workspace webhooks'
    );
    if (!guard.authorized) return guard.response;

    const { data: webhooks, error } = await supabase
      .from('webhooks')
      .select('*')
      .eq('workspace_id', workspace.id)
      .order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      webhooks: webhooks || [],
      count: webhooks?.length || 0,
    });
  } catch (error: any) {
    const wsErr = handleWorkspaceError(error);
    if (wsErr) return wsErr;
    console.error('GET /api/webhooks error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to fetch webhooks' },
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
    const featureGate = await requirePlanFeature(workspace.id, 'webhooks_api');
    if (featureGate) return featureGate;

    const guard = await requireWorkspaceRole(
      supabase,
      workspace,
      user.id,
      ['owner', 'admin'],
      'Creating webhooks'
    );
    if (!guard.authorized) return guard.response;
    const body = await request.json();

    if (!body.url) {
      return NextResponse.json(
        { success: false, error: 'Webhook destination url is required' },
        { status: 400 }
      );
    }

    const name = body.name?.trim() || 'Webhook Endpoint';

    // SSRF Validation Gate (rejects loopback, private IPs, cloud metadata)
    const allowLocal =
      request.headers.get('x-allow-local-test') === 'true' &&
      process.env.NODE_ENV !== 'production';

    const ssrfCheck = await validateWebhookUrl(body.url, { allowLocal });
    if (!ssrfCheck.safe) {
      return NextResponse.json(
        {
          success: false,
          error: ssrfCheck.error || 'Webhook destination URL is blocked by SSRF policy',
        },
        { status: 400 }
      );
    }

    const events = Array.isArray(body.events) && body.events.length > 0
      ? body.events
      : ['email.replied', 'lead.status_changed', 'email.bounced', 'email.unsubscribed'];

    const secret = body.secret || crypto.randomBytes(24).toString('hex');

    const { data: webhook, error: insErr } = await supabase
      .from('webhooks')
      .insert({
        workspace_id: workspace.id,
        name,
        url: body.url.trim(),
        secret,
        events,
        is_active: body.is_active !== false,
      })
      .select('*')
      .single();

    if (insErr) {
      return NextResponse.json({ success: false, error: insErr.message }, { status: 500 });
    }

    return NextResponse.json(
      {
        success: true,
        webhook,
      },
      { status: 201 }
    );
  } catch (error: any) {
    const wsErr = handleWorkspaceError(error);
    if (wsErr) return wsErr;
    console.error('POST /api/webhooks error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to create webhook' },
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
    const featureGate = await requirePlanFeature(workspace.id, 'webhooks_api');
    if (featureGate) return featureGate;

    const guard = await requireWorkspaceRole(
      supabase,
      workspace,
      user.id,
      ['owner', 'admin'],
      'Deleting webhooks'
    );
    if (!guard.authorized) return guard.response;
    const id = request.nextUrl.searchParams.get('id');

    if (!id) {
      return NextResponse.json({ success: false, error: 'Webhook ID is required' }, { status: 400 });
    }

    const { error: delErr } = await supabase
      .from('webhooks')
      .delete()
      .eq('id', id)
      .eq('workspace_id', workspace.id);

    if (delErr) {
      return NextResponse.json({ success: false, error: delErr.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, message: 'Webhook deleted' });
  } catch (error: any) {
    const wsErr = handleWorkspaceError(error);
    if (wsErr) return wsErr;
    console.error('DELETE /api/webhooks error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to delete webhook' },
      { status: 500 }
    );
  }
}

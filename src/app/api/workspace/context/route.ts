import { NextRequest, NextResponse } from 'next/server';
import { safeApiError } from '@/lib/security';
import { getSessionUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  getActiveWorkspace,
  getWorkspaceRole,
  handleWorkspaceError,
  listUserWorkspaces,
  resolveRequestedWorkspaceIds,
  WORKSPACE_COOKIE_NAME,
} from '@/lib/workspace';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { supabase, user } = await getSessionUser(request);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { cookieId } = await resolveRequestedWorkspaceIds(request);
    const workspace = await getActiveWorkspace(supabase, user, request);
    const [role, workspaces] = await Promise.all([
      getWorkspaceRole(supabase, workspace, user.id),
      listUserWorkspaces(user.id),
    ]);

    const admin = createAdminClient();
    const { data: wsRow } = await admin
      .from('workspaces')
      .select('physical_address')
      .eq('id', workspace.id)
      .maybeSingle();

    const revokedFallback = Boolean(cookieId && cookieId !== workspace.id);
    const res = NextResponse.json({
      success: true,
      workspace: {
        id: workspace.id,
        name: workspace.name,
        owner_id: workspace.owner_id,
        physical_address: wsRow?.physical_address || workspace.physical_address || '',
      },
      workspace_role: role,
      role,
      workspaces,
      revoked_fallback: revokedFallback,
    });

    if (!cookieId || revokedFallback) {
      res.cookies.set(WORKSPACE_COOKIE_NAME, workspace.id, {
        path: '/',
        sameSite: 'lax',
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        maxAge: 30 * 24 * 60 * 60,
      });
    }

    return res;
  } catch (err: any) {
    const wsErr = handleWorkspaceError(err);
    if (wsErr) return wsErr;
    return safeApiError(err, { service: 'workspace:context', action: 'handler_error', fallbackMessage: 'Failed to resolve workspace context', request });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getSessionUser(request);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const targetWorkspaceId =
      typeof body.workspace_id === 'string' ? body.workspace_id.trim() : '';
    if (!targetWorkspaceId) {
      return NextResponse.json(
        { success: false, error: 'workspace_id is required' },
        { status: 400 }
      );
    }

    const fakeHeaders = new Headers(request.headers);
    fakeHeaders.set('x-workspace-id', targetWorkspaceId);
    const scopedReq = new Request(request.url, { headers: fakeHeaders });

    const workspace = await getActiveWorkspace(supabase, user, scopedReq);
    const [role, workspaces] = await Promise.all([
      getWorkspaceRole(supabase, workspace, user.id),
      listUserWorkspaces(user.id),
    ]);

    const res = NextResponse.json({
      success: true,
      workspace: {
        id: workspace.id,
        name: workspace.name,
        owner_id: workspace.owner_id,
        physical_address: workspace.physical_address || '',
      },
      workspace_role: role,
      role,
      workspaces,
    });

    res.cookies.set(WORKSPACE_COOKIE_NAME, workspace.id, {
      path: '/',
      sameSite: 'lax',
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      maxAge: 30 * 24 * 60 * 60,
    });

    return res;
  } catch (err: any) {
    const wsErr = handleWorkspaceError(err);
    if (wsErr) return wsErr;
    return safeApiError(err, { service: 'workspace:context', action: 'handler_error', fallbackMessage: 'Failed to switch workspace', request });
  }
}

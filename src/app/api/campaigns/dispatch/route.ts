import { NextRequest, NextResponse } from 'next/server';
import { safeApiError } from '@/lib/security';
import { runDispatchPass } from '@/lib/supabase-dispatch';
import { getSessionUser } from '@/lib/supabase/server';
import { getActiveWorkspace } from '@/lib/workspace';
import { isAuthorizedCronRequest } from '@/lib/cron-auth';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const isCronAuthorized = isAuthorizedCronRequest(request);
    let targetWorkspaceId: string | undefined = undefined;

    if (!isCronAuthorized) {
      const { supabase, user } = await getSessionUser(request);
      if (!user) {
        return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
      }
      const workspace = await getActiveWorkspace(supabase, user);
      targetWorkspaceId = workspace.id;
    }

    const result = await runDispatchPass(targetWorkspaceId);
    return NextResponse.json(result);
  } catch (err: any) {
    console.error('Campaign dispatch error:', err);
    return safeApiError(err, { service: 'campaigns:dispatch', action: 'handler_error', fallbackMessage: 'Dispatch cycle execution failed', request });
  }
}

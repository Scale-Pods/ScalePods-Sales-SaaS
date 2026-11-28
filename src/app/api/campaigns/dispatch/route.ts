import { NextRequest, NextResponse } from 'next/server';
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
    return NextResponse.json(
      { success: false, error: err?.message || 'Dispatch cycle execution failed' },
      { status: 500 }
    );
  }
}

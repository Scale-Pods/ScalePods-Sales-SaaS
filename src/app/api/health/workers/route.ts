import { NextRequest, NextResponse } from 'next/server';
import { safeApiError } from '@/lib/security';
import { getSessionUser } from '@/lib/supabase/server';
import { getWorkerHeartbeats } from '@/lib/worker-heartbeats';
import { isAuthorizedCronRequest } from '@/lib/cron-auth';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const isCronAuthorized = isAuthorizedCronRequest(request);

    if (!isCronAuthorized) {
      const { user } = await getSessionUser(request);
      if (!user) {
        return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
      }
    }

    const workers = await getWorkerHeartbeats();
    const allHealthy = workers.every((w) => w.status === 'ok' && !w.is_stale);

    return NextResponse.json({
      success: true,
      status: allHealthy ? 'healthy' : 'degraded',
      workers,
      checked_at: new Date().toISOString(),
    });
  } catch (err: any) {
    return safeApiError(err, { service: 'health:workers', action: 'handler_error', fallbackMessage: 'Failed to check worker health', request });
  }
}

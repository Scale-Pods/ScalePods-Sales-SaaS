import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Unauthenticated healthcheck endpoint for uptime monitors and load balancers.
 * Never exposes secrets, PII, or stack traces.
 */
export async function GET() {
  let dbConnected = false;
  let workerLastSeenAt: string | null = null;

  try {
    const admin = createAdminClient();
    const { error: pingErr } = await admin.from('workspaces').select('id').limit(1);
    dbConnected = !pingErr;

    if (dbConnected) {
      const { data: sysHb } = await admin
        .from('system_heartbeats')
        .select('last_seen_at')
        .order('last_seen_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (sysHb?.last_seen_at) {
        workerLastSeenAt = sysHb.last_seen_at;
      } else {
        const { data: workerHb } = await admin
          .from('worker_heartbeats')
          .select('last_finished_at, updated_at')
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        workerLastSeenAt = workerHb?.last_finished_at || workerHb?.updated_at || null;
      }
    }
  } catch {
    dbConnected = false;
  }

  const status = dbConnected ? 'ok' : 'degraded';

  return NextResponse.json(
    {
      status,
      db: dbConnected ? 'connected' : 'disconnected',
      worker_last_seen_at: workerLastSeenAt,
      uptime_seconds: Math.floor(process.uptime()),
    },
    { status: dbConnected ? 200 : 503 }
  );
}

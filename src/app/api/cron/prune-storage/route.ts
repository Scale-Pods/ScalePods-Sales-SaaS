import { NextRequest, NextResponse } from 'next/server';
import { isAuthorizedCronRequest } from '@/lib/cron-auth';
import { runStoragePruning } from '@/lib/data-pruning';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const summary = await runStoragePruning();
    return NextResponse.json(summary);
  } catch (err: any) {
    console.error('[cron/prune-storage] error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Storage pruning failed' },
      { status: 500 }
    );
  }
}

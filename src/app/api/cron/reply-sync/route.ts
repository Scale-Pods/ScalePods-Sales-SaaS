import { NextRequest, NextResponse } from 'next/server';
import { isAuthorizedCronRequest } from '@/lib/cron-auth';
import { runSupabaseReplySync } from '@/lib/supabase-reply-sync';

export const dynamic = 'force-dynamic';

async function handleCronReplySync(request: NextRequest) {
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const result = await runSupabaseReplySync();
    return NextResponse.json(result);
  } catch (err: any) {
    console.error('[cron/reply-sync] error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Cron reply sync failed' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  return handleCronReplySync(request);
}

export async function GET(request: NextRequest) {
  return handleCronReplySync(request);
}

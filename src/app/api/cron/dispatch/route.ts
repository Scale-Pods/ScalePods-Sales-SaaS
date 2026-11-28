import { NextRequest, NextResponse } from 'next/server';
import { isAuthorizedCronRequest } from '@/lib/cron-auth';
import { runDispatchPass } from '@/lib/supabase-dispatch';

export const dynamic = 'force-dynamic';

async function handleCronDispatch(request: NextRequest) {
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const result = await runDispatchPass();
    return NextResponse.json(result);
  } catch (err: any) {
    console.error('[cron/dispatch] error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Cron dispatch failed' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  return handleCronDispatch(request);
}

export async function GET(request: NextRequest) {
  return handleCronDispatch(request);
}

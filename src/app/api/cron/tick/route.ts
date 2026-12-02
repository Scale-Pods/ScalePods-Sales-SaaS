import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { runDispatchPass } from '@/lib/supabase-dispatch';
import { runSupabaseReplySync } from '@/lib/supabase-reply-sync';
import { runStoragePruning } from '@/lib/data-pruning';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const GLOBAL_TICK_LOCK_KEY = 'scalepods_global_tick';
const DAILY_PRUNE_LOCK_KEY = 'scalepods_daily_prune';
const SOFT_BUDGET_MS = 45_000;

function verifyCronSecret(authHeader: string | null, expectedSecret: string): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return false;
  }
  const provided = authHeader.slice('Bearer '.length).trim();
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expectedSecret, 'utf8');
  if (a.length !== b.length || a.length === 0) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

async function handleCronTick(request: NextRequest) {
  const expectedSecret = (process.env.CRON_SECRET || '').trim();
  if (!expectedSecret) {
    return NextResponse.json(
      { ok: false, error: 'CRON_SECRET is not configured on server' },
      { status: 503 }
    );
  }

  if (!verifyCronSecret(request.headers.get('authorization'), expectedSecret)) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const startedAt = Date.now();
  const admin = createAdminClient();
  let lockAcquired = false;

  try {
    const { data: acquired, error: lockErr } = await admin.rpc('try_acquire_worker_lock', {
      p_lock_key: GLOBAL_TICK_LOCK_KEY,
      p_ttl_seconds: 120,
    });

    if (lockErr) {
      return NextResponse.json(
        { ok: false, error: `Lock acquisition failed: ${lockErr.message}` },
        { status: 500 }
      );
    }

    lockAcquired = Boolean(acquired);
    if (!lockAcquired) {
      return NextResponse.json({
        ok: true,
        skipped: true,
        reason: 'lock_held',
        duration_ms: Date.now() - startedAt,
      });
    }

    let syncResult: any = null;
    let dispatchResult: any = null;
    let pruned: any = null;

    // 1. Reply Sync first (bounded to 25s so dispatch always has budget inside 45s)
    try {
      let syncTimer: ReturnType<typeof setTimeout> | undefined;
      syncResult = await Promise.race([
        runSupabaseReplySync({ perAccountTimeoutMs: 15_000, concurrency: 3 }),
        new Promise((resolve) => {
          syncTimer = setTimeout(
            () => resolve({ partial: true, reason: 'sync_soft_budget_25s' }),
            25_000
          );
        }),
      ]).finally(() => {
        if (syncTimer) clearTimeout(syncTimer);
      });
    } catch (syncErr: any) {
      syncResult = { error: syncErr?.message || 'reply_sync_error' };
    }

    // 2. Dispatch pass (respecting 45s soft budget)
    if (Date.now() - startedAt < SOFT_BUDGET_MS) {
      try {
        dispatchResult = await runDispatchPass();
      } catch (dispErr: any) {
        dispatchResult = { error: dispErr?.message || 'dispatch_error' };
      }
    } else {
      dispatchResult = { skipped: true, reason: 'soft_budget_exceeded' };
    }

    // 3. Storage pruning at most once per 24 hours (if time budget permits)
    if (Date.now() - startedAt < SOFT_BUDGET_MS - 5_000) {
      try {
        const { data: shouldPrune } = await admin.rpc('try_acquire_worker_lock', {
          p_lock_key: DAILY_PRUNE_LOCK_KEY,
          p_ttl_seconds: 86_400,
        });
        if (shouldPrune) {
          pruned = await runStoragePruning();
        }
      } catch (pruneErr: any) {
        pruned = { error: pruneErr?.message || 'prune_error' };
      }
    }

    return NextResponse.json({
      ok: true,
      duration_ms: Date.now() - startedAt,
      dispatch: dispatchResult,
      sync: syncResult,
      pruned,
    });
  } finally {
    if (lockAcquired) {
      try {
        await admin.rpc('release_worker_lock', { p_lock_key: GLOBAL_TICK_LOCK_KEY });
      } catch {
        // Ignore lock release failure (TTL expires automatically)
      }
    }
  }
}

export async function POST(request: NextRequest) {
  return handleCronTick(request);
}

export async function GET(request: NextRequest) {
  return handleCronTick(request);
}

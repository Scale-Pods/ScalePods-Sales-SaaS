import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';

interface RateLimitBucket {
  timestamps: number[];
}

const GLOBAL_BUCKETS_KEY = '__scalepods_rate_limit_buckets__';

function getBucketsMap(): Map<string, RateLimitBucket> {
  const g = globalThis as any;
  if (!g[GLOBAL_BUCKETS_KEY]) {
    g[GLOBAL_BUCKETS_KEY] = new Map<string, RateLimitBucket>();
  }
  return g[GLOBAL_BUCKETS_KEY];
}

export interface RateLimitOptions {
  namespace: string;
  limit: number;
  windowMs: number;
  userId?: string | null;
  request?: NextRequest;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

function getClientIpHash(request?: NextRequest): string {
  if (!request) return 'unknown';
  const forwarded = request.headers.get('x-forwarded-for') || '';
  const realIp = request.headers.get('x-real-ip') || '';
  const rawIp = forwarded.split(',')[0]?.trim() || realIp.trim() || 'local';
  return crypto.createHash('sha256').update(rawIp).digest('hex').slice(0, 16);
}

/**
 * In-memory sliding window rate limiter keyed by user_id or hashed IP.
 * Returns HTTP 429 + Retry-After header when exceeded.
 */
export function checkRateLimit(opts: RateLimitOptions): RateLimitResult {
  const now = Date.now();
  const windowStart = now - opts.windowMs;
  const actorKey = opts.userId ? `u:${opts.userId}` : `ip:${getClientIpHash(opts.request)}`;
  const key = `${opts.namespace}:${actorKey}`;

  const buckets = getBucketsMap();

  // Opportunistic prune to keep memory bounded
  if (buckets.size > 5000) {
    for (const [k, b] of Array.from(buckets.entries())) {
      if (b.timestamps.length === 0 || b.timestamps[b.timestamps.length - 1] < windowStart) {
        buckets.delete(k);
      }
    }
  }

  const bucket = buckets.get(key) || { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((ts) => ts > windowStart);

  if (bucket.timestamps.length >= opts.limit) {
    const oldestInWindow = bucket.timestamps[0] || now;
    const retryAfterMs = Math.max(1000, oldestInWindow + opts.windowMs - now);
    const retryAfterSeconds = Math.ceil(retryAfterMs / 1000);
    buckets.set(key, bucket);
    return {
      allowed: false,
      limit: opts.limit,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  bucket.timestamps.push(now);
  buckets.set(key, bucket);

  return {
    allowed: true,
    limit: opts.limit,
    remaining: Math.max(0, opts.limit - bucket.timestamps.length),
    retryAfterSeconds: 0,
  };
}

/**
 * Convenience helper returning a formatted NextResponse 429 if rate-limited, or null if allowed.
 */
export function enforceRateLimit(opts: RateLimitOptions): NextResponse | null {
  const res = checkRateLimit(opts);
  if (res.allowed) return null;

  return NextResponse.json(
    {
      success: false,
      error: `Rate limit exceeded. Please retry in ${res.retryAfterSeconds}s.`,
      retry_after_seconds: res.retryAfterSeconds,
    },
    {
      status: 429,
      headers: {
        'Retry-After': String(res.retryAfterSeconds),
        'X-RateLimit-Limit': String(res.limit),
        'X-RateLimit-Remaining': '0',
      },
    }
  );
}

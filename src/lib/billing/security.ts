import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit } from '@/lib/rate-limit';

export function isWorkspaceOwner(workspace: { owner_id?: string; role?: string }, userId: string): boolean {
  return workspace.owner_id === userId || workspace.role === 'owner';
}

export function enforceBillingRateLimit(
  namespace: string,
  workspaceId: string,
  request: NextRequest
): NextResponse | null {
  const res = checkRateLimit({
    namespace,
    limit: 5,
    windowMs: 60_000,
    userId: workspaceId,
    request,
  });
  if (!res.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: `Too many billing requests. Please wait ${res.retryAfterSeconds}s and try again.`,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(res.retryAfterSeconds) },
      }
    );
  }
  return null;
}

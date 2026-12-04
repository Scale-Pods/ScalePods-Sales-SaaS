'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RotateCcw, Home } from 'lucide-react';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[AppErrorBoundary]', error?.digest || 'unhandled-error');
    try {
      void fetch('/api/telemetry/client-error', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: error?.message || 'AppError unhandled render failure',
          route: typeof window !== 'undefined' ? window.location.pathname : '/',
          errorCode: 'APP_ERROR_BOUNDARY',
          correlationId: error?.digest || undefined,
          boundary: 'app/error.tsx',
        }),
      }).catch(() => {});
    } catch {}
  }, [error]);

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-xl border border-zinc-800 bg-[#101013] p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-lg bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-zinc-100">Something went wrong</h1>
            <p className="text-xs text-zinc-400">
              An unexpected error occurred while rendering this view.
            </p>
          </div>
        </div>

        {error?.digest && (
          <div className="rounded-lg border border-zinc-800/80 bg-[#16161A] px-3 py-2 text-xs text-zinc-400 font-mono">
            Reference ID: {error.digest}
          </div>
        )}

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => reset()}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium px-3.5 py-2 transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Try Again
          </button>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-800 bg-[#16161A] hover:bg-zinc-800 text-zinc-200 text-xs font-medium px-3.5 py-2 transition-colors"
          >
            <Home className="h-3.5 w-3.5" />
            Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}

import Link from 'next/link';
import { Compass, ArrowLeft } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-xl border border-zinc-800 bg-[#101013] p-6 space-y-5 text-center">
        <div className="mx-auto h-11 w-11 rounded-lg bg-[#16161A] border border-zinc-800 flex items-center justify-center text-zinc-300">
          <Compass className="h-5 w-5" />
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-mono uppercase tracking-wider text-zinc-500">404 — Not Found</p>
          <h1 className="text-lg font-semibold text-zinc-100">Page not found</h1>
          <p className="text-xs text-zinc-400">
            The workspace route or resource you requested does not exist or has been moved.
          </p>
        </div>
        <div className="pt-1">
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium px-4 py-2 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Workspace
          </Link>
        </div>
      </div>
    </div>
  );
}

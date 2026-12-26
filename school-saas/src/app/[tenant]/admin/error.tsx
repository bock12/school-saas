'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, RefreshCw, RotateCw } from 'lucide-react';
import { attemptChunkReload, isChunkLoadError } from '@/components/chunk-load-recovery';

export default function AdminDashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const router = useRouter();
  const isNetworkError =
    /network error|failed to fetch|load failed/i.test(error?.message || '');

  useEffect(() => {
    if (isChunkLoadError(error)) {
      attemptChunkReload();
    }
  }, [error]);

  const handleRetry = () => {
    router.refresh();
    reset();
  };

  return (
    <div className="flex items-center justify-center min-h-[55vh] p-4 sm:p-6">
      <div className="w-full max-w-md rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-6 text-center space-y-4">
        <div className="w-11 h-11 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-lg font-semibold text-[hsl(var(--text-primary))]">
            {isNetworkError ? 'Connection interrupted' : 'Unable to load this page'}
          </h2>
          <p className="text-sm text-[hsl(var(--text-secondary))] leading-relaxed">
            {isNetworkError
              ? 'A temporary network error interrupted the dashboard request. Please retry to load your latest school data.'
              : 'Something went wrong while loading this dashboard view. Please try again or reload the page.'}
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={handleRetry}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[38px] rounded-lg bg-[hsl(var(--accent))] hover:opacity-90 text-white text-xs font-semibold transition-opacity cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Try Again
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[38px] rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-primary))] text-xs font-medium transition-colors cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5" />
            Reload Page
          </button>
        </div>
      </div>
    </div>
  );
}

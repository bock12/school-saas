'use client';

import './globals.css';
import { useEffect, useState } from 'react';
import { attemptChunkReload, isChunkLoadError } from '@/components/chunk-load-recovery';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const chunkError = isChunkLoadError(error);
  const [reloading, setReloading] = useState(chunkError);

  useEffect(() => {
    if (!chunkError) {
      return;
    }
    const triggered = attemptChunkReload();
    if (!triggered) {
      setReloading(false);
    }
  }, [chunkError]);

  const handleReload = () => {
    setReloading(true);
    window.location.reload();
  };

  return (
    <html lang="en" className="h-full antialiased dark" suppressHydrationWarning>
      <body className="min-h-full flex flex-col bg-[hsl(var(--bg-primary))] text-[hsl(var(--text-primary))]">
        <main className="flex-1 min-h-screen flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-6 shadow-lg text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[hsl(var(--accent)/0.15)] text-[hsl(var(--accent))]">
              <svg
                className={`h-6 w-6 ${reloading ? 'animate-spin' : ''}`}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
                <path d="M21 3v5h-5" />
              </svg>
            </div>

            <div className="space-y-1.5">
              <h1 className="text-lg font-semibold tracking-tight text-[hsl(var(--text-primary))]">
                {chunkError ? (reloading ? 'Refreshing application...' : 'Page update required') : 'Something went wrong'}
              </h1>
              <p className="text-sm text-[hsl(var(--text-secondary))] leading-relaxed">
                {chunkError
                  ? reloading
                    ? 'A newer version of this page is loading. Hang tight while we reload.'
                    : 'This page could not finish loading a required script because the app was updated or restarted. Reload to continue.'
                  : 'An unexpected error interrupted the application. You can try again or reload the page.'}
              </p>
            </div>

            <div className="flex items-center justify-center gap-3 pt-1">
              {!chunkError && (
                <button
                  type="button"
                  onClick={reset}
                  className="h-10 px-4 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm font-medium text-[hsl(var(--text-primary))] hover:border-[hsl(var(--border-hover))] transition-colors"
                >
                  Try Again
                </button>
              )}
              <button
                type="button"
                onClick={handleReload}
                disabled={reloading}
                className="h-10 px-4 rounded-lg bg-[hsl(var(--accent))] text-sm font-medium text-white hover:bg-[hsl(var(--accent-hover))] transition-colors disabled:opacity-60"
              >
                {reloading ? 'Reloading...' : 'Reload Page'}
              </button>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}

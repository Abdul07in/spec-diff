'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { AlertCircle, ArrowLeft, RotateCcw } from 'lucide-react';
import { Button } from '@/src/components/ui/button';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Unhandled route error:', error);
  }, [error]);

  const isStaleChunkError =
    /ChunkLoadError|module factory is not available|Loading chunk|Failed to fetch dynamically imported module/i.test(
      error?.message || '',
    );

  const handleRetry = () => {
    if (isStaleChunkError && typeof window !== 'undefined') {
      window.location.reload();
      return;
    }
    reset();
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6 text-foreground">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-center shadow-sm">
        <div className="mx-auto flex size-11 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
          <AlertCircle className="size-5" aria-hidden="true" />
        </div>
        <h1 className="mt-4 font-display text-lg font-bold tracking-tight">
          {isStaleChunkError ? 'App updated — reload required' : 'Something went wrong'}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
          {isStaleChunkError
            ? 'Your browser held an outdated bundle from an earlier build. Reload to load the latest version.'
            : 'An unexpected error interrupted this page. Try reloading the view or return to the overview.'}
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Button type="button" onClick={handleRetry}>
            <RotateCcw className="size-4" aria-hidden="true" />
            {isStaleChunkError ? 'Reload page' : 'Try again'}
          </Button>
          <Button asChild variant="outline">
            <Link href="/">
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to Home
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}

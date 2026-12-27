import Link from 'next/link';
import { ArrowLeft, Compass } from 'lucide-react';
import { Button } from '@/src/components/ui/button';

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6 text-foreground">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-center shadow-sm">
        <div className="mx-auto flex size-11 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          <Compass className="size-5" aria-hidden="true" />
        </div>
        <p className="mt-4 font-mono text-xs font-medium text-muted-foreground tabular-nums">
          404
        </p>
        <h1 className="mt-1 font-display text-lg font-bold tracking-tight">
          Page not found
        </h1>
        <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
          The route you requested does not exist or may have moved.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Button asChild>
            <Link href="/studio">Open Studio</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/">
              <ArrowLeft className="size-4" aria-hidden="true" />
              Overview
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}

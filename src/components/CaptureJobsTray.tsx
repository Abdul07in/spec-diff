'use client';

import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Ban,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  RotateCcw,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/src/components/ui/badge';
import { Button } from '@/src/components/ui/button';
import { Card } from '@/src/components/ui/card';
import { Progress } from '@/src/components/ui/progress';
import { cn } from '@/src/lib/utils';
import type { CaptureJob, CaptureJobStatus } from '../types/diff';

interface CaptureJobsTrayProps {
  jobs: CaptureJob[];
  expanded: boolean;
  onToggleExpanded: () => void;
  onCancelJob: (jobId: string) => void;
  onRetryJob: (jobId: string) => void;
  onInspectRun: (runId: string) => void;
  onDismissJob: (jobId: string) => void;
  onClearFinished: () => void;
}

function isJobActive(status: CaptureJobStatus): boolean {
  return status === 'queued' || status === 'capturing' || status === 'diffing';
}

function jobBadgeMeta(status: CaptureJobStatus): {
  label: string;
  variant: 'default' | 'secondary' | 'success' | 'destructive' | 'info' | 'warning';
} {
  if (status === 'queued') return { label: 'Queued', variant: 'secondary' };
  if (status === 'capturing') return { label: 'Capturing', variant: 'info' };
  if (status === 'diffing') return { label: 'Diffing', variant: 'info' };
  if (status === 'completed') return { label: 'Done', variant: 'success' };
  if (status === 'cancelled') return { label: 'Cancelled', variant: 'warning' };
  return { label: 'Failed', variant: 'destructive' };
}

function formatElapsed(ms: number): string {
  const sec = Math.max(0, ms / 1000);
  if (sec < 60) return `${sec.toFixed(sec < 10 ? 1 : 0)}s`;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}m ${s}s`;
}

export function CaptureJobsTray({
  jobs,
  expanded,
  onToggleExpanded,
  onCancelJob,
  onRetryJob,
  onInspectRun,
  onDismissJob,
  onClearFinished,
}: CaptureJobsTrayProps) {
  const [now, setNow] = useState(() => Date.now());
  const activeCount = jobs.filter((j) => isJobActive(j.status)).length;
  const finishedCount = jobs.length - activeCount;

  useEffect(() => {
    if (activeCount === 0) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activeCount]);

  if (jobs.length === 0) return null;

  const avgProgress = Math.round(
    jobs.reduce((acc, j) => acc + (j.status === 'completed' ? 100 : j.progress), 0) /
      jobs.length,
  );

  return (
    <Card
      role="region"
      aria-label="Background capture tasks"
      data-testid="capture-jobs-tray"
      className="fixed bottom-4 left-4 right-4 sm:left-auto z-40 w-auto sm:w-[356px] max-w-[calc(100vw-2rem)] gap-0 overflow-hidden border-border shadow-lg no-print"
    >
      {/* Header bar */}
      <div className="flex items-center justify-between gap-2 border-b border-border bg-card px-3.5 py-2.5">
        <button
          type="button"
          onClick={onToggleExpanded}
          className="flex flex-1 min-w-0 items-center gap-2 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
          aria-expanded={expanded}
        >
          {activeCount > 0 ? (
            <Loader2 className="size-4 animate-spin text-primary shrink-0" aria-hidden="true" />
          ) : jobs.some((j) => j.status === 'failed') ? (
            <XCircle className="size-4 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
          )}
          <span className="truncate text-xs font-semibold text-foreground">
            {activeCount > 0
              ? `Capturing ${activeCount} task${activeCount > 1 ? 's' : ''} · ${avgProgress}%`
              : `${jobs.length} capture task${jobs.length > 1 ? 's' : ''} finished`}
          </span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          {finishedCount > 0 && expanded && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={onClearFinished}
              aria-label="Clear finished capture tasks"
              title="Clear finished"
            >
              <Trash2 className="size-3.5 text-muted-foreground" aria-hidden="true" />
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={onToggleExpanded}
            aria-label={expanded ? 'Collapse capture progress' : 'Expand capture progress'}
          >
            {expanded ? (
              <ChevronDown className="size-4" aria-hidden="true" />
            ) : (
              <ChevronUp className="size-4" aria-hidden="true" />
            )}
          </Button>
        </div>
      </div>

      {!expanded && activeCount > 0 && (
        <div className="px-3.5 py-2 bg-muted/30">
          <Progress value={avgProgress} className="h-1.5" aria-label="Overall capture progress" />
        </div>
      )}

      {expanded && (
        <div className="max-h-[320px] divide-y divide-border overflow-y-auto bg-card">
          {jobs.map((job) => {
            const active = isJobActive(job.status);
            const badge = jobBadgeMeta(job.status);
            const elapsedMs = (job.finishedAt ?? now) - job.startedAt;
            const indicatorCls =
              job.status === 'completed'
                ? 'bg-emerald-600'
                : job.status === 'failed'
                  ? 'bg-rose-600'
                  : job.status === 'cancelled'
                    ? 'bg-amber-500'
                    : 'bg-primary';

            return (
              <div key={job.id} className="p-3.5 space-y-2.5" data-testid={`capture-job-${job.status}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Camera className="size-3.5 text-muted-foreground shrink-0" aria-hidden="true" />
                      <span className="truncate text-[13px] font-medium text-foreground">
                        {job.title}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground truncate">
                      {job.stage}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Badge variant={badge.variant} className="h-5 px-1.5 text-[10px]">
                      {badge.label}
                    </Badge>
                    {!active && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => onDismissJob(job.id)}
                        aria-label={`Dismiss ${job.title}`}
                        className="size-5"
                      >
                        <X className="size-3 text-muted-foreground" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </div>

                {/* Progress bar + percentage + elapsed */}
                <div className="space-y-1">
                  <Progress
                    value={job.status === 'completed' ? 100 : job.progress}
                    indicatorClassName={indicatorCls}
                    aria-label={`${job.title} capture progress`}
                    className="h-1.5"
                  />
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground font-mono tabular-nums">
                    <span>{Math.round(job.status === 'completed' ? 100 : job.progress)}%</span>
                    <span>
                      {job.status === 'completed' && typeof job.matchPercent === 'number'
                        ? `${job.matchPercent.toFixed(2)}% match · `
                        : ''}
                      {formatElapsed(elapsedMs)}
                    </span>
                  </div>
                </div>

                {/* Per-URL leg statuses */}
                {job.legs.length > 0 && (
                  <div className="space-y-1">
                    {job.legs.map((leg) => (
                      <div
                        key={`${job.id}-${leg.role}`}
                        className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground"
                      >
                        <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                          {leg.status === 'capturing' ? (
                            <Loader2 className="size-3 animate-spin text-primary shrink-0" aria-hidden="true" />
                          ) : leg.status === 'done' ? (
                            <CheckCircle2 className="size-3 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                          ) : leg.status === 'failed' ? (
                            <XCircle className="size-3 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
                          ) : (
                            <span className="size-2 rounded-full bg-border shrink-0 ml-0.5" aria-hidden="true" />
                          )}
                          <span className={cn('truncate', leg.status === 'done' && 'text-foreground')}>
                            {leg.label}
                          </span>
                        </span>
                        <span className="font-mono text-[10px] tabular-nums shrink-0">
                          {leg.status === 'done' && leg.durationMs
                            ? `${leg.durationMs}ms`
                            : leg.status === 'capturing'
                              ? 'capturing'
                              : leg.status === 'failed'
                                ? 'failed'
                                : leg.status === 'skipped'
                                  ? 'cancelled'
                                  : 'queued'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {job.error && (
                  <p className="rounded-md bg-destructive/10 px-2 py-1.5 text-[11px] text-rose-700 dark:text-rose-300 leading-snug">
                    {job.error}
                  </p>
                )}

                {/* Actions */}
                <div className="flex items-center justify-end gap-1.5 pt-0.5">
                  {active && (
                    <>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => onCancelJob(job.id)}
                        className="h-6 px-2 text-muted-foreground hover:text-rose-700 dark:hover:text-rose-400"
                      >
                        <Ban className="size-3" aria-hidden="true" />
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => onInspectRun(job.runId)}
                        className="h-6 px-2"
                      >
                        View
                        <ArrowUpRight className="size-3" aria-hidden="true" />
                      </Button>
                    </>
                  )}
                  {(job.status === 'failed' || job.status === 'cancelled') && (
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => onRetryJob(job.id)}
                      className="h-6 px-2"
                    >
                      <RotateCcw className="size-3" aria-hidden="true" />
                      Retry
                    </Button>
                  )}
                  {job.status === 'completed' && (
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => onInspectRun(job.runId)}
                      className="h-6 px-2 text-primary hover:text-primary hover:bg-accent"
                    >
                      Inspect Diff
                      <ArrowUpRight className="size-3" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

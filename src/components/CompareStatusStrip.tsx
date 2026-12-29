'use client';

import { ChevronLeft, ChevronRight, Crosshair, Sparkles, X } from 'lucide-react';
import { Button } from '@/src/components/ui/button';
import { cn } from '@/src/lib/utils';
import { ComparisonStatusShell } from './shared/ComparisonPrimitives';
import { useUnit } from './UnitProvider';
import type { ComparisonMode, DiffRegion, RegressionRun } from '../types/diff';

interface CompareStatusStripProps {
  run: RegressionRun;
  mode: ComparisonMode;
  selectedRegion: DiffRegion | null;
  onSelectRegion: (id: string | null) => void;
  onOpenInXRay?: (url: string, selector?: string) => void;
  onOpenFixPrompt?: () => void;
}

const MODE_HINTS: Record<ComparisonMode, string> = {
  'side-by-side': 'Scroll panes together to inspect layout alignment',
  slider: 'Drag the divider to compare baseline and live build',
  overlay: 'Adjust opacity to verify pixel alignment',
  diff: 'Click any numbered box to inspect coordinates and delta',
};

function severityDotClass(sev: DiffRegion['severity']): string {
  if (sev === 'critical') return 'text-rose-700 dark:text-rose-400';
  if (sev === 'major') return 'text-amber-700 dark:text-amber-300';
  return 'text-sky-700 dark:text-sky-300';
}

export function CompareStatusStrip({
  run,
  mode,
  selectedRegion,
  onSelectRegion,
  onOpenInXRay,
  onOpenFixPrompt,
}: CompareStatusStripProps) {
  const { fmtCoords, fmtPair } = useUnit();
  const activeIdx = selectedRegion
    ? run.regions.findIndex((r) => r.id === selectedRegion.id)
    : -1;

  const stepRegion = (dir: -1 | 1) => {
    if (run.regions.length === 0) return;
    const nextIdx =
      activeIdx < 0
        ? dir > 0
          ? 0
          : run.regions.length - 1
        : (activeIdx + dir + run.regions.length) % run.regions.length;
    onSelectRegion(run.regions[nextIdx].id);
  };

  if (selectedRegion) {
    const canOpenXRay = Boolean(onOpenInXRay && run.actualMeta.url);

    return (
      <ComparisonStatusShell active testId="compare-status-strip">
        <div
          key={`sel-meta-${selectedRegion.id}`}
          className="animate-hero-overlay-in flex min-w-0 items-center gap-2 font-mono"
        >
          <span className={cn('font-semibold shrink-0', severityDotClass(selectedRegion.severity))}>
            #{selectedRegion.index}
          </span>
          <span className="truncate font-sans text-xs font-semibold text-foreground max-w-[180px] sm:max-w-[260px]">
            {selectedRegion.label}
          </span>
          {selectedRegion.targetSelector ||
          !selectedRegion.label.includes(selectedRegion.category) ? (
            <>
              <span aria-hidden="true" className="hidden text-muted-foreground/60 sm:inline">
                &middot;
              </span>
              <span className="hidden truncate text-muted-foreground sm:inline">
                {selectedRegion.targetSelector || selectedRegion.category}
              </span>
            </>
          ) : null}
        </div>

        <div
          key={`sel-coords-${selectedRegion.id}`}
          className="animate-hero-overlay-in flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-muted-foreground tabular-nums"
        >
          <span>{fmtCoords(selectedRegion.x, selectedRegion.y)}</span>
          <span>{fmtPair(selectedRegion.width, selectedRegion.height)}</span>
          <span>
            &Delta;{' '}
            <span className="font-medium text-rose-700 dark:text-rose-300">
              {Math.round(selectedRegion.avgDelta * 100)}%
            </span>
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {run.regions.length > 1 && (
            <div className="mr-1 inline-flex items-center gap-0.5 rounded-md bg-background/80 p-0.5 ring-1 ring-border">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() => stepRegion(-1)}
                aria-label="Previous difference"
                className="size-6 rounded text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <ChevronLeft className="size-3.5" aria-hidden="true" />
              </Button>
              <span className="px-1 font-mono text-[10px] tabular-nums text-foreground">
                {activeIdx + 1}/{run.regions.length}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() => stepRegion(1)}
                aria-label="Next difference"
                className="size-6 rounded text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <ChevronRight className="size-3.5" aria-hidden="true" />
              </Button>
            </div>
          )}

          {onOpenFixPrompt && (
            <Button
              type="button"
              size="xs"
              onClick={onOpenFixPrompt}
              data-testid="status-strip-fix-prompt-btn"
              className="h-6 gap-1 rounded-md px-2 font-mono text-[10px]"
            >
              <Sparkles className="size-3" aria-hidden="true" />
              Fix Prompt
            </Button>
          )}

          {canOpenXRay && (
            <Button
              type="button"
              variant="secondary"
              size="xs"
              onClick={() => onOpenInXRay?.(run.actualMeta.url!, selectedRegion.targetSelector)}
              className="h-6 gap-1 rounded-md bg-primary/10 px-2 font-mono text-[10px] text-primary ring-1 ring-primary/35 hover:bg-primary/20"
            >
              <Crosshair className="size-3" aria-hidden="true" />
              X-Ray
            </Button>
          )}

          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={() => onSelectRegion(null)}
            aria-label="Clear selected difference"
            className="size-6 rounded-md text-muted-foreground hover:bg-background/80 hover:text-foreground"
          >
            <X className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </ComparisonStatusShell>
    );
  }

  return (
    <ComparisonStatusShell testId="compare-status-strip">
      <div className="flex min-w-0 items-center gap-2 truncate">
        <span className="truncate font-medium text-foreground max-w-[140px] sm:max-w-[200px]">
          {run.baselineMeta.name}
        </span>
        <span aria-hidden="true" className="text-muted-foreground/60">
          &rarr;
        </span>
        <span className="truncate font-medium text-foreground max-w-[140px] sm:max-w-[200px]">
          {run.actualMeta.name}
        </span>
      </div>

      <span className="hidden text-center xl:inline">{MODE_HINTS[mode]}</span>

      <div className="flex items-center gap-2.5 shrink-0 font-mono text-[10px] tabular-nums">
        <span
          className={cn(
            'font-medium',
            run.status === 'passed'
              ? 'text-emerald-700 dark:text-emerald-400'
              : run.status === 'warning'
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-rose-700 dark:text-rose-400',
          )}
        >
          {run.matchPercent.toFixed(2)}% match
        </span>
        <span aria-hidden="true" className="text-border">
          |
        </span>
        <span className="text-foreground">
          {run.regions.length === 0
            ? 'No diffs'
            : `${run.regions.length} diff${run.regions.length === 1 ? '' : 's'}`}
        </span>
      </div>
    </ComparisonStatusShell>
  );
}

import { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  EyeOff,
  Info,
  Radio,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/src/components/ui/badge';
import { Button } from '@/src/components/ui/button';
import { Card } from '@/src/components/ui/card';
import { ScrollArea } from '@/src/components/ui/scroll-area';
import { Separator } from '@/src/components/ui/separator';
import { Tabs, TabsList, TabsTrigger } from '@/src/components/ui/tabs';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/src/components/ui/tooltip';
import { cn } from '@/src/lib/utils';
import type {
  DefectSeverity,
  DiffRegion,
  MaskRect,
  RegressionRun,
} from '../types/diff';

interface InspectorRailProps {
  run: RegressionRun;
  selectedRegionId: string | null;
  onSelectRegion: (id: string | null) => void;
  onMaskRegion: (region: DiffRegion) => void;
  onRemoveMask: (maskId: string) => void;
  antialiasedPixels: number;
  ignoredPixels: number;
  durationMs: number;
}

function severityMeta(sev: DefectSeverity): {
  variant: 'destructive' | 'warning' | 'info';
  icon: typeof AlertCircle;
} {
  if (sev === 'critical') return { variant: 'destructive', icon: AlertCircle };
  if (sev === 'major') return { variant: 'warning', icon: AlertTriangle };
  return { variant: 'info', icon: Info };
}

function statusDisplay(status: RegressionRun['status'], isLive?: boolean): {
  label: string;
  variant: 'success' | 'warning' | 'destructive' | 'info';
  icon: typeof CheckCircle2;
} {
  if (isLive) return { label: 'Live preview', variant: 'info', icon: Radio };
  if (status === 'passed') return { label: 'Passed', variant: 'success', icon: CheckCircle2 };
  if (status === 'warning') return { label: 'Needs review', variant: 'warning', icon: AlertTriangle };
  return { label: 'Failed', variant: 'destructive', icon: XCircle };
}

export function InspectorRail({
  run,
  selectedRegionId,
  onSelectRegion,
  onMaskRegion,
  onRemoveMask,
  antialiasedPixels,
  ignoredPixels,
  durationMs,
}: InspectorRailProps) {
  const [sevFilter, setSevFilter] = useState<'all' | DefectSeverity>('all');

  const filteredRegions =
    sevFilter === 'all'
      ? run.regions
      : run.regions.filter((r) => r.severity === sevFilter);

  const st = statusDisplay(run.status, run.isLiveFrame);
  const StatusIcon = st.icon;

  return (
    <aside
      aria-label="Visual diff inspector"
      className="w-full lg:w-[330px] shrink-0 border-t lg:border-t-0 lg:border-l border-border bg-card flex flex-col lg:h-[calc(100vh-56px-53px)] lg:sticky lg:top-[109px]"
    >
      {/* Summary metrics */}
      <div className="p-4 border-b border-border shrink-0 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">Comparison Result</h2>
          <Badge variant={st.variant} data-testid="run-status-label">
            <StatusIcon className="size-3" aria-hidden="true" />
            {st.label}
          </Badge>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <Card className="p-2.5 gap-0.5 shadow-none bg-muted/40">
            <div className="text-[11px] text-muted-foreground">Visual match</div>
            <div
              className="font-mono text-[18px] font-semibold tabular-nums text-foreground"
              data-testid="match-percent"
            >
              {run.isLiveFrame ? '—' : `${run.matchPercent.toFixed(2)}%`}
            </div>
          </Card>
          <Card className="p-2.5 gap-0.5 shadow-none bg-muted/40">
            <div className="text-[11px] text-muted-foreground">Mismatch</div>
            <div
              className="font-mono text-[18px] font-semibold tabular-nums text-foreground"
              data-testid="mismatch-percent"
            >
              {run.isLiveFrame ? '—' : `${run.mismatchPercent.toFixed(2)}%`}
            </div>
          </Card>
          <div className="px-0.5">
            <div className="text-[11px] text-muted-foreground">Changed pixels</div>
            <div className="font-mono text-[13px] font-medium tabular-nums text-foreground">
              {run.isLiveFrame ? '—' : run.mismatchedPixels.toLocaleString()}
            </div>
          </div>
          <div className="px-0.5">
            <div className="text-[11px] text-muted-foreground">Diff pass time</div>
            <div className="font-mono text-[13px] font-medium tabular-nums text-foreground">
              {run.isLiveFrame ? '—' : `${durationMs.toFixed(0)} ms`}
            </div>
          </div>
        </div>

        {!run.isLiveFrame && (antialiasedPixels > 0 || ignoredPixels > 0) && (
          <>
            <Separator />
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground font-mono tabular-nums">
              <span>{antialiasedPixels.toLocaleString()} AA skipped</span>
              <span aria-hidden="true">·</span>
              <span>{ignoredPixels.toLocaleString()} px masked</span>
            </div>
          </>
        )}
      </div>

      {/* Defect Regions Filter */}
      <div className="px-4 pt-3 pb-2.5 border-b border-border shrink-0 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-[13px] font-semibold text-foreground">
            Detected Differences
          </h3>
          <Badge variant="secondary" className="font-mono tabular-nums" data-testid="region-count">
            {run.regions.length}
          </Badge>
        </div>

        <Tabs
          value={sevFilter}
          onValueChange={(v) => setSevFilter(v as 'all' | DefectSeverity)}
        >
          <TabsList className="w-full grid grid-cols-4 h-8">
            {(['all', 'critical', 'major', 'minor'] as const).map((level) => (
              <TabsTrigger key={level} value={level} className="capitalize text-[11px] px-1">
                {level}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      <ScrollArea className="flex-1 min-h-0">
        {run.isLiveFrame ? (
          <div className="p-4 text-xs text-muted-foreground leading-relaxed">
            Live iframe preview lets you visually compare hosted environments side by side. Attach screenshot captures to run automated pixel-to-pixel defect clustering.
          </div>
        ) : filteredRegions.length === 0 ? (
          <div className="p-6 text-center space-y-1.5">
            <ShieldCheck className="size-7 mx-auto text-emerald-600/80 dark:text-emerald-400/80" aria-hidden="true" />
            <p className="text-[13px] font-medium text-foreground">No matching differences</p>
            <p className="text-xs text-muted-foreground">
              {run.regions.length === 0
                ? 'Baseline and actual pixels match within the active threshold.'
                : 'No regions match the selected severity filter.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {filteredRegions.map((region) => {
              const active = region.id === selectedRegionId;
              const sev = severityMeta(region.severity);
              const SevIcon = sev.icon;
              return (
                <div
                  key={region.id}
                  className={cn(
                    'px-4 py-3 transition-colors',
                    active ? 'bg-accent/80' : 'hover:bg-muted/40',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectRegion(active ? null : region.id)}
                      className="text-left flex-1 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm cursor-pointer"
                    >
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="font-mono font-semibold text-foreground tabular-nums">
                          #{region.index}
                        </span>
                        <Badge variant={sev.variant} className="capitalize px-1.5 py-0 text-[10px] h-5">
                          <SevIcon className="size-2.5" aria-hidden="true" />
                          {region.severity}
                        </Badge>
                        <span className="text-muted-foreground truncate">{region.category}</span>
                      </div>
                      <div className="mt-1.5 text-xs text-muted-foreground leading-snug">
                        {region.description}
                      </div>
                      <div className="mt-1.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                        x:{region.x} y:{region.y} · {region.width}×{region.height}px · {region.areaPercent.toFixed(2)}%
                      </div>
                    </button>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => onMaskRegion(region)}
                          aria-label={`Mask region ${region.index}`}
                          className="text-muted-foreground hover:text-foreground shrink-0"
                        >
                          <EyeOff className="size-3.5" aria-hidden="true" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent side="left">Ignore this region in budget</TooltipContent>
                    </Tooltip>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </ScrollArea>

      {/* Active ignore masks section */}
      {run.masks.length > 0 && (
        <div className="border-t border-border px-4 py-3 bg-muted/35 shrink-0">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-foreground">Ignore Masks</span>
            <Badge variant="outline" className="font-mono text-[10px] h-5 px-1.5">
              {run.masks.length}
            </Badge>
          </div>
          <ul className="space-y-1.5 max-h-28 overflow-y-auto">
            {run.masks.map((m: MaskRect) => (
              <li
                key={m.id}
                className="flex items-center justify-between gap-2 text-xs text-muted-foreground"
              >
                <span className="truncate">
                  {m.label}{' '}
                  <span className="font-mono text-[11px] tabular-nums">
                    ({m.x},{m.y} {m.width}×{m.height})
                  </span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => onRemoveMask(m.id)}
                  aria-label={`Remove ${m.label}`}
                  className="text-muted-foreground hover:text-rose-700 hover:bg-rose-50 dark:hover:text-rose-300 dark:hover:bg-rose-950/50 shrink-0"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}

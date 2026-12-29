import { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  EyeOff,
  Info,
  MessageSquareText,
  Radio,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/src/components/ui/badge';
import { Button } from '@/src/components/ui/button';
import { Card } from '@/src/components/ui/card';
import { Input } from '@/src/components/ui/input';
import { Label } from '@/src/components/ui/label';
import { Separator } from '@/src/components/ui/separator';
import { Textarea } from '@/src/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/src/components/ui/tooltip';
import { cn } from '@/src/lib/utils';
import {
  formatRegionIssueMarkdown,
  formatRunIssuesMarkdown,
  getIssueStatusLabel,
} from '../utils/issueExport';
import { useUnit } from './UnitProvider';
import type {
  DefectSeverity,
  DiffRegion,
  IssueStatus,
  MaskRect,
  RegressionRun,
} from '../types/diff';

export type RegionAnnotationPatch = Partial<
  Pick<DiffRegion, 'note' | 'expected' | 'issueStatus'>
>;

interface InspectorRailProps {
  run: RegressionRun;
  selectedRegionId: string | null;
  onSelectRegion: (id: string | null) => void;
  onMaskRegion: (region: DiffRegion) => void;
  onRemoveMask: (maskId: string) => void;
  onUpdateRegionAnnotation?: (regionId: string, patch: RegionAnnotationPatch) => void;
  onOpenInXRay?: (url: string, selector?: string) => void;
  onOpenFixPrompt?: (region: DiffRegion) => void;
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

function issueStatusClasses(status: IssueStatus, active: boolean): string {
  if (!active) {
    return 'border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted/60';
  }
  if (status === 'accepted') {
    return 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300';
  }
  if (status === 'fixed') {
    return 'border-sky-500/40 bg-sky-500/12 text-sky-700 dark:text-sky-300';
  }
  return 'border-amber-500/40 bg-amber-500/12 text-amber-800 dark:text-amber-300';
}

export function InspectorRail({
  run,
  selectedRegionId,
  onSelectRegion,
  onMaskRegion,
  onRemoveMask,
  onUpdateRegionAnnotation,
  onOpenInXRay,
  onOpenFixPrompt,
  antialiasedPixels,
  ignoredPixels,
  durationMs,
}: InspectorRailProps) {
  const { unit, remBase, fmtCoords, fmtPair, fmt } = useUnit();
  const [sevFilter, setSevFilter] = useState<'all' | DefectSeverity>('all');
  const [copiedRegionId, setCopiedRegionId] = useState<string | null>(null);
  const [exportedAll, setExportedAll] = useState(false);

  const filteredRegions =
    sevFilter === 'all'
      ? run.regions
      : run.regions.filter((r) => r.severity === sevFilter);

  const st = statusDisplay(run.status, run.isLiveFrame);
  const StatusIcon = st.icon;
  const xrayUrl = run.actualMeta.url || run.baselineMeta.url;

  const handleCopyIssue = async (region: DiffRegion) => {
    const md = formatRegionIssueMarkdown(run, region, { unit, remBase });
    try {
      await navigator.clipboard.writeText(md);
    } catch {
      // Fallback ignored when clipboard permission is unavailable
    }
    setCopiedRegionId(region.id);
    window.setTimeout(() => {
      setCopiedRegionId((prev) => (prev === region.id ? null : prev));
    }, 1800);
  };

  const handleExportAllIssues = async () => {
    const md = formatRunIssuesMarkdown(run, { unit, remBase });
    try {
      const slug = run.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'specdiff-issues';
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slug}-issues.md`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      // Continue to clipboard fallback
    }
    try {
      await navigator.clipboard.writeText(md);
    } catch {
      // Ignore if clipboard blocked
    }
    setExportedAll(true);
    window.setTimeout(() => setExportedAll(false), 2000);
  };

  return (
    <aside
      aria-label="Visual diff inspector"
      className="w-full lg:w-[340px] shrink-0 border-t lg:border-t-0 lg:border-l border-border bg-card flex flex-col lg:h-[calc(100vh-56px-53px)] lg:sticky lg:top-[109px]"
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

        {run.targetSelector && (
          <>
            <Separator />
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-muted-foreground shrink-0">Scoped target</span>
              <code className="font-mono text-foreground truncate max-w-[190px] bg-muted/60 px-1.5 py-0.5 rounded-sm">
                {run.targetSelector}
              </code>
            </div>
          </>
        )}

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
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-[13px] font-semibold text-foreground truncate">
              Detected Differences
            </h3>
            <Badge variant="secondary" className="font-mono tabular-nums" data-testid="region-count">
              {run.regions.length}
            </Badge>
          </div>
          {!run.isLiveFrame && run.regions.length > 0 && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleExportAllIssues}
                  className="h-6 px-2 text-[11px] gap-1 shrink-0"
                  data-testid="export-issues-btn"
                >
                  {exportedAll ? (
                    <Check className="size-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  ) : (
                    <Download className="size-3" aria-hidden="true" />
                  )}
                  {exportedAll ? 'Exported' : 'Export .md'}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="left">Download & copy all findings as Markdown</TooltipContent>
            </Tooltip>
          )}
        </div>

        <ToggleGroup
          type="single"
          value={sevFilter}
          onValueChange={(val) => {
            if (val) setSevFilter(val as 'all' | DefectSeverity);
          }}
          aria-label="Filter differences by severity"
          className="grid w-full grid-cols-4 h-8 items-center rounded-md bg-muted p-0.5 text-muted-foreground"
        >
          {(['all', 'critical', 'major', 'minor'] as const).map((level) => (
            <ToggleGroupItem
              key={level}
              value={level}
              variant="default"
              size="sm"
              className="h-7 rounded-sm capitalize text-[11px] font-medium px-1 data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-xs"
            >
              {level}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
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
              const issueStatus: IssueStatus = region.issueStatus ?? 'open';
              const hasAnnotation = Boolean(region.note?.trim() || region.expected?.trim());
              const regionSelector = region.targetSelector || run.targetSelector;
              const isCopied = copiedRegionId === region.id;

              return (
                <div
                  key={region.id}
                  className={cn(
                    'px-4 py-3 transition-colors',
                    active ? 'bg-accent/60' : 'hover:bg-muted/40',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => onSelectRegion(active ? null : region.id)}
                      className="h-auto block text-left flex-1 min-w-0 px-0 py-0 font-normal whitespace-normal rounded-sm hover:bg-transparent"
                      data-testid={`region-row-${region.index}`}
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
                        {issueStatus !== 'open' && (
                          <span
                            className={cn(
                              'ml-auto text-[10px] font-medium',
                              issueStatus === 'accepted'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-sky-700 dark:text-sky-400',
                            )}
                          >
                            {getIssueStatusLabel(issueStatus)}
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 text-xs text-muted-foreground leading-snug">
                        {region.description}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                        <span>{fmtCoords(region.x, region.y)}</span>
                        <span>· {fmtPair(region.width, region.height)}</span>
                        <span>· {region.areaPercent.toFixed(2)}%</span>
                        {hasAnnotation && !active && (
                          <MessageSquareText
                            className="size-3 shrink-0 text-primary"
                            aria-label="Has saved note"
                          />
                        )}
                      </div>
                    </Button>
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

                  {/* Expanded contextual detail, X-Ray handoff & issue annotation */}
                  {active && (
                    <div className="mt-3 pt-3 border-t border-border/80 space-y-3">
                      <div className="rounded-md border border-border bg-background/80 p-2.5 space-y-1.5 text-[11px]">
                        <div className="font-semibold text-foreground">Element & Region Context</div>
                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground font-mono tabular-nums">
                          <span>Pos: {fmt(region.x, { includeUnit: false })}, {fmt(region.y)}</span>
                          <span>Size: {fmtPair(region.width, region.height)}</span>
                          <span>Area: {region.areaPercent.toFixed(2)}%</span>
                          <span>Pixels: {region.pixelCount.toLocaleString()}</span>
                        </div>
                        {regionSelector && (
                          <div className="pt-1 flex items-center gap-1.5 text-muted-foreground">
                            <span className="shrink-0">Selector:</span>
                            <code className="font-mono text-foreground truncate bg-muted px-1 py-0.5 rounded-xs">
                              {regionSelector}
                            </code>
                          </div>
                        )}
                      </div>

                      {onOpenFixPrompt && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => onOpenFixPrompt(region)}
                          className="h-7 w-full px-2.5 text-[11px] gap-1.5"
                          data-testid="inspector-fix-prompt-btn"
                        >
                          <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
                          Copy Fix Prompt with Screenshot
                        </Button>
                      )}

                      <div className="flex items-center gap-2">
                        {xrayUrl && onOpenInXRay && (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => onOpenInXRay(xrayUrl, regionSelector)}
                            className="h-7 px-2.5 text-[11px] gap-1.5 flex-1"
                            data-testid="inspect-in-xray-btn"
                          >
                            <ScanSearch className="size-3.5 shrink-0" aria-hidden="true" />
                            Inspect in X-Ray
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleCopyIssue(region)}
                          className={cn(
                            'h-7 px-2.5 text-[11px] gap-1.5',
                            !(xrayUrl && onOpenInXRay) && 'flex-1',
                          )}
                          data-testid="copy-issue-btn"
                        >
                          {isCopied ? (
                            <Check className="size-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                          ) : (
                            <Copy className="size-3.5" aria-hidden="true" />
                          )}
                          {isCopied ? 'Copied' : 'Copy Issue'}
                        </Button>
                      </div>

                      {onUpdateRegionAnnotation && (
                        <div className="space-y-2.5">
                          <div className="space-y-1">
                            <Label className="text-[11px] text-muted-foreground">Issue Status</Label>
                            <ToggleGroup
                              type="single"
                              value={issueStatus}
                              onValueChange={(val) => {
                                if (!val) return;
                                onUpdateRegionAnnotation(region.id, {
                                  issueStatus: val as IssueStatus,
                                });
                              }}
                              aria-label="Issue status"
                              className="grid w-full grid-cols-3 gap-1.5"
                            >
                              {(['open', 'accepted', 'fixed'] as const).map((statusOption) => (
                                <ToggleGroupItem
                                  key={statusOption}
                                  value={statusOption}
                                  variant="outline"
                                  size="sm"
                                  className={cn(
                                    'h-7 w-full rounded-md border text-[11px] font-medium transition-colors',
                                    issueStatusClasses(statusOption, issueStatus === statusOption),
                                  )}
                                >
                                  {getIssueStatusLabel(statusOption)}
                                </ToggleGroupItem>
                              ))}
                            </ToggleGroup>
                          </div>

                          <div className="space-y-1">
                            <Label
                              htmlFor={`region-expected-${region.id}`}
                              className="text-[11px] text-muted-foreground"
                            >
                              Expected behavior
                            </Label>
                            <Input
                              id={`region-expected-${region.id}`}
                              type="text"
                              value={region.expected ?? ''}
                              onChange={(e) =>
                                onUpdateRegionAnnotation(region.id, {
                                  expected: e.target.value,
                                })
                              }
                              placeholder="e.g. Primary CTA keeps 16px horizontal padding"
                              className="h-8 text-xs"
                            />
                          </div>

                          <div className="space-y-1">
                            <Label
                              htmlFor={`region-note-${region.id}`}
                              className="text-[11px] text-muted-foreground"
                            >
                              Reviewer note
                            </Label>
                            <Textarea
                              id={`region-note-${region.id}`}
                              rows={2}
                              value={region.note ?? ''}
                              onChange={(e) =>
                                onUpdateRegionAnnotation(region.id, {
                                  note: e.target.value,
                                })
                              }
                              placeholder="Add context for your teammate or issue tracker..."
                              className="field-sizing-fixed min-h-14 bg-background px-2.5 py-1.5 text-xs resize-y"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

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

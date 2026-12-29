import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ExternalLink,
  ImageUp,
  Loader2,
  Monitor,
  MoveHorizontal,
  Smartphone,
  Tablet,
  XCircle,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { Badge } from '@/src/components/ui/badge';
import { Button } from '@/src/components/ui/button';
import { Card } from '@/src/components/ui/card';
import { Progress } from '@/src/components/ui/progress';
import { Tabs, TabsList, TabsTrigger } from '@/src/components/ui/tabs';
import { cn } from '@/src/lib/utils';
import { InfiniteCanvas } from './InfiniteCanvas';
import type {
  CaptureJob,
  ComparisonMode,
  DiffRegion,
  MaskRect,
  RegressionRun,
} from '../types/diff';

interface ComparisonViewportProps {
  run: RegressionRun;
  diffDataUrl: string;
  mode: ComparisonMode;
  zoom: number;
  overlayOpacity: number;
  showBoxes: boolean;
  showDiffInSideBySide: boolean;
  selectedRegionId: string | null;
  onSelectRegion: (id: string | null) => void;
  drawMaskMode: boolean;
  onAddMask: (mask: MaskRect) => void;
  maskCount: number;
  computing: boolean;
  onOpenNewWithActualUpload: () => void;
  siteCaptureAvailable?: boolean;
  capturingLive?: boolean;
  onCaptureLiveRun?: () => void;
  activeJob?: CaptureJob;
  onCancelCaptureJob?: (jobId: string) => void;
  syncScroll?: boolean;
  fullPageCompact?: boolean;
  onZoomChange?: (zoom: number) => void;
  focusMode?: boolean;
  onToggleFocusMode?: () => void;
}

function severityStroke(sev: DiffRegion['severity']): string {
  if (sev === 'critical') return '#E11D48';
  if (sev === 'major') return '#D97706';
  return '#0284C7';
}

export function ComparisonViewport({
  run,
  diffDataUrl,
  mode,
  zoom,
  overlayOpacity,
  showBoxes,
  showDiffInSideBySide,
  selectedRegionId,
  onSelectRegion,
  drawMaskMode,
  onAddMask,
  maskCount,
  computing,
  onOpenNewWithActualUpload,
  siteCaptureAvailable = false,
  capturingLive = false,
  onCaptureLiveRun,
  activeJob,
  onCancelCaptureJob,
  syncScroll = true,
  fullPageCompact = true,
  onZoomChange,
  focusMode = false,
  onToggleFocusMode,
}: ComparisonViewportProps) {
  const [sliderPos, setSliderPos] = useState(50);
  const [draggingSlider, setDraggingSlider] = useState(false);
  const sliderContainerRef = useRef<HTMLDivElement | null>(null);
  const [liveViewport, setLiveViewport] = useState<'full' | 'tablet' | 'mobile'>('full');
  const baseScrollRef = useRef<HTMLDivElement | null>(null);
  const actualScrollRef = useRef<HTMLDivElement | null>(null);
  const syncingRef = useRef<'base' | 'actual' | null>(null);

  const [draftMask, setDraftMask] = useState<{
    startX: number;
    startY: number;
    curX: number;
    curY: number;
  } | null>(null);
  const maskSurfaceRef = useRef<HTMLDivElement | null>(null);

  const isTallPage = run.captureMode === 'full-page' || run.height > run.width * 1.15;

  const handlePaneScroll = (source: 'base' | 'actual') => {
    if (!syncScroll || !isTallPage || !fullPageCompact) return;
    if (syncingRef.current && syncingRef.current !== source) return;
    const fromEl = source === 'base' ? baseScrollRef.current : actualScrollRef.current;
    const toEl = source === 'base' ? actualScrollRef.current : baseScrollRef.current;
    if (!fromEl || !toEl) return;
    syncingRef.current = source;
    toEl.scrollTop = fromEl.scrollTop;
    toEl.scrollLeft = fromEl.scrollLeft;
    requestAnimationFrame(() => {
      syncingRef.current = null;
    });
  };

  useEffect(() => {
    setSliderPos(50);
    setDraftMask(null);
  }, [run.id]);

  const updateSliderFromClientX = (clientX: number) => {
    const el = sliderContainerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = ((clientX - rect.left) / Math.max(rect.width, 1)) * 100;
    setSliderPos(Math.max(0, Math.min(100, pct)));
  };

  useEffect(() => {
    if (!draggingSlider) return;
    const onMove = (e: PointerEvent) => updateSliderFromClientX(e.clientX);
    const onUp = () => setDraggingSlider(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [draggingSlider]);

  const handleSliderKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setSliderPos((p) => Math.max(0, p - 4));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setSliderPos((p) => Math.min(100, p + 4));
    }
  };

  const toCanvasCoords = (clientX: number, clientY: number) => {
    const el = maskSurfaceRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const x = Math.max(
      0,
      Math.min(run.width, ((clientX - rect.left) / Math.max(rect.width, 1)) * run.width),
    );
    const y = Math.max(
      0,
      Math.min(run.height, ((clientY - rect.top) / Math.max(rect.height, 1)) * run.height),
    );
    return { x, y };
  };

  const handleMaskPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drawMaskMode) return;
    const pt = toCanvasCoords(e.clientX, e.clientY);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraftMask({ startX: pt.x, startY: pt.y, curX: pt.x, curY: pt.y });
  };

  const handleMaskPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drawMaskMode || !draftMask) return;
    const pt = toCanvasCoords(e.clientX, e.clientY);
    if (!pt) return;
    setDraftMask((prev) => (prev ? { ...prev, curX: pt.x, curY: pt.y } : null));
  };

  const handleMaskPointerUp = () => {
    if (!drawMaskMode || !draftMask) return;
    const x = Math.round(Math.min(draftMask.startX, draftMask.curX));
    const y = Math.round(Math.min(draftMask.startY, draftMask.curY));
    const width = Math.round(Math.abs(draftMask.curX - draftMask.startX));
    const height = Math.round(Math.abs(draftMask.curY - draftMask.startY));
    setDraftMask(null);
    if (width >= 10 && height >= 10) {
      onAddMask({
        id: `mask-${Date.now()}`,
        label: `Ignore Zone ${maskCount + 1}`,
        x,
        y,
        width,
        height,
      });
    }
  };

  const renderRegionOverlays = () => {
    if (!showBoxes && run.masks.length === 0 && !draftMask) return null;

    return (
      <svg
        viewBox={`0 0 ${run.width} ${run.height}`}
        className="pointer-events-none absolute inset-0 w-full h-full"
        aria-hidden="true"
      >
        {run.masks.map((m) => (
          <g key={m.id}>
            <rect
              x={m.x}
              y={m.y}
              width={m.width}
              height={m.height}
              fill="rgba(71, 85, 105, 0.22)"
              stroke="#475569"
              strokeWidth={Math.max(1.5, run.width / 640)}
              strokeDasharray="6 4"
            />
          </g>
        ))}

        {showBoxes &&
          run.regions.map((r) => {
            const isSelected = r.id === selectedRegionId;
            const stroke = severityStroke(r.severity);
            const pad = isSelected ? 4 : 2;
            const strokeW = Math.max(isSelected ? 3 : 2, run.width / (isSelected ? 360 : 540));
            const labelSize = Math.max(11, Math.round(run.width / 78));
            const tagW = Math.max(22, labelSize * (r.index >= 10 ? 2.1 : 1.6));
            const tagH = Math.round(labelSize * 1.45);
            const tagY = Math.max(0, r.y - pad - tagH);

            return (
              <g
                key={r.id}
                className="pointer-events-auto cursor-pointer"
                onClick={(ev) => {
                  ev.stopPropagation();
                  onSelectRegion(isSelected ? null : r.id);
                }}
              >
                <rect
                  x={Math.max(0, r.x - pad)}
                  y={Math.max(0, r.y - pad)}
                  width={Math.min(run.width, r.width + pad * 2)}
                  height={Math.min(run.height, r.height + pad * 2)}
                  fill={isSelected ? `${stroke}24` : `${stroke}0F`}
                  stroke={stroke}
                  strokeWidth={strokeW}
                  rx={3}
                />
                <rect
                  x={Math.max(0, r.x - pad)}
                  y={tagY}
                  width={tagW}
                  height={tagH}
                  fill={stroke}
                  rx={2}
                />
                <text
                  x={Math.max(0, r.x - pad) + tagW / 2}
                  y={tagY + tagH * 0.74}
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize={labelSize}
                  fontWeight={600}
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {r.index}
                </text>
              </g>
            );
          })}

        {draftMask && (
          <rect
            x={Math.min(draftMask.startX, draftMask.curX)}
            y={Math.min(draftMask.startY, draftMask.curY)}
            width={Math.abs(draftMask.curX - draftMask.startX)}
            height={Math.abs(draftMask.curY - draftMask.startY)}
            fill="rgba(29, 78, 216, 0.16)"
            stroke="#1D4ED8"
            strokeWidth={Math.max(2, run.width / 500)}
            strokeDasharray="6 4"
          />
        )}
      </svg>
    );
  };

  const jobRunning =
    activeJob &&
    (activeJob.status === 'queued' ||
      activeJob.status === 'capturing' ||
      activeJob.status === 'diffing');

  if (run.isLiveFrame && run.actualMeta.url) {
    const isDualLive =
      run.sourceKind === 'hosted-vs-hosted' && Boolean(run.baselineMeta.url) && !run.baselineSrc;
    const frameWidth =
      liveViewport === 'mobile' ? '390px' : liveViewport === 'tablet' ? '768px' : '100%';

    return (
      <div className="drafting-grid flex-1 overflow-auto p-4 sm:p-6 space-y-4">
        {jobRunning && activeJob && (
          <Card className="p-4 gap-3 bg-card border-primary/30 shadow-xs" data-testid="viewport-capture-progress">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Loader2 className="size-4 animate-spin text-primary shrink-0" aria-hidden="true" />
                <span className="text-sm font-semibold text-foreground truncate">
                  {activeJob.stage}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Badge variant="info" className="font-mono text-[11px] tabular-nums">
                  {Math.round(activeJob.progress)}%
                </Badge>
                {onCancelCaptureJob && (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => onCancelCaptureJob(activeJob.id)}
                  >
                    <Ban className="size-3" aria-hidden="true" />
                    Cancel
                  </Button>
                )}
              </div>
            </div>
            <Progress value={activeJob.progress} aria-label="Capture task progress" />
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
              {activeJob.legs.map((leg) => (
                <span key={leg.role} className="inline-flex items-center gap-1.5">
                  {leg.status === 'done' ? (
                    <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  ) : leg.status === 'failed' ? (
                    <XCircle className="size-3.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                  ) : (
                    <Loader2 className="size-3.5 animate-spin text-primary" aria-hidden="true" />
                  )}
                  <span className={cn(leg.status === 'done' && 'text-foreground font-medium')}>
                    {leg.label}
                  </span>
                  {leg.durationMs ? (
                    <span className="font-mono text-[11px] tabular-nums">({leg.durationMs}ms)</span>
                  ) : null}
                </span>
              ))}
              <span className="w-full sm:w-auto sm:ml-auto text-[11px]">
                You can browse other tabs or start more comparisons while this finishes.
              </span>
            </div>
          </Card>
        )}
        <Alert className="flex flex-wrap items-center justify-between gap-3 bg-card border-border py-2.5 px-3 sm:px-4">
          <div className="flex items-center gap-2.5 text-xs text-muted-foreground min-w-0">
            <AlertTriangle className="size-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
            <AlertDescription className="text-xs text-muted-foreground">
              {isDualLive
                ? 'Live dual-environment comparison active. Capture screenshots to compute exact pixel-to-pixel mismatch percentages.'
                : 'Live hosted preview active. Capture a screenshot to compute exact pixel-to-pixel mismatch percentages.'}
            </AlertDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <Tabs
              value={liveViewport}
              onValueChange={(v) => setLiveViewport(v as 'full' | 'tablet' | 'mobile')}
              className="w-full sm:w-auto"
            >
              <TabsList aria-label="Preview viewport width" className="grid w-full grid-cols-3 sm:inline-flex sm:w-auto h-8">
                <TabsTrigger value="full" className="px-2">
                  <Monitor className="size-3.5" aria-hidden="true" />
                  Desktop
                </TabsTrigger>
                <TabsTrigger value="tablet" className="px-2">
                  <Tablet className="size-3.5" aria-hidden="true" />
                  Tablet
                </TabsTrigger>
                <TabsTrigger value="mobile" className="px-2">
                  <Smartphone className="size-3.5" aria-hidden="true" />
                  Mobile
                </TabsTrigger>
              </TabsList>
            </Tabs>
            {siteCaptureAvailable && onCaptureLiveRun && (
              <Button
                type="button"
                size="sm"
                onClick={onCaptureLiveRun}
                disabled={capturingLive || Boolean(jobRunning)}
                className="flex-1 sm:flex-none"
              >
                {capturingLive || jobRunning ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <ImageUp className="size-3.5" aria-hidden="true" />
                )}
                {jobRunning
                  ? `Capturing ${Math.round(activeJob.progress)}%`
                  : capturingLive
                    ? 'Capturing...'
                    : 'Capture Pixel Diff'}
              </Button>
            )}
            <Button
              type="button"
              variant={siteCaptureAvailable ? 'outline' : 'default'}
              size="sm"
              onClick={onOpenNewWithActualUpload}
              className="flex-1 sm:flex-none"
            >
              <ImageUp className="size-3.5" aria-hidden="true" />
              Upload Screenshots
            </Button>
          </div>
        </Alert>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
          <Card className="gap-0 overflow-hidden">
            <figure>
              <figcaption className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-border text-xs">
                <span className="font-medium text-foreground truncate">
                  Baseline · {run.baselineMeta.name}
                </span>
                {isDualLive && run.baselineMeta.url ? (
                  <Button type="button" variant="link" size="xs" asChild className="h-auto p-0 font-mono text-[11px]">
                    <a href={run.baselineMeta.url} target="_blank" rel="noopener noreferrer">
                      Open
                      <ExternalLink className="size-3" aria-hidden="true" />
                    </a>
                  </Button>
                ) : (
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {run.width}×{run.height}
                  </Badge>
                )}
              </figcaption>
              <div className="checkerboard-bg p-3 flex justify-center overflow-x-auto">
                {isDualLive && run.baselineMeta.url ? (
                  <iframe
                    src={run.baselineMeta.url}
                    title={`Live preview of ${run.baselineMeta.name}`}
                    sandbox="allow-scripts allow-same-origin allow-forms"
                    className="h-[640px] border border-border rounded-sm bg-white block transition-all"
                    style={{ width: frameWidth }}
                  />
                ) : run.baselineSrc ? (
                  <img
                    src={run.baselineSrc}
                    alt="Baseline Figma design frame"
                    className="w-full h-auto block border border-border rounded-sm bg-white"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="h-[460px] flex items-center justify-center text-xs text-muted-foreground">
                    No baseline image uploaded for this live session.
                  </div>
                )}
              </div>
            </figure>
          </Card>

          <Card className="gap-0 overflow-hidden">
            <figure>
              <figcaption className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-border text-xs">
                <span className="font-medium text-foreground truncate">
                  {isDualLive ? `Target · ${run.actualMeta.name}` : `Live Site · ${run.actualMeta.name}`}
                </span>
                <Button type="button" variant="link" size="xs" asChild className="h-auto p-0 font-mono text-[11px]">
                  <a href={run.actualMeta.url} target="_blank" rel="noopener noreferrer">
                    Open
                    <ExternalLink className="size-3" aria-hidden="true" />
                  </a>
                </Button>
              </figcaption>
              <div className="checkerboard-bg p-3 flex justify-center overflow-x-auto">
                <iframe
                  src={run.actualMeta.url}
                  title={`Live preview of ${run.actualMeta.name}`}
                  sandbox="allow-scripts allow-same-origin allow-forms"
                  className="h-[640px] border border-border rounded-sm bg-white block transition-all"
                  style={{ width: frameWidth }}
                />
              </div>
            </figure>
          </Card>
        </div>
      </div>
    );
  }

  const aspectPct = `${(run.height / Math.max(run.width, 1)) * 100}%`;
  const scaledMaxWidth =
    run.width <= 460
      ? Math.round(run.width * (zoom / 100))
      : Math.round(Math.min(run.width, 1180) * (zoom / 100));

  return (
    <InfiniteCanvas
      fitKey={`${run.id}-${mode}-${showDiffInSideBySide}`}
      zoom={zoom / 100}
      onZoomChange={onZoomChange}
      focusMode={focusMode}
      onToggleFocusMode={onToggleFocusMode}
      fitPadding={32}
      minHeightClass="min-h-[460px]"
      contentClassName="p-6 sm:p-10 pb-20"
    >
      {jobRunning && activeJob && (
        <Card className="mb-4 p-4 gap-3 bg-card border-primary/30 shadow-xs" data-testid="viewport-capture-progress">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Loader2 className="size-4 animate-spin text-primary shrink-0" aria-hidden="true" />
              <span className="text-sm font-semibold text-foreground truncate">
                {activeJob.stage}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Badge variant="info" className="font-mono text-[11px] tabular-nums">
                {Math.round(activeJob.progress)}%
              </Badge>
              {onCancelCaptureJob && (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => onCancelCaptureJob(activeJob.id)}
                >
                  <Ban className="size-3" aria-hidden="true" />
                  Cancel
                </Button>
              )}
            </div>
          </div>
          <Progress value={activeJob.progress} aria-label="Re-capture progress" />
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
            {activeJob.legs.map((leg) => (
              <span key={leg.role} className="inline-flex items-center gap-1.5">
                {leg.status === 'done' ? (
                  <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                ) : leg.status === 'failed' ? (
                  <XCircle className="size-3.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                ) : (
                  <Loader2 className="size-3.5 animate-spin text-primary" aria-hidden="true" />
                )}
                <span className={cn(leg.status === 'done' && 'text-foreground font-medium')}>
                  {leg.label}
                </span>
                {leg.durationMs ? (
                  <span className="font-mono text-[11px] tabular-nums">({leg.durationMs}ms)</span>
                ) : null}
              </span>
            ))}
          </div>
        </Card>
      )}
      {computing && (
        <div className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-primary">
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          Recomputing pixel differences...
        </div>
      )}

      {mode === 'side-by-side' && (
        <div
          className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start mx-auto"
          style={{ width: `${Math.min(Math.max(run.width * 1.15, 920), 1600)}px` }}
        >
          <Card className="gap-0 overflow-hidden">
            <figure>
              <figcaption className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-border text-xs">
                <span className="font-medium text-foreground truncate">
                  Baseline · {run.baselineMeta.name}
                </span>
                <Badge variant="outline" className="font-mono text-[10px] tabular-nums shrink-0">
                  {run.width}×{run.height}
                </Badge>
              </figcaption>
              <div
                ref={baseScrollRef}
                onScroll={() => handlePaneScroll('base')}
                className={cn(
                  'checkerboard-bg p-3 flex justify-center',
                  isTallPage && fullPageCompact && 'max-h-[68vh] overflow-auto items-start',
                )}
              >
                <div
                  className="relative w-full border border-border bg-white overflow-hidden"
                  style={{ maxWidth: `${run.width}px` }}
                >
                  {run.baselineSrc ? (
                    <img
                      src={run.baselineSrc}
                      width={run.width}
                      height={run.height}
                      fetchPriority="high"
                      decoding="async"
                      alt="Baseline design snapshot"
                      className="block w-full h-auto select-none"
                      draggable={false}
                    />
                  ) : (
                    <div className="flex h-48 items-center justify-center px-4 text-center text-xs text-muted-foreground bg-muted/30">
                      Snapshot not stored locally. Use Re-capture to reload.
                    </div>
                  )}
                </div>
              </div>
            </figure>
          </Card>

          <Card className="gap-0 overflow-hidden">
            <figure>
              <figcaption className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-border text-xs">
                <span className="font-medium text-foreground truncate">
                  Actual · {run.actualMeta.name}
                </span>
                <Badge
                  variant={run.status === 'passed' ? 'success' : run.status === 'warning' ? 'warning' : 'destructive'}
                  className="font-mono text-[10px] tabular-nums shrink-0"
                >
                  {run.matchPercent.toFixed(2)}% match
                </Badge>
              </figcaption>
              <div
                ref={actualScrollRef}
                onScroll={() => handlePaneScroll('actual')}
                className={cn(
                  'checkerboard-bg p-3 flex justify-center',
                  isTallPage && fullPageCompact && 'max-h-[68vh] overflow-auto items-start',
                )}
              >
                <div
                  ref={maskSurfaceRef}
                  onPointerDown={handleMaskPointerDown}
                  onPointerMove={handleMaskPointerMove}
                  onPointerUp={handleMaskPointerUp}
                  className={cn(
                    'relative w-full border border-border bg-white overflow-hidden',
                    drawMaskMode && 'cursor-crosshair',
                  )}
                  style={{ maxWidth: `${run.width}px` }}
                >
                  {run.actualSrc ? (
                    <img
                      src={run.actualSrc}
                      width={run.width}
                      height={run.height}
                      decoding="async"
                      alt="Actual rendered snapshot"
                      className="block w-full h-auto select-none"
                      draggable={false}
                    />
                  ) : (
                    <div className="flex h-48 items-center justify-center px-4 text-center text-xs text-muted-foreground bg-muted/30">
                      Snapshot not stored locally. Use Re-capture to reload.
                    </div>
                  )}
                  {renderRegionOverlays()}
                </div>
              </div>
            </figure>
          </Card>

          {showDiffInSideBySide && (
            <Card className="md:col-span-2 gap-0 overflow-hidden">
              <figure>
                <figcaption className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-border text-xs">
                  <span className="font-medium text-foreground truncate">Pixel Diff Map</span>
                  <span className="font-mono text-rose-700 dark:text-rose-400 tabular-nums shrink-0">
                    {run.mismatchedPixels.toLocaleString()} differing pixels
                  </span>
                </figcaption>
                <div className="checkerboard-bg p-3 flex justify-center">
                  <div
                    className="relative w-full border border-border bg-white overflow-hidden"
                    style={{ maxWidth: `${Math.min(run.width, 860)}px` }}
                  >
                    {diffDataUrl && (
                      <img
                        src={diffDataUrl}
                        width={run.width}
                        height={run.height}
                        decoding="async"
                        alt="Highlighted pixel differences"
                        className="block w-full h-auto select-none"
                        draggable={false}
                        data-testid="diff-canvas-image"
                      />
                    )}
                    {renderRegionOverlays()}
                  </div>
                </div>
              </figure>
            </Card>
          )}
        </div>
      )}

      {mode === 'slider' && (
        <div className="flex flex-col items-center">
          <div
            className="mb-2.5 flex flex-wrap w-full items-center justify-between gap-2 text-xs text-muted-foreground"
            style={{ maxWidth: `${scaledMaxWidth}px` }}
          >
            <span className="truncate min-w-0 max-w-[40%]">Left: {run.baselineMeta.name}</span>
            <Badge variant="outline" className="font-mono tabular-nums shrink-0">
              Split {Math.round(sliderPos)}%
            </Badge>
            <span className="truncate min-w-0 max-w-[40%] text-right">Right: {run.actualMeta.name}</span>
          </div>
          <div
            ref={sliderContainerRef}
            onPointerDown={(e) => {
              if (drawMaskMode) return;
              updateSliderFromClientX(e.clientX);
              setDraggingSlider(true);
            }}
            className="relative w-full rounded-lg border border-border bg-white shadow-xs overflow-hidden select-none"
            style={{ maxWidth: `${scaledMaxWidth}px` }}
            data-testid="split-slider-stage"
          >
            <div ref={maskSurfaceRef} className="relative w-full" style={{ paddingTop: aspectPct }}>
              <img
                src={run.actualSrc}
                width={run.width}
                height={run.height}
                decoding="async"
                alt="Actual rendered snapshot"
                className="absolute inset-0 w-full h-full object-contain object-top pointer-events-none"
                draggable={false}
              />
              <div
                className="absolute inset-0 overflow-hidden pointer-events-none"
                style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
              >
                <img
                  src={run.baselineSrc}
                  width={run.width}
                  height={run.height}
                  decoding="async"
                  alt="Baseline design snapshot"
                  className="w-full h-full object-contain object-top"
                  draggable={false}
                />
              </div>

              {renderRegionOverlays()}

              <div
                className="absolute top-0 bottom-0 w-0.5 bg-primary pointer-events-none"
                style={{ left: `${sliderPos}%` }}
              />
              <Button
                type="button"
                size="icon"
                aria-label="Adjust split comparison divider"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(sliderPos)}
                role="slider"
                onKeyDown={handleSliderKeyDown}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setDraggingSlider(true);
                }}
                style={{ left: `${sliderPos}%` }}
                className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-md cursor-ew-resize"
              >
                <MoveHorizontal className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {mode === 'overlay' && (
        <div className="flex flex-col items-center">
          <div
            className="mb-2.5 flex flex-wrap w-full items-center justify-between gap-2 text-xs text-muted-foreground"
            style={{ maxWidth: `${scaledMaxWidth}px` }}
          >
            <span>Baseline underneath</span>
            <Badge variant="outline" className="font-mono tabular-nums shrink-0">
              Actual opacity {Math.round(overlayOpacity * 100)}%
            </Badge>
          </div>
          <div
            ref={maskSurfaceRef}
            onPointerDown={handleMaskPointerDown}
            onPointerMove={handleMaskPointerMove}
            onPointerUp={handleMaskPointerUp}
            className={cn(
              'relative w-full rounded-lg border border-border bg-white shadow-xs overflow-hidden select-none',
              drawMaskMode && 'cursor-crosshair',
            )}
            style={{ maxWidth: `${scaledMaxWidth}px` }}
          >
            <img
              src={run.baselineSrc}
              width={run.width}
              height={run.height}
              decoding="async"
              alt="Baseline design snapshot"
              className="block w-full h-auto"
              draggable={false}
            />
            <img
              src={run.actualSrc}
              width={run.width}
              height={run.height}
              decoding="async"
              alt="Actual overlay snapshot"
              className="absolute inset-0 w-full h-full object-cover pointer-events-none"
              style={{ opacity: overlayOpacity }}
              draggable={false}
            />
            {renderRegionOverlays()}
          </div>
        </div>
      )}

      {mode === 'diff' && (
        <div className="flex flex-col items-center">
          <div
            className="mb-2.5 flex flex-wrap w-full items-center justify-between gap-2 text-xs text-muted-foreground"
            style={{ maxWidth: `${scaledMaxWidth}px` }}
          >
            <span className="min-w-0">
              {drawMaskMode
                ? 'Drag across the canvas to add an ignore mask region'
                : 'Click any numbered box to inspect exact pixel coordinates'}
            </span>
            <Badge variant="destructive" className="font-mono tabular-nums shrink-0">
              {run.mismatchedPixels.toLocaleString()} differing pixels
            </Badge>
          </div>
          <div
            ref={maskSurfaceRef}
            onPointerDown={handleMaskPointerDown}
            onPointerMove={handleMaskPointerMove}
            onPointerUp={handleMaskPointerUp}
            className={cn(
              'relative w-full rounded-lg border border-border checkerboard-bg shadow-xs overflow-hidden select-none',
              drawMaskMode && 'cursor-crosshair',
            )}
            style={{ maxWidth: `${scaledMaxWidth}px` }}
          >
            {diffDataUrl ? (
              <img
                src={diffDataUrl}
                width={run.width}
                height={run.height}
                decoding="async"
                alt="Real-time pixel difference heatmap"
                className="block w-full h-auto"
                draggable={false}
                data-testid="diff-canvas-image"
              />
            ) : (
              <div className="h-96 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Computing pixel diff map...
              </div>
            )}
            {renderRegionOverlays()}
          </div>
        </div>
      )}
    </InfiniteCanvas>
  );
}

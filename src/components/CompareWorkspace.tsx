'use client';

import { useState } from 'react';
import {
  ArrowUpDown,
  BoxSelect,
  Columns2,
  Keyboard,
  Layers,
  Minus,
  PanelBottom,
  Plus,
  ScanLine,
  SlidersHorizontal,
  Sparkles,
  SquareDashedMousePointer,
} from 'lucide-react';
import { Badge } from '@/src/components/ui/badge';
import { Button } from '@/src/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog';
import { Separator } from '@/src/components/ui/separator';
import { Slider } from '@/src/components/ui/slider';
import { Toggle } from '@/src/components/ui/toggle';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/src/components/ui/tooltip';
import { cn } from '@/src/lib/utils';
import { ComparisonViewport } from './ComparisonViewport';
import { InspectorRail, type RegionAnnotationPatch } from './InspectorRail';
import {
  HIGHLIGHT_COLORS,
  type CaptureJob,
  type ComparisonMode,
  type DiffOptions,
  type DiffRegion,
  type HighlightColorId,
  type MaskRect,
  type RegressionRun,
} from '../types/diff';

const MODE_OPTIONS: {
  id: ComparisonMode;
  label: string;
  shortLabel: string;
  icon: typeof Columns2;
}[] = [
  { id: 'side-by-side', label: 'Side by Side', shortLabel: 'Split', icon: Columns2 },
  { id: 'slider', label: 'Split Slider', shortLabel: 'Slider', icon: SlidersHorizontal },
  { id: 'overlay', label: 'Overlay', shortLabel: 'Overlay', icon: Layers },
  { id: 'diff', label: 'Diff Map', shortLabel: 'Diff', icon: ScanLine },
];

interface CompareWorkspaceProps {
  run: RegressionRun;
  diffDataUrl: string;
  mode: ComparisonMode;
  onChangeMode: (mode: ComparisonMode) => void;
  zoom: number;
  onChangeZoom: (updater: (z: number) => number) => void;
  overlayOpacity: number;
  onChangeOverlayOpacity: (v: number) => void;
  highlightId: HighlightColorId;
  onChangeHighlightId: (id: HighlightColorId) => void;
  diffOptions: DiffOptions;
  onChangeDiffOptions: (updater: (prev: DiffOptions) => DiffOptions) => void;
  showBoxes: boolean;
  onChangeShowBoxes: (v: boolean) => void;
  showDiffInSideBySide: boolean;
  onChangeShowDiffInSideBySide: (v: boolean) => void;
  drawMaskMode: boolean;
  onChangeDrawMaskMode: (v: boolean) => void;
  selectedRegionId: string | null;
  onSelectRegion: (id: string | null) => void;
  onAddMask: (mask: MaskRect) => void;
  onMaskRegion: (region: DiffRegion) => void;
  onRemoveMask: (maskId: string) => void;
  onUpdateRegionAnnotation?: (regionId: string, patch: RegionAnnotationPatch) => void;
  onOpenInXRay?: (url: string, selector?: string) => void;
  antialiasedPixels: number;
  ignoredPixels: number;
  durationMs: number;
  computing: boolean;
  onOpenNewWithActualUpload: () => void;
  siteCaptureAvailable: boolean;
  capturingLive: boolean;
  onCaptureLiveRun: () => void;
  activeJob?: CaptureJob;
  onCancelCaptureJob?: (jobId: string) => void;
  focusMode?: boolean;
  onToggleFocusMode?: () => void;
}

export function CompareWorkspace({
  run,
  diffDataUrl,
  mode,
  onChangeMode,
  zoom,
  onChangeZoom,
  overlayOpacity,
  onChangeOverlayOpacity,
  highlightId,
  onChangeHighlightId,
  diffOptions,
  onChangeDiffOptions,
  showBoxes,
  onChangeShowBoxes,
  showDiffInSideBySide,
  onChangeShowDiffInSideBySide,
  drawMaskMode,
  onChangeDrawMaskMode,
  selectedRegionId,
  onSelectRegion,
  onAddMask,
  onMaskRegion,
  onRemoveMask,
  onUpdateRegionAnnotation,
  onOpenInXRay,
  antialiasedPixels,
  ignoredPixels,
  durationMs,
  computing,
  onOpenNewWithActualUpload,
  siteCaptureAvailable,
  capturingLive,
  onCaptureLiveRun,
  activeJob,
  onCancelCaptureJob,
  focusMode = false,
  onToggleFocusMode,
}: CompareWorkspaceProps) {
  const [syncScroll, setSyncScroll] = useState(true);
  const [fullPageCompact, setFullPageCompact] = useState(true);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const isTallPage = run.captureMode === 'full-page' || run.height > run.width * 1.15;

  return (
    <TooltipProvider>
      <div className="sticky top-14 z-20 bg-card border-b border-border px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 shrink-0">
        <div
          role="group"
          aria-label="Comparison view mode"
          className="grid w-full grid-cols-4 sm:inline-flex sm:w-fit items-center rounded-md bg-muted p-0.5 text-muted-foreground min-w-0"
        >
          {MODE_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeMode(opt.id)}
                className={cn(
                  'inline-flex items-center justify-center gap-1.5 rounded-sm px-1.5 sm:px-2.5 py-1 text-[11px] sm:text-xs font-medium whitespace-nowrap transition-colors outline-none cursor-pointer focus-visible:ring-2 focus-visible:ring-ring/50',
                  active
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="sm:hidden truncate">{opt.shortLabel}</span>
                <span className="hidden sm:inline">{opt.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 w-full sm:w-auto">
          {mode === 'overlay' ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground whitespace-nowrap">
              <span>Opacity</span>
              <Slider
                min={0}
                max={1}
                step={0.05}
                value={[overlayOpacity]}
                onValueChange={([val]) => onChangeOverlayOpacity(val)}
                aria-label="Overlay opacity"
                className="w-20"
              />
              <span className="font-mono text-[11px] tabular-nums w-8 text-foreground">
                {Math.round(overlayOpacity * 100)}%
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-muted-foreground whitespace-nowrap">
              <span>Threshold</span>
              <Slider
                min={0}
                max={0.4}
                step={0.01}
                value={[diffOptions.threshold]}
                onValueChange={([val]) =>
                  onChangeDiffOptions((prev) => ({ ...prev, threshold: val }))
                }
                aria-label="Pixel difference threshold"
                className="w-24"
              />
              <span
                className="font-mono text-[11px] tabular-nums w-8 text-foreground"
                data-testid="threshold-value"
              >
                {diffOptions.threshold.toFixed(2)}
              </span>
            </div>
          )}

          <div className="flex items-center gap-1" role="group" aria-label="Diff highlight color">
            {(Object.keys(HIGHLIGHT_COLORS) as HighlightColorId[]).map((cid) => {
              const c = HIGHLIGHT_COLORS[cid];
              const selected = highlightId === cid;
              return (
                <Tooltip key={cid}>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-label={`Highlight color ${c.label}`}
                      aria-pressed={selected}
                      onClick={() => onChangeHighlightId(cid)}
                      className="inline-flex size-6 items-center justify-center rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'size-4 rounded-full transition-transform block',
                          selected
                            ? 'ring-2 ring-offset-2 ring-foreground scale-105'
                            : 'opacity-75 hover:opacity-100',
                        )}
                        style={{ backgroundColor: c.hex }}
                      />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>{c.label}</TooltipContent>
                </Tooltip>
              );
            })}
          </div>

          <Separator orientation="vertical" className="h-5 hidden sm:block" />

          <div className="flex flex-wrap items-center gap-1.5">
            <Toggle
              pressed={showBoxes}
              onPressedChange={onChangeShowBoxes}
              aria-label="Toggle defect boxes"
            >
              <BoxSelect className="size-3.5" aria-hidden="true" />
              Boxes
            </Toggle>

            {mode === 'side-by-side' && (
              <Toggle
                pressed={showDiffInSideBySide}
                onPressedChange={onChangeShowDiffInSideBySide}
                aria-label="Toggle diff pane"
              >
                <PanelBottom className="size-3.5" aria-hidden="true" />
                Diff Pane
              </Toggle>
            )}

            <Toggle
              pressed={diffOptions.ignoreAntialiasing}
              onPressedChange={(v) =>
                onChangeDiffOptions((prev) => ({ ...prev, ignoreAntialiasing: v }))
              }
              aria-label="AA Skip — ignore anti-aliasing"
            >
              <Sparkles className="size-3.5" aria-hidden="true" />
              AA Skip
            </Toggle>

            <Toggle
              variant="solid"
              pressed={drawMaskMode}
              onPressedChange={onChangeDrawMaskMode}
              disabled={run.isLiveFrame}
              aria-label="Mask Tool — draw ignore mask"
            >
              <SquareDashedMousePointer className="size-3.5" aria-hidden="true" />
              Mask Tool
            </Toggle>

            {isTallPage && mode === 'side-by-side' && (
              <Toggle
                pressed={syncScroll && fullPageCompact}
                onPressedChange={(v) => {
                  setSyncScroll(v);
                  setFullPageCompact(v);
                }}
                aria-label="Toggle synchronized full-page scroll"
              >
                <ArrowUpDown className="size-3.5" aria-hidden="true" />
                Sync Scroll
              </Toggle>
            )}

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Keyboard shortcuts"
                  onClick={() => setShortcutsOpen(true)}
                  className="size-7 text-muted-foreground hidden sm:inline-flex"
                >
                  <Keyboard className="size-3.5" aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Keyboard shortcuts (?)</TooltipContent>
            </Tooltip>
          </div>

          <div className="hidden xl:flex items-center gap-0.5 rounded-md border border-border bg-card px-0.5 h-7">
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Zoom out"
              onClick={() => onChangeZoom((z) => Math.max(15, z - 15))}
              className="size-6"
            >
              <Minus className="size-3" />
            </Button>
            <span className="font-mono text-[11px] tabular-nums w-9 text-center text-foreground">
              {zoom}%
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Zoom in"
              onClick={() => onChangeZoom((z) => Math.min(400, z + 15))}
              className="size-6"
            >
              <Plus className="size-3" />
            </Button>
          </div>
        </div>
      </div>

      <main className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        <ComparisonViewport
          run={run}
          diffDataUrl={diffDataUrl}
          mode={mode}
          zoom={zoom}
          onZoomChange={(nextZoom) => onChangeZoom(() => Math.round(nextZoom * 100))}
          overlayOpacity={overlayOpacity}
          showBoxes={showBoxes}
          showDiffInSideBySide={showDiffInSideBySide}
          selectedRegionId={selectedRegionId}
          onSelectRegion={onSelectRegion}
          drawMaskMode={drawMaskMode}
          onAddMask={onAddMask}
          maskCount={run.masks.length}
          computing={computing}
          onOpenNewWithActualUpload={onOpenNewWithActualUpload}
          siteCaptureAvailable={siteCaptureAvailable}
          capturingLive={capturingLive}
          onCaptureLiveRun={onCaptureLiveRun}
          activeJob={activeJob}
          onCancelCaptureJob={onCancelCaptureJob}
          syncScroll={syncScroll}
          fullPageCompact={fullPageCompact}
          focusMode={focusMode}
          onToggleFocusMode={onToggleFocusMode}
        />
        {!focusMode && (
          <InspectorRail
            run={run}
            selectedRegionId={selectedRegionId}
            onSelectRegion={onSelectRegion}
            onMaskRegion={onMaskRegion}
            onRemoveMask={onRemoveMask}
            onUpdateRegionAnnotation={onUpdateRegionAnnotation}
            onOpenInXRay={onOpenInXRay}
            antialiasedPixels={antialiasedPixels}
            ignoredPixels={ignoredPixels}
            durationMs={durationMs}
          />
        )}
      </main>

      <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Keyboard Shortcuts</DialogTitle>
            <DialogDescription>
              Speed up visual QA inspection inside the workspace.
            </DialogDescription>
          </DialogHeader>
          <div className="p-4 sm:p-6 pt-2 space-y-2.5 text-xs">
            {[
              { key: '1', desc: 'Side by Side view' },
              { key: '2', desc: 'Split Slider view' },
              { key: '3', desc: 'Overlay view' },
              { key: '4', desc: 'Diff Map view' },
              { key: 'B', desc: 'Toggle defect bounding boxes' },
              { key: 'M', desc: 'Toggle ignore mask drawing tool' },
              { key: 'R', desc: 'Re-capture active URL run' },
            ].map((item) => (
              <div key={item.key} className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">{item.desc}</span>
                <Badge variant="outline" className="font-mono text-[11px] px-2">
                  {item.key}
                </Badge>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  );
}

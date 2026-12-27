'use client';

import { useCallback, useRef, useState } from 'react';
import { MoveHorizontal } from 'lucide-react';
import baselineGridImg from '@/src/assets/images/specdiff_diff_baseline_1798361935647.jpg';
import xrayBlueprintImg from '@/src/assets/images/specdiff_diff_xray_1798361933126.jpg';
import { cn } from '@/src/lib/utils';

type ShowcaseMode = 'split' | 'diff' | 'xray';

export function HeroDiffShowcase() {
  const [mode, setMode] = useState<ShowcaseMode>('split');
  const [splitPct, setSplitPct] = useState(52);
  const [baselineFailed, setBaselineFailed] = useState(false);
  const [xrayFailed, setXrayFailed] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const updateFromClientX = useCallback((clientX: number) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = ((clientX - rect.left) / Math.max(1, rect.width)) * 100;
    setSplitPct(Math.min(88, Math.max(12, pct)));
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (mode !== 'split') return;
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || mode !== 'split') return;
    updateFromClientX(e.clientX);
  };

  const handlePointerUp = () => {
    draggingRef.current = false;
  };

  return (
    <div className="relative mx-auto w-full max-w-[1160px]">
      {/* Depth plane A: Left counter-drifting readout */}
      <div
        data-hero-layer="left"
        className="hidden xl:block pointer-events-none absolute -left-10 top-24 z-20 w-52 rounded-xl border border-border bg-card/95 p-3.5 shadow-lg backdrop-blur-sm will-change-transform"
      >
        <div className="text-[11px] font-medium text-muted-foreground">Selected Region</div>
        <div className="mt-1 font-mono text-xs font-semibold text-foreground tabular-nums">
          header · 1440 × 72 px
        </div>
        <div className="mt-2.5 flex items-center justify-between border-t border-border pt-2 font-mono text-[11px] text-muted-foreground tabular-nums">
          <span>Padding shift</span>
          <span className="font-medium text-primary">+4 px</span>
        </div>
      </div>

      {/* Depth plane B: Right counter-drifting readout */}
      <div
        data-hero-layer="right"
        className="hidden xl:block pointer-events-none absolute -right-8 bottom-28 z-20 w-52 rounded-xl border border-border bg-card/95 p-3.5 shadow-lg backdrop-blur-sm will-change-transform"
      >
        <div className="text-[11px] font-medium text-muted-foreground">Perceptual YIQ Diff</div>
        <div className="mt-1 font-mono text-lg font-semibold text-foreground tabular-nums">
          0.42%
        </div>
        <div className="mt-1 text-[11px] text-muted-foreground">
          Threshold 0.10 · AA ignored
        </div>
      </div>

      {/* Main interactive stage */}
      <div
        data-hero-layer="stage"
        className="relative overflow-hidden rounded-xl border border-border bg-card shadow-2xl shadow-slate-900/10 dark:shadow-black/50 will-change-transform"
      >
        {/* Minimal toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs text-muted-foreground min-w-0">
            <span className="font-medium text-foreground truncate">checkout-hero.fig</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-[11px] truncate">localhost:5173</span>
          </div>

          <div
            role="tablist"
            aria-label="Preview comparison mode"
            className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-muted/70 p-0.5 shrink-0"
          >
            {(
              [
                { id: 'split', label: 'Split View' },
                { id: 'diff', label: 'Diff Highlight' },
                { id: 'xray', label: 'X-Ray Box' },
              ] as { id: ShowcaseMode; label: string }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={mode === item.id}
                onClick={() => setMode(item.id)}
                className={cn(
                  'rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer',
                  mode === item.id
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Interactive canvas viewport */}
        <div
          ref={stageRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={cn(
            'relative aspect-[16/9] lg:aspect-[21/9] w-full overflow-hidden select-none bg-[#0b1120]',
            mode === 'split' && 'cursor-ew-resize touch-none',
          )}
        >
          {/* Layer 1: Baseline surface */}
          <div className="absolute inset-0 bg-gradient-to-br from-slate-100 via-slate-200 to-blue-100 dark:from-slate-900 dark:via-slate-800 dark:to-blue-950">
            {!baselineFailed && (
              <img
                src={baselineGridImg.src}
                alt="Architectural Swiss grid representing a baseline design frame"
                referrerPolicy="no-referrer"
                draggable={false}
                onError={() => setBaselineFailed(true)}
                className="h-full w-full object-cover"
              />
            )}
          </div>

          {/* Layer 2: X-Ray Blueprint overlay clipped by slider in Split mode */}
          <div
            className="absolute inset-0 transition-opacity duration-200"
            style={{
              clipPath:
                mode === 'split'
                  ? `inset(0 0 0 ${splitPct}%)`
                  : mode === 'xray'
                    ? 'inset(0 0 0 0)'
                    : 'inset(0 0 0 100%)',
              opacity: mode === 'diff' ? 0 : 1,
            }}
          >
            <div className="h-full w-full bg-[#0b1120]">
              {!xrayFailed && (
                <img
                  src={xrayBlueprintImg.src}
                  alt="Isometric translucent wireframe overlay representing DOM X-Ray inspection"
                  referrerPolicy="no-referrer"
                  draggable={false}
                  onError={() => setXrayFailed(true)}
                  className="h-full w-full object-cover"
                />
              )}
            </div>
          </div>

          {/* Layer 3: Diff Highlight mode overlay */}
          {mode === 'diff' && (
            <div className="absolute inset-0 pointer-events-none">
              <div className="absolute inset-0 bg-[#0b1120]/45" />
              <div className="absolute left-[18%] top-[22%] h-[28%] w-[26%] border-2 border-rose-500/90 bg-rose-500/20" />
              <div className="absolute left-[50%] top-[44%] h-[24%] w-[24%] border-2 border-rose-500/90 bg-rose-500/25" />
              <div className="absolute left-[18%] top-[22%] -translate-y-full pb-1.5 font-mono text-[11px] font-medium text-white drop-shadow">
                shift: +4px · 1,284 px
              </div>
              <div className="absolute left-[50%] top-[44%] -translate-y-full pb-1.5 font-mono text-[11px] font-medium text-white drop-shadow">
                contrast delta: 0.14
              </div>
            </div>
          )}

          {/* Subtle corner scrim labels */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/65 via-black/25 to-transparent px-4 py-3 text-[11px] font-medium text-white/95">
            <span>{mode === 'xray' ? 'Computed DOM Layers' : 'Baseline · Figma Frame'}</span>
            <span>{mode === 'diff' ? 'Perceptual Mismatch Overlay' : 'Live Build · X-Ray View'}</span>
          </div>

          {/* Split drag handle */}
          {mode === 'split' && (
            <div
              className="pointer-events-none absolute inset-y-0 z-10 w-px bg-white/90 shadow-[0_0_0_1px_rgba(15,23,42,0.35)]"
              style={{ left: `${splitPct}%` }}
            >
              <button
                type="button"
                aria-label="Drag comparison split divider"
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft') setSplitPct((p) => Math.max(12, p - 5));
                  if (e.key === 'ArrowRight') setSplitPct((p) => Math.min(88, p + 5));
                }}
                className="pointer-events-auto absolute left-1/2 top-1/2 flex size-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/80 bg-primary text-primary-foreground shadow-lg transition-transform duration-150 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white cursor-ew-resize"
              >
                <MoveHorizontal className="size-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

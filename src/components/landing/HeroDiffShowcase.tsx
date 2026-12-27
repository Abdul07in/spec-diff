'use client';

import { useCallback, useRef, useState } from 'react';
import Link from 'next/link';
import { MoveHorizontal } from 'lucide-react';
import { cn } from '@/src/lib/utils';

type ShowcaseMode = 'split' | 'diff' | 'xray';

function SampleStorefront({ variant }: { variant: 'baseline' | 'updated' }) {
  const updated = variant === 'updated';

  return (
    <div className="absolute inset-0 overflow-hidden bg-[#f8f7f4] text-slate-900">
      <div className="mx-auto h-full max-w-[980px] px-[6%] py-[3%] sm:px-[7%]">
        <div className="flex items-center justify-between border-b border-slate-200 pb-[2%]">
          <div className="flex items-center gap-2">
            <span className={cn('flex size-6 items-center justify-center rounded-md text-[10px] font-bold text-white', updated ? 'bg-indigo-600' : 'bg-slate-900')}>C</span>
            <span className="font-display text-xs font-semibold tracking-tight sm:text-sm">Canvas &amp; Co.</span>
          </div>
          <div className="hidden items-center gap-5 text-[9px] text-slate-500 sm:flex">
            <span>Shop</span><span>Our story</span><span>Journal</span>
          </div>
          <span className="rounded-full border border-slate-300 px-2.5 py-1 text-[8px] font-medium sm:text-[9px]">Bag (0)</span>
        </div>

        <div className="grid h-[82%] grid-cols-2 items-center gap-[5%] py-[3%]">
          <div className="relative z-[1]">
            <p className="text-[8px] font-semibold uppercase tracking-[0.18em] text-slate-500 sm:text-[10px]">Objects for slower living</p>
            <h3 className={cn('mt-[4%] max-w-[11ch] font-display font-semibold leading-[1.04] tracking-tight', updated ? 'text-[clamp(1.35rem,3.8vw,3.5rem)]' : 'text-[clamp(1.2rem,3.1vw,2.8rem)]')}>
              Made to feel like home.
            </h3>
            <p className="mt-[4%] max-w-[34ch] text-[9px] leading-relaxed text-slate-600 sm:text-xs">
              Thoughtful pieces, natural textures, and the small details that make a room yours.
            </p>
            <button type="button" tabIndex={-1} className={cn('mt-[5%] rounded-md px-3 py-2 text-[8px] font-medium text-white sm:text-[10px]', updated ? 'bg-indigo-600 px-4' : 'bg-slate-900')}>
              Explore the collection <span aria-hidden="true">↗</span>
            </button>
          </div>
          <div className={cn('relative aspect-[0.9] overflow-hidden rounded-xl', updated ? 'translate-y-[4%] bg-[#dbc8b1]' : 'bg-[#e6ddd0]')}>
            <div className="absolute inset-[10%] rounded-[45%_45%_12%_12%] bg-gradient-to-br from-[#b9aa98] via-[#d5c8b9] to-[#f0e8de]" />
            <div className="absolute bottom-[13%] left-[17%] right-[17%] h-[23%] rounded-[45%_45%_12%_12%] border-[5px] border-[#725f4e] bg-[#b8a38b] shadow-xl" />
            <div className="absolute bottom-[9%] left-[21%] h-[8%] w-[4%] bg-[#725f4e]" />
            <div className="absolute bottom-[9%] right-[21%] h-[8%] w-[4%] bg-[#725f4e]" />
            <div className="absolute right-[13%] top-[12%] size-[18%] rounded-full bg-[#e9dfd2]/80" />
            <div className="absolute bottom-[14%] left-[10%] h-[22%] w-[9%] rounded-t-full bg-[#6f7867]" />
          </div>
        </div>
        <div className="absolute bottom-[8%] left-[7%] flex items-center gap-2 text-[8px] text-slate-500 sm:text-[9px]">
          <span className="size-1.5 rounded-full bg-emerald-500" />
          {updated ? 'Updated build' : 'Design baseline'}
        </div>
      </div>
    </div>
  );
}

export function HeroDiffShowcase() {
  const [mode, setMode] = useState<ShowcaseMode>('split');
  const [splitPct, setSplitPct] = useState(52);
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
      {/* Main interactive stage */}
      <div
        data-hero-layer="stage"
        className="relative overflow-hidden rounded-xl border border-border bg-card shadow-2xl shadow-slate-900/10 dark:shadow-black/50 will-change-transform"
      >
        {/* Minimal toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs text-muted-foreground min-w-0">
            <span className="font-medium text-foreground truncate">Example design</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-[11px] truncate">Example live page</span>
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
          {/* A sample storefront makes the comparison understandable at a glance. */}
          <SampleStorefront variant="baseline" />

          {/* Updated storefront layer, clipped by the interactive divider. */}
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
            <SampleStorefront variant="updated" />
          </div>

          {/* Layer 3: Diff Highlight mode overlay */}
          {mode === 'diff' && (
            <div className="absolute inset-0 pointer-events-none">
              <div className="absolute left-[8%] top-[17%] h-[13%] w-[28%] rounded-md border-2 border-rose-500 bg-rose-500/15 shadow-[0_0_0_999px_rgba(15,23,42,0.22)]" />
              <div className="absolute left-[61%] top-[42%] h-[22%] w-[26%] rounded-lg border-2 border-rose-500 bg-rose-500/15" />
              <div className="absolute left-[8%] top-[10%] rounded bg-rose-600 px-2 py-1 font-mono text-[10px] font-medium text-white shadow">Text and spacing changed</div>
              <div className="absolute left-[61%] top-[35%] rounded bg-rose-600 px-2 py-1 font-mono text-[10px] font-medium text-white shadow">Card layout changed</div>
            </div>
          )}

          {mode === 'xray' && (
            <div className="pointer-events-none absolute inset-0">
              <div className="absolute left-[7%] top-[16%] h-[16%] w-[31%] border border-sky-400 bg-sky-400/10" />
              <div className="absolute left-[58%] top-[40%] h-[28%] w-[31%] border border-sky-400 bg-sky-400/10" />
              <span className="absolute left-[7%] top-[12%] rounded bg-slate-950/85 px-2 py-1 font-mono text-[10px] text-sky-200">header · flex</span>
              <span className="absolute left-[58%] top-[36%] rounded bg-slate-950/85 px-2 py-1 font-mono text-[10px] text-sky-200">product-card · grid</span>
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
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 px-1">
        <p className="text-xs text-muted-foreground">Interactive concept preview · sample visuals and values</p>
        <Link href="/studio?tab=compare" className="text-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
          Open comparison workspace <span aria-hidden="true">→</span>
        </Link>
      </div>
    </div>
  );
}

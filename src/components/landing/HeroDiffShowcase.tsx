'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import { cn } from '@/src/lib/utils';
import {
  ComparisonModeSwitcher,
  ComparisonStatusShell,
  DiffScanlineOverlay,
  SplitDividerHandle,
  useSplitDrag,
} from '@/src/components/shared/ComparisonPrimitives';

type ShowcaseMode = 'split' | 'diff' | 'xray';
type InspectTarget = 'price' | 'spacing' | 'button';

const MODE_OPTIONS: { id: ShowcaseMode; label: string }[] = [
  { id: 'split', label: 'Split View' },
  { id: 'diff', label: 'Diff Highlight' },
  { id: 'xray', label: 'X-Ray Box' },
];

const INSPECT_DETAILS: Record<
  InspectTarget,
  { selector: string; prop: string; baseline: string; updated: string; note: string }
> = {
  price: {
    selector: '.plan-price',
    prop: 'transform / color',
    baseline: '0px · #0f172a',
    updated: '+6px X · #475569',
    note: 'Price shifted +6px',
  },
  spacing: {
    selector: '.seats-row',
    prop: 'padding-top',
    baseline: '10px',
    updated: '18px',
    note: 'Row gap +8px',
  },
  button: {
    selector: '.cta-upgrade',
    prop: 'border-radius / bg',
    baseline: '8px · #4f46e5',
    updated: '9999px · #0284c7',
    note: 'Radius & color drift',
  },
};

interface CheckoutPreviewProps {
  variant: 'baseline' | 'updated';
  overlayMode?: 'diff' | 'xray' | null;
  activeInspect?: InspectTarget;
  onSelectInspect?: (target: InspectTarget) => void;
}

function CheckoutPreview({
  variant,
  overlayMode = null,
  activeInspect = 'button',
  onSelectInspect,
}: CheckoutPreviewProps) {
  const updated = variant === 'updated';
  const showDiff = overlayMode === 'diff';
  const showXray = overlayMode === 'xray';

  const getRegionRing = (target: InspectTarget) => {
    if (showDiff) {
      return 'ring-2 ring-rose-500 bg-rose-500/[0.08]';
    }
    if (showXray) {
      return cn(
        'ring-1 bg-sky-500/[0.06] transition-colors duration-150',
        activeInspect === target
          ? 'ring-2 ring-sky-500 bg-sky-500/[0.12]'
          : 'ring-sky-400/75 hover:ring-sky-500 hover:bg-sky-500/[0.1]',
      );
    }
    return '';
  };

  return (
    <div className="mx-auto w-full max-w-[780px] overflow-hidden rounded-xl border border-slate-200/90 bg-white text-slate-900 shadow-lg shadow-slate-900/8 dark:border-slate-700/80">
      {/* Subtle window title line */}
      <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-2 text-[11px] text-slate-500 sm:px-5">
        <span className="font-medium text-slate-700">Billing &amp; Plan</span>
        <span className="font-mono text-[10px]">
          {updated ? 'v2.4 live' : 'design frame'}
        </span>
      </div>

      <div className="grid sm:grid-cols-12">
        {/* Plan details column */}
        <div className="p-4 sm:col-span-7 sm:p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                Current plan
              </p>
              <p className="mt-0.5 font-display text-base font-semibold text-slate-900 sm:text-lg">
                Pro Team
              </p>
            </div>

            {/* Region 1: Price alignment & contrast */}
            <div
              data-inspect-region="price"
              onClick={showXray ? () => onSelectInspect?.('price') : undefined}
              className={cn(
                'relative rounded-md px-2 py-1 text-right',
                showXray && 'cursor-pointer',
                getRegionRing('price'),
              )}
            >
              <div
                className={cn(
                  'tabular-nums leading-none',
                  updated
                    ? 'translate-x-1.5 text-slate-500'
                    : 'text-slate-900',
                )}
              >
                <span className="font-display text-xl font-bold sm:text-2xl">$49</span>
                <span className="ml-0.5 text-[11px] font-medium text-slate-500">/mo</span>
              </div>
              {showDiff && (
                <span
                  style={{ animationDelay: '80ms' }}
                  className="animate-hero-overlay-in pointer-events-none absolute -top-5 right-0 whitespace-nowrap rounded bg-rose-600 px-1.5 py-0.5 font-mono text-[9px] font-medium text-white shadow-sm"
                >
                  {INSPECT_DETAILS.price.note}
                </span>
              )}
              {showXray && activeInspect === 'price' && (
                <span className="animate-hero-overlay-in pointer-events-none absolute -top-5 right-0 whitespace-nowrap rounded bg-primary px-1.5 py-0.5 font-mono text-[9px] font-medium text-primary-foreground shadow-sm">
                  .plan-price
                </span>
              )}
            </div>
          </div>

          <ul className="mt-3.5 space-y-1.5 text-xs text-slate-600">
            <li className="flex items-center justify-between gap-2">
              <span>Visual comparisons</span>
              <span className="font-medium text-slate-800">Unlimited</span>
            </li>
            <li className="flex items-center justify-between gap-2">
              <span>Browser X-Ray &amp; sync scroll</span>
              <span className="font-medium text-slate-800">Included</span>
            </li>
          </ul>

          {/* Region 2: Row spacing regression */}
          <div
            data-inspect-region="spacing"
            onClick={showXray ? () => onSelectInspect?.('spacing') : undefined}
            className={cn(
              'relative mt-4 flex items-center justify-between rounded-md border-t border-slate-100 px-1.5 pb-1.5 text-xs',
              updated ? 'pt-4' : 'pt-2.5',
              showXray && 'cursor-pointer',
              getRegionRing('spacing'),
            )}
          >
            <span className="text-slate-600">Additional seats (2 &times; $12)</span>
            <span className="font-mono text-[11px] font-medium text-slate-800 tabular-nums">
              $24.00
            </span>
            {showDiff && (
              <span
                style={{ animationDelay: '160ms' }}
                className="animate-hero-overlay-in pointer-events-none absolute -top-2.5 right-1.5 whitespace-nowrap rounded bg-rose-600 px-1.5 py-0.5 font-mono text-[9px] font-medium text-white shadow-sm"
              >
                {INSPECT_DETAILS.spacing.note}
              </span>
            )}
            {showXray && activeInspect === 'spacing' && (
              <span className="animate-hero-overlay-in pointer-events-none absolute -top-2.5 right-1.5 whitespace-nowrap rounded bg-primary px-1.5 py-0.5 font-mono text-[9px] font-medium text-primary-foreground shadow-sm">
                .seats-row
              </span>
            )}
          </div>

          <div className="mt-2.5 flex items-center justify-between border-t border-slate-200/80 pt-2.5">
            <span className="text-xs font-semibold text-slate-900">Total due today</span>
            <span className="font-display text-base font-bold text-slate-900 tabular-nums">
              $73.00
            </span>
          </div>
        </div>

        {/* Summary & CTA column */}
        <div className="flex flex-col justify-between border-t border-slate-100 bg-slate-50/80 p-4 sm:col-span-5 sm:border-l sm:border-t-0 sm:p-5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
              Payment
            </p>
            <div className="mt-2 flex items-center justify-between rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-xs">
              <span className="font-medium text-slate-800">Visa &middot; 4242</span>
              <span className="font-mono text-[10px] text-slate-500">08/28</span>
            </div>
            <p className="mt-2.5 text-[11px] leading-relaxed text-slate-500">
              Billed monthly. Cancel or adjust seats at any time.
            </p>
          </div>

          {/* Region 3: Button radius, color, and vertical shift */}
          <div
            data-inspect-region="button"
            onClick={showXray ? () => onSelectInspect?.('button') : undefined}
            className={cn(
              'relative mt-4 rounded-lg p-1',
              showXray && 'cursor-pointer',
              getRegionRing('button'),
            )}
          >
            <div
              className={cn(
                'flex h-9 w-full items-center justify-center text-xs font-medium text-white shadow-sm',
                updated
                  ? 'translate-y-1 rounded-full bg-sky-600'
                  : 'rounded-lg bg-indigo-600',
              )}
            >
              Upgrade workspace
            </div>
            {showDiff && (
              <span
                style={{ animationDelay: '240ms' }}
                className="animate-hero-overlay-in pointer-events-none absolute -top-5 left-1 whitespace-nowrap rounded bg-rose-600 px-1.5 py-0.5 font-mono text-[9px] font-medium text-white shadow-sm"
              >
                {INSPECT_DETAILS.button.note}
              </span>
            )}
            {showXray && activeInspect === 'button' && (
              <span className="animate-hero-overlay-in pointer-events-none absolute -top-5 left-1 whitespace-nowrap rounded bg-primary px-1.5 py-0.5 font-mono text-[9px] font-medium text-primary-foreground shadow-sm">
                .cta-upgrade
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function HeroDiffShowcase() {
  const [mode, setMode] = useState<ShowcaseMode>('split');
  // Rest cleanly on the seam between the Plan and Payment columns (56% of the stage)
  const [splitPct, setSplitPct] = useState(56);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [activeInspect, setActiveInspect] = useState<InspectTarget>('button');
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  useSplitDrag({
    dragging,
    containerRef: stageRef,
    min: 12,
    max: 88,
    onChange: setSplitPct,
    onStop: () => setDragging(false),
  });

  // Subtle initial sweep on mount to hint interactivity; stops on any interaction
  useEffect(() => {
    if (hasInteracted || mode !== 'split') return;
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let rafId = 0;
    const start = performance.now();
    const duration = 2200;
    // Ease gently around the column seam (56% -> 67% -> 46% -> 56%)
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      if (t < 1) {
        const wave = Math.sin(t * Math.PI * 2);
        const damp = 1 - t;
        setSplitPct(56 + wave * 11 * damp);
        rafId = window.requestAnimationFrame(tick);
      } else {
        setSplitPct(56);
      }
    };

    const timer = window.setTimeout(() => {
      rafId = window.requestAnimationFrame(tick);
    }, 350);

    return () => {
      window.clearTimeout(timer);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [hasInteracted, mode]);

  const updateFromClientX = useCallback((clientX: number) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = ((clientX - rect.left) / Math.max(1, rect.width)) * 100;
    setSplitPct(Math.min(88, Math.max(12, pct)));
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (mode !== 'split') return;
    setHasInteracted(true);
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || mode !== 'split') return;
    updateFromClientX(e.clientX);
  };

  const handlePointerUp = () => {
    setDragging(false);
  };

  const handleModeChange = (next: ShowcaseMode) => {
    setHasInteracted(true);
    setMode(next);
  };

  const inspectDetail = INSPECT_DETAILS[activeInspect];

  return (
    <div className="animate-hero-stage-in relative mx-auto w-full max-w-[1040px]" style={{ animationDelay: '180ms' }}>
      {/* Main interactive stage */}
      <div
        data-hero-layer="stage"
        className="relative overflow-hidden rounded-xl border border-border bg-card shadow-xl shadow-slate-900/8 dark:shadow-black/45 will-change-transform"
      >
        {/* Minimal toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
            <span className="truncate font-mono text-[11px] font-medium text-foreground">
              checkout.fig
            </span>
            <span aria-hidden="true" className="text-muted-foreground/70">
              &rarr;
            </span>
            <span className="truncate font-mono text-[11px]">
              localhost:3000/checkout
            </span>
          </div>

          {/* Segmented mode switcher with shared sliding indicator */}
          <ComparisonModeSwitcher
            options={MODE_OPTIONS}
            value={mode}
            onChange={handleModeChange}
            ariaLabel="Preview comparison mode"
            role="tablist"
            size="sm"
            className="shrink-0 bg-muted/70 border-border"
            indicatorClassName="bg-background"
          />
        </div>

        {/* Interactive canvas viewport */}
        <div
          ref={stageRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={cn(
            'checkerboard-bg relative w-full select-none overflow-hidden px-4 pb-6 pt-6 sm:px-8 sm:pb-7 sm:pt-7 lg:px-10 lg:pt-8',
            mode === 'split' && 'cursor-ew-resize touch-none',
          )}
        >
          {/* Baseline preview establishes clean natural height on every viewport */}
          <div className="relative">
            <CheckoutPreview
              variant="baseline"
              overlayMode={mode === 'diff' ? 'diff' : null}
            />

            {/* Updated live build layer clipped to split divider */}
            <div
              aria-hidden={mode !== 'xray'}
              className={cn(
                'pointer-events-none absolute inset-0 transition-opacity duration-250',
                mode === 'xray' && 'pointer-events-auto',
              )}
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
              <CheckoutPreview
                variant="updated"
                overlayMode={mode === 'xray' ? 'xray' : null}
                activeInspect={activeInspect}
                onSelectInspect={setActiveInspect}
              />
            </div>
          </div>

          {/* Subtle laser scanline sweep on entering Diff Highlight mode */}
          {mode === 'diff' && <DiffScanlineOverlay sweepKey="diff-scan" heightClassName="h-14" />}

          {/* Split drag handle */}
          {mode === 'split' && (
            <SplitDividerHandle
              positionPct={splitPct}
              min={12}
              max={88}
              step={5}
              ariaLabel="Drag comparison split divider"
              interacted={hasInteracted}
              onInteract={() => setHasInteracted(true)}
              onChange={setSplitPct}
              onPointerDown={() => {
                setDragging(true);
              }}
              className="z-10"
            />
          )}
        </div>

        {/* Fixed-height bottom status/inspector strip matching active light/dark theme */}
        <ComparisonStatusShell active={mode === 'xray'} className="px-4">
          {mode === 'xray' ? (
            <>
              <div key={`xray-sel-${activeInspect}`} className="animate-hero-overlay-in flex items-center gap-2 font-mono">
                <span className="font-semibold text-primary">{inspectDetail.selector}</span>
                <span className="text-muted-foreground/60">&middot;</span>
                <span className="text-foreground/85">{inspectDetail.prop}</span>
              </div>
              <div key={`xray-val-${activeInspect}`} className="animate-hero-overlay-in flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[10px]">
                <span className="text-muted-foreground">
                  base <span className="font-medium text-emerald-700 dark:text-emerald-300">{inspectDetail.baseline}</span>
                </span>
                <span aria-hidden="true" className="text-muted-foreground/60">&rarr;</span>
                <span className="text-muted-foreground">
                  live <span className="font-medium text-rose-700 dark:text-rose-300">{inspectDetail.updated}</span>
                </span>
              </div>
              <ToggleGroup
                type="single"
                value={activeInspect}
                onValueChange={(val) => {
                  if (val) setActiveInspect(val as InspectTarget);
                }}
                aria-label="Inspect target"
                className="flex items-center gap-1"
              >
                {(['price', 'spacing', 'button'] as InspectTarget[]).map((target) => (
                  <ToggleGroupItem
                    key={target}
                    value={target}
                    variant="default"
                    size="sm"
                    className="h-auto rounded-md px-2 py-0.5 font-mono text-[10px] capitalize data-[state=on]:bg-background data-[state=on]:text-primary data-[state=on]:shadow-xs data-[state=on]:ring-1 data-[state=on]:ring-primary/40"
                  >
                    {target}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </>
          ) : (
            <>
              <span className="font-medium text-foreground">
                Baseline · Design frame
              </span>
              <span className="hidden text-center sm:inline">
                {mode === 'split'
                  ? 'Drag the divider to compare baseline and live build'
                  : '3 visual shifts highlighted across price, spacing, and CTA'}
              </span>
              <span className="font-medium text-foreground">
                {mode === 'diff' ? '3 diffs detected' : 'Live · Updated build'}
              </span>
            </>
          )}
        </ComparisonStatusShell>
      </div>

      {/* Caption row below frame */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 px-1">
        <p className="text-xs text-muted-foreground">
          Interactive concept preview · sample UI and diff values
        </p>
        <Link
          href="/studio?tab=compare"
          className="rounded-sm text-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Open comparison workspace <span aria-hidden="true">&rarr;</span>
        </Link>
      </div>
    </div>
  );
}

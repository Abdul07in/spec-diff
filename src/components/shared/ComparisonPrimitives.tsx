'use client';

import type { ComponentType, KeyboardEvent, PointerEvent, RefObject } from 'react';
import { useEffect } from 'react';
import { MoveHorizontal } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger } from '@/src/components/ui/tabs';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import { cn } from '@/src/lib/utils';

export interface ComparisonModeOption<T extends string = string> {
  id: T;
  label: string;
  shortLabel?: string;
  icon?: ComponentType<{ className?: string }>;
}

interface ComparisonModeSwitcherProps<T extends string> {
  options: readonly ComparisonModeOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  role?: 'tablist' | 'group';
  size?: 'sm' | 'md';
  className?: string;
  indicatorClassName?: string;
}

/**
 * Shared sliding-indicator segmented switcher used across the landing demo,
 * Studio Compare toolbar, and X-Ray Compare toolbar.
 */
export function ComparisonModeSwitcher<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  role = 'group',
  size = 'md',
  className,
  indicatorClassName,
}: ComparisonModeSwitcherProps<T>) {
  const activeIdx = Math.max(
    0,
    options.findIndex((opt) => opt.id === value),
  );
  const count = Math.max(1, options.length);

  const indicator = (
    <span
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute bottom-0.5 left-0.5 top-0.5 rounded-md bg-card shadow-xs transition-transform duration-200 ease-out',
        indicatorClassName,
      )}
      style={{
        width: `calc((100% - 4px) / ${count})`,
        transform: `translateX(${activeIdx * 100}%)`,
      }}
    />
  );

  const wrapperClass = cn(
    'relative grid items-center rounded-lg border border-border/80 bg-muted/80 p-0.5 text-muted-foreground h-auto gap-0',
    className,
  );

  const renderLabel = (opt: ComparisonModeOption<T>) => {
    const Icon = opt.icon;
    return (
      <>
        {Icon && <Icon className="size-3.5 shrink-0" aria-hidden="true" />}
        {opt.shortLabel ? (
          <>
            <span className="truncate sm:hidden">{opt.shortLabel}</span>
            <span className="hidden sm:inline">{opt.label}</span>
          </>
        ) : (
          <span>{opt.label}</span>
        )}
      </>
    );
  };

  if (role === 'tablist') {
    return (
      <Tabs value={value} onValueChange={(v) => onChange(v as T)} className="gap-0">
        <TabsList
          aria-label={ariaLabel}
          className={wrapperClass}
          style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
        >
          {indicator}
          {options.map((opt) => (
            <TabsTrigger
              key={opt.id}
              value={opt.id}
              className={cn(
                'relative z-10 rounded-md font-medium whitespace-nowrap transition-colors duration-150 bg-transparent data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-foreground',
                size === 'sm' ? 'px-2 py-1 text-[11px] sm:px-3' : 'h-7 px-1.5 text-[11px] sm:px-2.5 sm:text-xs',
              )}
            >
              {renderLabel(opt)}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
    );
  }

  return (
    <ToggleGroup
      type="single"
      value={value}
      onValueChange={(v) => {
        if (v) onChange(v as T);
      }}
      aria-label={ariaLabel}
      className={wrapperClass}
      style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
    >
      {indicator}
      {options.map((opt) => (
        <ToggleGroupItem
          key={opt.id}
          value={opt.id}
          variant="default"
          size="sm"
          className={cn(
            'relative z-10 rounded-md font-medium whitespace-nowrap transition-colors duration-150 bg-transparent hover:bg-transparent data-[state=on]:bg-transparent data-[state=on]:text-foreground',
            size === 'sm' ? 'px-2 py-1 text-[11px] sm:px-3' : 'h-7 px-1.5 text-[11px] sm:px-2.5 sm:text-xs',
          )}
        >
          {renderLabel(opt)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

interface UseSplitDragOptions {
  dragging: boolean;
  containerRef: RefObject<HTMLElement | null>;
  min?: number;
  max?: number;
  onChange: (pct: number) => void;
  onStop: () => void;
}

/**
 * Tracks window-level pointer moves during a split-divider drag so the handle
 * stays responsive even if the cursor leaves the comparison stage.
 */
export function useSplitDrag({
  dragging,
  containerRef,
  min = 0,
  max = 100,
  onChange,
  onStop,
}: UseSplitDragOptions) {
  useEffect(() => {
    if (!dragging) return;
    const handleMove = (e: globalThis.PointerEvent) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const raw = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 100;
      onChange(Math.max(min, Math.min(max, raw)));
    };
    const handleUp = () => onStop();
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [dragging, containerRef, min, max, onChange, onStop]);
}

interface SplitStageHeaderProps {
  leftLabel: string;
  rightLabel: string;
  positionPct: number;
  maxWidth?: number;
  className?: string;
}

/**
 * Minimal header above a split-slider stage showing baseline/target labels and
 * the current divider percentage without a redundant range bar.
 */
export function SplitStageHeader({
  leftLabel,
  rightLabel,
  positionPct,
  maxWidth,
  className,
}: SplitStageHeaderProps) {
  return (
    <div
      className={cn(
        'mb-2.5 flex w-full flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground',
        className,
      )}
      style={maxWidth ? { maxWidth: `${maxWidth}px` } : undefined}
    >
      <span className="min-w-0 max-w-[40%] truncate">Left: {leftLabel}</span>
      <span className="shrink-0 rounded-md border border-border bg-card px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-foreground shadow-2xs">
        Split {Math.round(positionPct)}%
      </span>
      <span className="min-w-0 max-w-[40%] truncate text-right">Right: {rightLabel}</span>
    </div>
  );
}

interface SplitDividerHandleProps {
  positionPct: number;
  min?: number;
  max?: number;
  step?: number;
  ariaLabel: string;
  interacted: boolean;
  onInteract: () => void;
  onChange: (pct: number) => void;
  onPointerDown?: (e: PointerEvent<HTMLButtonElement>) => void;
  className?: string;
}

/**
 * Canonical draggable vertical split divider and pulsing handle shared across
 * the landing hero preview, Studio Compare viewport, and X-Ray Compare mode.
 */
export function SplitDividerHandle({
  positionPct,
  min = 0,
  max = 100,
  step = 4,
  ariaLabel,
  interacted,
  onInteract,
  onChange,
  onPointerDown,
  className,
}: SplitDividerHandleProps) {
  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onInteract();
      onChange(Math.max(min, positionPct - step));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      onInteract();
      onChange(Math.min(max, positionPct + step));
    }
  };

  return (
    <div
      className={cn(
        'pointer-events-none absolute inset-y-0 z-20 w-px bg-primary/85 shadow-[0_0_0_1px_rgba(255,255,255,0.65)] dark:shadow-[0_0_0_1px_rgba(15,23,42,0.75)]',
        className,
      )}
      style={{ left: `${positionPct}%` }}
    >
      <button
        type="button"
        role="slider"
        aria-label={ariaLabel}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={Math.round(positionPct)}
        onMouseEnter={onInteract}
        onFocus={onInteract}
        onKeyDown={handleKeyDown}
        onPointerDown={(e) => {
          e.stopPropagation();
          onInteract();
          onPointerDown?.(e);
        }}
        className="pointer-events-auto relative left-1/2 top-1/2 flex size-9 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize items-center justify-center rounded-full border-2 border-white/95 bg-primary text-primary-foreground shadow-md transition-transform duration-150 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {!interacted && (
          <span
            aria-hidden="true"
            className="animate-hero-handle-pulse pointer-events-none absolute inset-0 rounded-full border-2 border-primary/70"
          />
        )}
        <MoveHorizontal className="relative z-10 size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

interface DiffScanlineOverlayProps {
  sweepKey: string;
  heightClassName?: string;
}

/**
 * Subtle laser scanline sweep shown when entering Diff Map / Diff Highlight mode.
 */
export function DiffScanlineOverlay({
  sweepKey,
  heightClassName = 'h-16',
}: DiffScanlineOverlayProps) {
  return (
    <div
      key={sweepKey}
      aria-hidden="true"
      className={cn(
        'animate-hero-scanline pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-transparent via-rose-500/20 to-rose-500/40',
        heightClassName,
      )}
    >
      <div className="h-full w-full border-b border-rose-500/80" />
    </div>
  );
}

interface ComparisonStatusShellProps {
  active?: boolean;
  testId?: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * Theme-matched docked bottom status and inspector bar used under every
 * comparison stage so light and dark modes share identical chrome.
 */
export function ComparisonStatusShell({
  active = false,
  testId,
  className,
  children,
}: ComparisonStatusShellProps) {
  return (
    <div
      data-testid={testId}
      className={cn(
        'flex min-h-[42px] shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t px-3 sm:px-5 py-2 text-[11px] transition-colors duration-200',
        active
          ? 'border-primary/25 bg-accent/60 text-foreground dark:bg-accent/40'
          : 'border-border bg-card/95 text-muted-foreground',
        className,
      )}
    >
      {children}
    </div>
  );
}

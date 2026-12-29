'use client';

import { Card } from '@/src/components/ui/card';
import { cn } from '@/src/lib/utils';
import { useUnit } from '../UnitProvider';
import type { XRayBoxBand, XRayNode } from '@/src/types/xray';

interface XRayBoxModelProps {
  node: XRayNode;
  hoveredBand: XRayBoxBand;
  onHoverBand: (band: XRayBoxBand) => void;
}

export function XRayBoxModel({ node, hoveredBand, onHoverBand }: XRayBoxModelProps) {
  const { fmt, fmtPair, unit } = useUnit();
  const { margin, border, padding, content } = node.boxModel;
  const fmtEdge = (n: number): string => {
    if (!Number.isFinite(n) || n === 0) return '–';
    return fmt(n, { includeUnit: false, roundPx: false, maxDecimals: 2 });
  };
  const fmtTrbl = (t: number, r: number, b: number, l: number): string =>
    `${fmtEdge(t)} / ${fmtEdge(r)} / ${fmtEdge(b)} / ${fmtEdge(l)}`;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
        <span>Hover any layer to highlight ({unit})</span>
        <span className="font-mono text-foreground">{node.layout.boxSizing}</span>
      </div>

      {/* Margin */}
      <div
        onMouseEnter={() => onHoverBand('margin')}
        onMouseLeave={() => onHoverBand(null)}
        className={cn(
          'relative rounded-md border border-dashed px-7 py-6 transition-colors select-none font-mono text-[11px]',
          hoveredBand === 'margin'
            ? 'border-orange-500 bg-orange-100 text-orange-950 dark:border-orange-400 dark:bg-orange-500/25 dark:text-orange-100'
            : 'border-orange-300 bg-orange-50/70 text-orange-800 dark:border-orange-500/50 dark:bg-orange-950/35 dark:text-orange-300',
        )}
      >
        <span className="absolute left-2 top-1 text-[9px] uppercase tracking-wider text-orange-700/90 dark:text-orange-300/90">
          margin
        </span>
        <span className="absolute left-1/2 top-1 -translate-x-1/2">{fmtEdge(margin.top)}</span>
        <span className="absolute right-2 top-1/2 -translate-y-1/2">{fmtEdge(margin.right)}</span>
        <span className="absolute left-1/2 bottom-1 -translate-x-1/2">{fmtEdge(margin.bottom)}</span>
        <span className="absolute left-2 top-1/2 -translate-y-1/2">{fmtEdge(margin.left)}</span>

        {/* Border */}
        <div
          onMouseEnter={(e) => {
            e.stopPropagation();
            onHoverBand('border');
          }}
          onMouseLeave={() => onHoverBand('margin')}
          className={cn(
            'relative rounded-sm border px-7 py-6 transition-colors',
            hoveredBand === 'border'
              ? 'border-amber-500 bg-amber-100 text-amber-950 dark:border-amber-400 dark:bg-amber-500/25 dark:text-amber-100'
              : 'border-amber-300 bg-amber-50/80 text-amber-800 dark:border-amber-500/50 dark:bg-amber-950/35 dark:text-amber-300',
          )}
        >
          <span className="absolute left-2 top-1 text-[9px] uppercase tracking-wider text-amber-700/90 dark:text-amber-300/90">
            border
          </span>
          <span className="absolute left-1/2 top-1 -translate-x-1/2">{fmtEdge(border.top)}</span>
          <span className="absolute right-2 top-1/2 -translate-y-1/2">{fmtEdge(border.right)}</span>
          <span className="absolute left-1/2 bottom-1 -translate-x-1/2">{fmtEdge(border.bottom)}</span>
          <span className="absolute left-2 top-1/2 -translate-y-1/2">{fmtEdge(border.left)}</span>

          {/* Padding */}
          <div
            onMouseEnter={(e) => {
              e.stopPropagation();
              onHoverBand('padding');
            }}
            onMouseLeave={() => onHoverBand('border')}
            className={cn(
              'relative rounded-sm border border-dashed px-7 py-6 transition-colors',
              hoveredBand === 'padding'
                ? 'border-emerald-500 bg-emerald-100 text-emerald-950 dark:border-emerald-400 dark:bg-emerald-500/25 dark:text-emerald-100'
                : 'border-emerald-300 bg-emerald-50/80 text-emerald-800 dark:border-emerald-500/50 dark:bg-emerald-950/35 dark:text-emerald-300',
            )}
          >
            <span className="absolute left-2 top-1 text-[9px] uppercase tracking-wider text-emerald-700/90 dark:text-emerald-300/90">
              padding
            </span>
            <span className="absolute left-1/2 top-1 -translate-x-1/2">{fmtEdge(padding.top)}</span>
            <span className="absolute right-2 top-1/2 -translate-y-1/2">{fmtEdge(padding.right)}</span>
            <span className="absolute left-1/2 bottom-1 -translate-x-1/2">{fmtEdge(padding.bottom)}</span>
            <span className="absolute left-2 top-1/2 -translate-y-1/2">{fmtEdge(padding.left)}</span>

            {/* Content */}
            <div
              onMouseEnter={(e) => {
                e.stopPropagation();
                onHoverBand('content');
              }}
              onMouseLeave={() => onHoverBand('padding')}
              className={cn(
                'flex items-center justify-center rounded-xs border py-3 px-2 text-center font-semibold transition-colors',
                hoveredBand === 'content'
                  ? 'border-primary bg-primary/15 text-primary'
                  : 'border-primary/40 bg-accent text-accent-foreground',
              )}
            >
              {fmtPair(content.width, content.height, ' × ')}
            </div>
          </div>
        </div>
      </div>

      {/* Exact metric breakdown */}
      <div className="grid grid-cols-2 gap-2 font-mono text-xs">
        <Card className="p-2.5 gap-0.5 shadow-none bg-muted/40">
          <div className="font-sans text-[11px] text-muted-foreground">Rendered box</div>
          <div className="text-foreground font-medium tabular-nums">
            {fmtPair(node.rect.width, node.rect.height, ' × ')}
          </div>
        </Card>
        <Card className="p-2.5 gap-0.5 shadow-none bg-muted/40">
          <div className="font-sans text-[11px] text-muted-foreground">Offset (X, Y)</div>
          <div className="text-foreground font-medium tabular-nums">
            {fmt(node.rect.x, { includeUnit: false })}, {fmt(node.rect.y)}
          </div>
        </Card>
        <Card className="p-2.5 gap-0.5 shadow-none bg-muted/40">
          <div className="font-sans text-[11px] text-orange-700 dark:text-orange-400">Margin TRBL</div>
          <div className="text-foreground tabular-nums">
            {fmtTrbl(margin.top, margin.right, margin.bottom, margin.left)}
          </div>
        </Card>
        <Card className="p-2.5 gap-0.5 shadow-none bg-muted/40">
          <div className="font-sans text-[11px] text-emerald-700 dark:text-emerald-400">Padding TRBL</div>
          <div className="text-foreground tabular-nums">
            {fmtTrbl(padding.top, padding.right, padding.bottom, padding.left)}
          </div>
        </Card>
      </div>
    </div>
  );
}

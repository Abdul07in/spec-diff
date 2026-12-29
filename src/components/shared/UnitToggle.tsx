'use client';

import { cn } from '@/src/lib/utils';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import { useUnit } from '../UnitProvider';
import type { LengthUnit } from '@/src/utils/units';

interface UnitToggleProps {
  className?: string;
  size?: 'xs' | 'sm';
  testId?: string;
}

const UNITS: LengthUnit[] = ['px', 'rem'];

/**
 * Compact segmented switcher for toggling measurement units between px and rem,
 * built on shadcn ToggleGroup.
 */
export function UnitToggle({ className, size = 'sm', testId = 'unit-toggle' }: UnitToggleProps) {
  const { unit, setUnit, remBase } = useUnit();

  return (
    <ToggleGroup
      type="single"
      value={unit}
      onValueChange={(val) => {
        if (val === 'px' || val === 'rem') setUnit(val);
      }}
      aria-label="Measurement unit"
      data-testid={testId}
      className={cn(
        'inline-flex items-center rounded-md border border-border bg-muted/60 p-0.5 shrink-0 gap-0',
        size === 'xs' ? 'h-6' : 'h-7',
        className,
      )}
    >
      {UNITS.map((opt) => (
        <ToggleGroupItem
          key={opt}
          value={opt}
          variant="default"
          size="sm"
          aria-label={opt === 'px' ? 'Use pixel units (px)' : `Use rem units (1rem = ${remBase}px)`}
          title={opt === 'px' ? 'Display values in pixels (px)' : `Display values in rem (1rem = ${remBase}px)`}
          data-testid={`${testId}-${opt}`}
          className={cn(
            'rounded-[4px] font-mono font-medium whitespace-nowrap data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-xs',
            size === 'xs' ? 'h-5 px-1.5 text-[10px]' : 'h-6 px-2 text-[11px]',
          )}
        >
          {opt}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

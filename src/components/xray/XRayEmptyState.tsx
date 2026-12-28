import { memo } from 'react';
import { ScanSearch } from 'lucide-react';
import { cn } from '@/src/lib/utils';

interface XRayEmptyStateProps {
  title: string;
  description: string;
  className?: string;
}

export const XRayEmptyState = memo(function XRayEmptyState({
  title,
  description,
  className,
}: XRayEmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center p-8 rounded-lg border border-dashed border-border bg-muted/20',
        className,
      )}
    >
      <div className="size-10 rounded-full bg-muted border border-border flex items-center justify-center mb-3">
        <ScanSearch className="size-4 text-muted-foreground" aria-hidden="true" />
      </div>
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      <p className="mt-1 text-xs text-muted-foreground max-w-sm leading-relaxed">{description}</p>
    </div>
  );
});

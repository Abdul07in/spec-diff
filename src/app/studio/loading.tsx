import { Loader2 } from 'lucide-react';

export default function StudioLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center gap-2 bg-background text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
      <span>Loading SpecDiff Studio...</span>
    </div>
  );
}

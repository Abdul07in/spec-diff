'use client';

import { Toaster as SonnerToaster, type ToasterProps } from 'sonner';
import { useTheme } from '@/src/components/ThemeProvider';

export function Toaster(props: ToasterProps) {
  const { resolvedTheme } = useTheme();
  return (
    <SonnerToaster
      theme={resolvedTheme}
      position="bottom-right"
      richColors
      toastOptions={{
        classNames: {
          toast: 'font-sans text-sm border-border shadow-md rounded-lg',
          description: 'text-muted-foreground text-xs',
        },
      }}
      {...props}
    />
  );
}

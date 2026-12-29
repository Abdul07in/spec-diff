'use client';

import type { ReactNode } from 'react';
import { ThemeProvider } from '@/src/components/ThemeProvider';
import { UnitProvider } from '@/src/components/UnitProvider';
import { PwaManager } from '@/src/components/PwaManager';

/**
 * Centralized client-side application providers wrapper.
 * Keeps `src/app/layout.tsx` as a thin Server Component shell.
 */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <UnitProvider>
        {children}
        <PwaManager />
      </UnitProvider>
    </ThemeProvider>
  );
}

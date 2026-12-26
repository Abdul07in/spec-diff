'use client';

import type { ReactNode } from 'react';
import { Sheet, SheetContent, SheetTitle } from '@/src/components/ui/sheet';

interface MobileNavDrawerProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}

export function MobileNavDrawer({ open, onClose, children }: MobileNavDrawerProps) {
  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent side="left" className="p-0 no-print" aria-label="Workspace navigation">
        <SheetTitle>Workspace navigation</SheetTitle>
        {children}
      </SheetContent>
    </Sheet>
  );
}

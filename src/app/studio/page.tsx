import { Suspense } from 'react';
import { StudioClient } from './StudioClient';

export default function StudioPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <StudioClient />
    </Suspense>
  );
}

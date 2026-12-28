import type { Metadata } from 'next';
import { Suspense } from 'react';
import { StudioClient } from './StudioClient';

const STUDIO_TITLE = 'SpecDiff Studio — Compare, X-Ray & Regression Reports';
const STUDIO_DESCRIPTION =
  'Run pixel-accurate visual diffs, inspect live DOM and computed CSS in Browser X-Ray, manage automated flows, and export test scripts.';

export const metadata: Metadata = {
  title: STUDIO_TITLE,
  description: STUDIO_DESCRIPTION,
  alternates: {
    canonical: '/studio',
  },
  openGraph: {
    title: STUDIO_TITLE,
    description: STUDIO_DESCRIPTION,
    url: '/studio',
  },
  twitter: {
    title: STUDIO_TITLE,
    description: STUDIO_DESCRIPTION,
  },
};

export default function StudioPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <StudioClient />
    </Suspense>
  );
}

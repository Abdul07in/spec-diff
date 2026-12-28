'use client';

import { useSearchParams } from 'next/navigation';
import App from '@/src/App';
import { parseStudioTab, sanitizeRunParam } from '@/src/schemas';

export function StudioClient() {
  const searchParams = useSearchParams();
  const initialTab = parseStudioTab(searchParams.get('tab'));
  const initialRunId = sanitizeRunParam(searchParams.get('run'));
  return <App initialTab={initialTab} initialRunId={initialRunId} />;
}

'use client';

import { useSearchParams } from 'next/navigation';
import App from '@/src/App';
import type { ActiveTab } from '@/src/components/Sidebar';

const VALID_TABS = new Set<ActiveTab>([
  'compare',
  'flows',
  'xray',
  'history',
  'report',
  'scripts',
  'settings',
]);

export function StudioClient() {
  const searchParams = useSearchParams();
  const rawTab = searchParams.get('tab') as ActiveTab | null;
  const initialTab: ActiveTab = rawTab && VALID_TABS.has(rawTab) ? rawTab : 'compare';
  return <App initialTab={initialTab} />;
}

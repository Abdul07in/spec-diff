'use client';

import { useEffect } from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '@/src/hooks/useOnlineStatus';

export function PwaManager() {
  const isOnline = useOnlineStatus();

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    const register = () => {
      // Proactively remove legacy caches that may hold stale Next.js/Turbopack chunks
      if ('caches' in window) {
        caches
          .keys()
          .then((keys) =>
            Promise.all(
              keys
                .filter((key) => key.startsWith('specdiff-shell-') && key !== 'specdiff-shell-v2')
                .map((key) => caches.delete(key)),
            ),
          )
          .catch(() => {});
      }

      navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .then((registration) => registration.update().catch(() => {}))
        .catch(() => {
          // Silently ignore in restricted preview iframes or non-secure contexts
        });
    };

    if (document.readyState === 'complete') {
      register();
    } else {
      window.addEventListener('load', register, { once: true });
      return () => window.removeEventListener('load', register);
    }
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900 shadow-lg dark:border-amber-800/80 dark:bg-amber-950/95 dark:text-amber-100"
    >
      <WifiOff className="size-3.5 shrink-0" aria-hidden="true" />
      <span>You are offline. Saved comparisons stay available; live captures need a connection.</span>
    </div>
  );
}

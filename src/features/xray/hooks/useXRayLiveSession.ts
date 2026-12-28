import { useCallback, useEffect, useRef } from 'react';
import { closeLiveSessionBeacon } from '@/src/components/xray/xrayShared';

/**
 * Manages safe teardown of ephemeral live browser session IDs on unmount
 * or page unload so idle Chromium processes are never leaked.
 */
export function useLiveSessionCleanup() {
  const sessionIdsRef = useRef<Set<string>>(new Set());

  const registerSession = useCallback((sessionId: string | null | undefined) => {
    if (!sessionId) return;
    sessionIdsRef.current.add(sessionId);
  }, []);

  const releaseSession = useCallback((sessionId: string | null | undefined, sendClose = true) => {
    if (!sessionId) return;
    sessionIdsRef.current.delete(sessionId);
    if (sendClose) closeLiveSessionBeacon(sessionId);
  }, []);

  useEffect(() => {
    const ids = sessionIdsRef.current;
    const onUnload = () => {
      for (const id of ids) {
        closeLiveSessionBeacon(id);
      }
      ids.clear();
    };
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      for (const id of ids) {
        closeLiveSessionBeacon(id);
      }
      ids.clear();
    };
  }, []);

  return { registerSession, releaseSession };
}

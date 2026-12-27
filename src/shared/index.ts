/**
 * Public API for shared cross-feature hooks and utilities.
 */
export { useOnlineStatus } from '@/src/hooks/useOnlineStatus';
export { usePWAInstall } from '@/src/hooks/usePWAInstall';
export { useLandingParallax, useRevealOnScroll } from '@/src/hooks/useParallax';
export { cn } from '@/src/lib/utils';
export { isTrustedOAuthOrigin } from '@/src/lib/oauthOrigin';

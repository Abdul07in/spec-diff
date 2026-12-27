# ADR 002: Zero-Dependency Service Worker Strategy for Turbopack

- **Status**: Accepted
- **Date**: 2026-12-27

## Context

Next.js 16 uses Turbopack, which is incompatible with Webpack-only PWA plugins (`next-pwa`, `@serwist/next`). Early caching of `/_next/static/` chunks in `sw.js` caused stale `ChunkLoadError` failures after dev server restarts and rebuilds.

## Decision

Maintain a lightweight, zero-dependency `/public/sw.js` (`specdiff-shell-v2`) that:
- Never intercepts or caches `/_next/`, `/api/`, or `/auth/` requests.
- Precaches only stable, unhashed PWA metadata and icons (`/manifest.webmanifest`, `/icon.svg`, PNG icons).
- Uses network-first navigation and skips HTML caching on `ais-dev-*` preview hosts.
- Is served with `Cache-Control: no-store, no-cache, must-revalidate` in `next.config.ts` and registered with `{ updateViaCache: 'none' }`.

## Consequences

- Eliminates stale Turbopack chunk errors during development and rebuilds.
- Preserves full installable PWA support across Linux, macOS, Windows, and mobile.

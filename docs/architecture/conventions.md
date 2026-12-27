# Coding & Folder Conventions

## Import & Module Boundaries

- Route files (`src/app/**/page.tsx`) should stay thin and import feature UI via public barrels (`@/src/features/<domain>`) rather than reaching into internal files.
- Route Handlers (`src/app/api/**/route.ts`) must reuse shared server helpers:
  - Environment access via `serverEnv` (`@/src/server/env`).
  - Request auth configuration via `normalizeAuthConfig` / `assertSafeAuthConfig` (`@/src/server/security/authConfig`).
  - External URL preflight redirects via `resolveSafeRedirectUrl` (`@/src/server/security/safeFetch`).
  - Response envelopes via `apiSuccess`, `apiError`, and `safeErrorMessage` (`@/src/server/api/response`).
- Avoid importing `.jpg` / static asset files inside `server/` or `server.ts` (`tsx` runtime compatibility).

## Server vs. Client Components

- Default to React Server Components in `src/app/`.
- Add `'use client'` only for interactivity, hooks, browser APIs, or animation controllers.
- Mount global client providers solely inside `src/providers/app-providers.tsx`.

## Styling & Dual Theme

- Use semantic Tailwind v4 theme tokens (`bg-background`, `bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`, `bg-primary`).
- Every new surface must maintain crisp contrast in both light mode and `.dark` mode.
- Respect `prefers-reduced-motion` for all scroll parallax and reveal transitions.

## Local Development

- Run `npm run local` to enable loopback-only target testing (`localhost`, `*.localhost`, `127.0.0.1`, `[::1]`) across Linux, macOS, and Windows.
- Keep `ALLOW_LOCAL_TARGETS=false` on hosted cloud deployments.

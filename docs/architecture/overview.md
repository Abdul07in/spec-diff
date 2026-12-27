# SpecDiff Architecture Overview

SpecDiff is structured as a **feature-oriented modular monolith** built on Next.js 16 (App Router + Turbopack), React 19, Tailwind CSS v4, and a headless Chromium CDP runtime.

## Layer Responsibilities

- `src/app/` — Thin route shells, nested layouts, loading/error/not-found boundaries, SEO metadata (`manifest.ts`, `robots.ts`, `sitemap.ts`), and HTTP Route Handlers (`/api/*`, `/auth/callback`).
- `src/features/` — Explicit public module boundaries (`index.ts`) for business capabilities:
  - `landing/` — Marketing landing page, scroll-linked parallax hero, capability chapters, comparison matrix, and cross-platform local-dev section.
  - `compare/` — Pixel diff workspace, comparison viewport, inspector rail, history, reports, script export, and capture modals.
  - `xray/` — Live Browser X-Ray, DOM tree, computed CSS inspector, box model, overlay, and side-by-side comparison panel.
  - `flows/` — Multi-step automated journey builder and step validator.
  - `settings/` — Theme controls, Figma OAuth status, regression policy, PWA install UI, and local-dev launcher commands.
- `src/providers/` — Client-side provider composition root (`app-providers.tsx`), keeping `src/app/layout.tsx` a clean Server Component shell.
- `src/shared/` — Cross-feature public hooks and utilities (`useOnlineStatus`, `usePWAInstall`, `useLandingParallax`, `cn`, `isTrustedOAuthOrigin`).
- `src/server/` — Centralized server-only infrastructure:
  - `env.ts` — Typed environment variable accessors preserving existing deployment keys.
  - `api/response.ts` — Consistent JSON envelopes (`apiSuccess`, `apiError`) and safe error string sanitization.
  - `security/authConfig.ts` — Unified `AuthConfig` normalization and target URL safety validation.
  - `security/safeFetch.ts` — Manual redirect-hop resolution validating every intermediate target.
  - `logging/logger.ts` — Structured JSON logger.
- `server/` — Low-level browser runtime (`cdpBrowser.ts`, `liveBrowserManager.ts`, `siteCapture.ts`), OAuth session helpers, Gemini client, and URL safety primitives.
- `tests/unit/` — Unit tests covering server security, env handling, and response helpers alongside co-located engine/util tests.

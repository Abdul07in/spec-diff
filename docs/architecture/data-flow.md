# Data & Request Flow

## 1. Marketing Landing Page (`/`)

1. Next.js renders `src/app/page.tsx` importing `LandingPage` from `@/src/features/landing`.
2. Scroll-linked parallax runs strictly on the client via `requestAnimationFrame` + compositor-only `transform` updates (`src/hooks/useParallax.ts`) with pure math decoupled in `src/utils/parallaxMath.ts`.
3. Clicking primary CTAs navigates directly to `/studio` or deep-linked tabs (`/studio?tab=xray`, `/studio?tab=flows`, `/studio?tab=settings`).

## 2. Studio Workspace (`/studio`)

1. `src/app/studio/page.tsx` wraps `<StudioClient />` inside `<Suspense>` to support `?tab=` search parameter deep links.
2. Saved regression runs and theme preferences persist locally in browser storage (`src/utils/storage.ts`, `specdiff-theme`).
3. Configuration flags (`siteCaptureAvailable`, `localTargetsEnabled`, Figma connection availability) load from `GET /api/config` backed by `serverEnv`.

## 3. Protected & External Browser Operations (`/api/*`)

1. Client posts target URL (and optional `auth` config / viewport / flow steps) to a Next.js Route Handler.
2. Route handler validates URL format via `parseComparisonUrl()`.
3. `resolveSafeRedirectUrl()` validates the initial target and every intermediate HTTP redirect hop via `assertSafeExternalUrl()` before invoking Chromium/CDP (`server/siteCapture.ts`, `server/liveBrowserManager.ts`).
4. Optional `auth` payloads are sanitized and bounded by `normalizeAuthConfig()` and verified by `assertSafeAuthConfig()`.
5. Responses return normalized JSON via `apiSuccess()` or `apiError()` with sanitized error messages.

## 4. Figma OAuth Flow

1. User triggers OAuth from Settings; `/api/auth/figma/url` generates single-use hashed state + nonce cookies.
2. `/auth/callback` verifies state/origin, exchanges tokens server-side, stores session in memory, and notifies the opener window via `postMessage`.
3. `/api/figma/export` reads server-side token or session cookie, verifies request origin for session requests, validates Figma image CDN hostnames, and returns a PNG data URL.

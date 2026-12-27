# ADR 001: Incremental Feature-Oriented Modular Monolith

- **Status**: Accepted
- **Date**: 2026-12-27

## Context

SpecDiff grew organically with flat component/utility folders and duplicated validation/redirect boilerplate across API route handlers. A full big-bang file move risked breaking Turbopack imports, tests, and active workflows.

## Decision

Adopt an incremental feature-oriented modular monolith:
1. Introduce centralized server infrastructure under `src/server/` (`env.ts`, `api/response.ts`, `security/authConfig.ts`, `security/safeFetch.ts`, `logging/logger.ts`) and migrate all duplicated API route handlers immediately.
2. Introduce `src/providers/app-providers.tsx` and App Router resilience boundaries (`error.tsx`, `not-found.tsx`, `studio/error.tsx`, `studio/loading.tsx`).
3. Expose explicit public feature barrels under `src/features/*/index.ts` and `src/shared/index.ts` without breaking existing internal import paths or tests.

## Consequences

- Eliminates duplicated security/validation code across 7 API routes.
- Gives new features clean import boundaries without high-risk churn inside stable 1,700-line interactive workspace components.
- Remaining debt: splitting `src/App.tsx`, `XRayComparePanel.tsx`, and `XRayView.tsx` into sub-hooks/sub-components incrementally during future feature changes.

import { NextResponse } from 'next/server';
import type { ZodError } from 'zod';

export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'INVALID_JSON'
  | 'PAYLOAD_TOO_LARGE'
  | 'AUTH_REQUIRED'
  | 'FORBIDDEN_ORIGIN'
  | 'RATE_LIMITED'
  | 'QUEUE_FULL'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'UPSTREAM_ERROR'
  | 'BAD_REQUEST'
  | 'INTERNAL_ERROR';

export interface ApiErrorOptions {
  status?: number;
  code?: ApiErrorCode | string;
  extra?: Record<string, unknown>;
}

const INTERNAL_LEAK_RE =
  /(?:ECONNREFUSED|ENOTFOUND|EACCES|ENOENT|SQLITE_|at\s+\w+\s+\(|\/app\/|\/Users\/|C:\\|password|secret|token\s*=|stack)/i;

/**
 * Strips stack traces, filesystem paths, and unexpectedly long internal strings
 * from client-facing error payloads.
 */
export function safeErrorMessage(
  err: unknown,
  fallback = 'An unexpected error occurred.',
  allowClientMessage = false,
): string {
  if (err instanceof Error && typeof err.message === 'string') {
    const firstLine = err.message.split('\n')[0]?.trim() || '';
    if (
      firstLine.length > 0 &&
      firstLine.length <= 280 &&
      (allowClientMessage || !INTERNAL_LEAK_RE.test(firstLine))
    ) {
      return firstLine;
    }
  }
  return fallback;
}

export function apiSuccess<T extends Record<string, unknown>>(
  payload: T,
  status = 200,
) {
  return NextResponse.json({ ok: true, ...payload }, { status });
}

export function apiError(
  error: string,
  { status = 400, code, extra }: ApiErrorOptions = {},
) {
  return NextResponse.json(
    {
      ok: false,
      error,
      ...(code ? { code } : {}),
      ...(extra ?? {}),
    },
    { status },
  );
}

export function zodErrorResponse(err: ZodError) {
  const first = err.issues[0];
  const path = first?.path?.length ? `${first.path.join('.')}: ` : '';
  const message = first ? `${path}${first.message}` : 'Invalid request payload.';
  return apiError(message, {
    status: 400,
    code: 'VALIDATION_ERROR',
    extra: {
      issues: err.issues.slice(0, 8).map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    },
  });
}

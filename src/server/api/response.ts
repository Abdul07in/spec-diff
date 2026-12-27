import { NextResponse } from 'next/server';

export interface ApiErrorOptions {
  status?: number;
  code?: string;
  extra?: Record<string, unknown>;
}

/**
 * Strips stack traces or unexpectedly long internal strings from client-facing error payloads.
 */
export function safeErrorMessage(
  err: unknown,
  fallback = 'An unexpected error occurred.',
): string {
  if (err instanceof Error && typeof err.message === 'string') {
    const firstLine = err.message.split('\n')[0]?.trim() || '';
    if (firstLine.length > 0 && firstLine.length <= 280) {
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

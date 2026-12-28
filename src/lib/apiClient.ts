import type { z } from 'zod';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
}

/**
 * Type-safe fetch wrapper that parses JSON and validates the response against a Zod schema.
 */
export async function apiRequest<T extends z.ZodTypeAny>(
  url: string,
  schema: T,
  options: ApiRequestOptions = {},
): Promise<z.infer<T>> {
  const { body, headers, ...rest } = options;
  const init: RequestInit = {
    credentials: 'include',
    ...rest,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(headers ?? {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  };

  const response = await fetch(url, init);
  let json: unknown = {};
  try {
    json = await response.json();
  } catch {
    if (!response.ok) {
      throw new ApiClientError(`Request failed with HTTP ${response.status}.`, response.status);
    }
  }

  if (!response.ok) {
    const errPayload = json as { error?: unknown; code?: unknown };
    const message =
      typeof errPayload?.error === 'string' && errPayload.error.trim()
        ? errPayload.error
        : `Request failed with HTTP ${response.status}.`;
    const code = typeof errPayload?.code === 'string' ? errPayload.code : undefined;
    throw new ApiClientError(message, response.status, code);
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new ApiClientError(
      `Invalid server response: ${first?.path.join('.') || 'root'} ${first?.message || ''}`.trim(),
      502,
      'INVALID_RESPONSE',
    );
  }

  return parsed.data;
}

export function apiGet<T extends z.ZodTypeAny>(
  url: string,
  schema: T,
  options?: Omit<ApiRequestOptions, 'method' | 'body'>,
) {
  return apiRequest(url, schema, { ...options, method: 'GET' });
}

export function apiPost<T extends z.ZodTypeAny>(
  url: string,
  schema: T,
  body?: unknown,
  options?: Omit<ApiRequestOptions, 'method' | 'body'>,
) {
  return apiRequest(url, schema, { ...options, method: 'POST', body });
}

export function apiPut<T extends z.ZodTypeAny>(
  url: string,
  schema: T,
  body?: unknown,
  options?: Omit<ApiRequestOptions, 'method' | 'body'>,
) {
  return apiRequest(url, schema, { ...options, method: 'PUT', body });
}

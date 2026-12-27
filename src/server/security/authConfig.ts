import { assertSafeExternalUrl } from '@/server/urlSafety';
import type { AuthConfig, AuthMode } from '@/src/types/diff';

export const VALID_AUTH_MODES = new Set<AuthMode>([
  'none',
  'cookies',
  'headers',
  'localStorage',
  'form-login',
]);

const MAX_COOKIES = 25;
const MAX_HEADERS = 12;
const MAX_STORAGE = 20;

/**
 * Single source of truth for normalizing and bounding client-supplied AuthConfig payloads
 * across capture, inspect, and flow route handlers.
 */
export function normalizeAuthConfig(raw: unknown): AuthConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const mode =
    typeof obj.mode === 'string' && VALID_AUTH_MODES.has(obj.mode as AuthMode)
      ? (obj.mode as AuthMode)
      : 'none';

  if (mode === 'none') return undefined;

  return {
    mode,
    cookies: Array.isArray(obj.cookies) ? obj.cookies.slice(0, MAX_COOKIES) : undefined,
    headers: Array.isArray(obj.headers) ? obj.headers.slice(0, MAX_HEADERS) : undefined,
    storage: Array.isArray(obj.storage) ? obj.storage.slice(0, MAX_STORAGE) : undefined,
    formLogin:
      mode === 'form-login' && obj.formLogin && typeof obj.formLogin === 'object'
        ? (obj.formLogin as AuthConfig['formLogin'])
        : undefined,
  };
}

/**
 * Ensures any loginUrl embedded inside form-login auth passes external/loopback URL checks.
 */
export async function assertSafeAuthConfig(auth: AuthConfig | undefined): Promise<void> {
  if (auth?.mode === 'form-login' && auth.formLogin?.loginUrl) {
    await assertSafeExternalUrl(auth.formLogin.loginUrl);
  }
}

import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';
import { serverEnv } from '../env';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const MIN_LAN_TOKEN_LENGTH = 16;

function jsonError(error: string, status: number, code: string): Response {
  return Response.json({ ok: false, error, code }, { status });
}

export const LAN_AUTH_COOKIE_NAME = 'specdiff_lan_auth';

function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Validates LAN configuration at server boot.
 * Fails closed when ALLOW_LAN_ACCESS=true without a strong auth token.
 */
export function assertValidLanConfig(): void {
  if (!serverEnv.allowLanAccess) return;
  const token = serverEnv.lanAuthToken;
  if (!token || token.length < MIN_LAN_TOKEN_LENGTH) {
    throw new Error(
      `ALLOW_LAN_ACCESS=true requires SPECDIFF_LAN_AUTH_TOKEN to be set (minimum ${MIN_LAN_TOKEN_LENGTH} characters).`,
    );
  }
}

export function extractRequestHost(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  if (forwarded) return forwarded.toLowerCase();
  const host = headers.get('host')?.trim();
  return host ? host.toLowerCase() : '';
}

export function isLoopbackOriginHost(host: string): boolean {
  const clean = host.toLowerCase().replace(/:\d+$/, '');
  return clean === 'localhost' || clean === '127.0.0.1' || clean === '[::1]';
}

/**
 * Verifies the request Origin (or Referer fallback) matches the current server host
 * on state-changing API calls, preventing cross-site request forgery.
 */
export function isAllowedApiOrigin(headers: Headers): boolean {
  const originHeader = headers.get('origin')?.trim();
  const refererHeader = headers.get('referer')?.trim();
  const expectedHost = extractRequestHost(headers);

  if (!originHeader && !refererHeader) {
    // Allow non-browser local CLI / curl calls when no Origin/Referer header is present
    // and LAN auth (if enabled) is separately enforced.
    return true;
  }

  const candidateRaw = originHeader || refererHeader || '';
  let candidateOrigin: URL;
  try {
    candidateOrigin = new URL(candidateRaw);
  } catch {
    return false;
  }

  const candidateHost = candidateOrigin.host.toLowerCase();
  if (expectedHost && candidateHost === expectedHost) {
    return true;
  }

  // Allow localhost <-> 127.0.0.1 on the same port when not running in LAN mode
  if (!serverEnv.allowLanAccess && expectedHost && isLoopbackOriginHost(expectedHost) && isLoopbackOriginHost(candidateHost)) {
    const expectedPort = expectedHost.split(':').pop() || '';
    const candidatePort = candidateHost.split(':').pop() || '';
    if (expectedPort === candidatePort) return true;
  }

  // Allow explicitly configured APP_URL origin
  try {
    const configured = new URL(serverEnv.appUrl);
    if (configured.origin.toLowerCase() === candidateOrigin.origin.toLowerCase()) {
      return true;
    }
  } catch {
    // Ignore malformed APP_URL
  }

  return false;
}

export function hasValidLanToken(headers: Headers, cookieValue?: string): boolean {
  const expected = serverEnv.lanAuthToken;
  if (!expected || expected.length < MIN_LAN_TOKEN_LENGTH) return false;

  const authHeader = headers.get('authorization')?.trim();
  if (authHeader?.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer && timingSafeEqualString(bearer, expected)) return true;
  }

  const customHeader = headers.get('x-specdiff-token')?.trim();
  if (customHeader && timingSafeEqualString(customHeader, expected)) return true;

  if (cookieValue && timingSafeEqualString(cookieValue, expected)) return true;

  return false;
}

/**
 * Shared guard for API routes.
 * - Enforces request-origin checks on state-changing methods (POST/PUT/PATCH/DELETE).
 * - Requires token authentication when ALLOW_LAN_ACCESS=true.
 */
export function guardApiRequest(req: NextRequest): Response | null {
  if (STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
    if (!isAllowedApiOrigin(req.headers)) {
      return jsonError('Cross-origin state-changing request blocked.', 403, 'FORBIDDEN_ORIGIN');
    }
  }

  if (serverEnv.allowLanAccess) {
    const cookieToken = req.cookies.get(LAN_AUTH_COOKIE_NAME)?.value;
    if (!hasValidLanToken(req.headers, cookieToken)) {
      return jsonError(
        'Authentication required while LAN access is enabled.',
        401,
        'AUTH_REQUIRED',
      );
    }
  }

  return null;
}

/**
 * Derives the workspace scoping key for per-workspace job quotas.
 */
export function getWorkspaceKey(req: NextRequest): string {
  const raw = req.headers.get('x-workspace-id')?.trim();
  if (raw && /^[a-zA-Z0-9_-]{1,64}$/.test(raw)) {
    return raw;
  }
  return 'default';
}

import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { apiError, zodErrorResponse } from '@/src/server/api/response';
import { serverEnv } from '@/src/server/env';
import {
  isAllowedApiOrigin,
  LAN_AUTH_COOKIE_NAME,
} from '@/src/server/security/requestGuard';
import {
  lanAuthSchema,
  MAX_STANDARD_JSON_BYTES,
  parseJsonBodyWithLimit,
} from '@/src/server/validation/apiSchemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function timingSafeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function POST(req: NextRequest) {
  if (!isAllowedApiOrigin(req.headers)) {
    return apiError('Cross-origin authentication request blocked.', {
      status: 403,
      code: 'FORBIDDEN_ORIGIN',
    });
  }

  if (!serverEnv.allowLanAccess || !serverEnv.lanAuthToken) {
    return apiError('LAN authentication is not enabled on this server.', {
      status: 400,
      code: 'BAD_REQUEST',
    });
  }

  const rawBody = await parseJsonBodyWithLimit(req, MAX_STANDARD_JSON_BYTES);
  if (!rawBody.ok) return rawBody.response;

  const parsed = lanAuthSchema.safeParse(rawBody.data);
  if (!parsed.success) return zodErrorResponse(parsed.error);

  if (!timingSafeMatch(parsed.data.token.trim(), serverEnv.lanAuthToken)) {
    return apiError('Invalid LAN access token.', {
      status: 401,
      code: 'AUTH_REQUIRED',
    });
  }

  const isHttps = req.nextUrl.protocol === 'https:' || req.headers.get('x-forwarded-proto') === 'https';
  const res = NextResponse.json({ ok: true, authenticated: true });
  res.cookies.set(LAN_AUTH_COOKIE_NAME, serverEnv.lanAuthToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    path: '/',
    maxAge: 7 * 24 * 60 * 60,
  });
  return res;
}

export async function DELETE(req: NextRequest) {
  if (!isAllowedApiOrigin(req.headers)) {
    return apiError('Cross-origin request blocked.', {
      status: 403,
      code: 'FORBIDDEN_ORIGIN',
    });
  }

  const res = NextResponse.json({ ok: true, authenticated: false });
  res.cookies.set(LAN_AUTH_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return res;
}

import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import {
  deleteFigmaSession,
  SESSION_COOKIE_NAME,
} from '@/server/oauthHelpers';
import { guardApiRequest } from '@/src/server/security/requestGuard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const denied = guardApiRequest(req);
  if (denied) return denied;

  const cookieStore = await cookies();
  const sid = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  deleteFigmaSession(sid);

  const isHttps = req.nextUrl.protocol === 'https:' || req.headers.get('x-forwarded-proto') === 'https';
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure: isHttps,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return res;
}

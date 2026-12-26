import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import {
  deleteFigmaSession,
  isAllowedRequestOrigin,
  SESSION_COOKIE_NAME,
} from '@/server/oauthHelpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!isAllowedRequestOrigin(req.headers.get('origin') ?? undefined)) {
    return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
  }

  const cookieStore = await cookies();
  const sid = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  deleteFigmaSession(sid);

  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
    maxAge: 0,
  });
  return res;
}

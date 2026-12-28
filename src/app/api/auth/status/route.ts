import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import {
  getFigmaSessionAsync,
  getRedirectUri,
  SESSION_COOKIE_NAME,
} from '@/server/oauthHelpers';
import { isFigmaOAuthConfigured } from '@/server/urlSafety';
import { guardApiRequest } from '@/src/server/security/requestGuard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = guardApiRequest(req);
  if (denied) return denied;

  const cookieStore = await cookies();
  const sid = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = await getFigmaSessionAsync(sid);

  return NextResponse.json({
    connected: Boolean(session),
    oauthConfigured: isFigmaOAuthConfigured(),
    serverTokenConfigured: Boolean(process.env['FIGMA_ACCESS_TOKEN']?.trim()),
    redirectUri: getRedirectUri('/auth/callback'),
    user: session ? session.user : null,
  });
}

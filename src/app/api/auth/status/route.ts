import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getFigmaSession, getRedirectUri, SESSION_COOKIE_NAME } from '@/server/oauthHelpers';
import { isFigmaOAuthConfigured } from '@/server/urlSafety';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const cookieStore = await cookies();
  const sid = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = getFigmaSession(sid);

  return NextResponse.json({
    connected: Boolean(session),
    oauthConfigured: isFigmaOAuthConfigured(),
    serverTokenConfigured: Boolean(process.env['FIGMA_ACCESS_TOKEN']?.trim()),
    redirectUri: getRedirectUri('/auth/callback'),
    user: session ? session.user : null,
  });
}

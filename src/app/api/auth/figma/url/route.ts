import { NextResponse } from 'next/server';
import {
  createOAuthState,
  getRedirectUri,
  STATE_COOKIE_NAME,
} from '@/server/oauthHelpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const FIGMA_AUTHORIZE_URL = 'https://www.figma.com/oauth';
const FIGMA_SCOPES = 'current_user:read file_content:read';

export async function GET() {
  const clientId = process.env['FIGMA_CLIENT_ID']?.trim();
  const clientSecret = process.env['FIGMA_CLIENT_SECRET']?.trim();
  if (!clientId || !clientSecret) {
    return NextResponse.json(
      {
        error:
          'Figma OAuth credentials are not configured yet. Add FIGMA_CLIENT_ID and FIGMA_CLIENT_SECRET in Settings > Secrets.',
      },
      { status: 400 },
    );
  }

  const { state, nonce } = createOAuthState();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri('/auth/callback'),
    scope: FIGMA_SCOPES,
    state,
    response_type: 'code',
  });

  const res = NextResponse.json({
    url: `${FIGMA_AUTHORIZE_URL}?${params.toString()}`,
  });
  res.cookies.set(STATE_COOKIE_NAME, nonce, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/auth/callback',
    maxAge: 10 * 60,
  });
  return res;
}

import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import {
  consumeOAuthState,
  getRedirectUri,
  renderOAuthCallbackHtml,
  saveFigmaSession,
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  type FigmaUserProfile,
} from '@/server/oauthHelpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const FIGMA_TOKEN_URL = 'https://api.figma.com/v1/oauth/token';
const FIGMA_ME_URL = 'https://api.figma.com/v1/me';

function htmlResponse(html: string, status = 200) {
  return new NextResponse(html, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

function clearStateCookie(res: NextResponse) {
  res.cookies.set(STATE_COOKIE_NAME, '', {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/auth/callback',
    maxAge: 0,
  });
}

export async function GET(req: NextRequest) {
  const error = req.nextUrl.searchParams.get('error') ?? undefined;
  const code = req.nextUrl.searchParams.get('code') ?? undefined;
  const state = req.nextUrl.searchParams.get('state') ?? undefined;
  const cookieStore = await cookies();
  const stateNonce = cookieStore.get(STATE_COOKIE_NAME)?.value;

  if (error || !code || !consumeOAuthState(state, stateNonce)) {
    const res = htmlResponse(
      renderOAuthCallbackHtml(false, error || 'Invalid or expired OAuth state.'),
      400,
    );
    clearStateCookie(res);
    return res;
  }

  const clientId = process.env['FIGMA_CLIENT_ID']?.trim() || '';
  const clientSecret = process.env['FIGMA_CLIENT_SECRET']?.trim() || '';
  if (!clientId || !clientSecret) {
    const res = htmlResponse(
      renderOAuthCallbackHtml(false, 'Figma OAuth credentials are missing on the server.'),
      500,
    );
    clearStateCookie(res);
    return res;
  }

  try {
    const basicAuth = Buffer.from(`${clientId}:${clientSecret}`, 'utf8').toString('base64');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    let tokenResp: Response;
    try {
      tokenResp = await fetch(FIGMA_TOKEN_URL, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basicAuth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: new URLSearchParams({
          redirect_uri: getRedirectUri('/auth/callback'),
          code,
          grant_type: 'authorization_code',
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    const tokenData = (await tokenResp.json()) as {
      user_id?: string | number;
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
      message?: string;
    };
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.message || tokenData.error || 'Token exchange failed');
    }

    let user: FigmaUserProfile = {
      id: String(tokenData.user_id ?? 'figma-user'),
      handle: 'Figma Account',
    };
    try {
      const meResp = await fetch(FIGMA_ME_URL, {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      if (meResp.ok) {
        const meData = (await meResp.json()) as {
          id?: string;
          handle?: string;
          email?: string;
          img_url?: string;
        };
        user = {
          id: meData.id || user.id,
          handle: meData.handle || meData.email || user.handle,
          email: meData.email,
          imgUrl: meData.img_url,
        };
      }
    } catch {
      // Non-fatal profile fetch error; session remains usable
    }

    const sessionId = crypto.randomBytes(32).toString('hex');
    saveFigmaSession(
      sessionId,
      tokenData.access_token,
      user,
      tokenData.refresh_token,
      tokenData.expires_in,
    );

    const res = htmlResponse(renderOAuthCallbackHtml(true), 200);
    clearStateCookie(res);
    res.cookies.set(SESSION_COOKIE_NAME, sessionId, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
      maxAge: 7 * 24 * 60 * 60,
    });
    return res;
  } catch (err) {
    console.error('Figma OAuth callback error:', err);
    const res = htmlResponse(
      renderOAuthCallbackHtml(false, 'Unable to complete Figma sign-in.'),
      500,
    );
    clearStateCookie(res);
    return res;
  }
}

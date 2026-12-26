import { NextRequest, NextResponse } from 'next/server';
import { captureWebsiteScreenshot } from '@/server/siteCapture';
import { assertSafeExternalUrl } from '@/server/urlSafety';
import { parseComparisonUrl } from '@/src/engine/figmaUrl';
import type { AuthConfig, AuthMode } from '@/src/types/diff';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_AUTH_MODES = new Set<AuthMode>([
  'none',
  'cookies',
  'headers',
  'localStorage',
  'form-login',
]);

function normalizeAuthConfig(raw: unknown): AuthConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const mode = typeof obj.mode === 'string' && VALID_AUTH_MODES.has(obj.mode as AuthMode)
    ? (obj.mode as AuthMode)
    : 'none';
  if (mode === 'none') return undefined;

  return {
    mode,
    cookies: Array.isArray(obj.cookies) ? obj.cookies.slice(0, 25) : undefined,
    headers: Array.isArray(obj.headers) ? obj.headers.slice(0, 12) : undefined,
    storage: Array.isArray(obj.storage) ? obj.storage.slice(0, 20) : undefined,
    formLogin:
      mode === 'form-login' && obj.formLogin && typeof obj.formLogin === 'object'
        ? (obj.formLogin as AuthConfig['formLogin'])
        : undefined,
  };
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as {
    url?: unknown;
    width?: unknown;
    height?: unknown;
    fullPage?: unknown;
    auth?: unknown;
  };
  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
  const parsedCheck = parseComparisonUrl(rawUrl);
  if (!parsedCheck.valid || !parsedCheck.normalizedUrl) {
    return NextResponse.json(
      { ok: false, error: parsedCheck.error || 'Invalid website URL.' },
      { status: 400 },
    );
  }

  try {
    let currentUrl = await assertSafeExternalUrl(parsedCheck.normalizedUrl);
    for (let hop = 0; hop < 3; hop++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      try {
        const checkResp = await fetch(currentUrl.toString(), {
          method: 'HEAD',
          redirect: 'manual',
          signal: controller.signal,
          headers: { 'User-Agent': 'SpecDiff-Inspector/1.0' },
        });
        if (
          checkResp.status >= 300 &&
          checkResp.status < 400 &&
          checkResp.headers.get('location')
        ) {
          const next = new URL(checkResp.headers.get('location')!, currentUrl);
          currentUrl = await assertSafeExternalUrl(next.toString());
          continue;
        }
        break;
      } catch {
        break;
      } finally {
        clearTimeout(timer);
      }
    }

    const auth = normalizeAuthConfig(body.auth);
    if (auth?.mode === 'form-login' && auth.formLogin?.loginUrl) {
      await assertSafeExternalUrl(auth.formLogin.loginUrl);
    }

    const fullPage = Boolean(body.fullPage);
    const capture = await captureWebsiteScreenshot(
      currentUrl.toString(),
      typeof body.width === 'number' ? body.width : undefined,
      typeof body.height === 'number' ? body.height : undefined,
      { fullPage, auth },
    );

    return NextResponse.json({
      ok: true,
      url: currentUrl.toString(),
      dataUrl: capture.dataUrl,
      width: capture.width,
      height: capture.height,
      bytes: capture.bytes,
      durationMs: capture.durationMs,
      fullPage,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to capture website screenshot.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

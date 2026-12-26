import { NextRequest, NextResponse } from 'next/server';
import { runAutomatedFlow } from '@/server/siteCapture';
import { assertSafeExternalUrl } from '@/server/urlSafety';
import { parseComparisonUrl } from '@/src/engine/figmaUrl';
import { validateFlowSteps } from '@/src/engine/flowHelpers';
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
    baseUrl?: unknown;
    width?: unknown;
    height?: unknown;
    steps?: unknown;
    auth?: unknown;
  };

  const rawBaseUrl = typeof body.baseUrl === 'string' ? body.baseUrl.trim() : '';
  const parsed = parseComparisonUrl(rawBaseUrl);
  if (!parsed.valid || !parsed.normalizedUrl) {
    return NextResponse.json(
      { ok: false, error: parsed.error || 'Enter a valid starting website URL.' },
      { status: 400 },
    );
  }

  const validation = validateFlowSteps(body.steps);
  if (validation.ok === false) {
    return NextResponse.json({ ok: false, error: validation.error }, { status: 400 });
  }

  try {
    const safeBase = await assertSafeExternalUrl(parsed.normalizedUrl);

    for (const step of validation.steps) {
      if (step.action === 'goto' && step.url?.trim()) {
        await assertSafeExternalUrl(step.url.trim());
      }
    }

    const auth = normalizeAuthConfig(body.auth);
    if (auth?.mode === 'form-login' && auth.formLogin?.loginUrl) {
      await assertSafeExternalUrl(auth.formLogin.loginUrl);
    }

    const result = await runAutomatedFlow({
      baseUrl: safeBase.toString(),
      width: typeof body.width === 'number' ? body.width : 1280,
      height: typeof body.height === 'number' ? body.height : 760,
      steps: validation.steps,
      auth,
    });

    return NextResponse.json(result, { status: result.ok ? 200 : 422 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to execute automated flow.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

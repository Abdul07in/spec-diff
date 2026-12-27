import { NextRequest, NextResponse } from 'next/server';
import { runAutomatedFlow } from '@/server/siteCapture';
import { assertSafeExternalUrl } from '@/server/urlSafety';
import { parseComparisonUrl } from '@/src/engine/figmaUrl';
import { validateFlowSteps } from '@/src/engine/flowHelpers';
import { apiError, safeErrorMessage } from '@/src/server/api/response';
import { assertSafeAuthConfig, normalizeAuthConfig } from '@/src/server/security/authConfig';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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
    return apiError(parsed.error || 'Enter a valid starting website URL.');
  }

  const validation = validateFlowSteps(body.steps);
  if (validation.ok === false) {
    return apiError(validation.error);
  }

  try {
    const safeBase = await assertSafeExternalUrl(parsed.normalizedUrl);

    for (const step of validation.steps) {
      if (step.action === 'goto' && step.url?.trim()) {
        await assertSafeExternalUrl(step.url.trim());
      }
    }

    const auth = normalizeAuthConfig(body.auth);
    await assertSafeAuthConfig(auth);

    const result = await runAutomatedFlow({
      baseUrl: safeBase.toString(),
      width: typeof body.width === 'number' ? body.width : 1280,
      height: typeof body.height === 'number' ? body.height : 760,
      steps: validation.steps,
      auth,
    });

    return NextResponse.json(result, { status: result.ok ? 200 : 422 });
  } catch (err) {
    return apiError(safeErrorMessage(err, 'Unable to execute automated flow.'));
  }
}

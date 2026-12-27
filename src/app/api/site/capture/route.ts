import { NextRequest } from 'next/server';
import { captureWebsiteScreenshot } from '@/server/siteCapture';
import { parseComparisonUrl } from '@/src/engine/figmaUrl';
import { apiError, apiSuccess, safeErrorMessage } from '@/src/server/api/response';
import { assertSafeAuthConfig, normalizeAuthConfig } from '@/src/server/security/authConfig';
import { resolveSafeRedirectUrl } from '@/src/server/security/safeFetch';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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
    return apiError(parsedCheck.error || 'Invalid website URL.');
  }

  try {
    const { finalUrl } = await resolveSafeRedirectUrl(parsedCheck.normalizedUrl, {
      method: 'HEAD',
      maxHops: 3,
      timeoutMs: 6000,
    });

    const auth = normalizeAuthConfig(body.auth);
    await assertSafeAuthConfig(auth);

    const fullPage = Boolean(body.fullPage);
    const capture = await captureWebsiteScreenshot(
      finalUrl.toString(),
      typeof body.width === 'number' ? body.width : undefined,
      typeof body.height === 'number' ? body.height : undefined,
      { fullPage, auth },
    );

    return apiSuccess({
      url: finalUrl.toString(),
      dataUrl: capture.dataUrl,
      width: capture.width,
      height: capture.height,
      bytes: capture.bytes,
      durationMs: capture.durationMs,
      fullPage,
    });
  } catch (err) {
    return apiError(safeErrorMessage(err, 'Unable to capture website screenshot.'));
  }
}

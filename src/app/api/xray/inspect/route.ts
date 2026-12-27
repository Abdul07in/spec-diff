import { NextRequest } from 'next/server';
import { inspectWebsiteDom } from '@/server/siteCapture';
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
    maxNodes?: unknown;
    auth?: unknown;
  };

  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
  const parsedCheck = parseComparisonUrl(rawUrl);
  if (!parsedCheck.valid || !parsedCheck.normalizedUrl) {
    return apiError(parsedCheck.error || 'Enter a valid http(s) URL to inspect.');
  }

  try {
    const { finalUrl } = await resolveSafeRedirectUrl(parsedCheck.normalizedUrl, {
      method: 'HEAD',
      maxHops: 3,
      timeoutMs: 6000,
      headers: { 'User-Agent': 'SpecDiff-XRay/1.0' },
    });

    const auth = normalizeAuthConfig(body.auth);
    await assertSafeAuthConfig(auth);

    const snapshot = await inspectWebsiteDom({
      url: finalUrl.toString(),
      width: typeof body.width === 'number' ? body.width : undefined,
      height: typeof body.height === 'number' ? body.height : undefined,
      maxNodes: typeof body.maxNodes === 'number' ? body.maxNodes : undefined,
      auth,
    });

    return apiSuccess({ snapshot });
  } catch (err) {
    return apiError(safeErrorMessage(err, 'Unable to inspect the target webpage.'));
  }
}

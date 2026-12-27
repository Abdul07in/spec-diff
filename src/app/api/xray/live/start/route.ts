import { NextRequest, NextResponse } from 'next/server';
import { startLiveSession } from '@/server/liveBrowserManager';
import { parseComparisonUrl } from '@/src/engine/figmaUrl';
import { apiError, safeErrorMessage } from '@/src/server/api/response';
import { resolveSafeRedirectUrl } from '@/src/server/security/safeFetch';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as {
    url?: unknown;
    width?: unknown;
    height?: unknown;
    includeDom?: unknown;
  };

  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
  const parsed = parseComparisonUrl(rawUrl);
  if (!parsed.valid || !parsed.normalizedUrl) {
    return apiError(parsed.error || 'Enter a valid http(s) URL.');
  }

  try {
    const { finalUrl } = await resolveSafeRedirectUrl(parsed.normalizedUrl, {
      method: 'HEAD',
      maxHops: 3,
      timeoutMs: 5000,
      headers: { 'User-Agent': 'SpecDiff-LiveView/1.0' },
    });

    const result = await startLiveSession({
      url: finalUrl.toString(),
      width: typeof body.width === 'number' ? body.width : undefined,
      height: typeof body.height === 'number' ? body.height : undefined,
      includeDom: typeof body.includeDom === 'boolean' ? body.includeDom : true,
    });

    return NextResponse.json(result);
  } catch (err) {
    return apiError(safeErrorMessage(err, 'Unable to start live browser session.'));
  }
}

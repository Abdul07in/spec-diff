import { NextRequest } from 'next/server';
import { checkFrameability, extractTitle } from '@/server/urlSafety';
import { parseComparisonUrl } from '@/src/engine/figmaUrl';
import { apiError, apiSuccess, safeErrorMessage } from '@/src/server/api/response';
import { resolveSafeRedirectUrl } from '@/src/server/security/safeFetch';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { url?: unknown };
  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
  const parsedCheck = parseComparisonUrl(rawUrl);
  if (!parsedCheck.valid || !parsedCheck.normalizedUrl) {
    return apiError(parsedCheck.error || 'Invalid URL.');
  }

  const start = Date.now();
  const isFigmaMake = (() => {
    try {
      const h = new URL(parsedCheck.normalizedUrl!).hostname.toLowerCase();
      return h.endsWith('.figma.site') || h === 'figma.site';
    } catch {
      return false;
    }
  })();

  try {
    const { finalUrl, response } = await resolveSafeRedirectUrl(parsedCheck.normalizedUrl, {
      method: 'GET',
      maxHops: 3,
      timeoutMs: 6000,
      headers: {
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
      },
    });

    if (!response) {
      return apiError('No response received from target URL.', {
        status: 500,
        extra: { url: parsedCheck.normalizedUrl, frameable: false, isFigmaMake },
      });
    }

    const { frameable, reason } = checkFrameability(response.headers);
    let title: string | undefined;
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('text/html') && response.body) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let collected = '';
      while (collected.length < 65536) {
        const { done, value } = await reader.read();
        if (done) break;
        collected += decoder.decode(value, { stream: true });
        if (collected.includes('</title>') || collected.includes('</head>')) break;
      }
      reader.cancel().catch(() => {});
      title = extractTitle(collected);
    }

    return apiSuccess({
      url: finalUrl.toString(),
      statusCode: response.status,
      title,
      responseTimeMs: Date.now() - start,
      frameable,
      frameBlockReason: reason,
      isFigmaMake,
    });
  } catch (err) {
    return apiError(safeErrorMessage(err, 'Unable to reach hosted website URL.'), {
      extra: { url: parsedCheck.normalizedUrl, frameable: false, isFigmaMake },
    });
  }
}

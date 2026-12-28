import { NextRequest } from 'next/server';
import { checkFrameability, extractTitle } from '@/server/urlSafety';
import { parseComparisonUrl } from '@/src/engine/figmaUrl';
import {
  apiError,
  apiSuccess,
  safeErrorMessage,
  zodErrorResponse,
} from '@/src/server/api/response';
import { guardApiRequest } from '@/src/server/security/requestGuard';
import { resolveSafeRedirectUrl } from '@/src/server/security/safeFetch';
import { readStreamTextPrefix } from '@/src/server/security/streamDownload';
import {
  MAX_STANDARD_JSON_BYTES,
  parseJsonBodyWithLimit,
  siteCheckSchema,
} from '@/src/server/validation/apiSchemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const denied = guardApiRequest(req);
  if (denied) return denied;

  const rawBody = await parseJsonBodyWithLimit(req, MAX_STANDARD_JSON_BYTES);
  if (!rawBody.ok) return rawBody.response;

  const parsedInput = siteCheckSchema.safeParse(rawBody.data);
  if (!parsedInput.success) return zodErrorResponse(parsedInput.error);

  const parsedCheck = parseComparisonUrl(parsedInput.data.url);
  if (!parsedCheck.valid || !parsedCheck.normalizedUrl) {
    return apiError(parsedCheck.error || 'Invalid URL.', { code: 'VALIDATION_ERROR' });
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
        status: 502,
        code: 'UPSTREAM_ERROR',
        extra: { url: parsedCheck.normalizedUrl, frameable: false, isFigmaMake },
      });
    }

    const { frameable, reason } = checkFrameability(response.headers);
    let title: string | undefined;
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('text/html') && response.body) {
      const htmlPrefix = await readStreamTextPrefix(response, 65_536);
      title = extractTitle(htmlPrefix);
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
      status: 400,
      code: 'UPSTREAM_ERROR',
      extra: { url: parsedCheck.normalizedUrl, frameable: false, isFigmaMake },
    });
  }
}

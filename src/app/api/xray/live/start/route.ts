import { NextRequest, NextResponse } from 'next/server';
import { startLiveSession } from '@/server/liveBrowserManager';
import { parseComparisonUrl } from '@/src/engine/figmaUrl';
import { apiError, safeErrorMessage, zodErrorResponse } from '@/src/server/api/response';
import { guardApiRequest } from '@/src/server/security/requestGuard';
import { resolveSafeRedirectUrl } from '@/src/server/security/safeFetch';
import {
  liveStartSchema,
  MAX_STANDARD_JSON_BYTES,
  parseJsonBodyWithLimit,
} from '@/src/server/validation/apiSchemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const denied = guardApiRequest(req);
  if (denied) return denied;

  const rawBody = await parseJsonBodyWithLimit(req, MAX_STANDARD_JSON_BYTES);
  if (!rawBody.ok) return rawBody.response;

  const parsedInput = liveStartSchema.safeParse(rawBody.data);
  if (!parsedInput.success) return zodErrorResponse(parsedInput.error);

  const parsed = parseComparisonUrl(parsedInput.data.url);
  if (!parsed.valid || !parsed.normalizedUrl) {
    return apiError(parsed.error || 'Enter a valid http(s) URL.', {
      code: 'VALIDATION_ERROR',
    });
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
      width: parsedInput.data.width,
      height: parsedInput.data.height,
      includeDom: parsedInput.data.includeDom ?? true,
    });

    return NextResponse.json(result);
  } catch (err) {
    return apiError(safeErrorMessage(err, 'Unable to start live browser session.'), {
      status: 400,
      code: 'UPSTREAM_ERROR',
    });
  }
}

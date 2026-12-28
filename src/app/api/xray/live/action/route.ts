import { NextRequest, NextResponse } from 'next/server';
import { performLiveAction } from '@/server/liveBrowserManager';
import { assertSafeExternalUrl } from '@/server/urlSafety';
import { parseComparisonUrl } from '@/src/engine/figmaUrl';
import { apiError, safeErrorMessage, zodErrorResponse } from '@/src/server/api/response';
import { guardApiRequest } from '@/src/server/security/requestGuard';
import {
  liveActionSchema,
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

  const parsedInput = liveActionSchema.safeParse(rawBody.data);
  if (!parsedInput.success) return zodErrorResponse(parsedInput.error);

  const input = parsedInput.data;

  try {
    let normalizedUrl: string | undefined;
    if (input.action === 'goto') {
      const parsed = parseComparisonUrl(input.url || '');
      if (!parsed.valid || !parsed.normalizedUrl) {
        return apiError(parsed.error || 'Enter a valid http(s) URL.', {
          status: 400,
          code: 'VALIDATION_ERROR',
        });
      }
      normalizedUrl = (await assertSafeExternalUrl(parsed.normalizedUrl)).toString();
    }

    const res = await performLiveAction({
      sessionId: input.sessionId,
      action: input.action,
      x: input.x,
      y: input.y,
      deltaX: input.deltaX,
      deltaY: input.deltaY,
      scrollToY: input.scrollToY,
      text: input.text,
      key: input.key,
      url: normalizedUrl,
      width: input.width,
      height: input.height,
      includeDom: Boolean(input.includeDom),
    });

    return NextResponse.json(res);
  } catch (err) {
    return apiError(safeErrorMessage(err, 'Live browser action failed.'), {
      status: 400,
      code: 'BAD_REQUEST',
    });
  }
}

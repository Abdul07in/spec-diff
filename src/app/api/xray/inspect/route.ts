import { NextRequest } from 'next/server';
import { inspectWebsiteDom } from '@/server/siteCapture';
import { parseComparisonUrl } from '@/src/engine/figmaUrl';
import {
  apiError,
  apiSuccess,
  safeErrorMessage,
  zodErrorResponse,
} from '@/src/server/api/response';
import { getBrowserJobQueue, JobQueueError } from '@/src/server/jobs/jobQueue';
import { assertSafeAuthConfig, normalizeAuthConfig } from '@/src/server/security/authConfig';
import { getWorkspaceKey, guardApiRequest } from '@/src/server/security/requestGuard';
import { resolveSafeRedirectUrl } from '@/src/server/security/safeFetch';
import {
  MAX_STANDARD_JSON_BYTES,
  parseJsonBodyWithLimit,
  xrayInspectSchema,
} from '@/src/server/validation/apiSchemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const denied = guardApiRequest(req);
  if (denied) return denied;

  const rawBody = await parseJsonBodyWithLimit(req, MAX_STANDARD_JSON_BYTES);
  if (!rawBody.ok) return rawBody.response;

  const parsedInput = xrayInspectSchema.safeParse(rawBody.data);
  if (!parsedInput.success) return zodErrorResponse(parsedInput.error);

  const { url, width, height, maxNodes, auth: rawAuth } = parsedInput.data;
  const parsedCheck = parseComparisonUrl(url);
  if (!parsedCheck.valid || !parsedCheck.normalizedUrl) {
    return apiError(parsedCheck.error || 'Enter a valid http(s) URL to inspect.', {
      code: 'VALIDATION_ERROR',
    });
  }

  try {
    const { finalUrl } = await resolveSafeRedirectUrl(parsedCheck.normalizedUrl, {
      method: 'HEAD',
      maxHops: 3,
      timeoutMs: 6000,
      headers: { 'User-Agent': 'SpecDiff-XRay/1.0' },
    });

    const auth = normalizeAuthConfig(rawAuth);
    await assertSafeAuthConfig(auth);

    const queue = getBrowserJobQueue();
    const { jobId, promise } = queue.enqueue(
      {
        kind: 'inspect',
        workspaceKey: getWorkspaceKey(req),
        targetUrl: finalUrl.toString(),
        timeoutMs: 45_000,
      },
      async (ctx) => {
        ctx.reportProgress(20);
        const snap = await inspectWebsiteDom({
          url: finalUrl.toString(),
          width,
          height,
          maxNodes,
          auth,
        });
        ctx.reportProgress(95);
        return snap;
      },
    );

    const snapshot = await promise;
    return apiSuccess({ jobId, snapshot });
  } catch (err) {
    if (err instanceof JobQueueError) {
      return apiError(err.message, { status: err.status, code: err.code });
    }
    return apiError(safeErrorMessage(err, 'Unable to inspect the target webpage.'), {
      status: 400,
      code: 'UPSTREAM_ERROR',
    });
  }
}

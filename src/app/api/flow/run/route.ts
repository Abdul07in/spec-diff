import { NextRequest, NextResponse } from 'next/server';
import { runAutomatedFlow } from '@/server/siteCapture';
import { assertSafeExternalUrl } from '@/server/urlSafety';
import { parseComparisonUrl } from '@/src/engine/figmaUrl';
import { validateFlowSteps } from '@/src/engine/flowHelpers';
import { apiError, safeErrorMessage, zodErrorResponse } from '@/src/server/api/response';
import { getBrowserJobQueue, JobQueueError } from '@/src/server/jobs/jobQueue';
import { assertSafeAuthConfig, normalizeAuthConfig } from '@/src/server/security/authConfig';
import { getWorkspaceKey, guardApiRequest } from '@/src/server/security/requestGuard';
import {
  flowRunSchema,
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

  const parsedInput = flowRunSchema.safeParse(rawBody.data);
  if (!parsedInput.success) return zodErrorResponse(parsedInput.error);

  const { baseUrl, width, height, steps, auth: rawAuth } = parsedInput.data;
  const parsed = parseComparisonUrl(baseUrl);
  if (!parsed.valid || !parsed.normalizedUrl) {
    return apiError(parsed.error || 'Enter a valid starting website URL.', {
      code: 'VALIDATION_ERROR',
    });
  }

  const validation = validateFlowSteps(steps);
  if (validation.ok === false) {
    return apiError(validation.error, { code: 'VALIDATION_ERROR' });
  }

  try {
    const safeBase = await assertSafeExternalUrl(parsed.normalizedUrl);

    for (const step of validation.steps) {
      if (step.action === 'goto' && step.url?.trim()) {
        await assertSafeExternalUrl(step.url.trim());
      }
    }

    const auth = normalizeAuthConfig(rawAuth);
    await assertSafeAuthConfig(auth);

    const queue = getBrowserJobQueue();
    const { jobId, promise } = queue.enqueue(
      {
        kind: 'flow',
        workspaceKey: getWorkspaceKey(req),
        targetUrl: safeBase.toString(),
        timeoutMs: 90_000,
      },
      async (ctx) => {
        ctx.reportProgress(15);
        const res = await runAutomatedFlow({
          baseUrl: safeBase.toString(),
          width: width ?? 1280,
          height: height ?? 760,
          steps: validation.steps,
          auth,
        });
        ctx.reportProgress(95);
        return res;
      },
    );

    const result = await promise;
    return NextResponse.json({ ...result, jobId }, { status: result.ok ? 200 : 422 });
  } catch (err) {
    if (err instanceof JobQueueError) {
      return apiError(err.message, { status: err.status, code: err.code });
    }
    return apiError(safeErrorMessage(err, 'Unable to execute automated flow.'), {
      status: 400,
      code: 'UPSTREAM_ERROR',
    });
  }
}

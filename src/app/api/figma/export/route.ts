import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';
import {
  getFigmaSessionAsync,
  SESSION_COOKIE_NAME,
} from '@/server/oauthHelpers';
import { isAllowedFigmaImageHost } from '@/server/urlSafety';
import { parseComparisonUrl } from '@/src/engine/figmaUrl';
import {
  apiError,
  apiSuccess,
  safeErrorMessage,
  zodErrorResponse,
} from '@/src/server/api/response';
import { serverEnv } from '@/src/server/env';
import { guardApiRequest } from '@/src/server/security/requestGuard';
import {
  DownloadLimitError,
  streamDownloadWithLimit,
} from '@/src/server/security/streamDownload';
import {
  figmaExportSchema,
  MAX_STANDARD_JSON_BYTES,
  parseJsonBodyWithLimit,
} from '@/src/server/validation/apiSchemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_FIGMA_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

export async function POST(req: NextRequest) {
  const denied = guardApiRequest(req);
  if (denied) return denied;

  const cookieStore = await cookies();
  const sid = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const oauthSession = await getFigmaSessionAsync(sid);
  const serverToken = serverEnv.figmaAccessToken;

  if (!oauthSession && !serverToken) {
    return apiError(
      'Connect your Figma account in Settings (or configure server-side FIGMA_ACCESS_TOKEN), or upload a PNG/JPG/WebP export.',
      { status: 401, code: 'AUTH_REQUIRED' },
    );
  }

  const rawBody = await parseJsonBodyWithLimit(req, MAX_STANDARD_JSON_BYTES);
  if (!rawBody.ok) return rawBody.response;

  const parsedInput = figmaExportSchema.safeParse(rawBody.data);
  if (!parsedInput.success) return zodErrorResponse(parsedInput.error);

  const parsed = parseComparisonUrl(parsedInput.data.url);
  if (!parsed.valid || !parsed.fileKey) {
    return apiError(parsed.error || 'Please provide a valid Figma design or frame URL.', {
      code: 'VALIDATION_ERROR',
    });
  }

  if (!parsed.nodeId) {
    return apiError(
      'Include a specific frame node-id in the Figma URL (Right-click frame → Copy link).',
      { code: 'VALIDATION_ERROR' },
    );
  }

  try {
    const apiUrl = new URL(
      `https://api.figma.com/v1/images/${encodeURIComponent(parsed.fileKey)}`,
    );
    apiUrl.searchParams.set('ids', parsed.nodeId);
    apiUrl.searchParams.set('format', 'png');
    apiUrl.searchParams.set('scale', '1');

    const authHeaders: Record<string, string> = oauthSession
      ? { Authorization: `Bearer ${oauthSession.accessToken}` }
      : { 'X-Figma-Token': serverToken! };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    let figmaResp: Response;
    try {
      figmaResp = await fetch(apiUrl.toString(), {
        headers: authHeaders,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (!figmaResp.ok) {
      return apiError(
        `Figma API returned HTTP ${figmaResp.status}. Verify the frame link and account access permissions.`,
        { status: figmaResp.status >= 400 && figmaResp.status < 600 ? figmaResp.status : 502, code: 'UPSTREAM_ERROR' },
      );
    }

    const payload = (await figmaResp.json()) as {
      images?: Record<string, string | null>;
      err?: string;
    };
    const imageUrl = payload.images?.[parsed.nodeId];
    if (!imageUrl || !isAllowedFigmaImageHost(imageUrl)) {
      return apiError(
        payload.err || 'Figma did not return a rendered image for that node ID.',
        { status: 404, code: 'NOT_FOUND' },
      );
    }

    const downloaded = await streamDownloadWithLimit(imageUrl, {
      maxBytes: MAX_FIGMA_IMAGE_BYTES,
      timeoutMs: 12_000,
      allowedContentTypes: ['image/'],
      validateUrl: (candidate) => isAllowedFigmaImageHost(candidate),
    });

    const base64 = downloaded.buffer.toString('base64');
    return apiSuccess({
      fileKey: parsed.fileKey,
      nodeId: parsed.nodeId,
      dataUrl: `data:${downloaded.contentType};base64,${base64}`,
    });
  } catch (err) {
    if (err instanceof DownloadLimitError) {
      return apiError(err.message, { status: err.status, code: err.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'UPSTREAM_ERROR' });
    }
    return apiError(safeErrorMessage(err, 'Unable to export Figma frame.'), {
      status: 502,
      code: 'UPSTREAM_ERROR',
    });
  }
}

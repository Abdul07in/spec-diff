import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';
import {
  getFigmaSession,
  isAllowedRequestOrigin,
  SESSION_COOKIE_NAME,
} from '@/server/oauthHelpers';
import { isAllowedFigmaImageHost } from '@/server/urlSafety';
import { parseComparisonUrl } from '@/src/engine/figmaUrl';
import { apiError, apiSuccess, safeErrorMessage } from '@/src/server/api/response';
import { serverEnv } from '@/src/server/env';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const cookieStore = await cookies();
  const sid = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const oauthSession = getFigmaSession(sid);
  const serverToken = serverEnv.figmaAccessToken;

  if (oauthSession && !isAllowedRequestOrigin(req.headers.get('origin') ?? undefined)) {
    return apiError('Forbidden origin', { status: 403 });
  }

  if (!oauthSession && !serverToken) {
    return apiError(
      'Connect your Figma account in Settings (or configure server-side FIGMA_ACCESS_TOKEN), or upload a PNG/JPG/WebP export.',
      { status: 401 },
    );
  }

  const body = (await req.json().catch(() => ({}))) as { url?: unknown };
  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
  const parsed = parseComparisonUrl(rawUrl);
  if (!parsed.valid || !parsed.fileKey) {
    return apiError(parsed.error || 'Please provide a valid Figma design or frame URL.');
  }

  if (!parsed.nodeId) {
    return apiError(
      'Include a specific frame node-id in the Figma URL (Right-click frame → Copy link).',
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
    const timer = setTimeout(() => controller.abort(), 12000);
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
        { status: figmaResp.status },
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
        { status: 404 },
      );
    }

    const imgController = new AbortController();
    const imgTimer = setTimeout(() => imgController.abort(), 12000);
    let imgResp: Response;
    try {
      imgResp = await fetch(imageUrl, { signal: imgController.signal });
    } finally {
      clearTimeout(imgTimer);
    }

    const contentType = imgResp.headers.get('content-type') || 'image/png';
    if (!imgResp.ok || !contentType.startsWith('image/')) {
      return apiError('Failed to download rendered Figma image.', { status: 500 });
    }

    const arrayBuffer = await imgResp.arrayBuffer();
    if (arrayBuffer.byteLength > 10 * 1024 * 1024) {
      return apiError('Exported Figma image exceeds 10 MB limit.', { status: 413 });
    }

    const base64 = Buffer.from(arrayBuffer).toString('base64');
    return apiSuccess({
      fileKey: parsed.fileKey,
      nodeId: parsed.nodeId,
      dataUrl: `data:${contentType};base64,${base64}`,
    });
  } catch (err) {
    return apiError(safeErrorMessage(err, 'Unable to export Figma frame.'), { status: 500 });
  }
}

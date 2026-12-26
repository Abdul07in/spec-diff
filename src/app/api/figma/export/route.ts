import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import {
  getFigmaSession,
  isAllowedRequestOrigin,
  SESSION_COOKIE_NAME,
} from '@/server/oauthHelpers';
import { isAllowedFigmaImageHost } from '@/server/urlSafety';
import { parseComparisonUrl } from '@/src/engine/figmaUrl';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const cookieStore = await cookies();
  const sid = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const oauthSession = getFigmaSession(sid);
  const serverToken = process.env['FIGMA_ACCESS_TOKEN']?.trim();

  if (oauthSession && !isAllowedRequestOrigin(req.headers.get('origin') ?? undefined)) {
    return NextResponse.json({ ok: false, error: 'Forbidden origin' }, { status: 403 });
  }

  if (!oauthSession && !serverToken) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Connect your Figma account in Settings (or configure server-side FIGMA_ACCESS_TOKEN), or upload a PNG/JPG/WebP export.',
      },
      { status: 401 },
    );
  }

  const body = (await req.json().catch(() => ({}))) as { url?: unknown };
  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
  const parsed = parseComparisonUrl(rawUrl);
  if (!parsed.valid || !parsed.fileKey) {
    return NextResponse.json(
      { ok: false, error: parsed.error || 'Please provide a valid Figma design or frame URL.' },
      { status: 400 },
    );
  }

  if (!parsed.nodeId) {
    return NextResponse.json(
      {
        ok: false,
        error: 'Include a specific frame node-id in the Figma URL (Right-click frame → Copy link).',
      },
      { status: 400 },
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
      return NextResponse.json(
        {
          ok: false,
          error: `Figma API returned HTTP ${figmaResp.status}. Verify the frame link and account access permissions.`,
        },
        { status: figmaResp.status },
      );
    }

    const payload = (await figmaResp.json()) as {
      images?: Record<string, string | null>;
      err?: string;
    };
    const imageUrl = payload.images?.[parsed.nodeId];
    if (!imageUrl || !isAllowedFigmaImageHost(imageUrl)) {
      return NextResponse.json(
        {
          ok: false,
          error: payload.err || 'Figma did not return a rendered image for that node ID.',
        },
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
      return NextResponse.json(
        { ok: false, error: 'Failed to download rendered Figma image.' },
        { status: 500 },
      );
    }

    const arrayBuffer = await imgResp.arrayBuffer();
    if (arrayBuffer.byteLength > 10 * 1024 * 1024) {
      return NextResponse.json(
        { ok: false, error: 'Exported Figma image exceeds 10 MB limit.' },
        { status: 413 },
      );
    }

    const base64 = Buffer.from(arrayBuffer).toString('base64');
    return NextResponse.json({
      ok: true,
      fileKey: parsed.fileKey,
      nodeId: parsed.nodeId,
      dataUrl: `data:${contentType};base64,${base64}`,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to export Figma frame.',
      },
      { status: 500 },
    );
  }
}

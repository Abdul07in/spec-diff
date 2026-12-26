import { NextRequest, NextResponse } from 'next/server';
import {
  assertSafeExternalUrl,
  checkFrameability,
  extractTitle,
} from '@/server/urlSafety';
import { parseComparisonUrl } from '@/src/engine/figmaUrl';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { url?: unknown };
  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
  const parsedCheck = parseComparisonUrl(rawUrl);
  if (!parsedCheck.valid || !parsedCheck.normalizedUrl) {
    return NextResponse.json(
      { ok: false, error: parsedCheck.error || 'Invalid URL.' },
      { status: 400 },
    );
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
    let currentUrl = await assertSafeExternalUrl(parsedCheck.normalizedUrl);
    let response: Response | null = null;

    for (let hop = 0; hop < 3; hop++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      try {
        response = await fetch(currentUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent': 'SpecDiff-Inspector/1.0',
            Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
          },
        });
      } finally {
        clearTimeout(timer);
      }

      if (
        response.status >= 300 &&
        response.status < 400 &&
        response.headers.get('location')
      ) {
        const next = new URL(response.headers.get('location')!, currentUrl);
        currentUrl = await assertSafeExternalUrl(next.toString());
        continue;
      }
      break;
    }

    if (!response) {
      return NextResponse.json(
        {
          ok: false,
          url: parsedCheck.normalizedUrl,
          frameable: false,
          isFigmaMake,
          error: 'No response received from target URL.',
        },
        { status: 500 },
      );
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

    return NextResponse.json({
      ok: true,
      url: currentUrl.toString(),
      statusCode: response.status,
      title,
      responseTimeMs: Date.now() - start,
      frameable,
      frameBlockReason: reason,
      isFigmaMake,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to reach hosted website URL.';
    return NextResponse.json(
      {
        ok: false,
        url: parsedCheck.normalizedUrl,
        frameable: false,
        isFigmaMake,
        error: message,
      },
      { status: 400 },
    );
  }
}

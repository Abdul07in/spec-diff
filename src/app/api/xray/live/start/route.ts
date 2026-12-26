import { NextRequest, NextResponse } from 'next/server';
import { startLiveSession } from '@/server/liveBrowserManager';
import { assertSafeExternalUrl } from '@/server/urlSafety';
import { parseComparisonUrl } from '@/src/engine/figmaUrl';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as {
    url?: unknown;
    width?: unknown;
    height?: unknown;
    includeDom?: unknown;
  };

  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
  const parsed = parseComparisonUrl(rawUrl);
  if (!parsed.valid || !parsed.normalizedUrl) {
    return NextResponse.json(
      { ok: false, error: parsed.error || 'Enter a valid http(s) URL.' },
      { status: 400 },
    );
  }

  try {
    let currentUrl = await assertSafeExternalUrl(parsed.normalizedUrl);
    for (let hop = 0; hop < 3; hop++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const resp = await fetch(currentUrl.toString(), {
          method: 'HEAD',
          redirect: 'manual',
          signal: controller.signal,
          headers: { 'User-Agent': 'SpecDiff-LiveView/1.0' },
        });
        if (resp.status >= 300 && resp.status < 400 && resp.headers.get('location')) {
          const next = new URL(resp.headers.get('location')!, currentUrl);
          currentUrl = await assertSafeExternalUrl(next.toString());
          continue;
        }
        break;
      } catch {
        break;
      } finally {
        clearTimeout(timer);
      }
    }

    const result = await startLiveSession({
      url: currentUrl.toString(),
      width: typeof body.width === 'number' ? body.width : undefined,
      height: typeof body.height === 'number' ? body.height : undefined,
      includeDom: typeof body.includeDom === 'boolean' ? body.includeDom : true,
    });

    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to start live browser session.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

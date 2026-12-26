import { NextRequest, NextResponse } from 'next/server';
import { performLiveAction, type LiveActionInput } from '@/server/liveBrowserManager';
import { assertSafeExternalUrl } from '@/server/urlSafety';
import { parseComparisonUrl } from '@/src/engine/figmaUrl';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_ACTIONS = new Set<LiveActionInput['action']>([
  'frame',
  'scroll',
  'click',
  'type',
  'key',
  'goto',
  'back',
  'forward',
  'reload',
  'resize',
  'inspect',
  'close',
]);

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as Partial<LiveActionInput>;
  const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
  const action = body.action;

  if (!sessionId || !action || !VALID_ACTIONS.has(action)) {
    return NextResponse.json(
      { ok: false, error: 'Missing or invalid live session action.' },
      { status: 400 },
    );
  }

  try {
    let normalizedUrl: string | undefined;
    if (action === 'goto') {
      const parsed = parseComparisonUrl(typeof body.url === 'string' ? body.url.trim() : '');
      if (!parsed.valid || !parsed.normalizedUrl) {
        return NextResponse.json(
          { ok: false, error: parsed.error || 'Enter a valid http(s) URL.' },
          { status: 400 },
        );
      }
      normalizedUrl = (await assertSafeExternalUrl(parsed.normalizedUrl)).toString();
    }

    const res = await performLiveAction({
      sessionId,
      action,
      x: typeof body.x === 'number' ? body.x : undefined,
      y: typeof body.y === 'number' ? body.y : undefined,
      deltaX: typeof body.deltaX === 'number' ? body.deltaX : undefined,
      deltaY: typeof body.deltaY === 'number' ? body.deltaY : undefined,
      scrollToY: typeof body.scrollToY === 'number' ? body.scrollToY : undefined,
      text: typeof body.text === 'string' ? body.text : undefined,
      key: typeof body.key === 'string' ? body.key : undefined,
      url: normalizedUrl,
      width: typeof body.width === 'number' ? body.width : undefined,
      height: typeof body.height === 'number' ? body.height : undefined,
      includeDom: Boolean(body.includeDom),
    });

    return NextResponse.json(res);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Live browser action failed.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

import crypto from 'node:crypto';
import {
  applyAuthConfig,
  launchBrowserSession,
  navigateSafe,
  type CdpSession,
} from './cdpBrowser';
import { findHeadlessBrowserBinary } from './siteCapture';
import { assertSafeExternalUrl } from './urlSafety';
import { extractDomSnapshotInPage } from '@/src/utils/xrayDomExtractor';
import type { AuthConfig } from '@/src/types/diff';
import type {
  LiveBrowserResponse,
  LiveScrollState,
  XRaySnapshot,
} from '@/src/types/xray';

const MAX_LIVE_SESSIONS = 2;
const SESSION_IDLE_TTL_MS = 3 * 60_000;

const ALLOWED_KEYS = new Set([
  'Enter',
  'Backspace',
  'Delete',
  'Tab',
  'Escape',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  ' ',
]);

interface LiveSession {
  id: string;
  session: CdpSession;
  cleanup: () => Promise<void>;
  width: number;
  height: number;
  lastUrl: string;
  lastUsedAt: number;
  queue: Promise<unknown>;
}

const g = globalThis as typeof globalThis & {
  __specDiffLiveSessions?: Map<string, LiveSession>;
  __specDiffLiveSweepStarted?: boolean;
};

function getRegistry(): Map<string, LiveSession> {
  if (!g.__specDiffLiveSessions) {
    g.__specDiffLiveSessions = new Map<string, LiveSession>();
  }
  if (!g.__specDiffLiveSweepStarted) {
    g.__specDiffLiveSweepStarted = true;
    const timer = setInterval(() => {
      void sweepExpiredSessions();
    }, 30_000);
    if (typeof timer.unref === 'function') timer.unref();
  }
  return g.__specDiffLiveSessions;
}

async function sweepExpiredSessions(): Promise<void> {
  const reg = g.__specDiffLiveSessions;
  if (!reg) return;
  const now = Date.now();
  const expired: string[] = [];
  for (const [id, entry] of reg) {
    if (now - entry.lastUsedAt > SESSION_IDLE_TTL_MS) {
      expired.push(id);
    }
  }
  for (const id of expired) {
    await closeLiveSession(id);
  }
}

export async function closeLiveSession(sessionId: string): Promise<void> {
  const reg = getRegistry();
  const entry = reg.get(sessionId);
  if (!entry) return;
  reg.delete(sessionId);
  await entry.cleanup().catch(() => {});
}

export async function closeAllLiveSessions(): Promise<void> {
  const reg = g.__specDiffLiveSessions;
  if (!reg) return;
  const entries = Array.from(reg.values());
  reg.clear();
  await Promise.allSettled(entries.map((entry) => entry.cleanup()));
}

function clampViewport(width?: number, height?: number): { width: number; height: number } {
  const w = Number(width);
  const h = Number(height);
  return {
    width: Number.isFinite(w) ? Math.min(1920, Math.max(320, Math.round(w))) : 1280,
    height: Number.isFinite(h) ? Math.min(1200, Math.max(400, Math.round(h))) : 800,
  };
}

function enqueue<T>(entry: LiveSession, task: () => Promise<T>): Promise<T> {
  const next = entry.queue.then(task, task);
  entry.queue = next.catch(() => {});
  return next;
}

async function readPageState(entry: LiveSession): Promise<{
  url: string;
  title: string;
  canGoBack: boolean;
  canGoForward: boolean;
  scroll: LiveScrollState;
}> {
  const [info, history] = await Promise.all([
    entry.session
      .evaluate<{
        url: string;
        title: string;
        scrollX: number;
        scrollY: number;
        scrollWidth: number;
        scrollHeight: number;
        viewportWidth: number;
        viewportHeight: number;
      }>(
        `(() => ({
          url: window.location.href,
          title: document.title || window.location.hostname || 'Untitled',
          scrollX: Math.round(window.scrollX || 0),
          scrollY: Math.round(window.scrollY || 0),
          scrollWidth: Math.max(window.innerWidth, document.documentElement.scrollWidth || 0),
          scrollHeight: Math.max(window.innerHeight, document.documentElement.scrollHeight || 0),
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
        }))()`,
        4000,
      )
      .catch(() => ({
        url: entry.lastUrl,
        title: 'Untitled',
        scrollX: 0,
        scrollY: 0,
        scrollWidth: entry.width,
        scrollHeight: entry.height,
        viewportWidth: entry.width,
        viewportHeight: entry.height,
      })),
    entry.session
      .send<{ currentIndex?: number; entries?: Array<{ id: number; url: string }> }>(
        'Page.getNavigationHistory',
      )
      .catch(() => ({ currentIndex: 0, entries: [] })),
  ]);

  const idx = history.currentIndex ?? 0;
  const total = history.entries?.length ?? 0;

  return {
    url: info.url || entry.lastUrl,
    title: info.title || 'Untitled',
    canGoBack: idx > 0,
    canGoForward: idx < total - 1,
    scroll: {
      scrollX: info.scrollX,
      scrollY: info.scrollY,
      scrollWidth: info.scrollWidth,
      scrollHeight: info.scrollHeight,
      viewportWidth: info.viewportWidth,
      viewportHeight: info.viewportHeight,
    },
  };
}

async function captureFrameDataUrl(entry: LiveSession, quality = 74): Promise<string> {
  const shot = await entry.session.send<{ data?: string }>(
    'Page.captureScreenshot',
    {
      format: 'jpeg',
      quality,
      fromSurface: true,
    },
    12_000,
  );
  if (!shot.data) {
    throw new Error('Browser returned an empty frame.');
  }
  return `data:image/jpeg;base64,${shot.data}`;
}

async function extractViewportSnapshot(
  entry: LiveSession,
  frameDataUrl: string,
  startedAt: number,
  maxNodes = 650,
): Promise<XRaySnapshot> {
  const extractorSource = extractDomSnapshotInPage.toString();
  const extracted = await entry.session.evaluate<
    Omit<XRaySnapshot, 'source' | 'screenshotDataUrl' | 'durationMs'>
  >(
    `(${extractorSource})(${JSON.stringify({
      maxNodes: Math.min(900, Math.max(100, maxNodes)),
      maxHtmlLength: 10000,
      viewportRelative: true,
    })})`,
    14_000,
  );

  return {
    ...extracted,
    viewport: { width: entry.width, height: entry.height },
    documentSize: { width: entry.width, height: entry.height },
    source: 'remote-cdp',
    screenshotDataUrl: frameDataUrl,
    durationMs: Date.now() - startedAt,
  };
}

async function buildResponse(
  entry: LiveSession,
  includeDom: boolean,
  startedAt: number,
): Promise<LiveBrowserResponse> {
  entry.lastUsedAt = Date.now();
  const [state, frameDataUrl] = await Promise.all([
    readPageState(entry),
    captureFrameDataUrl(entry, includeDom ? 85 : 72),
  ]);
  entry.lastUrl = state.url;

  let snapshot: XRaySnapshot | undefined;
  if (includeDom) {
    snapshot = await extractViewportSnapshot(entry, frameDataUrl, startedAt).catch(() => undefined);
  }

  return {
    ok: true,
    sessionId: entry.id,
    url: state.url,
    title: state.title,
    canGoBack: state.canGoBack,
    canGoForward: state.canGoForward,
    scroll: state.scroll,
    frameDataUrl,
    snapshot,
  };
}

async function verifyCurrentUrlSafe(entry: LiveSession): Promise<void> {
  const href = await entry.session
    .evaluate<string>('window.location.href', 3000)
    .catch(() => '');
  if (!href || href === 'about:blank') return;
  try {
    await assertSafeExternalUrl(href);
    entry.lastUrl = href;
  } catch {
    // Redirected to a blocked private/local destination: return to last safe URL
    if (entry.lastUrl && entry.lastUrl !== href) {
      await navigateSafe(entry.session, entry.lastUrl).catch(() => {});
    }
    throw new Error('Blocked navigation to a restricted internal or non-HTTP address.');
  }
}

export async function startLiveSession(options: {
  url: string;
  width?: number;
  height?: number;
  auth?: AuthConfig;
  includeDom?: boolean;
}): Promise<LiveBrowserResponse> {
  const startedAt = Date.now();
  const binary = findHeadlessBrowserBinary();
  if (!binary) {
    throw new Error('Live browser viewing is unavailable in this environment.');
  }

  await sweepExpiredSessions();
  const reg = getRegistry();

  // Evict least-recently-used session if pool is full so users never get deadlocked
  while (reg.size >= MAX_LIVE_SESSIONS) {
    let oldestId: string | null = null;
    let oldestTs = Infinity;
    for (const [id, entry] of reg) {
      if (entry.lastUsedAt < oldestTs) {
        oldestTs = entry.lastUsedAt;
        oldestId = id;
      }
    }
    if (!oldestId) break;
    await closeLiveSession(oldestId);
  }

  const { width, height } = clampViewport(options.width, options.height);
  const { session, cleanup } = await launchBrowserSession(binary, width, height);

  const id = crypto.randomUUID();
  const entry: LiveSession = {
    id,
    session,
    cleanup,
    width,
    height,
    lastUrl: options.url,
    lastUsedAt: Date.now(),
    queue: Promise.resolve(),
  };
  reg.set(id, entry);

  try {
    await applyAuthConfig(session, options.url, options.auth);
    entry.lastUrl = await navigateSafe(session, options.url);
    return await buildResponse(entry, options.includeDom ?? true, startedAt);
  } catch (err) {
    await closeLiveSession(id);
    throw err;
  }
}

export interface LiveActionInput {
  sessionId: string;
  action:
    | 'frame'
    | 'scroll'
    | 'click'
    | 'type'
    | 'key'
    | 'goto'
    | 'back'
    | 'forward'
    | 'reload'
    | 'resize'
    | 'inspect'
    | 'close';
  x?: number;
  y?: number;
  deltaX?: number;
  deltaY?: number;
  scrollToY?: number;
  text?: string;
  key?: string;
  url?: string;
  width?: number;
  height?: number;
  includeDom?: boolean;
}

export async function performLiveAction(
  input: LiveActionInput,
): Promise<LiveBrowserResponse | { ok: true; closed: true }> {
  if (input.action === 'close') {
    await closeLiveSession(input.sessionId);
    return { ok: true, closed: true };
  }

  await sweepExpiredSessions();
  const reg = getRegistry();
  const entry = reg.get(input.sessionId);
  if (!entry) {
    throw new Error('Live browser session expired or closed. Click Start Live View to reconnect.');
  }

  return enqueue(entry, async () => {
    const startedAt = Date.now();
    entry.lastUsedAt = startedAt;

    switch (input.action) {
      case 'frame':
        return buildResponse(entry, Boolean(input.includeDom), startedAt);

      case 'scroll': {
        if (typeof input.scrollToY === 'number' && Number.isFinite(input.scrollToY)) {
          const y = Math.max(0, Math.round(input.scrollToY));
          await entry.session.evaluate(`window.scrollTo(0, ${y})`, 4000);
        } else {
          const dx = Number.isFinite(input.deltaX) ? Math.max(-2400, Math.min(2400, Math.round(input.deltaX!))) : 0;
          const dy = Number.isFinite(input.deltaY) ? Math.max(-2400, Math.min(2400, Math.round(input.deltaY!))) : 0;
          const cx = Number.isFinite(input.x) ? Math.max(0, Math.min(entry.width, input.x!)) : Math.round(entry.width / 2);
          const cy = Number.isFinite(input.y) ? Math.max(0, Math.min(entry.height, input.y!)) : Math.round(entry.height / 2);
          await entry.session.send('Input.dispatchMouseEvent', {
            type: 'mouseWheel',
            x: cx,
            y: cy,
            deltaX: dx,
            deltaY: dy,
          });
        }
        await new Promise((r) => setTimeout(r, 120));
        return buildResponse(entry, Boolean(input.includeDom), startedAt);
      }

      case 'click': {
        const cx = Number.isFinite(input.x) ? Math.max(0, Math.min(entry.width, input.x!)) : 0;
        const cy = Number.isFinite(input.y) ? Math.max(0, Math.min(entry.height, input.y!)) : 0;

        // Track if a full page navigation triggers on click
        const loadPromise = entry.session.waitForEvent('Page.loadEventFired', 2200);
        await entry.session.send('Input.dispatchMouseEvent', {
          type: 'mouseMoved',
          x: cx,
          y: cy,
        });
        await entry.session.send('Input.dispatchMouseEvent', {
          type: 'mousePressed',
          x: cx,
          y: cy,
          button: 'left',
          clickCount: 1,
        });
        await entry.session.send('Input.dispatchMouseEvent', {
          type: 'mouseReleased',
          x: cx,
          y: cy,
          button: 'left',
          clickCount: 1,
        });

        await Promise.race([loadPromise, new Promise((r) => setTimeout(r, 450))]);
        await verifyCurrentUrlSafe(entry);
        return buildResponse(entry, Boolean(input.includeDom), startedAt);
      }

      case 'type': {
        const text = typeof input.text === 'string' ? input.text.slice(0, 200) : '';
        if (text) {
          await entry.session.send('Input.insertText', { text });
          await new Promise((r) => setTimeout(r, 100));
        }
        return buildResponse(entry, Boolean(input.includeDom), startedAt);
      }

      case 'key': {
        const key = typeof input.key === 'string' ? input.key : '';
        if (!ALLOWED_KEYS.has(key)) {
          throw new Error('Unsupported key.');
        }
        const loadPromise =
          key === 'Enter'
            ? entry.session.waitForEvent('Page.loadEventFired', 1800)
            : Promise.resolve({});
        await entry.session.send('Input.dispatchKeyEvent', { type: 'keyDown', key });
        await entry.session.send('Input.dispatchKeyEvent', { type: 'keyUp', key });
        await Promise.race([loadPromise, new Promise((r) => setTimeout(r, key === 'Enter' ? 450 : 120))]);
        await verifyCurrentUrlSafe(entry);
        return buildResponse(entry, Boolean(input.includeDom), startedAt);
      }

      case 'goto': {
        const raw = (input.url || '').trim();
        if (!raw) throw new Error('Enter a valid URL.');
        entry.lastUrl = await navigateSafe(entry.session, raw);
        return buildResponse(entry, true, startedAt);
      }

      case 'back':
      case 'forward': {
        const history = await entry.session.send<{
          currentIndex?: number;
          entries?: Array<{ id: number; url: string }>;
        }>('Page.getNavigationHistory');
        const entries = history.entries ?? [];
        const currentIdx = history.currentIndex ?? 0;
        const targetIdx = input.action === 'back' ? currentIdx - 1 : currentIdx + 1;
        const target = entries[targetIdx];
        if (target) {
          await assertSafeExternalUrl(target.url);
          const loadPromise = entry.session.waitForEvent('Page.loadEventFired', 4000);
          await entry.session.send('Page.navigateToHistoryEntry', { entryId: target.id });
          await Promise.race([loadPromise, new Promise((r) => setTimeout(r, 800))]);
          await verifyCurrentUrlSafe(entry);
        }
        return buildResponse(entry, true, startedAt);
      }

      case 'reload': {
        const loadPromise = entry.session.waitForEvent('Page.loadEventFired', 6000);
        await entry.session.send('Page.reload', { ignoreCache: false });
        await Promise.race([loadPromise, new Promise((r) => setTimeout(r, 1000))]);
        await verifyCurrentUrlSafe(entry);
        return buildResponse(entry, true, startedAt);
      }

      case 'resize': {
        const { width, height } = clampViewport(input.width, input.height);
        entry.width = width;
        entry.height = height;
        await entry.session.send('Emulation.setDeviceMetricsOverride', {
          width,
          height,
          deviceScaleFactor: 1,
          mobile: width <= 480,
        });
        await new Promise((r) => setTimeout(r, 180));
        return buildResponse(entry, true, startedAt);
      }

      case 'inspect':
      default:
        return buildResponse(entry, true, startedAt);
    }
  });
}

import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { assertSafeExternalUrl, isSafeNavigationUrl } from './urlSafety';
import {
  clampFullPageDimensions,
  sanitizeFlowStepForLog,
} from '@/src/engine/flowHelpers';
import { extractDomSnapshotInPage } from '@/src/utils/xrayDomExtractor';
import type {
  AuthConfig,
  FlowCheckpoint,
  FlowRunResult,
  FlowStep,
  FlowStepResult,
} from '@/src/types/diff';
import type { XRaySnapshot } from '@/src/types/xray';

const MAX_CAPTURE_BYTES = 8 * 1024 * 1024;
const LAUNCH_TIMEOUT_MS = 12_000;
const NAV_TIMEOUT_MS = 18_000;

const FORBIDDEN_HEADERS = new Set([
  'host',
  'content-length',
  'connection',
  'keep-alive',
  'transfer-encoding',
  'upgrade',
  'proxy-authorization',
  'origin',
  'referer',
]);

interface PendingCommand {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface CdpMessage {
  id?: number;
  method?: string;
  params?: Record<string, unknown>;
  result?: unknown;
  error?: { message?: string };
}

export class CdpSession {
  private ws: WebSocket;
  private nextId = 1;
  private pending = new Map<number, PendingCommand>();
  private eventListeners = new Map<string, Set<(params: Record<string, unknown>) => void>>();
  private closed = false;

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as CdpMessage;
        if (typeof msg.id === 'number') {
          const entry = this.pending.get(msg.id);
          if (!entry) return;
          this.pending.delete(msg.id);
          clearTimeout(entry.timer);
          if (msg.error) {
            entry.reject(new Error(msg.error.message || 'Browser command failed.'));
          } else {
            entry.resolve(msg.result);
          }
          return;
        }
        if (msg.method) {
          const listeners = this.eventListeners.get(msg.method);
          if (listeners) {
            for (const fn of listeners) fn(msg.params ?? {});
          }
        }
      } catch {
        // Ignore malformed CDP frames
      }
    });

    ws.addEventListener('close', () => {
      this.closed = true;
      for (const [, entry] of this.pending) {
        clearTimeout(entry.timer);
        entry.reject(new Error('Browser session closed unexpectedly.'));
      }
      this.pending.clear();
    });
  }

  static async connect(wsUrl: string): Promise<CdpSession> {
    const ws = new WebSocket(wsUrl);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error('Timed out connecting to headless browser debugger.'));
      }, 8000);
      ws.addEventListener('open', () => {
        clearTimeout(timer);
        resolve();
      });
      ws.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('Failed to connect to headless browser debugger.'));
      });
    });
    return new CdpSession(ws);
  }

  send<T = unknown>(
    method: string,
    params: Record<string, unknown> = {},
    timeoutMs = 20_000,
  ): Promise<T> {
    if (this.closed) {
      return Promise.reject(new Error('Browser session is closed.'));
    }
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Browser command timed out (${method}).`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: resolve as (v: unknown) => void,
        reject,
        timer,
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  waitForEvent(eventName: string, timeoutMs: number): Promise<Record<string, unknown>> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.off(eventName, handler);
        resolve({});
      }, timeoutMs);
      const handler = (params: Record<string, unknown>) => {
        clearTimeout(timer);
        this.off(eventName, handler);
        resolve(params);
      };
      this.on(eventName, handler);
    });
  }

  on(eventName: string, fn: (params: Record<string, unknown>) => void) {
    let set = this.eventListeners.get(eventName);
    if (!set) {
      set = new Set();
      this.eventListeners.set(eventName, set);
    }
    set.add(fn);
  }

  off(eventName: string, fn: (params: Record<string, unknown>) => void) {
    this.eventListeners.get(eventName)?.delete(fn);
  }

  async evaluate<T = unknown>(expression: string, timeoutMs = 12_000): Promise<T> {
    const res = await this.send<{
      result?: { value?: T };
      exceptionDetails?: { text?: string; exception?: { description?: string } };
    }>(
      'Runtime.evaluate',
      {
        expression,
        awaitPromise: true,
        returnByValue: true,
      },
      timeoutMs,
    );
    if (res.exceptionDetails) {
      const msg =
        res.exceptionDetails.exception?.description ||
        res.exceptionDetails.text ||
        'Page script error';
      throw new Error(msg.slice(0, 200));
    }
    return res.result?.value as T;
  }

  close() {
    if (!this.closed) {
      this.closed = true;
      try {
        this.ws.close();
      } catch {
        // Ignore close errors
      }
    }
  }
}

const gBrowser = globalThis as typeof globalThis & {
  __specdiffActiveBrowserCleanups?: Set<() => Promise<void>>;
  __specdiffSandboxWarned?: boolean;
};

function getCleanupRegistry(): Set<() => Promise<void>> {
  if (!gBrowser.__specdiffActiveBrowserCleanups) {
    gBrowser.__specdiffActiveBrowserCleanups = new Set();
  }
  return gBrowser.__specdiffActiveBrowserCleanups;
}

/**
 * Resolves Chromium sandbox and TLS flags with least-privilege defaults:
 * - Keeps Chromium sandboxing ON wherever the platform supports it.
 * - Falls back to --no-sandbox only on explicit CHROME_NO_SANDBOX=true or Linux root containers.
 * - Enforces strict TLS unless ALLOW_INSECURE_TLS=true (for self-signed local dev certs).
 */
export function resolveChromiumSecurityFlags(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  uid: number | undefined = typeof process.getuid === 'function' ? process.getuid() : undefined,
): string[] {
  const flags: string[] = [];
  const forceNoSandbox = env['CHROME_NO_SANDBOX']?.trim().toLowerCase() === 'true';
  const allowInsecureTls = env['ALLOW_INSECURE_TLS']?.trim().toLowerCase() === 'true';
  const isLinuxRoot = platform === 'linux' && uid === 0;

  if (forceNoSandbox || isLinuxRoot) {
    flags.push('--no-sandbox');
    if (platform === 'linux') {
      flags.push('--disable-setuid-sandbox');
    }
    if (!gBrowser.__specdiffSandboxWarned && env['NODE_ENV'] !== 'test') {
      gBrowser.__specdiffSandboxWarned = true;
      console.warn(
        `[SpecDiff] Chromium sandbox disabled (${forceNoSandbox ? 'CHROME_NO_SANDBOX=true' : 'Linux root uid=0'}). Run as a non-root user for full sandbox isolation.`,
      );
    }
  }

  if (allowInsecureTls) {
    flags.push('--ignore-certificate-errors');
  }

  return flags;
}

interface SharedBrowserState {
  binary: string;
  debugPort: number;
  proc: ChildProcess;
  userDataDir: string;
  browserSession: CdpSession;
  activeContexts: number;
  idleTimer: ReturnType<typeof setTimeout> | null;
  closing: boolean;
}

const SHARED_BROWSER_IDLE_MS = 90_000;
const gPool = globalThis as typeof globalThis & {
  __specdiffSharedBrowser?: SharedBrowserState | null;
  __specdiffSharedBrowserLaunch?: Promise<SharedBrowserState> | null;
};

async function teardownSharedBrowser(state: SharedBrowserState | null | undefined): Promise<void> {
  if (!state || state.closing) return;
  state.closing = true;
  if (state.idleTimer) {
    clearTimeout(state.idleTimer);
    state.idleTimer = null;
  }
  if (gPool.__specdiffSharedBrowser === state) {
    gPool.__specdiffSharedBrowser = null;
  }
  state.browserSession.close();
  if (state.proc.exitCode === null && !state.proc.killed) {
    state.proc.kill('SIGTERM');
    await new Promise<void>((r) => {
      const killTimer = setTimeout(() => {
        try {
          state.proc.kill('SIGKILL');
        } catch {
          // Ignore
        }
        r();
      }, 1200);
      state.proc.once('exit', () => {
        clearTimeout(killTimer);
        r();
      });
    });
  }
  await fs.rm(state.userDataDir, { recursive: true, force: true }).catch(() => {});
}

function scheduleSharedBrowserIdleShutdown(state: SharedBrowserState): void {
  if (state.idleTimer) clearTimeout(state.idleTimer);
  if (state.activeContexts > 0 || state.closing) return;
  state.idleTimer = setTimeout(() => {
    if (state.activeContexts === 0) {
      void teardownSharedBrowser(state);
    }
  }, SHARED_BROWSER_IDLE_MS);
  if (typeof (state.idleTimer as { unref?: () => void }).unref === 'function') {
    (state.idleTimer as { unref: () => void }).unref();
  }
}

async function launchSharedBrowserProcess(binary: string): Promise<SharedBrowserState> {
  const userDataDir = path.join(os.tmpdir(), `specdiff-cdp-${crypto.randomUUID()}`);
  await fs.mkdir(userDataDir, { recursive: true });

  const args = [
    ...resolveChromiumSecurityFlags(),
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-sync',
    '--disable-default-apps',
    '--hide-scrollbars',
    '--mute-audio',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-file-system',
    '--disable-notifications',
    '--remote-debugging-port=0',
    '--remote-debugging-address=127.0.0.1',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ];

  const proc: ChildProcess = spawn(/*turbopackIgnore: true*/ binary, args, {
    stdio: ['ignore', 'ignore', 'pipe'],
  });

  const debugPort = await new Promise<number>((resolve, reject) => {
    let stderrBuf = '';
    const timer = setTimeout(() => {
      reject(new Error('Timed out launching headless browser.'));
    }, LAUNCH_TIMEOUT_MS);

    proc.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Headless browser exited unexpectedly (code ${code ?? 'unknown'}).`));
    });
    proc.once('error', () => {
      clearTimeout(timer);
      reject(new Error('Failed to start headless browser process.'));
    });

    proc.stderr?.on('data', (chunk: Buffer) => {
      stderrBuf += chunk.toString('utf8');
      const match = stderrBuf.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
      if (match) {
        clearTimeout(timer);
        resolve(Number(match[1]));
      }
    });
  });

  try {
    const versionRes = await fetch(`http://127.0.0.1:${debugPort}/json/version`);
    const versionJson = (await versionRes.json()) as { webSocketDebuggerUrl?: string };
    if (!versionJson.webSocketDebuggerUrl) {
      throw new Error('Could not connect to headless browser debugger endpoint.');
    }
    const browserSession = await CdpSession.connect(versionJson.webSocketDebuggerUrl);
    const state: SharedBrowserState = {
      binary,
      debugPort,
      proc,
      userDataDir,
      browserSession,
      activeContexts: 0,
      idleTimer: null,
      closing: false,
    };

    proc.once('exit', () => {
      state.closing = true;
      if (state.idleTimer) clearTimeout(state.idleTimer);
      if (gPool.__specdiffSharedBrowser === state) {
        gPool.__specdiffSharedBrowser = null;
      }
      state.browserSession.close();
      void fs.rm(userDataDir, { recursive: true, force: true }).catch(() => {});
    });

    gPool.__specdiffSharedBrowser = state;
    return state;
  } catch (err) {
    if (proc.exitCode === null && !proc.killed) {
      proc.kill('SIGTERM');
    }
    await fs.rm(userDataDir, { recursive: true, force: true }).catch(() => {});
    throw err;
  }
}

async function acquireSharedBrowser(binary: string): Promise<SharedBrowserState> {
  const existing = gPool.__specdiffSharedBrowser;
  if (
    existing &&
    !existing.closing &&
    existing.binary === binary &&
    existing.proc.exitCode === null &&
    !existing.proc.killed
  ) {
    if (existing.idleTimer) {
      clearTimeout(existing.idleTimer);
      existing.idleTimer = null;
    }
    return existing;
  }

  if (existing) {
    await teardownSharedBrowser(existing);
  }

  if (!gPool.__specdiffSharedBrowserLaunch) {
    gPool.__specdiffSharedBrowserLaunch = launchSharedBrowserProcess(binary).finally(() => {
      gPool.__specdiffSharedBrowserLaunch = null;
    });
  }
  return gPool.__specdiffSharedBrowserLaunch;
}

/**
 * Closes all active headless browser sessions and terminates child processes.
 * Safe to invoke multiple times during graceful shutdown.
 */
export async function shutdownAllBrowserSessions(): Promise<void> {
  const reg = getCleanupRegistry();
  const tasks = Array.from(reg);
  reg.clear();
  await Promise.allSettled(tasks.map((fn) => fn()));
  if (gPool.__specdiffSharedBrowser) {
    await teardownSharedBrowser(gPool.__specdiffSharedBrowser);
  }
}

export async function launchBrowserSession(
  binary: string,
  width: number,
  height: number,
): Promise<{
  session: CdpSession;
  cleanup: () => Promise<void>;
}> {
  let shared = await acquireSharedBrowser(binary);
  shared.activeContexts += 1;

  let browserContextId: string | null = null;
  let targetId: string | null = null;
  let session: CdpSession | null = null;

  const createIsolatedTarget = async (pool: SharedBrowserState) => {
    const ctxRes = await pool.browserSession.send<{ browserContextId?: string }>(
      'Target.createBrowserContext',
      { disposeOnDetach: false },
    );
    if (!ctxRes.browserContextId) {
      throw new Error('Failed to create isolated browser context.');
    }
    browserContextId = ctxRes.browserContextId;
    const tgtRes = await pool.browserSession.send<{ targetId?: string }>(
      'Target.createTarget',
      { url: 'about:blank', browserContextId, width, height },
    );
    if (!tgtRes.targetId) {
      throw new Error('Failed to create isolated browser target.');
    }
    targetId = tgtRes.targetId;
    return `ws://127.0.0.1:${pool.debugPort}/devtools/page/${targetId}`;
  };

  let wsUrl: string;
  try {
    wsUrl = await createIsolatedTarget(shared);
  } catch {
    // Shared browser may have crashed between requests — relaunch once cleanly.
    shared.activeContexts = Math.max(0, shared.activeContexts - 1);
    await teardownSharedBrowser(shared);
    shared = await acquireSharedBrowser(binary);
    shared.activeContexts += 1;
    wsUrl = await createIsolatedTarget(shared);
  }

  let cleanedUp = false;
  const activeShared = shared;
  const cleanup = async () => {
    if (cleanedUp) return;
    cleanedUp = true;
    getCleanupRegistry().delete(cleanup);
    session?.close();
    if (!activeShared.closing) {
      if (targetId) {
        await activeShared.browserSession
          .send('Target.closeTarget', { targetId }, 3000)
          .catch(() => {});
      }
      if (browserContextId) {
        await activeShared.browserSession
          .send('Target.disposeBrowserContext', { browserContextId }, 3000)
          .catch(() => {});
      }
    }
    activeShared.activeContexts = Math.max(0, activeShared.activeContexts - 1);
    scheduleSharedBrowserIdleShutdown(activeShared);
  };
  getCleanupRegistry().add(cleanup);

  try {
    session = await CdpSession.connect(wsUrl);
    await session.send('Page.enable');
    await session.send('Network.enable');
    await session.send('Runtime.enable');

    // Intercept Document navigations and HTTP redirects inside Chromium so DNS rebinding
    // or 30x redirects cannot steer headless Chrome to metadata/private/internal hosts.
    await session
      .send('Fetch.enable', {
        patterns: [{ resourceType: 'Document', requestStage: 'Request' }],
      })
      .catch(() => {});

    session.on('Fetch.requestPaused', (params) => {
      const requestId = typeof params['requestId'] === 'string' ? params['requestId'] : '';
      const requestObj = params['request'] as { url?: string } | undefined;
      const targetUrl = typeof requestObj?.url === 'string' ? requestObj.url : '';
      if (!requestId) return;

      void (async () => {
        const safe = await isSafeNavigationUrl(targetUrl);
        if (!session) return;
        if (safe) {
          await session.send('Fetch.continueRequest', { requestId }).catch(() => {});
        } else {
          await session
            .send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' })
            .catch(() => {});
        }
      })();
    });

    await session.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: width <= 480,
    });
    return { session, cleanup };
  } catch (err) {
    await cleanup();
    throw err;
  }
}

async function sleep(ms: number) {
  await new Promise((r) => setTimeout(r, ms));
}

export async function navigateSafe(
  session: CdpSession,
  rawUrl: string,
  timeoutMs = NAV_TIMEOUT_MS,
): Promise<string> {
  const safe = await assertSafeExternalUrl(rawUrl);
  const loadPromise = session.waitForEvent('Page.loadEventFired', timeoutMs);
  await session.send('Page.navigate', { url: safe.toString() }, timeoutMs);
  await loadPromise;
  await sleep(400);
  const currentUrl = await session
    .evaluate<string>('window.location.href', 4000)
    .catch(() => safe.toString());
  if (currentUrl && currentUrl !== 'about:blank') {
    await assertSafeExternalUrl(currentUrl);
  }
  return currentUrl || safe.toString();
}

async function setInputValue(
  session: CdpSession,
  selector: string,
  value: string,
  timeoutMs = 8000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  const selJson = JSON.stringify(selector);
  const valJson = JSON.stringify(value);

  while (Date.now() < deadline) {
    const found = await session.evaluate<boolean>(
      `(() => {
        const el = document.querySelector(${selJson});
        if (!el) return false;
        el.focus();
        const proto = el instanceof HTMLTextAreaElement
          ? window.HTMLTextAreaElement.prototype
          : window.HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (setter && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
          setter.call(el, ${valJson});
        } else {
          el.value = ${valJson};
        }
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      })()`,
      5000,
    );
    if (found) return;
    await sleep(200);
  }
  throw new Error(`Input element not found: ${selector}`);
}

async function clickSelector(
  session: CdpSession,
  selector: string,
  timeoutMs = 8000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  const selJson = JSON.stringify(selector);

  while (Date.now() < deadline) {
    const clicked = await session.evaluate<boolean>(
      `(() => {
        const el = document.querySelector(${selJson});
        if (!el) return false;
        el.scrollIntoView({ block: 'center', behavior: 'instant' });
        el.click();
        return true;
      })()`,
      5000,
    );
    if (clicked) {
      await sleep(300);
      return;
    }
    await sleep(200);
  }
  throw new Error(`Clickable element not found: ${selector}`);
}

async function waitForSelectorVisible(
  session: CdpSession,
  selector: string,
  timeoutMs = 8000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  const selJson = JSON.stringify(selector);

  while (Date.now() < deadline) {
    const visible = await session.evaluate<boolean>(
      `(() => {
        const el = document.querySelector(${selJson});
        if (!el) return false;
        const rect = el.getBoundingClientRect();
        const style = window.getComputedStyle(el);
        return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
      })()`,
      4000,
    );
    if (visible) return;
    await sleep(200);
  }
  throw new Error(`Element did not become visible: ${selector}`);
}

async function stabilizeAndAutoScroll(
  session: CdpSession,
  viewportHeight: number,
  fullPage: boolean,
): Promise<void> {
  if (fullPage) {
    await session
      .evaluate(
        `(async () => {
          const step = Math.max(300, Math.round(${viewportHeight} * 0.85));
          const maxScrolls = 14;
          let y = 0;
          for (let i = 0; i < maxScrolls; i++) {
            const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
            if (y >= maxY) break;
            y = Math.min(maxY, y + step);
            window.scrollTo(0, y);
            await new Promise((r) => setTimeout(r, 140));
          }
          window.scrollTo(0, 0);
          await new Promise((r) => setTimeout(r, 180));
        })()`,
        10_000,
      )
      .catch(() => {});
  }

  await session
    .evaluate(
      `(async () => {
        if (document.fonts && document.fonts.ready) {
          await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 2500))]);
        }
        const imgs = Array.from(document.querySelectorAll('img')).slice(0, 40);
        await Promise.race([
          Promise.all(imgs.map((img) => img.complete ? Promise.resolve() : img.decode().catch(() => {}))),
          new Promise((r) => setTimeout(r, 2500)),
        ]);
        const style = document.getElementById('specdiff-freeze') || document.createElement('style');
        style.id = 'specdiff-freeze';
        style.textContent = '*, *::before, *::after { animation-duration: 0s !important; transition-duration: 0s !important; caret-color: transparent !important; }';
        if (!style.parentNode && document.head) document.head.appendChild(style);
      })()`,
      7000,
    )
    .catch(() => {});
}

export async function applyAuthConfig(
  session: CdpSession,
  targetUrl: string,
  auth?: AuthConfig,
): Promise<void> {
  if (!auth || auth.mode === 'none') return;
  const parsedTarget = new URL(targetUrl);

  if (auth.mode === 'headers' && Array.isArray(auth.headers) && auth.headers.length > 0) {
    const headers: Record<string, string> = {};
    for (const h of auth.headers.slice(0, 12)) {
      const name = String(h?.name || '').trim();
      const value = String(h?.value || '').trim();
      if (!name || !value || FORBIDDEN_HEADERS.has(name.toLowerCase())) continue;
      if (!/^[a-zA-Z0-9-]+$/.test(name)) continue;
      headers[name] = value;
    }
    if (Object.keys(headers).length > 0) {
      await session.send('Network.setExtraHTTPHeaders', { headers });
    }
    return;
  }

  if (auth.mode === 'cookies' && Array.isArray(auth.cookies) && auth.cookies.length > 0) {
    for (const c of auth.cookies.slice(0, 25)) {
      const name = String(c?.name || '').trim();
      const value = String(c?.value || '');
      if (!name || /[\r\n;]/.test(name) || /[\r\n;]/.test(value)) continue;
      await session.send('Network.setCookie', {
        name,
        value,
        url: parsedTarget.origin + '/',
        path: c.path && c.path.startsWith('/') ? c.path : '/',
        secure: parsedTarget.protocol === 'https:',
        httpOnly: Boolean(c.httpOnly),
      });
    }
    return;
  }

  if (auth.mode === 'localStorage' && Array.isArray(auth.storage) && auth.storage.length > 0) {
    const safePairs = auth.storage
      .slice(0, 20)
      .filter((s) => s && typeof s.key === 'string' && s.key.trim().length > 0)
      .map((s) => [s.key.trim(), String(s.value ?? '')]);
    if (safePairs.length > 0) {
      const originJson = JSON.stringify(parsedTarget.origin);
      const pairsJson = JSON.stringify(safePairs);
      await session.send('Page.addScriptToEvaluateOnNewDocument', {
        source: `(() => {
          try {
            if (window.location.origin === ${originJson}) {
              for (const [k, v] of ${pairsJson}) {
                window.localStorage.setItem(k, v);
              }
            }
          } catch {}
        })();`,
      });
    }
    return;
  }

  if (auth.mode === 'form-login' && auth.formLogin) {
    const cfg = auth.formLogin;
    if (!cfg.loginUrl || !cfg.usernameSelector || !cfg.passwordSelector || !cfg.submitSelector) {
      throw new Error('Form login requires login URL, username, password, and submit selectors.');
    }
    await navigateSafe(session, cfg.loginUrl);
    await setInputValue(session, cfg.usernameSelector, cfg.username || '');
    await setInputValue(session, cfg.passwordSelector, cfg.password || '');
    await clickSelector(session, cfg.submitSelector);

    if (cfg.waitForSelector?.trim()) {
      await waitForSelectorVisible(session, cfg.waitForSelector.trim(), 10_000);
    } else if (cfg.successUrlContains?.trim()) {
      const expected = cfg.successUrlContains.trim();
      const deadline = Date.now() + 10_000;
      while (Date.now() < deadline) {
        const href = await session.evaluate<string>('window.location.href', 3000).catch(() => '');
        if (href.includes(expected)) break;
        await sleep(250);
      }
    } else {
      await sleep(1600);
    }
  }
}

async function capturePngFromSession(
  session: CdpSession,
  width: number,
  height: number,
  fullPage: boolean,
  selector?: string,
): Promise<{ dataUrl: string; width: number; height: number; bytes: number }> {
  await stabilizeAndAutoScroll(session, height, fullPage && !selector);

  let clipX = 0;
  let clipY = 0;
  let captureWidth = width;
  let captureHeight = height;
  const trimmedSelector = selector?.trim() || '';

  if (trimmedSelector) {
    if (trimmedSelector.length > 300 || /[\u0000-\u001f\u007f]/.test(trimmedSelector)) {
      throw new Error('CSS selector is invalid or exceeds 300 characters.');
    }

    const box = await session.evaluate<{
      found: boolean;
      error?: string;
      x?: number;
      y?: number;
      width?: number;
      height?: number;
    }>(`(() => {
      try {
        const el = document.querySelector(${JSON.stringify(trimmedSelector)});
        if (!el) return { found: false };
        el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
        const rect = el.getBoundingClientRect();
        return {
          found: true,
          x: Math.max(0, rect.left + window.scrollX),
          y: Math.max(0, rect.top + window.scrollY),
          width: rect.width,
          height: rect.height,
        };
      } catch (err) {
        return { found: false, error: err && err.message ? String(err.message) : 'Invalid CSS selector.' };
      }
    })()`);

    if (box?.error) {
      throw new Error(`Invalid CSS selector "${trimmedSelector}": ${box.error}`);
    }
    if (!box?.found) {
      throw new Error(`Element matching "${trimmedSelector}" was not found on the page.`);
    }

    const rawW = Math.round(box.width ?? 0);
    const rawH = Math.round(box.height ?? 0);
    if (rawW < 1 || rawH < 1) {
      throw new Error(`Element matching "${trimmedSelector}" is hidden or has zero size.`);
    }

    await sleep(120);
    clipX = Math.max(0, Math.floor(box.x ?? 0));
    clipY = Math.max(0, Math.floor(box.y ?? 0));
    captureWidth = Math.min(4096, rawW);
    captureHeight = Math.min(4096, rawH);
  } else if (fullPage) {
    const metrics = await session
      .send<{
        contentSize?: { width?: number; height?: number };
        cssContentSize?: { width?: number; height?: number };
      }>('Page.getLayoutMetrics')
      .catch(() => ({ contentSize: undefined, cssContentSize: undefined }));
    const rawH =
      metrics.cssContentSize?.height ?? metrics.contentSize?.height ?? height;
    const clamped = clampFullPageDimensions(width, rawH);
    captureWidth = clamped.width;
    captureHeight = clamped.height;
  }

  const shot = await session.send<{ data?: string }>(
    'Page.captureScreenshot',
    {
      format: 'png',
      fromSurface: true,
      captureBeyondViewport: fullPage || Boolean(trimmedSelector),
      clip: {
        x: clipX,
        y: clipY,
        width: captureWidth,
        height: captureHeight,
        scale: 1,
      },
    },
    22_000,
  );

  if (!shot.data) {
    throw new Error('Browser returned an empty screenshot.');
  }

  const buffer = Buffer.from(shot.data, 'base64');
  if (buffer.length > MAX_CAPTURE_BYTES) {
    throw new Error('Captured screenshot exceeds the 8 MB limit. Try Viewport mode or a shorter page.');
  }
  if (
    buffer.length < 8 ||
    buffer[0] !== 0x89 ||
    buffer[1] !== 0x50 ||
    buffer[2] !== 0x4e ||
    buffer[3] !== 0x47
  ) {
    throw new Error('Captured output was not a valid PNG image.');
  }

  return {
    dataUrl: `data:image/png;base64,${buffer.toString('base64')}`,
    width: captureWidth,
    height: captureHeight,
    bytes: buffer.length,
  };
}

export async function captureWebsiteWithCdp(options: {
  binary: string;
  url: string;
  width: number;
  height: number;
  fullPage: boolean;
  selector?: string;
  auth?: AuthConfig;
}): Promise<{
  dataUrl: string;
  width: number;
  height: number;
  bytes: number;
  durationMs: number;
}> {
  const start = Date.now();
  const { session, cleanup } = await launchBrowserSession(
    options.binary,
    options.width,
    options.height,
  );
  try {
    await applyAuthConfig(session, options.url, options.auth);
    await navigateSafe(session, options.url);
    const shot = await capturePngFromSession(
      session,
      options.width,
      options.height,
      options.fullPage,
      options.selector,
    );
    return {
      ...shot,
      durationMs: Date.now() - start,
    };
  } finally {
    await cleanup();
  }
}

export async function executeFlowWithCdp(options: {
  binary: string;
  baseUrl: string;
  width: number;
  height: number;
  steps: FlowStep[];
  auth?: AuthConfig;
}): Promise<FlowRunResult> {
  const start = Date.now();
  const stepResults: FlowStepResult[] = [];
  const checkpoints: FlowCheckpoint[] = [];
  let finalUrl = options.baseUrl;
  let failed = false;
  let topError: string | undefined;

  const { session, cleanup } = await launchBrowserSession(
    options.binary,
    options.width,
    options.height,
  );

  try {
    await applyAuthConfig(session, options.baseUrl, options.auth);
    if (options.steps[0]?.action !== 'goto') {
      finalUrl = await navigateSafe(session, options.baseUrl);
    }

    for (let i = 0; i < options.steps.length; i++) {
      const step = options.steps[i];
      const sanitized = sanitizeFlowStepForLog(step);
      if (failed) {
        stepResults.push({
          stepId: step.id,
          index: i + 1,
          action: step.action,
          label: sanitized.label,
          detail: sanitized.detail,
          status: 'skipped',
          durationMs: 0,
        });
        continue;
      }

      const stepStart = Date.now();
      const timeoutMs = step.timeoutMs ?? 8000;
      try {
        let checkpointId: string | undefined;

        switch (step.action) {
          case 'goto': {
            const target = step.url?.trim() || options.baseUrl;
            finalUrl = await navigateSafe(session, target, Math.max(timeoutMs, NAV_TIMEOUT_MS));
            break;
          }
          case 'fill': {
            await setInputValue(session, step.selector || '', step.value || '', timeoutMs);
            break;
          }
          case 'click': {
            await clickSelector(session, step.selector || '', timeoutMs);
            finalUrl = await session
              .evaluate<string>('window.location.href', 3000)
              .catch(() => finalUrl);
            break;
          }
          case 'press': {
            const key = step.value?.trim() || 'Enter';
            await session.send('Input.dispatchKeyEvent', { type: 'keyDown', key });
            await session.send('Input.dispatchKeyEvent', { type: 'keyUp', key });
            await sleep(250);
            break;
          }
          case 'wait': {
            if (step.selector?.trim()) {
              await waitForSelectorVisible(session, step.selector.trim(), timeoutMs);
            } else {
              const ms = Math.min(5000, Math.max(0, Number(step.value) || 500));
              await sleep(ms);
            }
            break;
          }
          case 'scroll': {
            const v = (step.value || 'bottom').trim();
            if (v === 'top') {
              await session.evaluate('window.scrollTo(0, 0)', 4000);
            } else if (v === 'bottom') {
              await session.evaluate(
                'window.scrollTo(0, document.documentElement.scrollHeight)',
                4000,
              );
            } else {
              const offset = Math.max(0, Math.min(20_000, Number(v) || 0));
              await session.evaluate(`window.scrollTo(0, ${offset})`, 4000);
            }
            await sleep(250);
            break;
          }
          case 'assertVisible': {
            await waitForSelectorVisible(session, step.selector || '', timeoutMs);
            break;
          }
          case 'assertText': {
            const expected = (step.value || '').trim();
            const selJson = JSON.stringify(step.selector?.trim() || 'body');
            const expJson = JSON.stringify(expected);
            const deadline = Date.now() + timeoutMs;
            let matched = false;
            while (Date.now() < deadline) {
              matched = await session
                .evaluate<boolean>(
                  `(() => {
                    const el = document.querySelector(${selJson});
                    if (!el) return false;
                    return (el.textContent || '').includes(${expJson});
                  })()`,
                  4000,
                )
                .catch(() => false);
              if (matched) break;
              await sleep(250);
            }
            if (!matched) {
              throw new Error(`Expected text "${expected}" was not found.`);
            }
            break;
          }
          case 'checkpoint': {
            finalUrl = await session
              .evaluate<string>('window.location.href', 3000)
              .catch(() => finalUrl);
            const shot = await capturePngFromSession(
              session,
              options.width,
              options.height,
              Boolean(step.fullPage),
            );
            checkpointId = `cp-${step.id}-${i + 1}`;
            checkpoints.push({
              id: checkpointId,
              stepId: step.id,
              label: sanitized.label,
              url: finalUrl,
              width: shot.width,
              height: shot.height,
              fullPage: Boolean(step.fullPage),
              bytes: shot.bytes,
              dataUrl: shot.dataUrl,
              capturedAt: new Date().toISOString(),
            });
            break;
          }
        }

        stepResults.push({
          stepId: step.id,
          index: i + 1,
          action: step.action,
          label: sanitized.label,
          detail: sanitized.detail,
          status: 'passed',
          durationMs: Date.now() - stepStart,
          checkpointId,
        });
      } catch (err) {
        failed = true;
        const msg = err instanceof Error ? err.message : 'Step failed.';
        // Never leak raw secret values in error messages
        const safeMsg = step.secret && step.value ? msg.replaceAll(step.value, '••••••••') : msg;
        topError = `Step ${i + 1} (${sanitized.label}): ${safeMsg}`;
        stepResults.push({
          stepId: step.id,
          index: i + 1,
          action: step.action,
          label: sanitized.label,
          detail: sanitized.detail,
          status: 'failed',
          durationMs: Date.now() - stepStart,
          error: safeMsg,
        });
      }
    }

    return {
      ok: !failed,
      durationMs: Date.now() - start,
      finalUrl,
      error: topError,
      steps: stepResults,
      checkpoints,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Flow execution failed.';
    return {
      ok: false,
      durationMs: Date.now() - start,
      finalUrl,
      error: msg,
      steps: stepResults,
      checkpoints,
    };
  } finally {
    await cleanup();
  }
}

export async function inspectWebsiteWithCdp(options: {
  binary: string;
  url: string;
  width: number;
  height: number;
  maxNodes?: number;
  auth?: AuthConfig;
}): Promise<XRaySnapshot> {
  const start = Date.now();
  const maxNodes = Math.min(900, Math.max(100, Math.round(options.maxNodes ?? 650)));
  const { session, cleanup } = await launchBrowserSession(
    options.binary,
    options.width,
    options.height,
  );

  try {
    await applyAuthConfig(session, options.url, options.auth);
    const finalUrl = await navigateSafe(session, options.url);
    await stabilizeAndAutoScroll(session, options.height, false);

    // Measure document height so full scrollable content up to 3200px can be inspected
    const metrics = await session
      .send<{
        contentSize?: { width?: number; height?: number };
        cssContentSize?: { width?: number; height?: number };
      }>('Page.getLayoutMetrics')
      .catch(() => ({ contentSize: undefined, cssContentSize: undefined }));
    const rawDocW = metrics.cssContentSize?.width ?? metrics.contentSize?.width ?? options.width;
    const rawDocH = metrics.cssContentSize?.height ?? metrics.contentSize?.height ?? options.height;
    const captureWidth = Math.min(1920, Math.max(options.width, Math.round(rawDocW)));
    const captureHeight = Math.min(3200, Math.max(options.height, Math.round(rawDocH)));

    const extractorSource = extractDomSnapshotInPage.toString();
    const extracted = await session.evaluate<
      Omit<XRaySnapshot, 'source' | 'screenshotDataUrl' | 'durationMs'>
    >(
      `(${extractorSource})(${JSON.stringify({ maxNodes, maxHtmlLength: 10000 })})`,
      16_000,
    );

    if (!extracted || !Array.isArray(extracted.nodes) || extracted.nodes.length === 0) {
      throw new Error('Could not extract DOM elements from the target page.');
    }

    const shot = await session.send<{ data?: string }>(
      'Page.captureScreenshot',
      {
        format: 'png',
        fromSurface: true,
        captureBeyondViewport: captureHeight > options.height,
        clip: {
          x: 0,
          y: 0,
          width: captureWidth,
          height: captureHeight,
          scale: 1,
        },
      },
      22_000,
    );

    let screenshotDataUrl: string | undefined;
    if (shot.data) {
      const buffer = Buffer.from(shot.data, 'base64');
      if (buffer.length <= MAX_CAPTURE_BYTES) {
        screenshotDataUrl = `data:image/png;base64,${buffer.toString('base64')}`;
      }
    }

    return {
      ...extracted,
      url: extracted.url || finalUrl,
      viewport: { width: captureWidth, height: options.height },
      documentSize: {
        width: Math.max(captureWidth, extracted.documentSize?.width ?? captureWidth),
        height: Math.max(captureHeight, extracted.documentSize?.height ?? captureHeight),
      },
      source: 'remote-cdp',
      screenshotDataUrl,
      durationMs: Date.now() - start,
    };
  } finally {
    await cleanup();
  }
}

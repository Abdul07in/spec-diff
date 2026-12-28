import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveChromiumSecurityFlags } from '../../server/cdpBrowser';
import { assertSafeExternalUrl, isSafeNavigationUrl } from '../../server/urlSafety';
import {
  assertValidLanConfig,
  hasValidLanToken,
  isAllowedApiOrigin,
} from '../../src/server/security/requestGuard';
import {
  DownloadLimitError,
  streamDownloadWithLimit,
} from '../../src/server/security/streamDownload';
import {
  flowRunSchema,
  liveActionSchema,
  MAX_FLOW_STEPS,
  parseJsonBodyWithLimit,
  siteCaptureSchema,
  xrayAiSchema,
} from '../../src/server/validation/apiSchemas';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('URL safety & browser isolation', () => {
  it('blocks non-http schemes and embedded credentials on external hosts', async () => {
    await expect(assertSafeExternalUrl('file:///etc/passwd')).rejects.toThrow();
    await expect(assertSafeExternalUrl('javascript:alert(1)')).rejects.toThrow();
    await expect(assertSafeExternalUrl('https://user:pass@example.com')).rejects.toThrow(/credentials/i);
    expect(await isSafeNavigationUrl('file:///etc/passwd')).toBe(false);
    expect(await isSafeNavigationUrl('data:text/html,<h1>hi</h1>')).toBe(false);
  });

  it('preserves loopback inspection when ALLOW_LOCAL_TARGETS=true', async () => {
    vi.stubEnv('ALLOW_LOCAL_TARGETS', 'true');
    const url = await assertSafeExternalUrl('http://127.0.0.1:5173/dashboard');
    expect(url.hostname).toBe('127.0.0.1');
    expect(url.port).toBe('5173');
    expect(await isSafeNavigationUrl('http://localhost:3001')).toBe(true);
  });

  it('blocks loopback targets when ALLOW_LOCAL_TARGETS=false', async () => {
    vi.stubEnv('ALLOW_LOCAL_TARGETS', 'false');
    await expect(assertSafeExternalUrl('http://127.0.0.1:8080')).rejects.toThrow();
    expect(await isSafeNavigationUrl('http://127.0.0.1:8080')).toBe(false);
  });

  it('keeps Chromium sandbox enabled unless explicitly opted out or running as root', () => {
    vi.stubEnv('CHROME_NO_SANDBOX', 'false');
    vi.stubEnv('ALLOW_INSECURE_TLS', 'false');
    const flags = resolveChromiumSecurityFlags();
    const isRootLinux = process.platform === 'linux' && typeof process.getuid === 'function' && process.getuid() === 0;
    expect(flags.includes('--ignore-certificate-errors')).toBe(false);
    if (!isRootLinux) {
      expect(flags.includes('--no-sandbox')).toBe(false);
    }

    vi.stubEnv('ALLOW_INSECURE_TLS', 'true');
    vi.stubEnv('CHROME_NO_SANDBOX', 'true');
    const relaxed = resolveChromiumSecurityFlags();
    expect(relaxed.includes('--no-sandbox')).toBe(true);
    expect(relaxed.includes('--ignore-certificate-errors')).toBe(true);
  });
});

describe('LAN access & Origin guards', () => {
  it('fails closed when LAN access is enabled without a strong token', () => {
    vi.stubEnv('ALLOW_LAN_ACCESS', 'true');
    vi.stubEnv('SPECDIFF_LAN_AUTH_TOKEN', 'short');
    expect(() => assertValidLanConfig()).toThrow(/minimum 16/i);

    vi.stubEnv('SPECDIFF_LAN_AUTH_TOKEN', 'a-very-strong-local-token-123456');
    expect(() => assertValidLanConfig()).not.toThrow();
  });

  it('validates LAN tokens via Bearer header, custom header, or cookie', () => {
    const token = 'specdiff-super-secret-lan-token';
    vi.stubEnv('SPECDIFF_LAN_AUTH_TOKEN', token);

    const h1 = new Headers({ authorization: `Bearer ${token}` });
    expect(hasValidLanToken(h1)).toBe(true);

    const h2 = new Headers({ 'x-specdiff-token': token });
    expect(hasValidLanToken(h2)).toBe(true);

    expect(hasValidLanToken(new Headers(), token)).toBe(true);
    expect(hasValidLanToken(new Headers({ authorization: 'Bearer wrong' }))).toBe(false);
  });

  it('blocks cross-origin state-changing requests', () => {
    const same = new Headers({
      host: '127.0.0.1:3000',
      origin: 'http://127.0.0.1:3000',
    });
    expect(isAllowedApiOrigin(same)).toBe(true);

    const evil = new Headers({
      host: '127.0.0.1:3000',
      origin: 'https://evil.example.com',
    });
    expect(isAllowedApiOrigin(evil)).toBe(false);
  });
});

describe('API validation & streaming byte limits', () => {
  it('rejects oversized JSON bodies with 413 before parsing', async () => {
    const bigPayload = JSON.stringify({ url: 'https://example.com/' + 'a'.repeat(400) });
    const req = new Request('http://127.0.0.1:3000/api/site/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: bigPayload,
    });
    const res = await parseJsonBodyWithLimit(req, 128);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.response.status).toBe(413);
    }
  });

  it('enforces nested Zod limits on flows, captures, AI requests, and live actions', () => {
    const tooManySteps = Array.from({ length: MAX_FLOW_STEPS + 1 }, () => ({ action: 'wait', delayMs: 100 }));
    expect(flowRunSchema.safeParse({ baseUrl: 'https://example.com', steps: tooManySteps }).success).toBe(false);

    expect(
      siteCaptureSchema.safeParse({
        url: 'https://example.com',
        auth: { mode: 'bearer', bearerToken: 'abc', extraUnexpected: true },
      }).success,
    ).toBe(false);

    expect(xrayAiSchema.safeParse({ action: 'explain', elementContext: '' }).success).toBe(false);
    expect(xrayAiSchema.safeParse({ action: 'custom', elementContext: '{}', prompt: 'a'.repeat(5000) }).success).toBe(false);
    expect(liveActionSchema.safeParse({ sessionId: 's1', action: 'eval' }).success).toBe(false);
  });

  it('enforces byte limits and content-type checks on streaming external downloads', async () => {
    const oversizedStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(64));
        controller.enqueue(new Uint8Array(64));
        controller.close();
      },
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(oversizedStream, {
        status: 200,
        headers: { 'content-type': 'image/png' },
      }),
    );

    await expect(
      streamDownloadWithLimit('https://example.com/big.png', {
        maxBytes: 100,
        allowedContentTypes: ['image/'],
      }),
    ).rejects.toBeInstanceOf(DownloadLimitError);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('<html>not an image</html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      }),
    );

    await expect(
      streamDownloadWithLimit('https://example.com/fake.png', {
        maxBytes: 1024,
        allowedContentTypes: ['image/'],
      }),
    ).rejects.toThrow(/unexpected content type/i);
  });
});

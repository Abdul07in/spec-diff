import { assertSafeExternalUrl } from '@/server/urlSafety';

export interface SafeRedirectOptions {
  method?: 'HEAD' | 'GET';
  maxHops?: number;
  timeoutMs?: number;
  headers?: Record<string, string>;
}

export interface SafeRedirectResult {
  finalUrl: URL;
  response: Response | null;
}

const DEFAULT_USER_AGENT = 'SpecDiff-Inspector/1.0';

/**
 * Safely follows up to `maxHops` HTTP redirects manually, validating every intermediate
 * Location target through `assertSafeExternalUrl` before issuing the next request.
 */
export async function resolveSafeRedirectUrl(
  rawUrl: string,
  options: SafeRedirectOptions = {},
): Promise<SafeRedirectResult> {
  const {
    method = 'HEAD',
    maxHops = 3,
    timeoutMs = 6000,
    headers = {},
  } = options;

  let currentUrl = await assertSafeExternalUrl(rawUrl);
  let lastResponse: Response | null = null;

  for (let hop = 0; hop < maxHops; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(currentUrl.toString(), {
        method,
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': DEFAULT_USER_AGENT,
          ...headers,
        },
      });
      lastResponse = response;

      if (
        response.status >= 300 &&
        response.status < 400 &&
        response.headers.get('location')
      ) {
        const nextUrl = new URL(response.headers.get('location')!, currentUrl);
        currentUrl = await assertSafeExternalUrl(nextUrl.toString());
        continue;
      }
      break;
    } catch (err) {
      // Surface URL safety rejections immediately; treat transient preflight network errors softly for HEAD probes
      if (method === 'GET') {
        throw err;
      }
      if (err instanceof Error && /disabled|cannot be checked|loopback|private|reserved|Only http/i.test(err.message)) {
        throw err;
      }
      break;
    } finally {
      clearTimeout(timer);
    }
  }

  return { finalUrl: currentUrl, response: lastResponse };
}

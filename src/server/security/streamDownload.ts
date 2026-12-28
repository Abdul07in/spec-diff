export interface StreamDownloadOptions {
  maxBytes: number;
  allowedContentTypes?: string[];
  timeoutMs?: number;
  headers?: Record<string, string>;
  validateUrl?: (url: string) => boolean | Promise<boolean>;
}

export interface StreamDownloadResult {
  buffer: Buffer;
  contentType: string;
  finalUrl: string;
  bytes: number;
}

export class DownloadLimitError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'DownloadLimitError';
    this.status = status;
    this.code = code;
  }
}

/**
 * Streams an external HTTP response with strict status, content-type, timeout,
 * and byte-size enforcement before buffering the entire body into memory.
 */
export async function streamDownloadWithLimit(
  rawUrl: string,
  options: StreamDownloadOptions,
): Promise<StreamDownloadResult> {
  const {
    maxBytes,
    allowedContentTypes,
    timeoutMs = 12_000,
    headers = {},
    validateUrl,
  } = options;

  if (validateUrl) {
    const allowed = await validateUrl(rawUrl);
    if (!allowed) {
      throw new DownloadLimitError(
        'External download host is not allowed.',
        403,
        'DOWNLOAD_HOST_BLOCKED',
      );
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let currentUrl = rawUrl;
  let response: Response;
  try {
    // Follow up to 3 redirects manually while validating each target
    response = await fetch(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      headers,
      signal: controller.signal,
    });

    for (let hop = 0; hop < 3; hop++) {
      if (
        response.status >= 300 &&
        response.status < 400 &&
        response.headers.get('location')
      ) {
        const nextUrl = new URL(response.headers.get('location')!, currentUrl).toString();
        await response.body?.cancel().catch(() => {});
        if (validateUrl) {
          const allowed = await validateUrl(nextUrl);
          if (!allowed) {
            throw new DownloadLimitError(
              'Download redirect target is not allowed.',
              403,
              'DOWNLOAD_REDIRECT_BLOCKED',
            );
          }
        }
        currentUrl = nextUrl;
        response = await fetch(currentUrl, {
          method: 'GET',
          redirect: 'manual',
          headers,
          signal: controller.signal,
        });
        continue;
      }
      break;
    }

    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new DownloadLimitError(
        `Upstream download returned HTTP ${response.status}.`,
        response.status >= 400 && response.status < 600 ? response.status : 502,
        'UPSTREAM_HTTP_ERROR',
      );
    }

    const contentTypeRaw = response.headers.get('content-type') || 'application/octet-stream';
    const contentType = contentTypeRaw.split(';')[0]?.trim().toLowerCase() || 'application/octet-stream';

    if (
      allowedContentTypes &&
      allowedContentTypes.length > 0 &&
      !allowedContentTypes.some((prefix) => contentType.startsWith(prefix.toLowerCase()))
    ) {
      await response.body?.cancel().catch(() => {});
      throw new DownloadLimitError(
        `Unexpected content type: ${contentType}.`,
        415,
        'INVALID_CONTENT_TYPE',
      );
    }

    const declaredLengthRaw = response.headers.get('content-length');
    if (declaredLengthRaw) {
      const declaredLength = Number(declaredLengthRaw);
      if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
        await response.body?.cancel().catch(() => {});
        throw new DownloadLimitError(
          `Downloaded file exceeds the ${(maxBytes / (1024 * 1024)).toFixed(0)} MB limit.`,
          413,
          'PAYLOAD_TOO_LARGE',
        );
      }
    }

    if (!response.body) {
      return {
        buffer: Buffer.alloc(0),
        contentType,
        finalUrl: currentUrl,
        bytes: 0,
      };
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new DownloadLimitError(
            `Downloaded file exceeds the ${(maxBytes / (1024 * 1024)).toFixed(0)} MB limit.`,
            413,
            'PAYLOAD_TOO_LARGE',
          );
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }

    return {
      buffer: Buffer.concat(chunks, totalBytes),
      contentType,
      finalUrl: currentUrl,
      bytes: totalBytes,
    };
  } catch (err) {
    if (err instanceof DownloadLimitError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new DownloadLimitError('External download timed out.', 504, 'DOWNLOAD_TIMEOUT');
    }
    throw new DownloadLimitError('Failed to download external resource.', 502, 'DOWNLOAD_FAILED');
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Streams a bounded HTML prefix (e.g. for reading <title> without downloading huge bodies).
 */
export async function readStreamTextPrefix(
  response: Response,
  maxBytes = 65_536,
  stopTokens: string[] = ['</title>', '</head>'],
): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let totalBytes = 0;
  let collected = '';

  try {
    while (totalBytes < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      collected += decoder.decode(value, { stream: true });
      const lower = collected.toLowerCase();
      if (stopTokens.some((tok) => lower.includes(tok.toLowerCase()))) break;
    }
    collected += decoder.decode();
    return collected.slice(0, maxBytes);
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

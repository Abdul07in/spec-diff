import { comparePixelBuffers } from '../engine/pixelDiff';
import type { DiffOptions, DiffResult } from '../types/diff';

interface CachedPair {
  baseline: Uint8ClampedArray;
  actual: Uint8ClampedArray;
  width: number;
  height: number;
}

type WorkerRequest =
  | {
      type?: 'diff';
      id: number;
      cacheKey?: string;
      baseline?: ArrayBuffer;
      actual?: ArrayBuffer;
      width: number;
      height: number;
      options: DiffOptions;
    }
  | {
      type: 'evict';
      cacheKey: string;
    };

interface WorkerResponse {
  id: number;
  ok: boolean;
  result?: Omit<DiffResult, 'diffData'> & { diffDataBuffer: ArrayBuffer };
  error?: string;
}

const MAX_WORKER_CACHE_ENTRIES = 6;
const bufferCache = new Map<string, CachedPair>();

function cachePair(key: string, entry: CachedPair): void {
  if (bufferCache.has(key)) {
    bufferCache.delete(key);
  } else if (bufferCache.size >= MAX_WORKER_CACHE_ENTRIES) {
    const oldestKey = bufferCache.keys().next().value;
    if (oldestKey !== undefined) bufferCache.delete(oldestKey);
  }
  bufferCache.set(key, entry);
}

function getCachedPair(key: string): CachedPair | undefined {
  const entry = bufferCache.get(key);
  if (!entry) return undefined;
  bufferCache.delete(key);
  bufferCache.set(key, entry);
  return entry;
}

self.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (msg.type === 'evict') {
    bufferCache.delete(msg.cacheKey);
    return;
  }

  const { id, cacheKey, baseline, actual, width, height, options } = msg;
  try {
    let pair: CachedPair | undefined;
    if (baseline && actual) {
      pair = {
        baseline: new Uint8ClampedArray(baseline),
        actual: new Uint8ClampedArray(actual),
        width,
        height,
      };
      if (cacheKey) {
        cachePair(cacheKey, pair);
      }
    } else if (cacheKey) {
      pair = getCachedPair(cacheKey);
    }

    if (!pair) {
      throw new Error('Missing cached pixel buffers for diff request.');
    }

    const result = comparePixelBuffers(
      pair.baseline,
      pair.actual,
      pair.width,
      pair.height,
      options,
    );
    const diffDataBuffer =
      result.diffData.byteOffset === 0 &&
      result.diffData.byteLength === result.diffData.buffer.byteLength
        ? (result.diffData.buffer as ArrayBuffer)
        : (result.diffData.buffer.slice(
            result.diffData.byteOffset,
            result.diffData.byteOffset + result.diffData.byteLength,
          ) as ArrayBuffer);

    const payload: WorkerResponse = {
      id,
      ok: true,
      result: {
        width: result.width,
        height: result.height,
        totalPixels: result.totalPixels,
        mismatchedPixels: result.mismatchedPixels,
        antialiasedPixels: result.antialiasedPixels,
        ignoredPixels: result.ignoredPixels,
        mismatchPercent: result.mismatchPercent,
        matchPercent: result.matchPercent,
        status: result.status,
        regions: result.regions,
        durationMs: result.durationMs,
        diffDataBuffer,
      },
    };
    (self as unknown as Worker).postMessage(payload, [diffDataBuffer]);
  } catch (err) {
    const payload: WorkerResponse = {
      id,
      ok: false,
      error: err instanceof Error ? err.message : 'Pixel diff worker failed.',
    };
    (self as unknown as Worker).postMessage(payload);
  }
});

import type { DiffOptions, DiffResult } from '../types/diff';

let workerInstance: Worker | null = null;
let workerFailed = false;
let reqId = 1;
const pending = new Map<
  number,
  { resolve: (r: DiffResult) => void; reject: (e: Error) => void }
>();

function getWorker(): Worker | null {
  if (workerFailed || typeof window === 'undefined' || typeof Worker === 'undefined') {
    return null;
  }
  if (!workerInstance) {
    try {
      workerInstance = new Worker(new URL('../workers/pixelDiff.worker.ts', import.meta.url), {
        type: 'module',
      });
      workerInstance.addEventListener('message', (ev) => {
        const msg = ev.data as {
          id: number;
          ok: boolean;
          result?: Omit<DiffResult, 'diffData'> & { diffDataBuffer: ArrayBuffer };
          error?: string;
        };
        const entry = pending.get(msg.id);
        if (!entry) return;
        pending.delete(msg.id);
        if (msg.ok && msg.result) {
          entry.resolve({
            ...msg.result,
            diffData: new Uint8ClampedArray(msg.result.diffDataBuffer),
          });
        } else {
          entry.reject(new Error(msg.error || 'Worker diff error'));
        }
      });
      workerInstance.addEventListener('error', () => {
        workerFailed = true;
        for (const [, entry] of pending) {
          entry.reject(new Error('Pixel diff worker unavailable'));
        }
        pending.clear();
        workerInstance?.terminate();
        workerInstance = null;
      });
    } catch {
      workerFailed = true;
      return null;
    }
  }
  return workerInstance;
}

/**
 * Run pixel-to-pixel comparison off the main thread via Web Worker with automatic fallback.
 * Keeps UI responsive even on large full-page scrollable screenshots.
 */
export async function runPixelDiffAsync(
  baseline: Uint8ClampedArray,
  actual: Uint8ClampedArray,
  width: number,
  height: number,
  options: DiffOptions,
): Promise<DiffResult> {
  const worker = getWorker();
  if (worker) {
    try {
      const baselineCopy = baseline.slice().buffer;
      const actualCopy = actual.slice().buffer;
      const id = reqId++;
      return await new Promise<DiffResult>((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker.postMessage(
          { id, baseline: baselineCopy, actual: actualCopy, width, height, options },
          [baselineCopy, actualCopy],
        );
      });
    } catch {
      // Fall through to main thread fallback
    }
  }

  const { comparePixelBuffers } = await import('../engine/pixelDiff');
  return comparePixelBuffers(baseline, actual, width, height, options);
}

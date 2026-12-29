import type { DiffOptions, DiffResult } from '../types/diff';

const MAX_WORKER_RESTARTS = 2;
const MAX_WORKER_CACHE_ENTRIES = 6;
const DIFF_TIMEOUT_MS = 30_000;

export interface DiffWorkerLike {
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
  addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
  terminate: () => void;
}

export interface RunPixelDiffOptions {
  /** Optional stable cache key (e.g. runId + image signature) to reuse buffers inside the worker. */
  cacheKey?: string;
}

interface PendingRequest {
  resolve: (r: DiffResult) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

let workerInstance: DiffWorkerLike | null = null;
let workerRestarts = 0;
let workerDisabled = false;
let reqId = 1;
const pending = new Map<number, PendingRequest>();
const cachedWorkerKeys = new Set<string>();

let customWorkerFactory: (() => DiffWorkerLike) | null = null;
let customTimeoutMs = DIFF_TIMEOUT_MS;

function touchWorkerCacheKey(key: string): void {
  if (cachedWorkerKeys.has(key)) {
    cachedWorkerKeys.delete(key);
  } else if (cachedWorkerKeys.size >= MAX_WORKER_CACHE_ENTRIES) {
    const oldest = cachedWorkerKeys.values().next().value;
    if (oldest !== undefined) cachedWorkerKeys.delete(oldest);
  }
  cachedWorkerKeys.add(key);
}

function rejectAllPending(reason: string): void {
  const entries = Array.from(pending.values());
  pending.clear();
  for (const entry of entries) {
    clearTimeout(entry.timer);
    entry.reject(new Error(reason));
  }
}

function disposeWorker(reason?: string, countCrash = false): void {
  const inst = workerInstance;
  workerInstance = null;
  cachedWorkerKeys.clear();
  if (inst) {
    try {
      inst.terminate();
    } catch {
      // Ignore terminate errors on dead workers
    }
  }
  if (reason) {
    rejectAllPending(reason);
  }
  if (countCrash) {
    workerRestarts += 1;
    if (workerRestarts > MAX_WORKER_RESTARTS) {
      workerDisabled = true;
    }
  }
}

function getWorker(): DiffWorkerLike | null {
  if (workerDisabled) return null;
  if (!customWorkerFactory && (typeof window === 'undefined' || typeof Worker === 'undefined')) {
    return null;
  }

  if (!workerInstance) {
    try {
      const worker: DiffWorkerLike = customWorkerFactory
        ? customWorkerFactory()
        : new Worker(new URL('../workers/pixelDiff.worker.ts', import.meta.url), {
            type: 'module',
          });

      worker.addEventListener('message', ((ev: MessageEvent) => {
        const msg = ev.data as {
          id?: number;
          ok?: boolean;
          result?: Omit<DiffResult, 'diffData'> & { diffDataBuffer: ArrayBuffer };
          error?: string;
        };
        if (!msg || typeof msg.id !== 'number') return;
        const entry = pending.get(msg.id);
        if (!entry) return;
        pending.delete(msg.id);
        clearTimeout(entry.timer);

        if (msg.ok && msg.result) {
          entry.resolve({
            ...msg.result,
            diffData: new Uint8ClampedArray(msg.result.diffDataBuffer),
          });
        } else {
          entry.reject(new Error(msg.error || 'Worker diff error'));
        }
      }) as EventListener);

      worker.addEventListener('error', () => {
        disposeWorker('Pixel diff worker crashed; falling back to main thread.', true);
      });

      worker.addEventListener('messageerror', () => {
        disposeWorker('Pixel diff worker message failed to deserialize.', true);
      });

      workerInstance = worker;
    } catch {
      workerDisabled = true;
      return null;
    }
  }

  return workerInstance;
}

/**
 * Evict a cached pixel pair from the diff worker when a run is deleted or replaced.
 */
export function evictDiffWorkerCache(cacheKey: string): void {
  cachedWorkerKeys.delete(cacheKey);
  if (!workerInstance) return;
  try {
    workerInstance.postMessage({ type: 'evict', cacheKey });
  } catch {
    // Ignore errors when worker is shutting down
  }
}

/**
 * Test seam for verifying postMessage errors, timeouts, crash cleanup, and recovery.
 */
export function configureDiffWorkerForTests(options: {
  factory?: (() => DiffWorkerLike) | null;
  timeoutMs?: number;
}): void {
  disposeWorker('Diff worker reset for tests.', false);
  pending.clear();
  cachedWorkerKeys.clear();
  workerRestarts = 0;
  workerDisabled = false;
  reqId = 1;
  customWorkerFactory = options.factory ?? null;
  customTimeoutMs = options.timeoutMs ?? DIFF_TIMEOUT_MS;
}

export function getPendingDiffRequestCount(): number {
  return pending.size;
}

export function getDiffWorkerStatus(): {
  hasWorker: boolean;
  restarts: number;
  disabled: boolean;
  pendingCount: number;
  cachedKeysCount: number;
} {
  return {
    hasWorker: workerInstance !== null,
    restarts: workerRestarts,
    disabled: workerDisabled,
    pendingCount: pending.size,
    cachedKeysCount: cachedWorkerKeys.size,
  };
}

/**
 * Run pixel-to-pixel comparison off the main thread via Web Worker with bounded
 * crash recovery, strict pending-map cleanup on every failure path, timeouts,
 * LRU worker-side buffer reuse, and automatic main-thread fallback.
 */
export async function runPixelDiffAsync(
  baseline: Uint8ClampedArray,
  actual: Uint8ClampedArray,
  width: number,
  height: number,
  options: DiffOptions,
  runnerOptions?: RunPixelDiffOptions,
): Promise<DiffResult> {
  const worker = getWorker();
  if (worker) {
    const id = reqId++;
    const cacheKey = runnerOptions?.cacheKey;
    const reuseCached = Boolean(cacheKey && cachedWorkerKeys.has(cacheKey));
    try {
      const baselineCopy = reuseCached ? undefined : baseline.slice().buffer;
      const actualCopy = reuseCached ? undefined : actual.slice().buffer;
      const transfer: Transferable[] =
        baselineCopy && actualCopy ? [baselineCopy, actualCopy] : [];

      return await new Promise<DiffResult>((resolve, reject) => {
        const timer = setTimeout(() => {
          if (!pending.has(id)) return;
          pending.delete(id);
          disposeWorker('Pixel diff worker timed out.', true);
          reject(new Error('Pixel diff worker timed out.'));
        }, customTimeoutMs);
        if (typeof (timer as { unref?: () => void }).unref === 'function') {
          (timer as { unref: () => void }).unref();
        }

        pending.set(id, { resolve, reject, timer });
        try {
          worker.postMessage(
            {
              type: 'diff',
              id,
              cacheKey,
              baseline: baselineCopy,
              actual: actualCopy,
              width,
              height,
              options,
            },
            transfer,
          );
          if (cacheKey) {
            touchWorkerCacheKey(cacheKey);
          }
        } catch (postErr) {
          clearTimeout(timer);
          pending.delete(id);
          if (cacheKey) cachedWorkerKeys.delete(cacheKey);
          disposeWorker(undefined, true);
          reject(postErr instanceof Error ? postErr : new Error('Worker postMessage failed.'));
        }
      });
    } catch {
      if (cacheKey) cachedWorkerKeys.delete(cacheKey);
      const stale = pending.get(id);
      if (stale) {
        clearTimeout(stale.timer);
        pending.delete(id);
      }
    }
  }

  const { comparePixelBuffers } = await import('../engine/pixelDiff');
  return comparePixelBuffers(baseline, actual, width, height, options);
}

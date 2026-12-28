import type { DiffOptions, DiffResult } from '../types/diff';

const MAX_WORKER_RESTARTS = 2;
const DIFF_TIMEOUT_MS = 30_000;

export interface DiffWorkerLike {
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
  addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
  terminate: () => void;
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

let customWorkerFactory: (() => DiffWorkerLike) | null = null;
let customTimeoutMs = DIFF_TIMEOUT_MS;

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
 * Test seam for verifying postMessage errors, timeouts, crash cleanup, and recovery.
 */
export function configureDiffWorkerForTests(options: {
  factory?: (() => DiffWorkerLike) | null;
  timeoutMs?: number;
}): void {
  disposeWorker('Diff worker reset for tests.', false);
  pending.clear();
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
} {
  return {
    hasWorker: workerInstance !== null,
    restarts: workerRestarts,
    disabled: workerDisabled,
    pendingCount: pending.size,
  };
}

/**
 * Run pixel-to-pixel comparison off the main thread via Web Worker with bounded
 * crash recovery, strict pending-map cleanup on every failure path, timeouts,
 * and automatic main-thread fallback.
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
    const id = reqId++;
    try {
      // Copy inputs before transferring so cached ImageData buffers stay valid for UI re-diffs.
      const baselineCopy = baseline.slice().buffer;
      const actualCopy = actual.slice().buffer;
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
            { id, baseline: baselineCopy, actual: actualCopy, width, height, options },
            [baselineCopy, actualCopy],
          );
        } catch (postErr) {
          clearTimeout(timer);
          pending.delete(id);
          disposeWorker(undefined, true);
          reject(postErr instanceof Error ? postErr : new Error('Worker postMessage failed.'));
        }
      });
    } catch {
      // Ensure no leaked pending entry remains before falling back.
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

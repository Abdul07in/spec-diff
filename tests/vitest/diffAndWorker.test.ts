import { afterEach, describe, expect, it } from 'vitest';
import { comparePixelBuffers, MAX_DIFF_PIXELS } from '../../src/engine/pixelDiff';
import { DEFAULT_DIFF_OPTIONS } from '../../src/types/diff';
import {
  configureDiffWorkerForTests,
  getDiffWorkerStatus,
  getPendingDiffRequestCount,
  runPixelDiffAsync,
  type DiffWorkerLike,
} from '../../src/utils/diffRunner';

function solidRgba(width: number, height: number, r: number, g: number, b: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = r;
    buf[i + 1] = g;
    buf[i + 2] = b;
    buf[i + 3] = 255;
  }
  return buf;
}

afterEach(() => {
  configureDiffWorkerForTests({ factory: null });
});

describe('Optimized pixel-diff engine', () => {
  it('detects exact mismatch counts and ignores masked regions cleanly', () => {
    const w = 120;
    const h = 80;
    const base = solidRgba(w, h, 240, 242, 245);
    const actual = solidRgba(w, h, 240, 242, 245);

    // Paint a 20x10 diff block inside a masked region (ignored)
    for (let y = 10; y < 20; y++) {
      for (let x = 10; x < 30; x++) {
        const k = (y * w + x) * 4;
        actual[k] = 10; actual[k + 1] = 20; actual[k + 2] = 30;
      }
    }
    // Paint a 20x10 unmasked diff block
    for (let y = 40; y < 50; y++) {
      for (let x = 60; x < 80; x++) {
        const k = (y * w + x) * 4;
        actual[k] = 220; actual[k + 1] = 38; actual[k + 2] = 38;
      }
    }

    const res = comparePixelBuffers(base, actual, w, h, {
      ...DEFAULT_DIFF_OPTIONS,
      ignoreAntialiasing: false,
      masks: [{ id: 'm1', x: 5, y: 5, width: 30, height: 20, label: 'clock' }],
    });

    expect(res.ignoredPixels).toBe(600);
    expect(res.mismatchedPixels).toBe(200);
    expect(res.regions).toHaveLength(1);
    expect(res.regions[0]).toMatchObject({ x: 60, y: 40, width: 20, height: 10, pixelCount: 200 });
  });

  it('rejects oversized inputs exceeding MAX_DIFF_PIXELS', () => {
    const tooWide = Math.ceil(Math.sqrt(MAX_DIFF_PIXELS)) + 100;
    expect(() =>
      comparePixelBuffers(new Uint8ClampedArray(0), new Uint8ClampedArray(0), tooWide, tooWide, DEFAULT_DIFF_OPTIONS),
    ).toThrow(/exceed/i);
  });
});

describe('Web Worker failure cleanup & recovery', () => {
  it('cleans pending requests when postMessage throws and falls back to main thread', async () => {
    let terminated = false;
    const throwingWorker: DiffWorkerLike = {
      postMessage: () => {
        throw new Error('DataCloneError');
      },
      addEventListener: () => {},
      terminate: () => {
        terminated = true;
      },
    };
    configureDiffWorkerForTests({ factory: () => throwingWorker, timeoutMs: 200 });

    const a = solidRgba(8, 8, 255, 255, 255);
    const b = solidRgba(8, 8, 0, 0, 0);
    const res = await runPixelDiffAsync(a, b, 8, 8, {
      ...DEFAULT_DIFF_OPTIONS,
      ignoreAntialiasing: false,
    });

    expect(res.mismatchedPixels).toBe(64);
    expect(terminated).toBe(true);
    expect(getPendingDiffRequestCount()).toBe(0);
    expect(getDiffWorkerStatus().restarts).toBe(1);
  });

  it('rejects pending entries on timeout and latches fallback after repeated crashes', async () => {
    let creates = 0;
    const hangingFactory = (): DiffWorkerLike => {
      creates += 1;
      return {
        postMessage: () => {
          // Intentionally never responds to simulate hung worker
        },
        addEventListener: () => {},
        terminate: () => {},
      };
    };

    configureDiffWorkerForTests({ factory: hangingFactory, timeoutMs: 40 });

    const a = solidRgba(4, 4, 255, 255, 255);
    const b = solidRgba(4, 4, 10, 10, 10);

    for (let i = 0; i < 4; i++) {
      const res = await runPixelDiffAsync(a, b, 4, 4, {
        ...DEFAULT_DIFF_OPTIONS,
        ignoreAntialiasing: false,
      });
      expect(res.mismatchedPixels).toBe(16);
      expect(getPendingDiffRequestCount()).toBe(0);
    }

    // After MAX_WORKER_RESTARTS (2), worker is disabled (3 creates total: initial + 2 restarts).
    expect(creates).toBe(3);
    expect(getDiffWorkerStatus().disabled).toBe(true);
  });
});

import { comparePixelBuffers } from '../engine/pixelDiff';
import type { DiffOptions, DiffResult } from '../types/diff';

interface WorkerRequest {
  id: number;
  baseline: ArrayBuffer;
  actual: ArrayBuffer;
  width: number;
  height: number;
  options: DiffOptions;
}

interface WorkerResponse {
  id: number;
  ok: boolean;
  result?: Omit<DiffResult, 'diffData'> & { diffDataBuffer: ArrayBuffer };
  error?: string;
}

self.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  const { id, baseline, actual, width, height, options } = event.data;
  try {
    const result = comparePixelBuffers(
      new Uint8ClampedArray(baseline),
      new Uint8ClampedArray(actual),
      width,
      height,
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

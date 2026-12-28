import type {
  DefectSeverity,
  DiffOptions,
  DiffRegion,
  DiffResult,
  MaskRect,
  RegressionStatus,
} from '../types/diff';

/** Maximum NTSC YIQ perceptual color distance squared (derived from pixelmatch). */
const MAX_YIQ_DELTA = 35215;

export function rgb2y(r: number, g: number, b: number): number {
  return r * 0.29889531 + g * 0.58662247 + b * 0.11448223;
}

export function rgb2i(r: number, g: number, b: number): number {
  return r * 0.59597799 - g * 0.2741761 - b * 0.32180189;
}

export function rgb2q(r: number, g: number, b: number): number {
  return r * 0.21147017 - g * 0.52261711 + b * 0.31114694;
}

/**
 * Blend semi-transparent RGBA pixel onto white background (matching browser canvas compositing).
 */
function blendOnWhite(c: number, a: number): number {
  return 255 + (c - 255) * a;
}

/**
 * Compute NTSC YIQ perceptual color delta between two pixels in range [0..MAX_YIQ_DELTA].
 */
export function colorDelta(
  img1: Uint8ClampedArray,
  img2: Uint8ClampedArray,
  k1: number,
  k2: number,
  luminanceOnly = false,
): number {
  let r1 = img1[k1];
  let g1 = img1[k1 + 1];
  let b1 = img1[k1 + 2];
  let a1 = img1[k1 + 3];

  let r2 = img2[k2];
  let g2 = img2[k2 + 1];
  let b2 = img2[k2 + 2];
  let a2 = img2[k2 + 3];

  if (a1 === a2 && r1 === r2 && g1 === g2 && b1 === b2) return 0;

  if (a1 < 255) {
    const f1 = a1 / 255;
    r1 = blendOnWhite(r1, f1);
    g1 = blendOnWhite(g1, f1);
    b1 = blendOnWhite(b1, f1);
  }
  if (a2 < 255) {
    const f2 = a2 / 255;
    r2 = blendOnWhite(r2, f2);
    g2 = blendOnWhite(g2, f2);
    b2 = blendOnWhite(b2, f2);
  }

  const y1 = rgb2y(r1, g1, b1);
  const y2 = rgb2y(r2, g2, b2);
  const y = y1 - y2;

  if (luminanceOnly) return y;

  const i = rgb2i(r1, g1, b1) - rgb2i(r2, g2, b2);
  const q = rgb2q(r1, g1, b1) - rgb2q(r2, g2, b2);
  const delta = 0.5053 * y * y + 0.299 * i * i + 0.1957 * q * q;

  return y1 > y2 ? -delta : delta;
}

function hasManySiblings(
  img: Uint8ClampedArray,
  x1: number,
  y1: number,
  width: number,
  height: number,
): boolean {
  const x0 = Math.max(x1 - 1, 0);
  const y0 = Math.max(y1 - 1, 0);
  const x2 = Math.min(x1 + 1, width - 1);
  const y2 = Math.min(y1 + 1, height - 1);
  const pos = (y1 * width + x1) * 4;
  let zeroes = x1 === x0 || x1 === x2 || y1 === y0 || y1 === y2 ? 1 : 0;

  for (let x = x0; x <= x2; x++) {
    for (let y = y0; y <= y2; y++) {
      if (x === x1 && y === y1) continue;
      const pos2 = (y * width + x) * 4;
      if (
        img[pos] === img[pos2] &&
        img[pos + 1] === img[pos2 + 1] &&
        img[pos + 2] === img[pos2 + 2] &&
        img[pos + 3] === img[pos2 + 3]
      ) {
        zeroes++;
      }
      if (zeroes > 2) return true;
    }
  }
  return false;
}

/**
 * Heuristic anti-aliasing detector checking 3x3 luminance gradient monotonicity.
 */
function isAntialiased(
  img1: Uint8ClampedArray,
  x1: number,
  y1: number,
  width: number,
  height: number,
  img2?: Uint8ClampedArray,
): boolean {
  const x0 = Math.max(x1 - 1, 0);
  const y0 = Math.max(y1 - 1, 0);
  const x2 = Math.min(x1 + 1, width - 1);
  const y2 = Math.min(y1 + 1, height - 1);
  const pos = (y1 * width + x1) * 4;
  let zeroes = x1 === x0 || x1 === x2 || y1 === y0 || y1 === y2 ? 1 : 0;
  let min = 0;
  let max = 0;
  let minX = 0;
  let minY = 0;
  let maxX = 0;
  let maxY = 0;

  for (let x = x0; x <= x2; x++) {
    for (let y = y0; y <= y2; y++) {
      if (x === x1 && y === y1) continue;
      const delta = colorDelta(img1, img1, pos, (y * width + x) * 4, true);
      if (delta === 0) {
        zeroes++;
        if (zeroes > 2) return false;
      } else if (delta < min) {
        min = delta;
        minX = x;
        minY = y;
      } else if (delta > max) {
        max = delta;
        maxX = x;
        maxY = y;
      }
    }
  }

  if (min === 0 || max === 0) return false;

  if (!img2) return true;
  return (
    (hasManySiblings(img1, minX, minY, width, height) &&
      hasManySiblings(img2, minX, minY, width, height)) ||
    (hasManySiblings(img1, maxX, maxY, width, height) &&
      hasManySiblings(img2, maxX, maxY, width, height))
  );
}

export function evaluateRegressionStatus(
  mismatchPercent: number,
  warnThresholdPercent: number,
  failThresholdPercent: number,
): RegressionStatus {
  if (mismatchPercent >= failThresholdPercent) return 'failed';
  if (mismatchPercent >= warnThresholdPercent) return 'warning';
  return 'passed';
}

function classifyRegion(
  x: number,
  y: number,
  width: number,
  height: number,
  pixelCount: number,
  avgDelta: number,
  totalPixels: number,
  canvasWidth: number,
  canvasHeight: number,
): Pick<DiffRegion, 'severity' | 'category' | 'label' | 'description'> {
  const areaPercent = (pixelCount / Math.max(totalPixels, 1)) * 100;
  const density = pixelCount / Math.max(width * height, 1);

  let severity: DefectSeverity = 'minor';
  if (areaPercent >= 0.9 || (pixelCount >= 1800 && avgDelta >= 0.28)) {
    severity = 'critical';
  } else if (areaPercent >= 0.2 || pixelCount >= 320 || avgDelta >= 0.45) {
    severity = 'major';
  }

  const aspect = width / Math.max(height, 1);
  let category: DiffRegion['category'] = 'Layout Shift';
  if (density > 0.72 && avgDelta >= 0.14) {
    category = 'Color Drift';
  } else if (height <= 28 && aspect >= 2.2) {
    category = 'Typography';
  } else if (density < 0.25 && (aspect >= 3.5 || aspect <= 0.3)) {
    category = 'Spacing';
  } else if (density > 0.55 && areaPercent >= 0.4) {
    category = 'Missing Element';
  }

  const vZone =
    y + height / 2 < canvasHeight * 0.24
      ? 'Header'
      : y + height / 2 > canvasHeight * 0.8
        ? 'Footer'
        : 'Body';
  const hZone =
    x + width / 2 < canvasWidth * 0.33
      ? 'Left'
      : x + width / 2 > canvasWidth * 0.67
        ? 'Right'
        : 'Center';

  const label = `${vZone} ${hZone} · ${category}`;
  const description = `${pixelCount.toLocaleString()} differing pixels across ${width}×${height}px (${Math.round(avgDelta * 100)}% avg perceptual delta).`;

  return { severity, category, label, description };
}

export const MAX_DIFF_PIXELS = 25_000_000;
const DIFF_CELL_SIZE = 16;
const DIFF_CHUNK_ROWS = 256;

interface RegionAccumulator {
  width: number;
  height: number;
  cellSize: number;
  cols: number;
  rows: number;
  cellHasDiff: Uint8Array;
  cellPixels: Uint32Array;
  cellDeltaSum: Float32Array;
  cellMaxDelta: Float32Array;
  cellMinX: Int32Array;
  cellMinY: Int32Array;
  cellMaxX: Int32Array;
  cellMaxY: Int32Array;
}

function createRegionAccumulator(
  width: number,
  height: number,
  cellSize = DIFF_CELL_SIZE,
): RegionAccumulator {
  const cols = Math.ceil(width / cellSize);
  const rows = Math.ceil(height / cellSize);
  const cellCount = cols * rows;
  return {
    width,
    height,
    cellSize,
    cols,
    rows,
    cellHasDiff: new Uint8Array(cellCount),
    cellPixels: new Uint32Array(cellCount),
    cellDeltaSum: new Float32Array(cellCount),
    cellMaxDelta: new Float32Array(cellCount),
    cellMinX: new Int32Array(cellCount).fill(width),
    cellMinY: new Int32Array(cellCount).fill(height),
    cellMaxX: new Int32Array(cellCount).fill(-1),
    cellMaxY: new Int32Array(cellCount).fill(-1),
  };
}

function finalizeRegionsFromAccumulator(
  acc: RegionAccumulator,
  mergeGap = 14,
  minPixels = 16,
): DiffRegion[] {
  const {
    width,
    height,
    cols,
    rows,
    cellHasDiff,
    cellPixels,
    cellDeltaSum,
    cellMaxDelta,
    cellMinX,
    cellMinY,
    cellMaxX,
    cellMaxY,
  } = acc;
  const cellCount = cols * rows;

  const visited = new Uint8Array(cellCount);
  interface RawBox {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    pixels: number;
    deltaSum: number;
    maxDelta: number;
  }
  const boxes: RawBox[] = [];
  const queue: number[] = [];

  for (let i = 0; i < cellCount; i++) {
    if (!cellHasDiff[i] || visited[i]) continue;
    visited[i] = 1;
    queue.length = 0;
    queue.push(i);

    let minX = cellMinX[i];
    let minY = cellMinY[i];
    let maxX = cellMaxX[i];
    let maxY = cellMaxY[i];
    let pixels = 0;
    let deltaSum = 0;
    let maxDelta = 0;

    while (queue.length > 0) {
      const cur = queue.pop()!;
      const cr = Math.floor(cur / cols);
      const cc = cur % cols;

      if (cellMinX[cur] < minX) minX = cellMinX[cur];
      if (cellMinY[cur] < minY) minY = cellMinY[cur];
      if (cellMaxX[cur] > maxX) maxX = cellMaxX[cur];
      if (cellMaxY[cur] > maxY) maxY = cellMaxY[cur];
      pixels += cellPixels[cur];
      deltaSum += cellDeltaSum[cur];
      if (cellMaxDelta[cur] > maxDelta) maxDelta = cellMaxDelta[cur];

      for (let dr = -1; dr <= 1; dr++) {
        const nr = cr + dr;
        if (nr < 0 || nr >= rows) continue;
        for (let dc = -1; dc <= 1; dc++) {
          const nc = cc + dc;
          if (nc < 0 || nc >= cols) continue;
          const nIdx = nr * cols + nc;
          if (cellHasDiff[nIdx] && !visited[nIdx]) {
            visited[nIdx] = 1;
            queue.push(nIdx);
          }
        }
      }
    }

    if (pixels >= minPixels) {
      boxes.push({ minX, minY, maxX, maxY, pixels, deltaSum, maxDelta });
    }
  }

  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const overlaps =
          a.minX - mergeGap <= b.maxX &&
          a.maxX + mergeGap >= b.minX &&
          a.minY - mergeGap <= b.maxY &&
          a.maxY + mergeGap >= b.minY;
        if (overlaps) {
          a.minX = Math.min(a.minX, b.minX);
          a.minY = Math.min(a.minY, b.minY);
          a.maxX = Math.max(a.maxX, b.maxX);
          a.maxY = Math.max(a.maxY, b.maxY);
          a.pixels += b.pixels;
          a.deltaSum += b.deltaSum;
          a.maxDelta = Math.max(a.maxDelta, b.maxDelta);
          boxes.splice(j, 1);
          merged = true;
          break;
        }
      }
      if (merged) break;
    }
  }

  const totalPixels = width * height;
  const severityRank: Record<DefectSeverity, number> = {
    critical: 3,
    major: 2,
    minor: 1,
  };

  const regions: DiffRegion[] = boxes.map((box) => {
    const rw = box.maxX - box.minX + 1;
    const rh = box.maxY - box.minY + 1;
    const avgDelta = box.deltaSum / Math.max(box.pixels, 1);
    const areaPercent = (box.pixels / Math.max(totalPixels, 1)) * 100;
    const meta = classifyRegion(
      box.minX,
      box.minY,
      rw,
      rh,
      box.pixels,
      avgDelta,
      totalPixels,
      width,
      height,
    );
    return {
      id: `reg-${box.minX}-${box.minY}-${rw}x${rh}`,
      index: 0,
      x: box.minX,
      y: box.minY,
      width: rw,
      height: rh,
      pixelCount: box.pixels,
      areaPercent,
      avgDelta,
      maxDelta: box.maxDelta,
      ...meta,
      ignored: false,
    };
  });

  regions.sort((a, b) => {
    const sevDiff = severityRank[b.severity] - severityRank[a.severity];
    if (sevDiff !== 0) return sevDiff;
    return b.pixelCount - a.pixelCount;
  });

  return regions.slice(0, 24).map((r, i) => ({ ...r, index: i + 1 }));
}

/**
 * Group mismatched pixels into discrete merged bounding boxes using a spatial cell grid
 * followed by iterative proximity merging (deterministic and O(N)).
 */
export function extractDiffRegions(
  mismatchFlags: Uint8Array,
  deltaMap: Float32Array,
  width: number,
  height: number,
  cellSize = DIFF_CELL_SIZE,
  mergeGap = 14,
  minPixels = 16,
): DiffRegion[] {
  const acc = createRegionAccumulator(width, height, cellSize);
  const {
    cols,
    cellHasDiff,
    cellPixels,
    cellDeltaSum,
    cellMaxDelta,
    cellMinX,
    cellMinY,
    cellMaxX,
    cellMaxY,
  } = acc;

  for (let y = 0; y < height; y++) {
    const r = (y / cellSize) | 0;
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      const idx = rowOffset + x;
      if (mismatchFlags[idx] !== 1) continue;
      const c = (x / cellSize) | 0;
      const cellIdx = r * cols + c;
      cellHasDiff[cellIdx] = 1;
      cellPixels[cellIdx]++;
      const d = deltaMap[idx];
      cellDeltaSum[cellIdx] += d;
      if (d > cellMaxDelta[cellIdx]) cellMaxDelta[cellIdx] = d;
      if (x < cellMinX[cellIdx]) cellMinX[cellIdx] = x;
      if (y < cellMinY[cellIdx]) cellMinY[cellIdx] = y;
      if (x > cellMaxX[cellIdx]) cellMaxX[cellIdx] = x;
      if (y > cellMaxY[cellIdx]) cellMaxY[cellIdx] = y;
    }
  }

  return finalizeRegionsFromAccumulator(acc, mergeGap, minPixels);
}

/**
 * Core pure pixel-to-pixel comparison engine.
 * Streams full-page images in horizontal strips and accumulates region cells inline,
 * avoiding per-pixel mismatch/delta scratch buffers while preserving exact output.
 */
export function comparePixelBuffers(
  baseline: Uint8ClampedArray,
  actual: Uint8ClampedArray,
  width: number,
  height: number,
  options: DiffOptions,
): DiffResult {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error(`Invalid image dimensions: ${width}x${height}.`);
  }
  const totalPixels = width * height;
  if (totalPixels > MAX_DIFF_PIXELS) {
    throw new Error(
      `Image dimensions ${width}×${height} (${totalPixels.toLocaleString()} px) exceed the maximum limit of ${MAX_DIFF_PIXELS.toLocaleString()} pixels.`,
    );
  }
  if (baseline.length !== actual.length || baseline.length !== totalPixels * 4) {
    throw new Error(
      `Image buffer size mismatch: expected ${totalPixels * 4} bytes, got baseline=${baseline.length}, actual=${actual.length}.`,
    );
  }

  const maxDelta = MAX_YIQ_DELTA * options.threshold * options.threshold;
  const diffData = new Uint8ClampedArray(totalPixels * 4);
  const acc = createRegionAccumulator(width, height, DIFF_CELL_SIZE);
  const {
    cols,
    cellSize,
    cellHasDiff,
    cellPixels,
    cellDeltaSum,
    cellMaxDelta,
    cellMinX,
    cellMinY,
    cellMaxX,
    cellMaxY,
  } = acc;

  let mismatchedPixels = 0;
  let antialiasedPixels = 0;
  let ignoredPixels = 0;

  const [dr, dg, db] = options.diffColor;
  const [ar, ag, ab] = options.aaColor;
  const masks = options.masks;
  const hasMasks = masks.length > 0;
  const activeMasks: MaskRect[] = [];
  const diffMaskOnly = options.diffMaskOnly;
  const ignoreAa = options.ignoreAntialiasing;
  const alpha = options.alpha;

  // Process in horizontal strips for better CPU cache locality on large full-page images.
  for (let stripStart = 0; stripStart < height; stripStart += DIFF_CHUNK_ROWS) {
    const stripEnd = Math.min(height, stripStart + DIFF_CHUNK_ROWS);
    for (let y = stripStart; y < stripEnd; y++) {
      const cellRowOffset = ((y / cellSize) | 0) * cols;
      const rowOffset = y * width;

      // Filter masks active for this row once rather than scanning all masks per pixel.
      activeMasks.length = 0;
      if (hasMasks) {
        for (let mIdx = 0; mIdx < masks.length; mIdx++) {
          const m = masks[mIdx];
          if (y >= m.y && y < m.y + m.height) {
            activeMasks.push(m);
          }
        }
      }
      const rowHasMasks = activeMasks.length > 0;

      for (let x = 0; x < width; x++) {
        const idx = rowOffset + x;
        const pos = idx << 2;

        if (rowHasMasks) {
          let masked = false;
          for (let mIdx = 0; mIdx < activeMasks.length; mIdx++) {
            const m = activeMasks[mIdx];
            if (x >= m.x && x < m.x + m.width) {
              masked = true;
              break;
            }
          }
          if (masked) {
            ignoredPixels++;
            if (diffMaskOnly) {
              diffData[pos] = 226;
              diffData[pos + 1] = 232;
              diffData[pos + 2] = 240;
              diffData[pos + 3] = 90;
            } else {
              diffData[pos] = Math.round(baseline[pos] * 0.65 + 148 * 0.35);
              diffData[pos + 1] = Math.round(baseline[pos + 1] * 0.65 + 163 * 0.35);
              diffData[pos + 2] = Math.round(baseline[pos + 2] * 0.65 + 184 * 0.35);
              diffData[pos + 3] = 255;
            }
            continue;
          }
        }

        // Fast exact RGBA match path before perceptual YIQ calculation.
        if (
          baseline[pos] === actual[pos] &&
          baseline[pos + 1] === actual[pos + 1] &&
          baseline[pos + 2] === actual[pos + 2] &&
          baseline[pos + 3] === actual[pos + 3]
        ) {
          if (!diffMaskOnly) {
            const gray =
              rgb2y(baseline[pos], baseline[pos + 1], baseline[pos + 2]) *
              (baseline[pos + 3] / 255);
            const val = Math.round(255 + (gray - 255) * alpha);
            diffData[pos] = val;
            diffData[pos + 1] = val;
            diffData[pos + 2] = val;
            diffData[pos + 3] = 255;
          }
          continue;
        }

        const delta = colorDelta(baseline, actual, pos, pos, false);
        const absDelta = Math.abs(delta);

        if (absDelta > maxDelta) {
          const aa =
            ignoreAa &&
            (isAntialiased(baseline, x, y, width, height, actual) ||
              isAntialiased(actual, x, y, width, height, baseline));

          if (aa) {
            antialiasedPixels++;
            if (!diffMaskOnly) {
              diffData[pos] = ar;
              diffData[pos + 1] = ag;
              diffData[pos + 2] = ab;
              diffData[pos + 3] = 175;
            }
          } else {
            mismatchedPixels++;
            const normalizedDelta = Math.min(1, Math.sqrt(absDelta / MAX_YIQ_DELTA));
            const cellIdx = cellRowOffset + ((x / cellSize) | 0);
            cellHasDiff[cellIdx] = 1;
            cellPixels[cellIdx]++;
            cellDeltaSum[cellIdx] += normalizedDelta;
            if (normalizedDelta > cellMaxDelta[cellIdx]) cellMaxDelta[cellIdx] = normalizedDelta;
            if (x < cellMinX[cellIdx]) cellMinX[cellIdx] = x;
            if (y < cellMinY[cellIdx]) cellMinY[cellIdx] = y;
            if (x > cellMaxX[cellIdx]) cellMaxX[cellIdx] = x;
            if (y > cellMaxY[cellIdx]) cellMaxY[cellIdx] = y;

            diffData[pos] = dr;
            diffData[pos + 1] = dg;
            diffData[pos + 2] = db;
            diffData[pos + 3] = 255;
          }
        } else if (!diffMaskOnly) {
          const gray =
            rgb2y(baseline[pos], baseline[pos + 1], baseline[pos + 2]) *
            (baseline[pos + 3] / 255);
          const val = Math.round(255 + (gray - 255) * alpha);
          diffData[pos] = val;
          diffData[pos + 1] = val;
          diffData[pos + 2] = val;
          diffData[pos + 3] = 255;
        }
      }
    }
  }

  const effectivePixels = Math.max(1, totalPixels - ignoredPixels);
  const mismatchPercent = (mismatchedPixels / effectivePixels) * 100;
  const matchPercent = Math.max(0, 100 - mismatchPercent);
  const status = evaluateRegressionStatus(
    mismatchPercent,
    options.warnThresholdPercent,
    options.failThresholdPercent,
  );
  const regions = finalizeRegionsFromAccumulator(acc);
  const end = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    width,
    height,
    totalPixels,
    mismatchedPixels,
    antialiasedPixels,
    ignoredPixels,
    mismatchPercent: Number(mismatchPercent.toFixed(4)),
    matchPercent: Number(matchPercent.toFixed(4)),
    status,
    regions,
    durationMs: Number((end - start).toFixed(1)),
    diffData,
  };
}

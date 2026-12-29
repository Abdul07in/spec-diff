import { computeComponentCropRect, type CropRect } from './fixPromptBuilder';
import type { DiffRegion } from '../types/diff';

export interface RenderedComponentCrop {
  dataUrl: string;
  blob: Blob;
  width: number;
  height: number;
  cropRect: CropRect;
}

export interface CopyFixPromptResult {
  copiedText: boolean;
  copiedImage: boolean;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image for crop`));
    img.src = src;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Could not encode PNG image'));
    }, 'image/png');
  });
}

/**
 * Renders an annotated composite PNG showing the cropped region from
 * A (Baseline), B (Actual), and optionally the Diff Map side by side.
 */
export async function renderComponentComparisonCrop(params: {
  baselineSrc: string;
  actualSrc: string;
  diffSrc?: string;
  region: Pick<DiffRegion, 'x' | 'y' | 'width' | 'height' | 'index' | 'severity'>;
  imageWidth: number;
  imageHeight: number;
  padding?: number;
}): Promise<RenderedComponentCrop> {
  const {
    baselineSrc,
    actualSrc,
    diffSrc,
    region,
    imageWidth,
    imageHeight,
    padding = 24,
  } = params;

  if (!baselineSrc && !actualSrc) {
    throw new Error('Screenshots are not available for this run.');
  }

  const [baseImg, actualImg, diffImg] = await Promise.all([
    baselineSrc ? loadImage(baselineSrc).catch(() => null) : Promise.resolve(null),
    actualSrc ? loadImage(actualSrc).catch(() => null) : Promise.resolve(null),
    diffSrc ? loadImage(diffSrc).catch(() => null) : Promise.resolve(null),
  ]);

  const refWidth = imageWidth || baseImg?.naturalWidth || actualImg?.naturalWidth || 1280;
  const refHeight = imageHeight || baseImg?.naturalHeight || actualImg?.naturalHeight || 720;
  const cropRect = computeComponentCropRect(region, refWidth, refHeight, padding);

  const panels: Array<{ label: string; badgeBg: string; badgeText: string; img: HTMLImageElement | null }> = [
    { label: 'A · BASELINE', badgeBg: '#0f172a', badgeText: '#f8fafc', img: baseImg },
    { label: 'B · ACTUAL', badgeBg: '#4f46e5', badgeText: '#ffffff', img: actualImg },
  ];
  if (diffImg) {
    panels.push({ label: 'DIFF MAP', badgeBg: '#be123c', badgeText: '#ffffff', img: diffImg });
  }

  const outerPad = 16;
  const panelGap = 12;
  const headerH = 28;
  const maxPanelW = panels.length === 3 ? 340 : 480;
  const minPanelW = 200;
  const maxPanelH = 380;

  const scaleToFit = Math.min(
    maxPanelW / cropRect.width,
    maxPanelH / cropRect.height,
    2.5,
  );
  const scale = Math.max(
    scaleToFit,
    cropRect.width < minPanelW ? Math.min(minPanelW / cropRect.width, 2.5) : scaleToFit,
  );

  const drawW = Math.max(120, Math.round(cropRect.width * scale));
  const drawH = Math.max(60, Math.round(cropRect.height * scale));
  const totalW = outerPad * 2 + panels.length * drawW + (panels.length - 1) * panelGap;
  const totalH = outerPad * 2 + headerH + drawH;

  const canvas = document.createElement('canvas');
  canvas.width = totalW;
  canvas.height = totalH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize image canvas');
  }

  // Clean neutral frame so pasted PNG looks sharp on both light and dark AI chats
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, totalW, totalH);

  // Subtle highlight box color aligned with severity
  const strokeColor =
    region.severity === 'critical'
      ? '#f43f5e'
      : region.severity === 'major'
        ? '#f59e0b'
        : '#38bdf8';

  const relX = (region.x - cropRect.x) * (drawW / cropRect.width);
  const relY = (region.y - cropRect.y) * (drawH / cropRect.height);
  const relW = Math.max(2, region.width * (drawW / cropRect.width));
  const relH = Math.max(2, region.height * (drawH / cropRect.height));

  panels.forEach((panel, idx) => {
    const px = outerPad + idx * (drawW + panelGap);
    const py = outerPad;

    // Header bar
    ctx.fillStyle = panel.badgeBg;
    ctx.fillRect(px, py, drawW, headerH - 4);
    ctx.fillStyle = panel.badgeText;
    ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textBaseline = 'middle';
    ctx.fillText(panel.label, px + 8, py + (headerH - 4) / 2);

    const imgY = py + headerH;

    // Checkerboard backing behind screenshot crop
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(px, imgY, drawW, drawH);

    if (panel.img) {
      const natScaleX = panel.img.naturalWidth / refWidth;
      const natScaleY = panel.img.naturalHeight / refHeight;
      const sx = cropRect.x * natScaleX;
      const sy = cropRect.y * natScaleY;
      const sw = cropRect.width * natScaleX;
      const sh = cropRect.height * natScaleY;
      ctx.drawImage(panel.img, sx, sy, sw, sh, px, imgY, drawW, drawH);
    } else {
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(px, imgY, drawW, drawH);
      ctx.fillStyle = '#475569';
      ctx.font = '500 12px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Unavailable', px + drawW / 2, imgY + drawH / 2);
      ctx.textAlign = 'left';
    }

    // Highlight box around exact changed component region inside padded crop
    if (padding > 0) {
      ctx.save();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(px + relX, imgY + relY, relW, relH);
      ctx.restore();
    }

    // Panel border
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, imgY + 0.5, drawW - 1, drawH - 1);
  });

  const blob = await canvasToBlob(canvas);
  const dataUrl = canvas.toDataURL('image/png');
  return {
    dataUrl,
    blob,
    width: totalW,
    height: totalH,
    cropRect,
  };
}

/**
 * Copies the prompt text AND the cropped component PNG together when the browser
 * supports multi-type ClipboardItem, falling back cleanly to text-only copy.
 */
export async function copyFixPromptWithImage(params: {
  prompt: string;
  imageBlob?: Blob | null;
}): Promise<CopyFixPromptResult> {
  const { prompt, imageBlob } = params;

  if (
    imageBlob &&
    typeof ClipboardItem !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.write === 'function'
  ) {
    try {
      const item = new ClipboardItem({
        'text/plain': new Blob([prompt], { type: 'text/plain' }),
        'image/png': imageBlob,
      });
      await navigator.clipboard.write([item]);
      return { copiedText: true, copiedImage: true };
    } catch {
      // Some browsers or iframe contexts reject multi-MIME clipboard writes; fall back below.
    }
  }

  try {
    await navigator.clipboard.writeText(prompt);
    return { copiedText: true, copiedImage: false };
  } catch {
    // Fallback for restricted iframe contexts where the async Clipboard API is blocked
    try {
      const textarea = document.createElement('textarea');
      textarea.value = prompt;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.top = '-9999px';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      textarea.remove();
      return { copiedText: ok, copiedImage: false };
    } catch {
      return { copiedText: false, copiedImage: false };
    }
  }
}

export async function copyImageBlobToClipboard(blob: Blob): Promise<boolean> {
  if (
    typeof ClipboardItem === 'undefined' ||
    !navigator.clipboard ||
    typeof navigator.clipboard.write !== 'function'
  ) {
    return false;
  }
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch {
    return false;
  }
}

export function downloadImageBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

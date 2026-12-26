export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image file.'));
    img.src = src;
  });
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a PNG, JPG, WebP, or SVG image file.'));
      return;
    }
    const maxBytes = 12 * 1024 * 1024;
    if (file.size > maxBytes) {
      reject(new Error('Image exceeds the 12 MB upload limit.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Unable to read image file.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Rasterize two image sources onto identical-size RGBA buffers for pixel-to-pixel diffing.
 * Aligns tall full-page screenshots at (0, 0) instead of stretching mismatched heights so
 * extra or missing sections at the bottom appear cleanly in the diff heatmap.
 */
export async function rasterizePair(
  baselineSrc: string,
  actualSrc: string,
  maxWidth = 1440,
  maxHeight = 8000,
): Promise<{
  width: number;
  height: number;
  baselinePixels: Uint8ClampedArray;
  actualPixels: Uint8ClampedArray;
}> {
  const [bImg, aImg] = await Promise.all([
    loadImageElement(baselineSrc),
    loadImageElement(actualSrc),
  ]);

  const bNatW = Math.max(1, bImg.naturalWidth || 1);
  const bNatH = Math.max(1, bImg.naturalHeight || 1);
  const aNatW = Math.max(1, aImg.naturalWidth || 1);
  const aNatH = Math.max(1, aImg.naturalHeight || 1);

  const rawW = Math.max(bNatW, aNatW);
  const scale = rawW > maxWidth ? maxWidth / rawW : 1;

  const bDrawW = Math.max(1, Math.round(bNatW * scale));
  const bDrawH = Math.max(1, Math.round(bNatH * scale));
  const aDrawW = Math.max(1, Math.round(aNatW * scale));
  const aDrawH = Math.max(1, Math.round(aNatH * scale));

  const width = Math.max(bDrawW, aDrawW);
  const rawMaxH = Math.max(bDrawH, aDrawH);
  const height = Math.min(maxHeight, rawMaxH);

  const bCanvas = document.createElement('canvas');
  bCanvas.width = width;
  bCanvas.height = height;
  const bCtx = bCanvas.getContext('2d', { willReadFrequently: true })!;
  bCtx.fillStyle = '#FFFFFF';
  bCtx.fillRect(0, 0, width, height);
  bCtx.drawImage(bImg, 0, 0, bDrawW, bDrawH);

  const aCanvas = document.createElement('canvas');
  aCanvas.width = width;
  aCanvas.height = height;
  const aCtx = aCanvas.getContext('2d', { willReadFrequently: true })!;
  aCtx.fillStyle = '#FFFFFF';
  aCtx.fillRect(0, 0, width, height);
  aCtx.drawImage(aImg, 0, 0, aDrawW, aDrawH);

  return {
    width,
    height,
    baselinePixels: bCtx.getImageData(0, 0, width, height).data,
    actualPixels: aCtx.getImageData(0, 0, width, height).data,
  };
}

export function diffBufferToDataUrl(
  diffData: Uint8ClampedArray,
  width: number,
  height: number,
): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const imageData = new ImageData(new Uint8ClampedArray(diffData), width, height);
  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL('image/png');
}

export function downloadTextFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

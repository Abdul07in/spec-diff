export interface CanvasTransform {
  x: number;
  y: number;
  zoom: number;
}

export const CANVAS_MIN_ZOOM = 0.15;
export const CANVAS_MAX_ZOOM = 4;

export const DEFAULT_CANVAS_TRANSFORM: CanvasTransform = {
  x: 0,
  y: 0,
  zoom: 1,
};

export function clampZoom(zoom: number, min = CANVAS_MIN_ZOOM, max = CANVAS_MAX_ZOOM): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.max(min, Math.min(max, Math.round(zoom * 1000) / 1000));
}

/**
 * Computes the next canvas transform when zooming around a viewport-relative anchor point
 * so the world coordinate directly under the cursor remains stationary.
 */
export function zoomAtPoint(params: {
  current: CanvasTransform;
  nextZoom: number;
  anchorX: number;
  anchorY: number;
  min?: number;
  max?: number;
}): CanvasTransform {
  const { current, anchorX, anchorY, min = CANVAS_MIN_ZOOM, max = CANVAS_MAX_ZOOM } = params;
  const safeCurrentZoom = current.zoom > 0 && Number.isFinite(current.zoom) ? current.zoom : 1;
  const clamped = clampZoom(params.nextZoom, min, max);
  const ratio = clamped / safeCurrentZoom;
  return {
    x: Math.round((anchorX - (anchorX - current.x) * ratio) * 100) / 100,
    y: Math.round((anchorY - (anchorY - current.y) * ratio) * 100) / 100,
    zoom: clamped,
  };
}

/**
 * Computes a centered fit-to-viewport transform for a given content rectangle.
 * Defaults to capping zoom at 1 so raster captures stay sharp instead of over-upscaling.
 */
export function computeFitTransform(params: {
  viewportWidth: number;
  viewportHeight: number;
  contentWidth: number;
  contentHeight: number;
  padding?: number;
  maxFitZoom?: number;
}): CanvasTransform {
  const {
    viewportWidth,
    viewportHeight,
    contentWidth,
    contentHeight,
    padding = 48,
    maxFitZoom = 1,
  } = params;

  if (
    !Number.isFinite(viewportWidth) ||
    !Number.isFinite(viewportHeight) ||
    !Number.isFinite(contentWidth) ||
    !Number.isFinite(contentHeight) ||
    viewportWidth <= 0 ||
    viewportHeight <= 0 ||
    contentWidth <= 0 ||
    contentHeight <= 0
  ) {
    return DEFAULT_CANVAS_TRANSFORM;
  }

  const availW = Math.max(80, viewportWidth - padding * 2);
  const availH = Math.max(80, viewportHeight - padding * 2);
  const scaleX = availW / contentWidth;
  const scaleY = availH / contentHeight;
  const zoom = clampZoom(Math.min(scaleX, scaleY, maxFitZoom));

  const x = Math.round(((viewportWidth - contentWidth * zoom) / 2) * 100) / 100;
  const y = Math.round((Math.max(padding, (viewportHeight - contentHeight * zoom) / 2)) * 100) / 100;

  return { x, y, zoom };
}

/**
 * Converts a viewport-relative screen point into canvas world coordinates.
 */
export function screenToWorld(params: {
  screenX: number;
  screenY: number;
  transform: CanvasTransform;
}): { x: number; y: number } {
  const { screenX, screenY, transform } = params;
  const safeZoom = transform.zoom > 0 && Number.isFinite(transform.zoom) ? transform.zoom : 1;
  return {
    x: (screenX - transform.x) / safeZoom,
    y: (screenY - transform.y) / safeZoom,
  };
}

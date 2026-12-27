import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CANVAS_MAX_ZOOM,
  CANVAS_MIN_ZOOM,
  clampZoom,
  computeFitTransform,
  screenToWorld,
  zoomAtPoint,
} from '../../src/utils/canvasTransform';

describe('canvasTransform', () => {
  it('clamps zoom safely within min and max bounds', () => {
    assert.equal(clampZoom(0.01), CANVAS_MIN_ZOOM);
    assert.equal(clampZoom(9.5), CANVAS_MAX_ZOOM);
    assert.equal(clampZoom(Number.NaN), 1);
    assert.equal(clampZoom(1.2345), 1.235);
  });

  it('keeps the cursor world point fixed when zooming around an anchor', () => {
    const start = { x: 100, y: 50, zoom: 1 };
    const anchorX = 400;
    const anchorY = 300;
    const before = screenToWorld({ screenX: anchorX, screenY: anchorY, transform: start });

    const next = zoomAtPoint({
      current: start,
      nextZoom: 2,
      anchorX,
      anchorY,
    });
    const after = screenToWorld({ screenX: anchorX, screenY: anchorY, transform: next });

    assert.equal(next.zoom, 2);
    assert.ok(Math.abs(after.x - before.x) < 0.01);
    assert.ok(Math.abs(after.y - before.y) < 0.01);
  });

  it('centers and scales content cleanly inside viewport for fit transform', () => {
    const fit = computeFitTransform({
      viewportWidth: 1000,
      viewportHeight: 700,
      contentWidth: 2000,
      contentHeight: 1000,
      padding: 50,
    });
    assert.equal(fit.zoom, 0.45);
    assert.equal(fit.x, 50);
    assert.ok(fit.y >= 50);
  });

  it('caps fit zoom at maxFitZoom (1 by default) for smaller content', () => {
    const fit = computeFitTransform({
      viewportWidth: 1200,
      viewportHeight: 800,
      contentWidth: 600,
      contentHeight: 400,
      padding: 40,
    });
    assert.equal(fit.zoom, 1);
    assert.equal(fit.x, 300);
    assert.equal(fit.y, 200);
  });

  it('returns default identity transform on invalid dimensions', () => {
    const fit = computeFitTransform({
      viewportWidth: 0,
      viewportHeight: 600,
      contentWidth: 1000,
      contentHeight: 500,
    });
    assert.deepEqual(fit, { x: 0, y: 0, zoom: 1 });
  });
});

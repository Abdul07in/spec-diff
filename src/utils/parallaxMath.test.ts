import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  clamp,
  computeElementProgress,
  computeHeroParallax,
  computeParallaxOffset,
} from './parallaxMath';

describe('parallaxMath', () => {
  it('clamps finite and non-finite values safely', () => {
    assert.equal(clamp(5, 0, 10), 5);
    assert.equal(clamp(-4, 0, 10), 0);
    assert.equal(clamp(22, 0, 10), 10);
    assert.equal(clamp(Number.NaN, 0, 10), 0);
  });

  it('computes viewport progress cleanly from entry to exit', () => {
    // Entering at bottom edge: top === viewportHeight
    assert.equal(computeElementProgress(900, 400, 900), 0);
    // Leaving at top edge: top === -rectHeight
    assert.equal(computeElementProgress(-400, 400, 900), 1);
    // Centered: element center at 450 when viewport is 900
    assert.equal(computeElementProgress(250, 400, 900), 0.5);
    // Clamped past viewport bounds
    assert.equal(computeElementProgress(1600, 400, 900), 0);
    assert.equal(computeElementProgress(-900, 400, 900), 1);
  });

  it('centers parallax offset around zero at midpoint', () => {
    assert.equal(computeParallaxOffset(0.5, 48), 0);
    assert.equal(computeParallaxOffset(0, 48), -48);
    assert.equal(computeParallaxOffset(1, 48), 48);
    assert.equal(computeParallaxOffset(0.25, -40), 20);
  });

  it('computes clamped counter-drifting hero parallax transforms', () => {
    const top = computeHeroParallax(0, 900);
    assert.equal(top.bgY, 0);
    assert.equal(top.stageY, 0);
    assert.equal(top.stageScale, 1);

    const mid = computeHeroParallax(450, 900);
    assert.ok(mid.bgY > 0);
    assert.ok(mid.stageY < 0);
    assert.ok(mid.badgeLeftY < mid.stageY);
    assert.ok(mid.badgeRightY > 0);
    assert.ok(mid.stageScale < 1 && mid.stageScale > 0.95);

    // Clamped far below the fold
    const deep = computeHeroParallax(8000, 900);
    assert.equal(deep.scrollProgress, 1);
    assert.equal(deep.bgY, computeHeroParallax(1125, 900).bgY);
  });
});

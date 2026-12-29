import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildComponentFixPrompt,
  buildCropFilename,
  computeComponentCropRect,
} from './fixPromptBuilder';
import type { DiffRegion } from '../types/diff';

const SAMPLE_REGION: DiffRegion = {
  id: 'reg-1',
  index: 2,
  x: 120,
  y: 40,
  width: 240,
  height: 80,
  pixelCount: 1920,
  areaPercent: 3.5,
  avgDelta: 0.424,
  maxDelta: 0.91,
  severity: 'major',
  category: 'Color Drift',
  label: 'Primary CTA button',
  description: 'Button background shifted darker and text contrast decreased.',
  ignored: false,
  targetSelector: '.hero-cta',
  expected: 'Keep indigo-600 background with white label.',
  note: 'Seen after Tailwind token update.',
  issueStatus: 'open',
};

test('computeComponentCropRect adds padding and clamps inside image bounds', () => {
  const inner = computeComponentCropRect({ x: 100, y: 100, width: 200, height: 50 }, 1280, 720, 24);
  assert.deepEqual(inner, {
    x: 76,
    y: 76,
    width: 248,
    height: 98,
    imageWidth: 1280,
    imageHeight: 720,
    padding: 24,
  });

  const edge = computeComponentCropRect({ x: 5, y: 4, width: 300, height: 200 }, 250, 150, 24);
  assert.deepEqual(edge, {
    x: 0,
    y: 0,
    width: 250,
    height: 150,
    imageWidth: 250,
    imageHeight: 150,
    padding: 24,
  });

  const tight = computeComponentCropRect({ x: 20, y: 30, width: 60, height: 40 }, 400, 300, 0);
  assert.deepEqual(tight, {
    x: 20,
    y: 30,
    width: 60,
    height: 40,
    imageWidth: 400,
    imageHeight: 300,
    padding: 0,
  });
});

test('buildComponentFixPrompt includes A-to-B details, delta %, screenshot note, and DOM changes', () => {
  const cropRect = computeComponentCropRect(SAMPLE_REGION, 1440, 900, 24);
  const prompt = buildComponentFixPrompt({
    title: 'Checkout Page',
    suite: 'Marketing',
    baselineLabel: 'Figma Design',
    baselineUrl: 'https://figma.com/file/abc',
    actualLabel: 'Staging Build',
    actualUrl: 'https://staging.example.com',
    imageWidth: 1440,
    imageHeight: 900,
    region: SAMPLE_REGION,
    cropRect,
    hasDiffPane: true,
    domChanges: [
      {
        selector: '.hero-cta',
        property: 'background-color',
        baseline: 'rgb(79, 70, 229)',
        target: 'rgb(30, 27, 75)',
      },
    ],
  });

  assert.match(prompt, /# Fix Visual Difference \(A → B\): Primary CTA button/);
  assert.match(prompt, /\*\*A · Baseline\*\* \| \*\*B · Actual\*\* \| \*\*Diff Map\*\*/);
  assert.match(prompt, /crop `x:96 y:16, 288×128px` \(\+24px context\)/);
  assert.match(prompt, /The highlighted box marks the exact changed region\./);
  assert.match(prompt, /Avg Delta:\*\* 42%/);
  assert.match(prompt, /Target Selector:\*\* `\.hero-cta`/);
  assert.match(prompt, /Expected result:\*\* Keep indigo-600 background/);
  assert.match(prompt, /QA notes:\*\* Seen after Tailwind token update/);
  assert.match(prompt, /\| `\.hero-cta` \| `background-color` \| `rgb\(79, 70, 229\)` \| `rgb\(30, 27, 75\)` \|/);

  const tightCrop = computeComponentCropRect(SAMPLE_REGION, 1440, 900, 0);
  const tightPrompt = buildComponentFixPrompt({
    title: 'Checkout Page',
    baselineLabel: 'Figma Design',
    actualLabel: 'Staging Build',
    imageWidth: 1440,
    imageHeight: 900,
    region: SAMPLE_REGION,
    cropRect: tightCrop,
  });
  assert.match(tightPrompt, /\(tight crop\)/);
  assert.match(tightPrompt, /The entire crop covers the exact changed region\./);
});

test('buildComponentFixPrompt converts measurements and CSS diffs to rem when unit is rem', () => {
  const cropRect = computeComponentCropRect(SAMPLE_REGION, 1280, 760, 24);
  const prompt = buildComponentFixPrompt({
    title: 'Checkout Page',
    baselineLabel: 'A',
    actualLabel: 'B',
    imageWidth: 1280,
    imageHeight: 760,
    region: SAMPLE_REGION,
    cropRect,
    unit: 'rem',
    remBase: 16,
    domChanges: [
      {
        selector: '.hero-cta',
        property: 'padding',
        baseline: '12px 24px',
        target: '8px 16px',
      },
    ],
  });

  assert.match(prompt, /Viewport:\*\* 80×47\.5rem \(1rem = 16px\)/);
  assert.match(prompt, /\(\+1\.5rem context\)/);
  assert.match(prompt, /Component Bounds:\*\* x:7\.5rem y:2\.5rem · 15×5rem/);
  assert.match(prompt, /\| `\.hero-cta` \| `padding` \| `0\.75rem 1\.5rem` \| `0\.5rem 1rem` \|/);
});

test('buildCropFilename creates a clean slug with region index', () => {
  assert.equal(buildCropFilename('App 2 / Pricing!', 3), 'specdiff-fix-app-2-pricing-r3.png');
  assert.equal(buildCropFilename('', 1), 'specdiff-fix-component-r1.png');
});

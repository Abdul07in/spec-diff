import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  formatRegionIssueMarkdown,
  formatRunIssuesMarkdown,
  getIssueStatusLabel,
  mergeRegionAnnotations,
} from '../../src/utils/issueExport';
import type { DiffRegion, RegressionRun } from '../../src/types/diff';

function makeSampleRun(regions: DiffRegion[], targetSelector?: string): RegressionRun {
  return {
    id: 'run-issue-1',
    suite: 'Checkout',
    title: 'Primary CTA Diff',
    description: 'Button comparison',
    sourceKind: 'screenshot-vs-url',
    targetSelector,
    baselineMeta: {
      kind: 'screenshot-vs-url',
      name: 'cta-baseline.png',
      viewport: '1280×760',
      capturedAt: '2026-12-27T03:00:00.000Z',
    },
    actualMeta: {
      kind: 'screenshot-vs-url',
      name: 'staging.acme.dev',
      url: 'https://staging.acme.dev/checkout',
      viewport: '1280×760',
      capturedAt: '2026-12-27T03:00:00.000Z',
    },
    baselineSrc: '',
    actualSrc: '',
    width: 1280,
    height: 760,
    mismatchPercent: 1.42,
    matchPercent: 98.58,
    mismatchedPixels: 13800,
    regionCount: regions.length,
    criticalCount: regions.filter((r) => r.severity === 'critical').length,
    threshold: 0.1,
    status: 'failed',
    failThresholdPercent: 1,
    createdAt: '2026-12-27T03:00:00.000Z',
    regions,
    masks: [],
  };
}

describe('issueExport helpers', () => {
  it('labels issue statuses cleanly with Open as default', () => {
    assert.equal(getIssueStatusLabel(undefined), 'Open');
    assert.equal(getIssueStatusLabel('open'), 'Open');
    assert.equal(getIssueStatusLabel('accepted'), 'Accepted');
    assert.equal(getIssueStatusLabel('fixed'), 'Fixed');
  });

  it('formats a single annotated region into concise Markdown issue text', () => {
    const region: DiffRegion = {
      id: 'reg-1',
      index: 1,
      x: 120,
      y: 240,
      width: 220,
      height: 56,
      pixelCount: 4100,
      areaPercent: 0.42,
      avgDelta: 0.35,
      maxDelta: 0.88,
      severity: 'critical',
      category: 'Layout Shift',
      label: 'CTA moved',
      description: 'Submit button shifted down by 8px.',
      ignored: false,
      expected: 'Button should align with price summary baseline.',
      note: 'Check margin-top on .checkout-cta',
      issueStatus: 'open',
    };
    const md = formatRegionIssueMarkdown(makeSampleRun([region], '.checkout-cta'), region);
    assert.ok(md.includes('### Visual Difference #1: Layout Shift — Primary CTA Diff'));
    assert.ok(md.includes('**Severity:** CRITICAL'));
    assert.ok(md.includes('**Target Element:** `.checkout-cta`'));
    assert.ok(md.includes('**Bounds:** x:120, y:240 (220×56px · 0.42% of frame)'));
    assert.ok(md.includes('**Expected:** Button should align with price summary baseline.'));
    assert.ok(md.includes('**Notes:** Check margin-top on .checkout-cta'));
  });

  it('filters out accepted and fixed regions when onlyOpen is true', () => {
    const r1: DiffRegion = {
      id: 'r1',
      index: 1,
      x: 0,
      y: 0,
      width: 40,
      height: 40,
      pixelCount: 200,
      areaPercent: 0.1,
      avgDelta: 0.2,
      maxDelta: 0.5,
      severity: 'major',
      category: 'Color Drift',
      label: 'Header tint',
      description: 'Header background is slightly darker.',
      ignored: false,
      issueStatus: 'open',
    };
    const r2: DiffRegion = { ...r1, id: 'r2', index: 2, issueStatus: 'accepted' };
    const r3: DiffRegion = { ...r1, id: 'r3', index: 3, issueStatus: 'fixed' };

    const openOnly = formatRunIssuesMarkdown(makeSampleRun([r1, r2, r3]), { onlyOpen: true });
    assert.ok(openOnly.includes('Findings Included:** 1 of 3'));
    assert.ok(openOnly.includes('#1: Color Drift'));
    assert.ok(!openOnly.includes('#2: Color Drift'));
    assert.ok(!openOnly.includes('#3: Color Drift'));
  });

  it('preserves saved annotations when merging recomputed regions with matching IDs', () => {
    const prev: DiffRegion[] = [
      {
        id: 'reg-24-36-164x48',
        index: 1,
        x: 24,
        y: 36,
        width: 164,
        height: 48,
        pixelCount: 7720,
        areaPercent: 8.04,
        avgDelta: 0.6,
        maxDelta: 0.68,
        severity: 'critical',
        category: 'Color Drift',
        label: 'CTA',
        description: 'Changed fill.',
        ignored: false,
        issueStatus: 'accepted',
        expected: 'Brand red test variant',
        note: 'Approved by design',
        targetSelector: 'header',
      },
    ];
    const next: DiffRegion[] = [
      {
        id: 'reg-24-36-164x48',
        index: 1,
        x: 24,
        y: 36,
        width: 164,
        height: 48,
        pixelCount: 7720,
        areaPercent: 8.04,
        avgDelta: 0.6,
        maxDelta: 0.68,
        severity: 'critical',
        category: 'Color Drift',
        label: 'CTA',
        description: 'Changed fill.',
        ignored: false,
      },
    ];
    const merged = mergeRegionAnnotations(prev, next);
    assert.equal(merged[0].issueStatus, 'accepted');
    assert.equal(merged[0].expected, 'Brand red test variant');
    assert.equal(merged[0].note, 'Approved by design');
    assert.equal(merged[0].targetSelector, 'header');
  });
});

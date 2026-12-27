import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ALL_NAV_ITEMS,
  STUDIO_NAV_GROUPS,
  resolveSidebarActiveTab,
  searchStudioItems,
} from '../../src/utils/studioSearch';
import type { RegressionRun } from '../../src/types/diff';

function makeRun(overrides: Partial<RegressionRun>): RegressionRun {
  return {
    id: overrides.id ?? 'run-1',
    title: overrides.title ?? 'Checkout Hero',
    suite: overrides.suite ?? 'Storefront',
    description: overrides.description ?? 'Test visual comparison run',
    createdAt: overrides.createdAt ?? '2026-12-27T01:00:00.000Z',
    sourceKind: overrides.sourceKind ?? 'hosted-vs-hosted',
    baselineMeta: overrides.baselineMeta ?? {
      kind: 'hosted-vs-hosted',
      name: 'prod.example.com',
      url: 'https://prod.example.com',
      viewport: '1280×760',
      capturedAt: '2026-12-27T01:00:00.000Z',
    },
    actualMeta: overrides.actualMeta ?? {
      kind: 'hosted-vs-hosted',
      name: 'qa.example.com',
      url: 'https://qa.example.com',
      viewport: '1280×760',
      capturedAt: '2026-12-27T01:00:00.000Z',
    },
    baselineSrc: '',
    actualSrc: '',
    width: overrides.width ?? 1280,
    height: overrides.height ?? 760,
    mismatchedPixels: 120,
    matchPercent: 99.98,
    mismatchPercent: 0.02,
    regionCount: 0,
    criticalCount: 0,
    threshold: 0.1,
    status: overrides.status ?? 'passed',
    failThresholdPercent: 1,
    regions: [],
    masks: [],
    isLiveFrame: overrides.isLiveFrame,
  };
}

describe('studioSearch navigation grouping', () => {
  it('groups sidebar destinations into Workspace, Results, and System without duplicate IDs', () => {
    assert.deepEqual(
      STUDIO_NAV_GROUPS.map((g) => g.label),
      ['Workspace', 'Results', 'System'],
    );
    const ids = ALL_NAV_ITEMS.map((item) => item.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.deepEqual(ids, ['compare', 'xray', 'flows', 'history', 'settings']);
  });

  it('maps per-run report and scripts tabs back to compare in the sidebar', () => {
    assert.equal(resolveSidebarActiveTab('report'), 'compare');
    assert.equal(resolveSidebarActiveTab('scripts'), 'compare');
    assert.equal(resolveSidebarActiveTab('compare'), 'compare');
    assert.equal(resolveSidebarActiveTab('history'), 'history');
    assert.equal(resolveSidebarActiveTab('xray'), 'xray');
  });
});

describe('searchStudioItems', () => {
  const runs: RegressionRun[] = [
    makeRun({
      id: 'r1',
      title: 'Pricing Table Desktop',
      suite: 'Marketing',
      status: 'failed',
      createdAt: '2026-12-27T02:00:00.000Z',
    }),
    makeRun({
      id: 'r2',
      title: 'Checkout Modal',
      suite: 'Payments',
      status: 'warning',
      sourceKind: 'figma-design',
      createdAt: '2026-12-27T03:00:00.000Z',
    }),
    makeRun({
      id: 'r3',
      title: 'Navbar Mobile',
      suite: 'Marketing',
      status: 'passed',
      width: 390,
      height: 844,
      createdAt: '2026-12-27T01:00:00.000Z',
    }),
  ];

  const flows = [
    { id: 'f1', name: 'Checkout Smoke Flow', description: 'Verify cart and payment step', stepCount: 4 },
  ];

  it('returns recent runs, nav items, and flows when query is empty', () => {
    const result = searchStudioItems({ query: '   ', runs, flows });
    assert.equal(result.runs.length, 3);
    assert.equal(result.navItems.length, ALL_NAV_ITEMS.length);
    assert.equal(result.flows.length, 1);
  });

  it('matches runs by status synonym ("review") and source kind ("figma")', () => {
    const result = searchStudioItems({ query: 'figma review', runs, flows });
    assert.equal(result.runs.length, 1);
    assert.equal(result.runs[0]?.run.id, 'r2');
  });

  it('matches runs by suite and viewport dimensions', () => {
    const result = searchStudioItems({ query: 'marketing 390x844', runs, flows });
    assert.equal(result.runs.length, 1);
    assert.equal(result.runs[0]?.run.id, 'r3');
  });

  it('finds navigation destinations by keyword ("report") and flows by name', () => {
    const reportNav = searchStudioItems({ query: 'report', runs, flows });
    assert.ok(reportNav.navItems.some((item) => item.id === 'history'));

    const flowHit = searchStudioItems({ query: 'smoke', runs, flows });
    assert.equal(flowHit.flows.length, 1);
    assert.equal(flowHit.flows[0]?.id, 'f1');
  });

  it('returns empty arrays when nothing matches all query tokens', () => {
    const result = searchStudioItems({ query: 'nonexistent-xyz-token', runs, flows });
    assert.equal(result.runs.length, 0);
    assert.equal(result.navItems.length, 0);
    assert.equal(result.flows.length, 0);
  });
});

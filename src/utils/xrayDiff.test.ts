import test from 'node:test';
import assert from 'node:assert/strict';
import { compareXRaySnapshots } from './xrayDiff';
import type { XRayNode, XRaySnapshot } from '../types/xray';

function node(overrides: Partial<XRayNode> & { id: number; tag: string }): XRayNode {
  return {
    parentId: null,
    childIds: [],
    siblingIds: [],
    depth: 1,
    domId: '',
    classes: [],
    selector: overrides.tag,
    attributes: {},
    textPreview: '',
    rect: { x: 0, y: 0, width: 200, height: 40 },
    outerHTML: `<${overrides.tag}></${overrides.tag}>`,
    innerHTML: '',
    boxModel: {
      margin: { top: 0, right: 0, bottom: 0, left: 0 },
      border: { top: 0, right: 0, bottom: 0, left: 0 },
      padding: { top: 0, right: 0, bottom: 0, left: 0 },
      content: { width: 200, height: 40 },
    },
    layout: {
      display: 'block',
      position: 'static',
      top: 'auto',
      right: 'auto',
      bottom: 'auto',
      left: 'auto',
      zIndex: 'auto',
      overflow: 'visible',
      overflowX: 'visible',
      overflowY: 'visible',
      boxSizing: 'border-box',
      flexDirection: 'row',
      flexWrap: 'nowrap',
      justifyContent: 'normal',
      alignItems: 'normal',
      alignContent: 'normal',
      alignSelf: 'auto',
      flex: '0 1 auto',
      gap: 'normal',
      rowGap: 'normal',
      columnGap: 'normal',
      gridTemplateColumns: 'none',
      gridTemplateRows: 'none',
      gridAutoFlow: 'row',
      gridColumn: 'auto',
      gridRow: 'auto',
      isFlex: false,
      isGrid: false,
    },
    computedStyles: { display: 'block', 'font-size': '16px', color: 'rgb(15, 23, 42)' },
    inheritedStyles: [],
    pseudoBefore: null,
    pseudoAfter: null,
    cssVariables: {},
    matchedRules: [],
    inShadowRoot: false,
    inIframe: false,
    ...overrides,
  };
}

function snap(nodes: XRayNode[]): XRaySnapshot {
  return {
    url: 'https://example.com',
    title: 'Test',
    capturedAt: '2026-12-26T00:00:00Z',
    source: 'remote-cdp',
    viewport: { width: 1280, height: 800 },
    documentSize: { width: 1280, height: 800 },
    rootNodeId: 1,
    nodes,
    stats: {
      totalNodes: nodes.length,
      shadowNodes: 0,
      iframeNodes: 0,
      flexContainers: 0,
      gridContainers: 0,
      reactNodes: 0,
    },
    durationMs: 100,
    warnings: [],
  };
}

test('compareXRaySnapshots detects style, size, added, and removed elements', () => {
  const baseline = snap([
    node({ id: 1, tag: 'body', selector: 'body' }),
    node({
      id: 2,
      tag: 'h1',
      domId: 'hero',
      selector: '#hero',
      textPreview: 'Welcome',
      rect: { x: 0, y: 0, width: 400, height: 48 },
      computedStyles: { display: 'block', 'font-size': '32px', color: 'rgb(15, 23, 42)' },
    }),
    node({ id: 3, tag: 'p', domId: 'old-note', selector: '#old-note', textPreview: 'Legacy' }),
  ]);

  const target = snap([
    node({ id: 1, tag: 'body', selector: 'body' }),
    node({
      id: 2,
      tag: 'h1',
      domId: 'hero',
      selector: '#hero',
      textPreview: 'Welcome',
      rect: { x: 0, y: 0, width: 460, height: 48 },
      computedStyles: { display: 'flex', 'font-size': '36px', color: 'rgb(37, 99, 235)' },
    }),
    node({ id: 4, tag: 'button', domId: 'new-cta', selector: '#new-cta', textPreview: 'Get Started' }),
  ]);

  const report = compareXRaySnapshots(baseline, target);
  assert.equal(report.summary.matched, 2);
  assert.equal(report.summary.changed, 1);
  assert.equal(report.summary.removed, 1);
  assert.equal(report.summary.added, 1);

  const heroDiff = report.items.find((i) => i.selector === '#hero');
  assert.ok(heroDiff);
  assert.equal(heroDiff.kind, 'changed');
  assert.ok(heroDiff.changes.some((c) => c.property === 'width' && c.baseline === '400px' && c.target === '460px'));
  assert.ok(heroDiff.changes.some((c) => c.property === 'font-size' && c.baseline === '32px' && c.target === '36px'));
  assert.ok(heroDiff.changes.some((c) => c.property === 'display' && c.baseline === 'block' && c.target === 'flex'));
  assert.ok(heroDiff.changes.some((c) => c.property === 'color'));
});

test('compareXRaySnapshots ignores sub-2px rounding jitter', () => {
  const baseline = snap([
    node({ id: 1, tag: 'div', domId: 'box', selector: '#box', rect: { x: 0, y: 0, width: 200, height: 100 } }),
  ]);
  const target = snap([
    node({ id: 1, tag: 'div', domId: 'box', selector: '#box', rect: { x: 0, y: 0, width: 201.5, height: 99 } }),
  ]);
  const report = compareXRaySnapshots(baseline, target);
  assert.equal(report.summary.changed, 0);
  assert.equal(report.summary.totalPropertyDiffs, 0);
});

test('compareXRaySnapshots filters 0px border color noise, transparent backgrounds, and slick-cloned nodes', () => {
  const baseline = snap([
    node({
      id: 1,
      tag: 'div',
      domId: 'card',
      selector: '#card',
      computedStyles: {
        display: 'block',
        'background-color': 'rgba(0, 0, 0, 0)',
        border: '0px none rgb(0, 0, 238)',
      },
    }),
    node({
      id: 2,
      tag: 'div',
      classes: ['slick-slide', 'slick-cloned'],
      selector: '.slick-slide.slick-cloned',
    }),
  ]);
  const target = snap([
    node({
      id: 1,
      tag: 'div',
      domId: 'card',
      selector: '#card',
      computedStyles: {
        display: 'block',
        'background-color': 'transparent',
        border: '0px none oklch(0.58 0.14 251)',
      },
    }),
  ]);
  const report = compareXRaySnapshots(baseline, target);
  assert.equal(report.summary.changed, 0);
  assert.equal(report.summary.removed, 0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCombinedSnippet,
  buildElementContextJson,
  buildElementCssBlock,
  buildNodeMap,
  clampPanelWidth,
  computeHighlightBoxes,
  filterCssEntries,
  findAncestorChain,
  formatHtml,
  hitTestNodeAtPoint,
  isColorCssValue,
} from './xrayHelpers';
import type { XRayNode } from '../types/xray';

function makeNode(overrides: Partial<XRayNode> & { id: number; tag: string }): XRayNode {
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
    rect: { x: 0, y: 0, width: 100, height: 50 },
    outerHTML: `<${overrides.tag}>hi</${overrides.tag}>`,
    innerHTML: 'hi',
    boxModel: {
      margin: { top: 0, right: 0, bottom: 0, left: 0 },
      border: { top: 0, right: 0, bottom: 0, left: 0 },
      padding: { top: 0, right: 0, bottom: 0, left: 0 },
      content: { width: 100, height: 50 },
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
    computedStyles: { color: 'rgb(15, 23, 42)', display: 'block' },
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

test('formatHtml indents nested tags and handles void elements', () => {
  const formatted = formatHtml('<div class="card"><img src="a.png"><p>Hello</p></div>');
  assert.equal(
    formatted,
    [
      '<div class="card">',
      '  <img src="a.png">',
      '  <p>',
      '    Hello',
      '  </p>',
      '</div>',
    ].join('\n'),
  );
});

test('hitTestNodeAtPoint returns the deepest smallest matching node', () => {
  const body = makeNode({
    id: 1,
    tag: 'body',
    depth: 0,
    rect: { x: 0, y: 0, width: 1280, height: 800 },
  });
  const card = makeNode({
    id: 2,
    tag: 'section',
    parentId: 1,
    depth: 1,
    rect: { x: 100, y: 100, width: 400, height: 300 },
  });
  const btn = makeNode({
    id: 3,
    tag: 'button',
    parentId: 2,
    depth: 2,
    rect: { x: 150, y: 150, width: 120, height: 40 },
  });

  assert.equal(hitTestNodeAtPoint([body, card, btn], 180, 170)?.id, 3);
  assert.equal(hitTestNodeAtPoint([body, card, btn], 120, 120)?.id, 2);
  assert.equal(hitTestNodeAtPoint([body, card, btn], 10, 10)?.id, 1);
  assert.equal(hitTestNodeAtPoint([body, card, btn], 2000, 2000), null);
});

test('computeHighlightBoxes derives margin, border, padding, and content rects accurately', () => {
  const node = makeNode({
    id: 1,
    tag: 'div',
    rect: { x: 100, y: 80, width: 200, height: 100 },
    boxModel: {
      margin: { top: 10, right: 12, bottom: 14, left: 8 },
      border: { top: 2, right: 2, bottom: 2, left: 2 },
      padding: { top: 8, right: 10, bottom: 8, left: 10 },
      content: { width: 176, height: 80 },
    },
  });
  const boxes = computeHighlightBoxes(node);
  assert.deepEqual(boxes.margin, { x: 92, y: 70, width: 220, height: 124 });
  assert.deepEqual(boxes.border, { x: 100, y: 80, width: 200, height: 100 });
  assert.deepEqual(boxes.padding, { x: 102, y: 82, width: 196, height: 96 });
  assert.deepEqual(boxes.content, { x: 112, y: 90, width: 176, height: 80 });
});

test('filterCssEntries matches both property names and values case-insensitively', () => {
  const styles = {
    display: 'flex',
    'background-color': 'rgb(15, 23, 42)',
    'align-items': 'center',
    'border-radius': '8px',
  };
  assert.equal(filterCssEntries(styles, 'flex').length, 1);
  assert.equal(filterCssEntries(styles, 'BORDER').length, 1);
  assert.equal(filterCssEntries(styles, 'rgb').length, 1);
  assert.equal(filterCssEntries(styles, '').length, 4);
});

test('buildElementCssBlock and buildCombinedSnippet include pseudos and variables', () => {
  const node = makeNode({
    id: 5,
    tag: 'button',
    domId: 'cta',
    classes: ['primary'],
    selector: '#cta',
    outerHTML: '<button id="cta" class="primary">Save</button>',
    cssVariables: { '--btn-bg': '#2563eb' },
    pseudoBefore: { content: '""', styles: { display: 'inline-block', width: '4px' } },
  });
  const css = buildElementCssBlock(node, true);
  assert.match(css, /#cta \{/);
  assert.match(css, /--btn-bg: #2563eb;/);
  assert.match(css, /#cta::before \{/);
  const combined = buildCombinedSnippet(node);
  assert.match(combined, /<!-- HTML \(button#cta\.primary\) -->/);
  assert.match(combined, /<style>/);
});

test('findAncestorChain and buildElementContextJson serialize hierarchy cleanly', () => {
  const root = makeNode({ id: 1, tag: 'body', depth: 0, childIds: [2] });
  const nav = makeNode({ id: 2, tag: 'nav', parentId: 1, depth: 1, childIds: [3, 4] });
  const linkA = makeNode({ id: 3, tag: 'a', parentId: 2, siblingIds: [4], depth: 2 });
  const linkB = makeNode({ id: 4, tag: 'a', parentId: 2, siblingIds: [3], depth: 2 });
  const map = buildNodeMap([root, nav, linkA, linkB]);

  assert.deepEqual(
    findAncestorChain(3, map).map((n) => n.id),
    [1, 2, 3],
  );
  const parsed = JSON.parse(buildElementContextJson(linkA, map)) as {
    hierarchy: { ancestors: Array<{ id: number }>; siblings: Array<{ id: number }> };
  };
  assert.deepEqual(
    parsed.hierarchy.ancestors.map((a) => a.id),
    [1, 2, 3],
  );
  assert.deepEqual(
    parsed.hierarchy.siblings.map((s) => s.id),
    [4],
  );
});

test('isColorCssValue and clampPanelWidth behave reliably', () => {
  assert.equal(isColorCssValue('#fff'), true);
  assert.equal(isColorCssValue('#0f172a'), true);
  assert.equal(isColorCssValue('rgba(14, 165, 233, 0.5)'), true);
  assert.equal(isColorCssValue('oklch(0.58 0.22 264)'), true);
  assert.equal(isColorCssValue('16px'), false);
  assert.equal(clampPanelWidth(120), 320);
  assert.equal(clampPanelWidth(900), 660);
  assert.equal(clampPanelWidth(420), 420);
});

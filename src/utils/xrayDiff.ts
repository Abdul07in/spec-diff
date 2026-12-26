import type { XRayNode, XRaySnapshot } from '../types/xray';

export type XRayDiffCategory = 'size' | 'layout' | 'spacing' | 'typography' | 'color' | 'box';

export interface XRayPropertyChange {
  property: string;
  category: XRayDiffCategory;
  baseline: string;
  target: string;
}

export interface XRayElementDiff {
  key: string;
  kind: 'changed' | 'added' | 'removed';
  selector: string;
  tag: string;
  label: string;
  baselineNodeId?: number;
  targetNodeId?: number;
  changes: XRayPropertyChange[];
}

export interface XRayDiffReport {
  summary: {
    matched: number;
    changed: number;
    added: number;
    removed: number;
    totalPropertyDiffs: number;
  };
  items: XRayElementDiff[];
}

const COMPARED_PROPS: Array<{ prop: string; category: XRayDiffCategory }> = [
  { prop: 'display', category: 'layout' },
  { prop: 'position', category: 'layout' },
  { prop: 'flex-direction', category: 'layout' },
  { prop: 'justify-content', category: 'layout' },
  { prop: 'align-items', category: 'layout' },
  { prop: 'gap', category: 'layout' },
  { prop: 'margin', category: 'spacing' },
  { prop: 'padding', category: 'spacing' },
  { prop: 'color', category: 'color' },
  { prop: 'background-color', category: 'color' },
  { prop: 'font-size', category: 'typography' },
  { prop: 'font-weight', category: 'typography' },
  { prop: 'font-family', category: 'typography' },
  { prop: 'line-height', category: 'typography' },
  { prop: 'border', category: 'box' },
  { prop: 'border-radius', category: 'box' },
  { prop: 'opacity', category: 'box' },
];

function matchKeyForNode(node: XRayNode): string {
  if (node.domId) return `id:#${node.domId}`;
  const cleanTag = node.tag.toLowerCase();
  if (node.selector && !node.selector.includes('nth-of-type')) {
    return `sel:${cleanTag}:${node.selector}`;
  }
  const text = node.textPreview.trim().toLowerCase().slice(0, 40);
  if (text) return `txt:${cleanTag}:${text}`;
  return `sel:${cleanTag}:${node.selector}`;
}

function labelForNode(node: XRayNode): string {
  let label = node.tag.toLowerCase();
  if (node.domId) label += `#${node.domId}`;
  else if (node.classes.length > 0) label += `.${node.classes.slice(0, 2).join('.')}`;
  if (node.textPreview) {
    label += ` "${node.textPreview.slice(0, 28)}"`;
  }
  return label;
}

function isNoisyNode(node: XRayNode): boolean {
  const tag = node.tag.toLowerCase();
  if (tag === 'html' || tag === 'script' || tag === 'style' || tag === 'noscript') return true;
  if (node.attributes['aria-hidden'] === 'true' && node.rect.width === 0 && node.rect.height === 0) {
    return true;
  }
  if (node.classes.some((c) => c === 'slick-cloned')) return true;
  return false;
}

function normalizeCssValue(prop: string, raw: string): string {
  const v = (raw || '').trim();
  if (!v) return '';
  if (prop === 'background-color' && (v === 'transparent' || v === 'rgba(0, 0, 0, 0)')) {
    return 'transparent';
  }
  if (prop === 'border' && /^0px\s+none\b/i.test(v)) {
    return '0px none';
  }
  return v;
}

function indexUniqueNodes(nodes: XRayNode[]): Map<string, XRayNode> {
  const map = new Map<string, XRayNode>();
  const counts = new Map<string, number>();

  for (const node of nodes) {
    if (isNoisyNode(node)) continue;
    const base = matchKeyForNode(node);
    const seen = counts.get(base) ?? 0;
    counts.set(base, seen + 1);
    const finalKey = seen === 0 ? base : `${base}#${seen + 1}`;
    map.set(finalKey, node);
  }
  return map;
}

function numericClose(a: number, b: number, tolerance = 2): boolean {
  return Math.abs(a - b) <= tolerance;
}

export function compareXRaySnapshots(
  baseline: XRaySnapshot,
  target: XRaySnapshot,
): XRayDiffReport {
  const baseMap = indexUniqueNodes(baseline.nodes);
  const targetMap = indexUniqueNodes(target.nodes);

  let matched = 0;
  let changed = 0;
  let added = 0;
  let removed = 0;
  let totalPropertyDiffs = 0;
  const items: XRayElementDiff[] = [];

  for (const [key, baseNode] of baseMap) {
    const targetNode = targetMap.get(key);
    if (!targetNode) {
      // Skip invisible 0×0 removed nodes to cut SPA noise
      if (baseNode.rect.width < 1 && baseNode.rect.height < 1) continue;
      removed += 1;
      items.push({
        key,
        kind: 'removed',
        selector: baseNode.selector,
        tag: baseNode.tag,
        label: labelForNode(baseNode),
        baselineNodeId: baseNode.id,
        changes: [],
      });
      continue;
    }

    matched += 1;
    const changes: XRayPropertyChange[] = [];

    if (!numericClose(baseNode.rect.width, targetNode.rect.width)) {
      changes.push({
        property: 'width',
        category: 'size',
        baseline: `${Math.round(baseNode.rect.width)}px`,
        target: `${Math.round(targetNode.rect.width)}px`,
      });
    }
    if (!numericClose(baseNode.rect.height, targetNode.rect.height)) {
      changes.push({
        property: 'height',
        category: 'size',
        baseline: `${Math.round(baseNode.rect.height)}px`,
        target: `${Math.round(targetNode.rect.height)}px`,
      });
    }

    for (const { prop, category } of COMPARED_PROPS) {
      const bv = normalizeCssValue(prop, baseNode.computedStyles[prop] || '');
      const tv = normalizeCssValue(prop, targetNode.computedStyles[prop] || '');
      if (bv !== tv && (bv || tv)) {
        changes.push({
          property: prop,
          category,
          baseline: bv || '(unset)',
          target: tv || '(unset)',
        });
      }
    }

    if (changes.length > 0) {
      changed += 1;
      totalPropertyDiffs += changes.length;
      items.push({
        key,
        kind: 'changed',
        selector: targetNode.selector,
        tag: targetNode.tag,
        label: labelForNode(targetNode),
        baselineNodeId: baseNode.id,
        targetNodeId: targetNode.id,
        changes,
      });
    }
  }

  for (const [key, targetNode] of targetMap) {
    if (!baseMap.has(key)) {
      if (targetNode.rect.width < 1 && targetNode.rect.height < 1) continue;
      added += 1;
      items.push({
        key,
        kind: 'added',
        selector: targetNode.selector,
        tag: targetNode.tag,
        label: labelForNode(targetNode),
        targetNodeId: targetNode.id,
        changes: [],
      });
    }
  }

  // Surface largest changed elements first, then removed/added
  items.sort((a, b) => {
    const order = { changed: 0, removed: 1, added: 2 };
    if (order[a.kind] !== order[b.kind]) return order[a.kind] - order[b.kind];
    return b.changes.length - a.changes.length;
  });

  return {
    summary: {
      matched,
      changed,
      added,
      removed,
      totalPropertyDiffs,
    },
    items: items.slice(0, 120),
  };
}

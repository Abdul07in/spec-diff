import type { XRayBoxBand, XRayNode, XRayRect, XRaySnapshot } from '../types/xray';

const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

/**
 * Pretty-print an HTML string with consistent 2-space indentation without
 * mutating the source document or relying on DOM APIs.
 */
export function formatHtml(raw: string, indentSize = 2): string {
  const input = raw.trim();
  if (!input) return '';

  const tokens = input.match(/<!--[\s\S]*?-->|<\/?[^>]+>|[^<]+/g) ?? [input];
  const padUnit = ' '.repeat(Math.max(1, indentSize));
  const lines: string[] = [];
  let depth = 0;

  for (const token of tokens) {
    const trimmed = token.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('<!--')) {
      lines.push(`${padUnit.repeat(depth)}${trimmed}`);
      continue;
    }

    if (trimmed.startsWith('</')) {
      depth = Math.max(0, depth - 1);
      lines.push(`${padUnit.repeat(depth)}${trimmed}`);
      continue;
    }

    if (trimmed.startsWith('<')) {
      const tagMatch = trimmed.match(/^<([a-zA-Z0-9:-]+)/);
      const tagName = tagMatch ? tagMatch[1].toLowerCase() : '';
      const selfClosing = trimmed.endsWith('/>') || VOID_TAGS.has(tagName);
      lines.push(`${padUnit.repeat(depth)}${trimmed}`);
      if (!selfClosing && tagName && !trimmed.startsWith('<!')) {
        depth += 1;
      }
      continue;
    }

    const collapsed = trimmed.replace(/\s+/g, ' ');
    lines.push(`${padUnit.repeat(depth)}${collapsed}`);
  }

  return lines.join('\n');
}

export function formatNodeLabel(node: Pick<XRayNode, 'tag' | 'domId' | 'classes'>): string {
  let label = node.tag.toLowerCase();
  if (node.domId) label += `#${node.domId}`;
  if (node.classes.length > 0) {
    label += `.${node.classes.slice(0, 3).join('.')}`;
  }
  return label;
}

export function buildElementCssBlock(node: XRayNode, includeVariables = false): string {
  const lines: string[] = [`${node.selector || node.tag} {`];
  const entries = Object.entries(node.computedStyles).sort(([a], [b]) => a.localeCompare(b));
  for (const [prop, val] of entries) {
    if (val === undefined || val === null || val === '') continue;
    lines.push(`  ${prop}: ${val};`);
  }
  if (includeVariables) {
    const vars = Object.entries(node.cssVariables).sort(([a], [b]) => a.localeCompare(b));
    for (const [k, v] of vars) {
      lines.push(`  ${k}: ${v};`);
    }
  }
  lines.push('}');

  if (node.pseudoBefore) {
    lines.push('');
    lines.push(`${node.selector || node.tag}::before {`);
    lines.push(`  content: ${node.pseudoBefore.content};`);
    for (const [prop, val] of Object.entries(node.pseudoBefore.styles)) {
      lines.push(`  ${prop}: ${val};`);
    }
    lines.push('}');
  }

  if (node.pseudoAfter) {
    lines.push('');
    lines.push(`${node.selector || node.tag}::after {`);
    lines.push(`  content: ${node.pseudoAfter.content};`);
    for (const [prop, val] of Object.entries(node.pseudoAfter.styles)) {
      lines.push(`  ${prop}: ${val};`);
    }
    lines.push('}');
  }

  return lines.join('\n');
}

export function buildCombinedSnippet(node: XRayNode): string {
  const html = formatHtml(node.outerHTML);
  const css = buildElementCssBlock(node, true);
  return `<!-- HTML (${formatNodeLabel(node)}) -->\n${html}\n\n<style>\n${css}\n</style>`;
}

export function buildNodeMap(nodes: XRayNode[]): Map<number, XRayNode> {
  const map = new Map<number, XRayNode>();
  for (const node of nodes) {
    map.set(node.id, node);
  }
  return map;
}

export function findAncestorChain(
  nodeId: number,
  nodeMap: Map<number, XRayNode>,
  maxDepth = 40,
): XRayNode[] {
  const chain: XRayNode[] = [];
  const visited = new Set<number>();
  let current = nodeMap.get(nodeId) ?? null;
  while (current && !visited.has(current.id) && chain.length < maxDepth) {
    visited.add(current.id);
    chain.push(current);
    current = current.parentId !== null ? (nodeMap.get(current.parentId) ?? null) : null;
  }
  return chain.reverse();
}

export function buildElementContextJson(
  node: XRayNode,
  nodeMap: Map<number, XRayNode>,
): string {
  const ancestors = findAncestorChain(node.id, nodeMap).map((n) => ({
    id: n.id,
    tag: n.tag,
    domId: n.domId || undefined,
    classes: n.classes,
    selector: n.selector,
  }));

  const children = node.childIds
    .map((id) => nodeMap.get(id))
    .filter((n): n is XRayNode => Boolean(n))
    .map((n) => ({
      id: n.id,
      tag: n.tag,
      selector: n.selector,
      dimensions: `${Math.round(n.rect.width)}x${Math.round(n.rect.height)}`,
    }));

  const siblings = node.siblingIds
    .map((id) => nodeMap.get(id))
    .filter((n): n is XRayNode => Boolean(n))
    .map((n) => ({
      id: n.id,
      tag: n.tag,
      selector: n.selector,
    }));

  return JSON.stringify(
    {
      element: {
        id: node.id,
        tag: node.tag,
        domId: node.domId || undefined,
        classes: node.classes,
        selector: node.selector,
        attributes: node.attributes,
        rect: node.rect,
        inShadowRoot: node.inShadowRoot,
        inIframe: node.inIframe,
        iframeSrc: node.iframeSrc,
        reactMeta: node.reactMeta,
      },
      outerHTML: node.outerHTML,
      innerHTML: node.innerHTML,
      boxModel: node.boxModel,
      layout: node.layout,
      computedStyles: node.computedStyles,
      inheritedStyles: node.inheritedStyles,
      pseudoBefore: node.pseudoBefore,
      pseudoAfter: node.pseudoAfter,
      cssVariables: node.cssVariables,
      matchedRules: node.matchedRules,
      hierarchy: {
        ancestors,
        children,
        siblings,
      },
    },
    null,
    2,
  );
}

export function filterCssEntries(
  entries: Record<string, string>,
  query: string,
): Array<[string, string]> {
  const normalized = query.trim().toLowerCase();
  const pairs = Object.entries(entries).sort(([a], [b]) => a.localeCompare(b));
  if (!normalized) return pairs;
  return pairs.filter(
    ([prop, val]) =>
      prop.toLowerCase().includes(normalized) || val.toLowerCase().includes(normalized),
  );
}

/**
 * Hit-test the deepest visible DOM node at document coordinates (x, y).
 * Prefers smaller area, deeper DOM nesting, and nodes inside shadow roots / iframes.
 */
export function hitTestNodeAtPoint(
  nodes: XRayNode[],
  x: number,
  y: number,
): XRayNode | null {
  let best: XRayNode | null = null;
  let bestArea = Infinity;
  let bestDepth = -1;

  for (const node of nodes) {
    const { rect } = node;
    if (rect.width <= 0 || rect.height <= 0) continue;
    if (x < rect.x || x > rect.x + rect.width) continue;
    if (y < rect.y || y > rect.y + rect.height) continue;

    const tag = node.tag.toLowerCase();
    if (tag === 'html') continue;

    const area = rect.width * rect.height;
    const isSmaller = area < bestArea - 1;
    const isSameAreaDeeper = Math.abs(area - bestArea) <= 1 && node.depth >= bestDepth;

    if (isSmaller || isSameAreaDeeper) {
      best = node;
      bestArea = area;
      bestDepth = node.depth;
    }
  }

  return best;
}

export interface HighlightBoxSet {
  margin: XRayRect;
  border: XRayRect;
  padding: XRayRect;
  content: XRayRect;
}

export function computeHighlightBoxes(node: XRayNode): HighlightBoxSet {
  const { rect, boxModel } = node;
  const border: XRayRect = {
    x: rect.x,
    y: rect.y,
    width: Math.max(0, rect.width),
    height: Math.max(0, rect.height),
  };
  const margin: XRayRect = {
    x: border.x - boxModel.margin.left,
    y: border.y - boxModel.margin.top,
    width: Math.max(0, border.width + boxModel.margin.left + boxModel.margin.right),
    height: Math.max(0, border.height + boxModel.margin.top + boxModel.margin.bottom),
  };
  const padding: XRayRect = {
    x: border.x + boxModel.border.left,
    y: border.y + boxModel.border.top,
    width: Math.max(0, border.width - boxModel.border.left - boxModel.border.right),
    height: Math.max(0, border.height - boxModel.border.top - boxModel.border.bottom),
  };
  const content: XRayRect = {
    x: padding.x + boxModel.padding.left,
    y: padding.y + boxModel.padding.top,
    width: Math.max(0, padding.width - boxModel.padding.left - boxModel.padding.right),
    height: Math.max(0, padding.height - boxModel.padding.top - boxModel.padding.bottom),
  };
  return { margin, border, padding, content };
}

export function isColorCssValue(value: string): boolean {
  const v = value.trim().toLowerCase();
  if (!v) return false;
  if (/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v)) return true;
  if (/^(rgba?|hsla?|oklch|oklab|lab|lch|color)\([^)]+\)$/.test(v)) return true;
  return false;
}

export function computeBandLabel(band: XRayBoxBand, node: XRayNode): string | null {
  if (!band) return null;
  if (band === 'content') {
    return `content ${Math.round(node.boxModel.content.width)}×${Math.round(node.boxModel.content.height)}`;
  }
  const edges = node.boxModel[band];
  return `${band} ${Math.round(edges.top)} ${Math.round(edges.right)} ${Math.round(edges.bottom)} ${Math.round(edges.left)}`;
}

export function clampPanelWidth(width: number, min = 320, max = 660): number {
  if (!Number.isFinite(width)) return 400;
  return Math.min(max, Math.max(min, Math.round(width)));
}

export function summarizeSnapshot(snapshot: XRaySnapshot): string {
  const { stats } = snapshot;
  const parts = [`${stats.totalNodes} nodes`];
  if (stats.flexContainers > 0) parts.push(`${stats.flexContainers} flex`);
  if (stats.gridContainers > 0) parts.push(`${stats.gridContainers} grid`);
  if (stats.shadowNodes > 0) parts.push(`${stats.shadowNodes} shadow`);
  if (stats.iframeNodes > 0) parts.push(`${stats.iframeNodes} iframe`);
  if (stats.reactNodes > 0) parts.push(`${stats.reactNodes} react`);
  return parts.join(' · ');
}

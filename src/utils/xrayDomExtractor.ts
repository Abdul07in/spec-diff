import type { XRaySnapshot } from '../types/xray';

export interface XRayExtractOptions {
  maxNodes?: number;
  maxHtmlLength?: number;
  ignoreAttribute?: string;
  viewportRelative?: boolean;
}

/**
 * Self-contained DOM extractor designed to run both directly in the browser
 * (for live-app inspection) and serialized via `.toString()` inside CDP
 * `Runtime.evaluate` (for remote headless Chromium inspection).
 *
 * IMPORTANT: Do not reference outer module imports or TypeScript helpers inside
 * this function body so Function.prototype.toString() stays valid JS in Chrome.
 */
export function extractDomSnapshotInPage(options: XRayExtractOptions = {}): Omit<
  XRaySnapshot,
  'source' | 'screenshotDataUrl' | 'durationMs'
> {
  const maxNodes = typeof options.maxNodes === 'number' ? options.maxNodes : 650;
  const maxHtmlLen = typeof options.maxHtmlLength === 'number' ? options.maxHtmlLength : 12000;
  const ignoreAttr = options.ignoreAttribute || 'data-xray-ignore';
  const viewportRelative = Boolean(options.viewportRelative);

  const SKIP_TAGS = new Set([
    'script',
    'style',
    'noscript',
    'meta',
    'link',
    'base',
    'template',
    'head',
  ]);

  const CURATED_STYLE_PROPS = [
    'display',
    'position',
    'top',
    'right',
    'bottom',
    'left',
    'z-index',
    'width',
    'height',
    'min-width',
    'min-height',
    'max-width',
    'max-height',
    'box-sizing',
    'overflow',
    'overflow-x',
    'overflow-y',
    'visibility',
    'opacity',
    'margin',
    'margin-top',
    'margin-right',
    'margin-bottom',
    'margin-left',
    'padding',
    'padding-top',
    'padding-right',
    'padding-bottom',
    'padding-left',
    'border',
    'border-width',
    'border-style',
    'border-color',
    'border-radius',
    'outline',
    'background',
    'background-color',
    'background-image',
    'background-size',
    'background-position',
    'color',
    'font-family',
    'font-size',
    'font-weight',
    'font-style',
    'line-height',
    'letter-spacing',
    'text-align',
    'text-decoration',
    'text-transform',
    'white-space',
    'word-break',
    'flex',
    'flex-direction',
    'flex-wrap',
    'flex-grow',
    'flex-shrink',
    'flex-basis',
    'justify-content',
    'align-items',
    'align-content',
    'align-self',
    'gap',
    'row-gap',
    'column-gap',
    'grid-template-columns',
    'grid-template-rows',
    'grid-auto-flow',
    'grid-column',
    'grid-row',
    'box-shadow',
    'transform',
    'transition',
    'animation',
    'cursor',
    'pointer-events',
    'user-select',
    'object-fit',
    'aspect-ratio',
    'filter',
    'backdrop-filter',
    'fill',
    'stroke',
  ];

  const INHERITED_PROPS = [
    'color',
    'font-family',
    'font-size',
    'font-weight',
    'font-style',
    'line-height',
    'letter-spacing',
    'text-align',
    'text-transform',
    'white-space',
    'visibility',
    'cursor',
    'direction',
  ];

  const PSEUDO_PROPS = [
    'content',
    'display',
    'position',
    'width',
    'height',
    'top',
    'right',
    'bottom',
    'left',
    'margin',
    'padding',
    'border',
    'border-radius',
    'background',
    'background-color',
    'color',
    'font-size',
    'font-weight',
    'opacity',
    'transform',
    'z-index',
  ];

  const parsePx = (v: string): number => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
  };

  const truncate = (s: string, limit: number): string =>
    s.length > limit ? `${s.slice(0, limit)}\n<!-- truncated (${s.length} chars) -->` : s;

  const safeClassList = (el: Element): string[] => {
    try {
      if (typeof el.className === 'string') {
        return el.className.split(/\s+/).filter(Boolean).slice(0, 12);
      }
      if (el.classList && el.classList.length > 0) {
        return Array.from(el.classList).slice(0, 12);
      }
    } catch {
      // ignore SVGAnimatedString oddities
    }
    return [];
  };

  const escapeIdent = (ident: string): string => {
    try {
      if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
        return CSS.escape(ident);
      }
    } catch {
      // fallback
    }
    return ident.replace(/[^a-zA-Z0-9_-]/g, '\\$&');
  };

  const buildSelector = (el: Element): string => {
    const tag = el.tagName.toLowerCase();
    if (el.id) return `#${escapeIdent(el.id)}`;
    const classes = safeClassList(el).filter((c) => c.length < 40).slice(0, 2);
    const base = classes.length > 0 ? `${tag}.${classes.map(escapeIdent).join('.')}` : tag;
    const parent = el.parentElement;
    if (!parent) return base;
    const sameTag = Array.from(parent.children).filter((c) => c.tagName === el.tagName);
    if (sameTag.length > 1) {
      const idx = sameTag.indexOf(el) + 1;
      return `${base}:nth-of-type(${idx})`;
    }
    return base;
  };

  const detectReactMeta = (el: Element) => {
    const rec = el as unknown as Record<string, unknown>;
    const keys = Object.keys(rec);
    const fiberKey = keys.find(
      (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'),
    );
    const hasProps = keys.some((k) => k.startsWith('__reactProps$'));
    if (!fiberKey && !hasProps) return undefined;

    let componentName: string | undefined;
    try {
      let fiber = fiberKey ? (rec[fiberKey] as Record<string, unknown> | null) : null;
      let hops = 0;
      while (fiber && hops < 12) {
        const type = fiber.type as
          | string
          | { displayName?: string; name?: string; render?: { displayName?: string; name?: string } }
          | undefined;
        if (type && typeof type === 'function') {
          const fn = type as { displayName?: string; name?: string };
          if (fn.displayName || fn.name) {
            componentName = fn.displayName || fn.name;
            break;
          }
        } else if (type && typeof type === 'object') {
          const candidate =
            type.displayName ||
            type.name ||
            type.render?.displayName ||
            type.render?.name;
          if (candidate) {
            componentName = candidate;
            break;
          }
        }
        fiber = (fiber.return as Record<string, unknown> | null) ?? null;
        hops += 1;
      }
    } catch {
      // ignore fiber read errors
    }

    return {
      isReactNode: true,
      componentName,
    };
  };

  const warnings: string[] = [];
  const collectedRules: Array<{
    selector: string;
    stylesheet: string;
    declarations: Record<string, string>;
    media?: string;
  }> = [];

  const collectRulesFromDoc = (doc: Document) => {
    const sheets = Array.from(doc.styleSheets || []);
    for (let i = 0; i < sheets.length; i++) {
      const sheet = sheets[i];
      let cssRules: CSSRuleList;
      try {
        cssRules = sheet.cssRules;
      } catch {
        // Cross-origin stylesheet cannot be inspected
        continue;
      }
      if (!cssRules) continue;
      const sheetName = sheet.href
        ? sheet.href.split('/').pop()?.split('?')[0] || `stylesheet-${i + 1}`
        : `inline-style-${i + 1}`;

      const walkRules = (rules: CSSRuleList, media?: string) => {
        for (let j = 0; j < rules.length && collectedRules.length < 400; j++) {
          const rule = rules[j];
          if (rule.type === 1) {
            const styleRule = rule as CSSStyleRule;
            const declarations: Record<string, string> = {};
            const style = styleRule.style;
            for (let k = 0; k < style.length && k < 32; k++) {
              const prop = style[k];
              const val = style.getPropertyValue(prop);
              if (val) declarations[prop] = val.trim();
            }
            if (Object.keys(declarations).length > 0 && styleRule.selectorText) {
              collectedRules.push({
                selector: styleRule.selectorText,
                stylesheet: sheetName,
                declarations,
                media,
              });
            }
          } else if (rule.type === 4) {
            const mediaRule = rule as CSSMediaRule;
            walkRules(mediaRule.cssRules, mediaRule.conditionText);
          }
        }
      };

      walkRules(cssRules);
    }
  };

  collectRulesFromDoc(document);

  // Extract :root CSS variables once
  const rootCssVars: Record<string, string> = {};
  try {
    const rootStyle = window.getComputedStyle(document.documentElement);
    for (let i = 0; i < rootStyle.length && Object.keys(rootCssVars).length < 60; i++) {
      const prop = rootStyle[i];
      if (prop.startsWith('--')) {
        const val = rootStyle.getPropertyValue(prop).trim();
        if (val) rootCssVars[prop] = val;
      }
    }
  } catch {
    // ignore
  }

  const readPseudo = (win: Window, el: Element, pseudo: '::before' | '::after') => {
    try {
      const ps = win.getComputedStyle(el, pseudo);
      const content = ps.getPropertyValue('content');
      if (!content || content === 'none' || content === 'normal') return null;
      const styles: Record<string, string> = {};
      for (const prop of PSEUDO_PROPS) {
        if (prop === 'content') continue;
        const val = ps.getPropertyValue(prop);
        if (val && val !== 'none' && val !== 'auto' && val !== 'normal') {
          styles[prop] = val;
        }
      }
      return { content, styles };
    } catch {
      return null;
    }
  };

  const nodes: XRaySnapshot['nodes'] = [];
  const elToId = new WeakMap<Element, number>();
  let nextId = 1;
  let shadowNodes = 0;
  let iframeNodes = 0;
  let flexContainers = 0;
  let gridContainers = 0;
  let reactNodes = 0;

  const visit = (
    el: Element,
    doc: Document,
    win: Window,
    parentId: number | null,
    depth: number,
    offsetX: number,
    offsetY: number,
    inShadowRoot: boolean,
    shadowHostId: number | undefined,
    inIframe: boolean,
    iframeSrc: string | undefined,
  ): number | null => {
    if (nodes.length >= maxNodes) return null;
    const tag = el.tagName.toLowerCase();
    if (SKIP_TAGS.has(tag)) return null;
    if (el.hasAttribute(ignoreAttr)) return null;

    let style: CSSStyleDeclaration;
    let rawRect: DOMRect;
    try {
      style = win.getComputedStyle(el);
      rawRect = el.getBoundingClientRect();
    } catch {
      return null;
    }

    // Skip truly hidden non-structural nodes except body/main
    if (tag !== 'body' && style.display === 'none') {
      return null;
    }

    const scrollX = inIframe || viewportRelative ? 0 : win.scrollX || 0;
    const scrollY = inIframe || viewportRelative ? 0 : win.scrollY || 0;
    const rect = {
      x: Math.round((rawRect.left + scrollX + offsetX) * 100) / 100,
      y: Math.round((rawRect.top + scrollY + offsetY) * 100) / 100,
      width: Math.round(rawRect.width * 100) / 100,
      height: Math.round(rawRect.height * 100) / 100,
    };

    const margin = {
      top: parsePx(style.marginTop),
      right: parsePx(style.marginRight),
      bottom: parsePx(style.marginBottom),
      left: parsePx(style.marginLeft),
    };
    const border = {
      top: parsePx(style.borderTopWidth),
      right: parsePx(style.borderRightWidth),
      bottom: parsePx(style.borderBottomWidth),
      left: parsePx(style.borderLeftWidth),
    };
    const padding = {
      top: parsePx(style.paddingTop),
      right: parsePx(style.paddingRight),
      bottom: parsePx(style.paddingBottom),
      left: parsePx(style.paddingLeft),
    };
    const contentW = Math.max(0, Math.round((rect.width - border.left - border.right - padding.left - padding.right) * 100) / 100);
    const contentH = Math.max(0, Math.round((rect.height - border.top - border.bottom - padding.top - padding.bottom) * 100) / 100);

    const display = style.display || 'block';
    const isFlex = display === 'flex' || display === 'inline-flex';
    const isGrid = display === 'grid' || display === 'inline-grid';

    const id = nextId++;
    elToId.set(el, id);

    if (inShadowRoot) shadowNodes += 1;
    if (inIframe) iframeNodes += 1;
    if (isFlex) flexContainers += 1;
    if (isGrid) gridContainers += 1;

    const reactMeta = detectReactMeta(el);
    if (reactMeta?.isReactNode) reactNodes += 1;

    const attributes: Record<string, string> = {};
    for (let i = 0; i < el.attributes.length && i < 30; i++) {
      const attr = el.attributes[i];
      attributes[attr.name] = attr.value.length > 260 ? `${attr.value.slice(0, 260)}...` : attr.value;
    }

    const computedStyles: Record<string, string> = {};
    for (const prop of CURATED_STYLE_PROPS) {
      const val = style.getPropertyValue(prop);
      if (val !== undefined && val !== '') {
        computedStyles[prop] = val.trim();
      }
    }

    // Inherited styles with nearest differing/source ancestor
    const inheritedStyles: Array<{
      property: string;
      value: string;
      sourceTag: string;
      sourceSelector: string;
    }> = [];
    const parentEl = el.parentElement;
    if (parentEl) {
      for (const prop of INHERITED_PROPS) {
        const myVal = style.getPropertyValue(prop).trim();
        if (!myVal) continue;
        let ancestor: Element | null = parentEl;
        let sourceEl: Element = parentEl;
        let hops = 0;
        while (ancestor && hops < 10) {
          try {
            const aStyle = win.getComputedStyle(ancestor);
            if (aStyle.getPropertyValue(prop).trim() === myVal) {
              sourceEl = ancestor;
              ancestor = ancestor.parentElement;
              hops += 1;
            } else {
              break;
            }
          } catch {
            break;
          }
        }
        inheritedStyles.push({
          property: prop,
          value: myVal,
          sourceTag: sourceEl.tagName.toLowerCase(),
          sourceSelector: buildSelector(sourceEl),
        });
      }
    }

    // Local CSS variables overridden on element or inherited from :root
    const cssVariables: Record<string, string> = {};
    try {
      const inlineStyle = (el as HTMLElement).style;
      if (inlineStyle) {
        for (let i = 0; i < inlineStyle.length; i++) {
          const prop = inlineStyle[i];
          if (prop.startsWith('--')) {
            const val = style.getPropertyValue(prop).trim();
            if (val) cssVariables[prop] = val;
          }
        }
      }
    } catch {
      // ignore
    }
    const rootKeys = Object.keys(rootCssVars);
    for (let i = 0; i < rootKeys.length && Object.keys(cssVariables).length < 40; i++) {
      const k = rootKeys[i];
      if (!(k in cssVariables)) {
        cssVariables[k] = rootCssVars[k];
      }
    }

    // Matched stylesheet rules (best-effort)
    const matchedRules: XRaySnapshot['nodes'][number]['matchedRules'] = [];
    if (doc === document && !inShadowRoot) {
      for (let i = 0; i < collectedRules.length && matchedRules.length < 18; i++) {
        const r = collectedRules[i];
        try {
          if (el.matches(r.selector)) {
            matchedRules.push(r);
          }
        } catch {
          // ignore complex/pseudo-only selectors
        }
      }
    }

    let textPreview = '';
    for (let i = 0; i < el.childNodes.length; i++) {
      const child = el.childNodes[i];
      if (child.nodeType === 3 && child.textContent) {
        const t = child.textContent.trim().replace(/\s+/g, ' ');
        if (t) {
          textPreview = t.slice(0, 90);
          break;
        }
      }
    }

    let outerHTML = '';
    let innerHTML = '';
    try {
      outerHTML = truncate(el.outerHTML || '', maxHtmlLen);
      innerHTML = truncate(el.innerHTML || '', maxHtmlLen);
    } catch {
      outerHTML = `<${tag}></${tag}>`;
    }

    const node: XRaySnapshot['nodes'][number] = {
      id,
      parentId,
      childIds: [],
      siblingIds: [],
      depth,
      tag,
      domId: el.id || '',
      classes: safeClassList(el),
      selector: buildSelector(el),
      attributes,
      textPreview,
      rect,
      outerHTML,
      innerHTML,
      boxModel: {
        margin,
        border,
        padding,
        content: { width: contentW, height: contentH },
      },
      layout: {
        display,
        position: style.position || 'static',
        top: style.top || 'auto',
        right: style.right || 'auto',
        bottom: style.bottom || 'auto',
        left: style.left || 'auto',
        zIndex: style.zIndex || 'auto',
        overflow: style.overflow || 'visible',
        overflowX: style.overflowX || 'visible',
        overflowY: style.overflowY || 'visible',
        boxSizing: style.boxSizing || 'content-box',
        flexDirection: style.flexDirection || 'row',
        flexWrap: style.flexWrap || 'nowrap',
        justifyContent: style.justifyContent || 'normal',
        alignItems: style.alignItems || 'normal',
        alignContent: style.alignContent || 'normal',
        alignSelf: style.alignSelf || 'auto',
        flex: style.flex || '0 1 auto',
        gap: style.gap || 'normal',
        rowGap: style.rowGap || 'normal',
        columnGap: style.columnGap || 'normal',
        gridTemplateColumns: style.gridTemplateColumns || 'none',
        gridTemplateRows: style.gridTemplateRows || 'none',
        gridAutoFlow: style.gridAutoFlow || 'row',
        gridColumn: style.gridColumn || 'auto',
        gridRow: style.gridRow || 'auto',
        isFlex,
        isGrid,
      },
      computedStyles,
      inheritedStyles,
      pseudoBefore: readPseudo(win, el, '::before'),
      pseudoAfter: readPseudo(win, el, '::after'),
      cssVariables,
      matchedRules,
      inShadowRoot,
      shadowHostId,
      inIframe,
      iframeSrc,
      reactMeta,
    };

    nodes.push(node);

    // Traverse open Shadow DOM
    const elWithShadow = el as HTMLElement;
    if (elWithShadow.shadowRoot) {
      const shadowChildren = Array.from(elWithShadow.shadowRoot.children);
      for (const sc of shadowChildren) {
        if (nodes.length >= maxNodes) break;
        const cid = visit(
          sc,
          doc,
          win,
          id,
          depth + 1,
          offsetX,
          offsetY,
          true,
          id,
          inIframe,
          iframeSrc,
        );
        if (cid !== null) node.childIds.push(cid);
      }
    }

    // Traverse same-origin iframe document
    if (tag === 'iframe') {
      try {
        const frameEl = el as HTMLIFrameElement;
        const frameDoc = frameEl.contentDocument;
        const frameWin = frameEl.contentWindow;
        if (frameDoc?.body && frameWin) {
          const src = frameEl.getAttribute('src') || 'about:srcdoc';
          const cid = visit(
            frameDoc.body,
            frameDoc,
            frameWin,
            id,
            depth + 1,
            rect.x + border.left + padding.left,
            rect.y + border.top + padding.top,
            false,
            undefined,
            true,
            src,
          );
          if (cid !== null) node.childIds.push(cid);
        }
      } catch {
        warnings.push('One or more cross-origin iframes could not be inspected due to browser security policy.');
      }
    }

    // Standard light DOM children (skip recursing deep inside huge inline SVG paths)
    const lightChildren = tag === 'svg' ? [] : Array.from(el.children);
    for (const child of lightChildren) {
      if (nodes.length >= maxNodes) break;
      const cid = visit(
        child,
        doc,
        win,
        id,
        depth + 1,
        offsetX,
        offsetY,
        inShadowRoot,
        shadowHostId,
        inIframe,
        iframeSrc,
      );
      if (cid !== null) node.childIds.push(cid);
    }

    // Populate sibling IDs among children
    if (node.childIds.length > 1) {
      for (const cid of node.childIds) {
        const childNode = nodes.find((n) => n.id === cid);
        if (childNode) {
          childNode.siblingIds = node.childIds.filter((other) => other !== cid);
        }
      }
    }

    return id;
  };

  const rootEl = document.body || document.documentElement;
  const rootNodeId =
    visit(rootEl, document, window, null, 0, 0, 0, false, undefined, false, undefined) ?? 1;

  if (nodes.length >= maxNodes) {
    warnings.push(`DOM snapshot capped at ${maxNodes} visible elements for responsiveness.`);
  }

  return {
    url: window.location.href,
    title: document.title || window.location.hostname || 'Untitled Page',
    capturedAt: new Date().toISOString(),
    viewport: {
      width: window.innerWidth,
      height: window.innerHeight,
    },
    documentSize: {
      width: Math.max(window.innerWidth, document.documentElement.scrollWidth || 0),
      height: Math.max(window.innerHeight, document.documentElement.scrollHeight || 0),
    },
    rootNodeId,
    nodes,
    stats: {
      totalNodes: nodes.length,
      shadowNodes,
      iframeNodes,
      flexContainers,
      gridContainers,
      reactNodes,
    },
    warnings: Array.from(new Set(warnings)),
  };
}

export type XRayMode = 'browse' | 'select' | 'xray' | 'deep';

export interface LiveScrollState {
  scrollX: number;
  scrollY: number;
  scrollWidth: number;
  scrollHeight: number;
  viewportWidth: number;
  viewportHeight: number;
}

export interface LiveBrowserResponse {
  ok: boolean;
  sessionId: string;
  url: string;
  title: string;
  canGoBack: boolean;
  canGoForward: boolean;
  scroll: LiveScrollState;
  frameDataUrl: string;
  snapshot?: XRaySnapshot;
  error?: string;
}

export type XRayInspectorTab =
  | 'overview'
  | 'html'
  | 'styles'
  | 'box-model'
  | 'dom-tree'
  | 'layout'
  | 'context';

export type XRayStyleSection =
  | 'computed'
  | 'rules'
  | 'inherited'
  | 'before'
  | 'after'
  | 'variables';

export type XRayBoxBand = 'margin' | 'border' | 'padding' | 'content' | null;

export type XRayAiAction =
  | 'explain'
  | 'debug'
  | 'recreate-react'
  | 'recreate-html'
  | 'custom';

export interface XRayEdges {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface XRayRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface XRayBoxModel {
  margin: XRayEdges;
  border: XRayEdges;
  padding: XRayEdges;
  content: { width: number; height: number };
}

export interface XRayLayoutInfo {
  display: string;
  position: string;
  top: string;
  right: string;
  bottom: string;
  left: string;
  zIndex: string;
  overflow: string;
  overflowX: string;
  overflowY: string;
  boxSizing: string;
  flexDirection: string;
  flexWrap: string;
  justifyContent: string;
  alignItems: string;
  alignContent: string;
  alignSelf: string;
  flex: string;
  gap: string;
  rowGap: string;
  columnGap: string;
  gridTemplateColumns: string;
  gridTemplateRows: string;
  gridAutoFlow: string;
  gridColumn: string;
  gridRow: string;
  isFlex: boolean;
  isGrid: boolean;
}

export interface XRayPseudoStyle {
  content: string;
  styles: Record<string, string>;
}

export interface XRayInheritedEntry {
  property: string;
  value: string;
  sourceTag: string;
  sourceSelector: string;
}

export interface XRayCssRule {
  selector: string;
  stylesheet: string;
  declarations: Record<string, string>;
  media?: string;
}

export interface XRayReactMeta {
  componentName?: string;
  isReactNode: boolean;
}

export interface XRayNode {
  id: number;
  parentId: number | null;
  childIds: number[];
  siblingIds: number[];
  depth: number;
  tag: string;
  domId: string;
  classes: string[];
  selector: string;
  attributes: Record<string, string>;
  textPreview: string;
  rect: XRayRect;
  outerHTML: string;
  innerHTML: string;
  boxModel: XRayBoxModel;
  layout: XRayLayoutInfo;
  computedStyles: Record<string, string>;
  inheritedStyles: XRayInheritedEntry[];
  pseudoBefore: XRayPseudoStyle | null;
  pseudoAfter: XRayPseudoStyle | null;
  cssVariables: Record<string, string>;
  matchedRules: XRayCssRule[];
  inShadowRoot: boolean;
  shadowHostId?: number;
  inIframe: boolean;
  iframeSrc?: string;
  reactMeta?: XRayReactMeta;
}

export interface XRaySnapshotStats {
  totalNodes: number;
  shadowNodes: number;
  iframeNodes: number;
  flexContainers: number;
  gridContainers: number;
  reactNodes: number;
}

export interface XRaySnapshot {
  url: string;
  title: string;
  capturedAt: string;
  source: 'remote-cdp' | 'live-app';
  viewport: { width: number; height: number };
  documentSize: { width: number; height: number };
  screenshotDataUrl?: string;
  rootNodeId: number;
  nodes: XRayNode[];
  stats: XRaySnapshotStats;
  durationMs: number;
  warnings: string[];
}

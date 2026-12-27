export type ComparisonSourceKind =
  | 'figma-design'
  | 'figma-make'
  | 'hosted-vs-hosted'
  | 'screenshot-vs-url'
  | 'upload';

export type IssueStatus = 'open' | 'accepted' | 'fixed';

export type ComparisonMode = 'side-by-side' | 'slider' | 'overlay' | 'diff';

export type DefectSeverity = 'critical' | 'major' | 'minor';

export type RegressionStatus = 'passed' | 'warning' | 'failed';

export type ScriptFramework = 'playwright' | 'cypress' | 'puppeteer';

export type HighlightColorId = 'crimson' | 'cyan' | 'amber' | 'emerald';

export interface MaskRect {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DiffOptions {
  /** YIQ perceptual color threshold (0 = exact match, 0.5 = loose). Default 0.1 */
  threshold: number;
  /** Skip sub-pixel anti-aliasing differences. Default true */
  ignoreAntialiasing: boolean;
  /** Blending factor for unchanged background pixels (0 = black/white, 1 = full). */
  alpha: number;
  /** Show only diff pixels on transparent/light mask. */
  diffMaskOnly: boolean;
  /** RGB highlight color for mismatched pixels. */
  diffColor: [number, number, number];
  /** RGB highlight color for anti-aliased pixels if shown. */
  aaColor: [number, number, number];
  /** Percentage of mismatched pixels above which status becomes 'warning'. */
  warnThresholdPercent: number;
  /** Percentage of mismatched pixels above which status becomes 'failed'. */
  failThresholdPercent: number;
  /** Ignore rectangles excluded from mismatch calculation. */
  masks: MaskRect[];
}

export interface DiffRegion {
  id: string;
  index: number;
  x: number;
  y: number;
  width: number;
  height: number;
  pixelCount: number;
  areaPercent: number;
  avgDelta: number;
  maxDelta: number;
  severity: DefectSeverity;
  category: 'Color Drift' | 'Layout Shift' | 'Typography' | 'Missing Element' | 'Spacing';
  label: string;
  description: string;
  ignored: boolean;
  /** Optional user note explaining this finding for teammates or issue trackers */
  note?: string;
  /** Optional expected behavior description */
  expected?: string;
  /** Optional triage status */
  issueStatus?: IssueStatus;
  /** Optional CSS selector context when comparing a scoped element */
  targetSelector?: string;
}

export interface DiffResult {
  width: number;
  height: number;
  totalPixels: number;
  mismatchedPixels: number;
  antialiasedPixels: number;
  ignoredPixels: number;
  mismatchPercent: number;
  matchPercent: number;
  status: RegressionStatus;
  regions: DiffRegion[];
  durationMs: number;
  /** RGBA output pixel buffer length = width * height * 4 */
  diffData: Uint8ClampedArray;
}

export interface SourceMeta {
  kind: ComparisonSourceKind;
  name: string;
  url?: string;
  fileKey?: string;
  nodeId?: string;
  viewport: string;
  capturedAt: string;
}

export type CaptureMode = 'viewport' | 'full-page';

export type AuthMode = 'none' | 'cookies' | 'headers' | 'localStorage' | 'form-login';

export interface CookieEntry {
  name: string;
  value: string;
  domain?: string;
  path?: string;
  secure?: boolean;
  httpOnly?: boolean;
}

export interface HeaderEntry {
  name: string;
  value: string;
}

export interface StorageEntry {
  key: string;
  value: string;
}

export interface FormLoginConfig {
  loginUrl: string;
  usernameSelector: string;
  passwordSelector: string;
  submitSelector: string;
  username: string;
  password: string;
  waitForSelector?: string;
  successUrlContains?: string;
}

/**
 * Ephemeral runtime authentication configuration.
 * Never persisted to localStorage or included in exported reports/scripts.
 */
export interface AuthConfig {
  mode: AuthMode;
  cookies?: CookieEntry[];
  headers?: HeaderEntry[];
  storage?: StorageEntry[];
  formLogin?: FormLoginConfig;
}

export type FlowStepAction =
  | 'goto'
  | 'fill'
  | 'click'
  | 'press'
  | 'wait'
  | 'scroll'
  | 'assertText'
  | 'assertVisible'
  | 'checkpoint';

export interface FlowStep {
  id: string;
  action: FlowStepAction;
  label?: string;
  selector?: string;
  value?: string;
  url?: string;
  secret?: boolean;
  timeoutMs?: number;
  fullPage?: boolean;
}

export interface FlowStepResult {
  stepId: string;
  index: number;
  action: FlowStepAction;
  label: string;
  detail: string;
  status: 'passed' | 'failed' | 'skipped';
  durationMs: number;
  error?: string;
  checkpointId?: string;
}

export interface FlowCheckpoint {
  id: string;
  stepId: string;
  label: string;
  url: string;
  width: number;
  height: number;
  fullPage: boolean;
  bytes: number;
  dataUrl: string;
  capturedAt: string;
}

export interface FlowDefinition {
  id: string;
  name: string;
  suite: string;
  description: string;
  baselineUrl: string;
  baselineLabel: string;
  targetUrl: string;
  targetLabel: string;
  compareDual: boolean;
  width: number;
  height: number;
  steps: FlowStep[];
}

export interface FlowRunResult {
  ok: boolean;
  durationMs: number;
  finalUrl: string;
  error?: string;
  steps: FlowStepResult[];
  checkpoints: FlowCheckpoint[];
}

export interface RegressionRun {
  id: string;
  suite: string;
  title: string;
  description: string;
  sourceKind: ComparisonSourceKind;
  captureMode?: CaptureMode;
  authMode?: AuthMode;
  /** Optional CSS selector used to capture a specific page area or element */
  targetSelector?: string;
  baselineMeta: SourceMeta;
  actualMeta: SourceMeta;
  /** Data URLs for baseline and actual raster images */
  baselineSrc: string;
  actualSrc: string;
  width: number;
  height: number;
  mismatchPercent: number;
  matchPercent: number;
  mismatchedPixels: number;
  regionCount: number;
  criticalCount: number;
  status: RegressionStatus;
  threshold: number;
  failThresholdPercent: number;
  createdAt: string;
  /** True for live Figma Make iframe preview sessions without captured actual raster */
  isLiveFrame?: boolean;
  /** Regions summary persisted for history/reports without storing raw Uint8ClampedArray */
  regions: DiffRegion[];
  /** Ignore masks attached to this run */
  masks: MaskRect[];
}

export interface ScriptOptions {
  framework: ScriptFramework;
  includeMasks: boolean;
  fullPage: boolean;
  waitForFonts: boolean;
  generateDiffArtifact: boolean;
  includeFigmaMetadata: boolean;
  testName: string;
}

export interface SiteCheckResult {
  ok: boolean;
  url: string;
  statusCode?: number;
  title?: string;
  responseTimeMs?: number;
  frameable: boolean;
  frameBlockReason?: string;
  isFigmaMake: boolean;
  error?: string;
}

export interface ParsedFigmaUrl {
  valid: boolean;
  kind: 'design' | 'file' | 'proto' | 'make' | 'unknown';
  fileKey?: string;
  nodeId?: string;
  normalizedUrl?: string;
  error?: string;
}

export interface FigmaUserInfo {
  id: string;
  handle: string;
  email?: string;
  imgUrl?: string;
}

export interface FigmaAuthStatus {
  connected: boolean;
  oauthConfigured: boolean;
  serverTokenConfigured: boolean;
  redirectUri?: string;
  user: FigmaUserInfo | null;
}

export type CaptureJobStatus =
  | 'queued'
  | 'capturing'
  | 'diffing'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface CaptureJobLeg {
  role: 'baseline' | 'target';
  label: string;
  url: string;
  status: 'pending' | 'capturing' | 'done' | 'failed' | 'skipped';
  bytes?: number;
  durationMs?: number;
  error?: string;
}

export interface CaptureJob {
  id: string;
  runId: string;
  title: string;
  suite: string;
  sourceKind: ComparisonSourceKind;
  captureMode?: CaptureMode;
  targetSelector?: string;
  authConfig?: AuthConfig;
  width: number;
  height: number;
  status: CaptureJobStatus;
  progress: number;
  stage: string;
  startedAt: number;
  finishedAt?: number;
  error?: string;
  matchPercent?: number;
  baselineSrc?: string;
  baselineUrl?: string;
  baselineName: string;
  actualUrl: string;
  actualName: string;
  legs: CaptureJobLeg[];
}

export const HIGHLIGHT_COLORS: Record<
  HighlightColorId,
  { label: string; hex: string; rgb: [number, number, number] }
> = {
  crimson: { label: 'Crimson', hex: '#E11D48', rgb: [225, 29, 72] },
  cyan: { label: 'Cyan', hex: '#0284C7', rgb: [2, 132, 199] },
  amber: { label: 'Amber', hex: '#D97706', rgb: [217, 119, 6] },
  emerald: { label: 'Emerald', hex: '#16A34A', rgb: [22, 163, 74] },
};

export const DEFAULT_DIFF_OPTIONS: DiffOptions = {
  threshold: 0.1,
  ignoreAntialiasing: true,
  alpha: 0.18,
  diffMaskOnly: false,
  diffColor: HIGHLIGHT_COLORS.crimson.rgb,
  aaColor: [245, 158, 11],
  warnThresholdPercent: 0.5,
  failThresholdPercent: 2.0,
  masks: [],
};

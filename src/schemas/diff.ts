import { z } from 'zod';

export const comparisonSourceKindSchema = z.enum([
  'figma-design',
  'figma-make',
  'hosted-vs-hosted',
  'screenshot-vs-url',
  'upload',
]);

export const issueStatusSchema = z.enum(['open', 'accepted', 'fixed']);

export const comparisonModeSchema = z.enum([
  'side-by-side',
  'slider',
  'overlay',
  'diff',
]);

export const defectSeveritySchema = z.enum(['critical', 'major', 'minor']);

export const defectCategorySchema = z.enum([
  'Color Drift',
  'Layout Shift',
  'Typography',
  'Missing Element',
  'Spacing',
]);

export const regressionStatusSchema = z.enum(['passed', 'warning', 'failed']);

export const scriptFrameworkSchema = z.enum(['playwright', 'cypress', 'puppeteer']);

export const highlightColorIdSchema = z.enum(['crimson', 'cyan', 'amber', 'emerald']);

export const captureModeSchema = z.enum(['viewport', 'full-page']);

export const authModeSchema = z.enum([
  'none',
  'cookies',
  'headers',
  'localStorage',
  'form-login',
]);

export const rgbTupleSchema = z.tuple([
  z.number().int().min(0).max(255),
  z.number().int().min(0).max(255),
  z.number().int().min(0).max(255),
]);

export const maskRectSchema = z.object({
  id: z.string().min(1).max(128),
  label: z.string().max(120).default('Ignored area'),
  x: z.number().finite().min(0),
  y: z.number().finite().min(0),
  width: z.number().finite().min(0),
  height: z.number().finite().min(0),
});

export const diffOptionsSchema = z.object({
  threshold: z.number().finite().min(0).max(1).default(0.1),
  ignoreAntialiasing: z.boolean().default(true),
  alpha: z.number().finite().min(0).max(1).default(0.18),
  diffMaskOnly: z.boolean().default(false),
  diffColor: rgbTupleSchema.default([225, 29, 72]),
  aaColor: rgbTupleSchema.default([245, 158, 11]),
  warnThresholdPercent: z.number().finite().min(0).max(100).default(0.5),
  failThresholdPercent: z.number().finite().min(0).max(100).default(2.0),
  masks: z.array(maskRectSchema).max(64).default([]),
});

export const diffRegionSchema = z.object({
  id: z.string().min(1).max(128),
  index: z.number().int().min(0),
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().finite().min(0),
  height: z.number().finite().min(0),
  pixelCount: z.number().int().min(0),
  areaPercent: z.number().finite().min(0).max(100),
  avgDelta: z.number().finite().min(0),
  maxDelta: z.number().finite().min(0),
  severity: defectSeveritySchema,
  category: defectCategorySchema,
  label: z.string().max(240),
  description: z.string().max(1000),
  ignored: z.boolean().default(false),
  note: z.string().max(2000).optional(),
  expected: z.string().max(2000).optional(),
  issueStatus: issueStatusSchema.optional(),
  targetSelector: z.string().max(300).optional(),
});

export const sourceMetaSchema = z.object({
  kind: comparisonSourceKindSchema,
  name: z.string().max(240),
  url: z.string().max(2048).optional(),
  fileKey: z.string().max(128).optional(),
  nodeId: z.string().max(128).optional(),
  viewport: z.string().max(64),
  capturedAt: z.string().max(64),
});

export const regressionRunSchema = z.object({
  id: z.string().min(1).max(128),
  suite: z.string().max(120).default('General'),
  title: z.string().min(1).max(240),
  description: z.string().max(1000).default(''),
  sourceKind: comparisonSourceKindSchema,
  captureMode: captureModeSchema.optional(),
  authMode: authModeSchema.optional(),
  targetSelector: z.string().max(300).optional(),
  baselineMeta: sourceMetaSchema,
  actualMeta: sourceMetaSchema,
  baselineSrc: z.string(),
  actualSrc: z.string(),
  width: z.number().finite().min(0),
  height: z.number().finite().min(0),
  mismatchPercent: z.number().finite().min(0).max(100),
  matchPercent: z.number().finite().min(0).max(100),
  mismatchedPixels: z.number().int().min(0),
  regionCount: z.number().int().min(0),
  criticalCount: z.number().int().min(0),
  status: regressionStatusSchema,
  threshold: z.number().finite().min(0).max(1),
  failThresholdPercent: z.number().finite().min(0).max(100),
  createdAt: z.string().max(64),
  isLiveFrame: z.boolean().optional(),
  regions: z.array(diffRegionSchema).default([]),
  masks: z.array(maskRectSchema).default([]),
});

export const scriptOptionsSchema = z.object({
  framework: scriptFrameworkSchema.default('playwright'),
  includeMasks: z.boolean().default(true),
  fullPage: z.boolean().default(false),
  waitForFonts: z.boolean().default(true),
  generateDiffArtifact: z.boolean().default(true),
  includeFigmaMetadata: z.boolean().default(true),
  testName: z.string().max(240).default(''),
});

export const figmaUserInfoSchema = z.object({
  id: z.string(),
  handle: z.string(),
  email: z.string().optional(),
  imgUrl: z.string().optional(),
});

export const figmaAuthStatusSchema = z.object({
  connected: z.boolean().default(false),
  oauthConfigured: z.boolean().default(false),
  serverTokenConfigured: z.boolean().default(false),
  redirectUri: z.string().optional(),
  user: figmaUserInfoSchema.nullable().default(null),
});

export const serverConfigResponseSchema = z.object({
  figmaServerTokenConfigured: z.boolean().optional(),
  figmaOAuthConfigured: z.boolean().optional(),
  siteCaptureAvailable: z.boolean().default(false),
  localTargetsEnabled: z.boolean().default(false),
  lanAccessEnabled: z.boolean().optional(),
  lanAuthRequired: z.boolean().optional(),
  authenticated: z.boolean().optional(),
  dbConfigured: z.boolean().optional(),
  dbMode: z.string().optional(),
});

export const siteCaptureResponseSchema = z.object({
  ok: z.boolean(),
  jobId: z.string().optional(),
  url: z.string().optional(),
  dataUrl: z.string().optional(),
  width: z.number().finite().optional(),
  height: z.number().finite().optional(),
  bytes: z.number().finite().optional(),
  durationMs: z.number().finite().optional(),
  error: z.string().optional(),
});

export const comparisonFormSchema = z.object({
  title: z.string().trim().min(1, 'Enter a comparison name.').max(180),
  suite: z.string().trim().max(80).default('General'),
  width: z.number().int().min(320).max(3840).default(1280),
  height: z.number().int().min(240).max(2400).default(760),
  targetSelector: z.string().trim().max(300).optional(),
});

export type ValidatedDiffOptions = z.infer<typeof diffOptionsSchema>;
export type ValidatedRegressionRun = z.infer<typeof regressionRunSchema>;
export type ValidatedServerConfig = z.infer<typeof serverConfigResponseSchema>;
export type ValidatedFigmaAuthStatus = z.infer<typeof figmaAuthStatusSchema>;

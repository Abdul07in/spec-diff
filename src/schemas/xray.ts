import { z } from 'zod';

export const xrayModeSchema = z.enum(['browse', 'select', 'xray', 'deep']);

export const xrayWorkspaceModeSchema = z.enum(['single', 'compare']);

export const xrayInspectorTabSchema = z.enum([
  'overview',
  'html',
  'styles',
  'box-model',
  'dom-tree',
  'layout',
  'context',
]);

export const xrayStyleSectionSchema = z.enum([
  'computed',
  'rules',
  'inherited',
  'before',
  'after',
  'variables',
]);

export const xrayBoxBandSchema = z
  .enum(['margin', 'border', 'padding', 'content'])
  .nullable();

export const xrayAiActionSchema = z.enum([
  'explain',
  'debug',
  'recreate-react',
  'recreate-html',
  'custom',
]);

export const liveScrollStateSchema = z.object({
  scrollX: z.number().finite().default(0),
  scrollY: z.number().finite().default(0),
  scrollWidth: z.number().finite().default(1280),
  scrollHeight: z.number().finite().default(800),
  viewportWidth: z.number().finite().default(1280),
  viewportHeight: z.number().finite().default(800),
});

export const xrayPreferencesSchema = z.object({
  viewportId: z.enum(['1280', '1440', '768', '390']).default('1280'),
  panelWidth: z.number().int().min(300).max(760).default(440),
  showDimensions: z.boolean().default(true),
  showFlexGridBadges: z.boolean().default(true),
  showBoxGuides: z.boolean().default(false),
});

export const xrayAiResponseSchema = z.object({
  ok: z.boolean(),
  text: z.string().optional(),
  model: z.string().optional(),
  error: z.string().optional(),
});

export type ValidatedXRayPreferences = z.infer<typeof xrayPreferencesSchema>;

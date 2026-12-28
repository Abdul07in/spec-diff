import { z } from 'zod';
import { xrayAiActionSchema } from '../../schemas/xray';
import { apiError } from '../api/response';

export const MAX_STANDARD_JSON_BYTES = 256 * 1024; // 256 KB
export const MAX_AI_JSON_BYTES = 512 * 1024; // 512 KB
export const MAX_STORAGE_IMPORT_BYTES = 16 * 1024 * 1024; // 16 MB
export const MAX_FLOW_STEPS = 40;
export const MAX_IMPORT_RUNS = 200;

export const safeUrlStringSchema = z
  .string()
  .trim()
  .min(1, 'URL is required.')
  .max(2048, 'URL exceeds maximum length (2048 chars).');

const safeHeaderMapSchema = z
  .record(
    z.string().trim().min(1).max(128),
    z.string().max(4096),
  )
  .refine((obj) => Object.keys(obj).length <= 32, 'Too many custom headers (max 32).');

const cookieItemSchema = z.object({
  name: z.string().trim().min(1).max(128),
  value: z.string().max(4096),
  domain: z.string().trim().max(255).optional(),
  path: z.string().trim().max(512).optional(),
  secure: z.boolean().optional(),
  httpOnly: z.boolean().optional(),
  sameSite: z.enum(['Strict', 'Lax', 'None']).optional(),
});

export const authConfigSchema = z
  .object({
    enabled: z.boolean().optional(),
    mode: z.enum(['none', 'headers', 'cookies', 'bearer', 'basic', 'login-form']).optional(),
    bearerToken: z.string().max(4096).optional(),
    basicUsername: z.string().max(256).optional(),
    basicPassword: z.string().max(1024).optional(),
    cookieHeader: z.string().max(8192).optional(),
    cookies: z.array(cookieItemSchema).max(32).optional(),
    headers: safeHeaderMapSchema.optional(),
    extraHeaders: safeHeaderMapSchema.optional(),
    loginUrl: z.string().trim().max(2048).optional(),
    usernameSelector: z.string().trim().max(300).optional(),
    passwordSelector: z.string().trim().max(300).optional(),
    submitSelector: z.string().trim().max(300).optional(),
    username: z.string().max(256).optional(),
    password: z.string().max(1024).optional(),
    waitForSelector: z.string().trim().max(300).optional(),
    timeoutMs: z.number().int().min(1000).max(30_000).optional(),
  })
  .strict()
  .optional();

export const selectorSchema = z
  .string()
  .trim()
  .max(300, 'CSS selector exceeds 300 characters.')
  .refine((s) => !/[\u0000-\u001f\u007f]/.test(s), 'CSS selector contains invalid control characters.');

export const viewportWidthSchema = z.number().finite().min(320).max(3840).optional();
export const viewportHeightSchema = z.number().finite().min(240).max(2400).optional();

export const siteCheckSchema = z.object({
  url: safeUrlStringSchema,
});

export const siteCaptureSchema = z.object({
  url: safeUrlStringSchema,
  width: viewportWidthSchema,
  height: viewportHeightSchema,
  fullPage: z.boolean().optional(),
  selector: selectorSchema.optional(),
  auth: authConfigSchema,
});

export const figmaExportSchema = z.object({
  url: safeUrlStringSchema,
});

export const flowStepSchema = z.object({
  id: z.string().trim().min(1).max(64).optional(),
  action: z.enum([
    'goto',
    'click',
    'type',
    'press',
    'hover',
    'scroll',
    'wait',
    'waitForSelector',
    'select',
    'resize',
    'screenshot',
  ]),
  label: z.string().max(160).optional(),
  url: z.string().trim().max(2048).optional(),
  selector: selectorSchema.optional(),
  value: z.string().max(2048).optional(),
  text: z.string().max(2048).optional(),
  key: z.string().max(64).optional(),
  x: z.number().finite().min(-10_000).max(20_000).optional(),
  y: z.number().finite().min(-10_000).max(20_000).optional(),
  width: z.number().finite().min(320).max(3840).optional(),
  height: z.number().finite().min(240).max(2400).optional(),
  delayMs: z.number().finite().min(0).max(15_000).optional(),
  timeoutMs: z.number().finite().min(100).max(20_000).optional(),
  checkpoint: z.boolean().optional(),
  checkpointName: z.string().max(120).optional(),
});

export const flowRunSchema = z.object({
  baseUrl: safeUrlStringSchema,
  width: viewportWidthSchema,
  height: viewportHeightSchema,
  steps: z.array(flowStepSchema).min(1, 'At least one flow step is required.').max(MAX_FLOW_STEPS, `Flow cannot exceed ${MAX_FLOW_STEPS} steps.`),
  auth: authConfigSchema,
});

export const xrayInspectSchema = z.object({
  url: safeUrlStringSchema,
  width: viewportWidthSchema,
  height: viewportHeightSchema,
  maxNodes: z.number().int().min(10).max(2000).optional(),
  auth: authConfigSchema,
});

export const xrayAiSchema = z.object({
  action: xrayAiActionSchema.default('explain'),
  elementContext: z.string().trim().min(1, 'Select an element before sending context to AI.').max(64_000, 'Element context exceeds maximum length.'),
  prompt: z.string().trim().max(4_000, 'Prompt exceeds 4,000 characters.').optional().default(''),
  pageUrl: z.string().trim().max(2048).optional().default(''),
});

export const liveStartSchema = z.object({
  url: safeUrlStringSchema,
  width: z.number().finite().min(320).max(1920).optional(),
  height: z.number().finite().min(400).max(1200).optional(),
  includeDom: z.boolean().optional(),
});

export const liveActionSchema = z.object({
  sessionId: z.string().trim().min(1).max(128),
  action: z.enum([
    'frame',
    'scroll',
    'click',
    'type',
    'key',
    'goto',
    'back',
    'forward',
    'reload',
    'resize',
    'inspect',
    'close',
  ]),
  x: z.number().finite().min(0).max(10_000).optional(),
  y: z.number().finite().min(0).max(10_000).optional(),
  deltaX: z.number().finite().min(-10_000).max(10_000).optional(),
  deltaY: z.number().finite().min(-10_000).max(10_000).optional(),
  scrollToY: z.number().finite().min(0).max(200_000).optional(),
  text: z.string().max(2000).optional(),
  key: z.string().max(64).optional(),
  url: z.string().trim().max(2048).optional(),
  width: z.number().finite().min(320).max(1920).optional(),
  height: z.number().finite().min(400).max(1200).optional(),
  includeDom: z.boolean().optional(),
});

export const lanAuthSchema = z.object({
  token: z.string().min(1, 'Access token is required.').max(512),
});

export const runRecordSchema = z.object({
  id: z.string().trim().min(1).max(128),
  name: z.string().trim().min(1).max(240),
  createdAt: z.string().trim().min(1).max(64),
}).passthrough();

export const settingsSchema = z.record(z.string().trim().min(1).max(128), z.unknown());

export const importBundleSchema = z.object({
  version: z.number().int().min(1).max(10).optional(),
  runs: z.array(runRecordSchema).max(MAX_IMPORT_RUNS).optional().default([]),
  settings: settingsSchema.optional().default({}),
});

export type ParseJsonResult<T> =
  | { ok: true; data: T; response?: undefined }
  | { ok: false; data?: undefined; response: Response };

/**
 * Reads a request body with a strict streaming byte cap before parsing JSON.
 * Prevents oversized request bodies from exhausting memory.
 */
export async function parseJsonBodyWithLimit(
  req: Request,
  maxBytes = MAX_STANDARD_JSON_BYTES,
): Promise<ParseJsonResult<unknown>> {
  const contentLengthHeader = req.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return {
        ok: false,
        response: apiError(`Request body exceeds the ${Math.round(maxBytes / 1024)} KB limit.`, {
          status: 413,
          code: 'PAYLOAD_TOO_LARGE',
        }),
      };
    }
  }

  if (!req.body) {
    return { ok: true, data: {} };
  }

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        return {
          ok: false,
          response: apiError(`Request body exceeds the ${Math.round(maxBytes / 1024)} KB limit.`, {
            status: 413,
            code: 'PAYLOAD_TOO_LARGE',
          }),
        };
      }
      chunks.push(value);
    }
  } catch {
    return {
      ok: false,
      response: apiError('Unable to read request body.', {
        status: 400,
        code: 'INVALID_JSON',
      }),
    };
  }

  if (totalBytes === 0) {
    return { ok: true, data: {} };
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const text = new TextDecoder().decode(combined);
    return { ok: true, data: JSON.parse(text) as unknown };
  } catch {
    return {
      ok: false,
      response: apiError('Request body must be valid JSON.', {
        status: 400,
        code: 'INVALID_JSON',
      }),
    };
  }
}

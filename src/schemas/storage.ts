import { z } from 'zod';
import { diffOptionsSchema, regressionRunSchema } from './diff';

export const backupEntrySchema = z.object({
  filename: z.string().min(1),
  sizeBytes: z.number().finite().min(0),
  createdAt: z.string(),
});

export const backupsListResponseSchema = z.object({
  ok: z.boolean(),
  backups: z.array(backupEntrySchema).default([]),
  backup: backupEntrySchema.optional(),
  error: z.string().optional(),
});

export const runsListResponseSchema = z.object({
  ok: z.boolean(),
  runs: z.array(z.unknown()).default([]),
  error: z.string().optional(),
});

export const runUpsertResponseSchema = z.object({
  ok: z.boolean(),
  run: z.unknown().optional(),
  error: z.string().optional(),
});

export const storageImportResponseSchema = z.object({
  ok: z.boolean(),
  importedRuns: z.number().int().min(0).default(0),
  importedSettings: z.number().int().min(0).default(0),
  error: z.string().optional(),
});

export const storageBundleSchema = z.object({
  version: z.number().int().min(1).max(10).default(1),
  exportedAt: z.string().optional(),
  runs: z.array(z.unknown()).default([]),
  settings: z.record(z.string(), z.unknown()).default({}),
});

export const persistedAppSettingsSchema = z.object({
  defaultDiffOptions: diffOptionsSchema.partial().optional(),
  sidebarCollapsed: z.boolean().optional(),
  theme: z.enum(['light', 'dark', 'system']).optional(),
});

export const settingsResponseSchema = z.object({
  ok: z.boolean(),
  settings: z.record(z.string(), z.unknown()).default({}),
  error: z.string().optional(),
});

export const browserJobRecordSchema = z.object({
  id: z.string(),
  kind: z.string(),
  workspaceKey: z.string().default('default'),
  status: z.string(),
  progress: z.number().finite().min(0).max(100).default(0),
  targetUrl: z.string().nullable().default(null),
  errorMessage: z.string().nullable().default(null),
  createdAt: z.string(),
  startedAt: z.string().nullable().default(null),
  finishedAt: z.string().nullable().default(null),
  updatedAt: z.string(),
});

export const jobsSnapshotResponseSchema = z.object({
  ok: z.boolean(),
  activeCount: z.number().int().min(0).default(0),
  queuedCount: z.number().int().min(0).default(0),
  maxConcurrent: z.number().int().min(1).default(2),
  maxQueued: z.number().int().min(1).default(16),
  maxPerWorkspace: z.number().int().min(1).default(6),
  jobs: z.array(browserJobRecordSchema).default([]),
  error: z.string().optional(),
});

/**
 * Safely filters an unknown array through regressionRunSchema, dropping malformed entries
 * instead of crashing the UI when reading older localStorage or backup files.
 */
export function parseValidRuns(rawItems: unknown): z.infer<typeof regressionRunSchema>[] {
  if (!Array.isArray(rawItems)) return [];
  const valid: z.infer<typeof regressionRunSchema>[] = [];
  for (const item of rawItems) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as { id?: unknown };
    if (
      typeof candidate.id !== 'string' ||
      candidate.id.startsWith('seed-') ||
      candidate.id.startsWith('batch-')
    ) {
      continue;
    }
    const parsed = regressionRunSchema.safeParse(item);
    if (parsed.success) {
      valid.push(parsed.data);
    }
  }
  return valid;
}

export type BackupEntry = z.infer<typeof backupEntrySchema>;
export type ValidatedStorageBundle = z.infer<typeof storageBundleSchema>;
export type ValidatedPersistedAppSettings = z.infer<typeof persistedAppSettingsSchema>;

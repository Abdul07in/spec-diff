import { desc, eq } from 'drizzle-orm';
import { getDatabase } from './client';
import { appSettings, browserJobs, comparisonRuns } from './schema';

export interface StoredRunRecord {
  id: string;
  name: string;
  createdAt: string;
  status?: string;
  sourceType?: string;
  mismatchPercent?: number;
  [key: string]: unknown;
}

export interface StoredJobRecord {
  id: string;
  kind: string;
  workspaceKey: string;
  status: string;
  progress: number;
  targetUrl: string | null;
  errorMessage: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  updatedAt: string;
}

const MAX_LIST_RUNS = 200;

export async function listComparisonRuns(limit = 50): Promise<StoredRunRecord[]> {
  const safeLimit = Math.min(MAX_LIST_RUNS, Math.max(1, Math.round(limit)));
  const { db } = getDatabase();
  const rows = await db
    .select()
    .from(comparisonRuns)
    .orderBy(desc(comparisonRuns.createdAt))
    .limit(safeLimit);

  const runs: StoredRunRecord[] = [];
  for (const row of rows) {
    try {
      const parsed = JSON.parse(row.payloadJson) as StoredRunRecord;
      if (parsed && typeof parsed.id === 'string') {
        runs.push(parsed);
      }
    } catch {
      // Skip malformed rows rather than breaking the entire list
    }
  }
  return runs;
}

export async function listComparisonRunSummaries(limit = 50): Promise<StoredRunRecord[]> {
  const safeLimit = Math.min(MAX_LIST_RUNS, Math.max(1, Math.round(limit)));
  const { db } = getDatabase();
  const rows = await db
    .select({
      id: comparisonRuns.id,
      name: comparisonRuns.name,
      status: comparisonRuns.status,
      sourceType: comparisonRuns.sourceType,
      mismatchPercent: comparisonRuns.mismatchPercent,
      createdAt: comparisonRuns.createdAt,
      updatedAt: comparisonRuns.updatedAt,
    })
    .from(comparisonRuns)
    .orderBy(desc(comparisonRuns.createdAt))
    .limit(safeLimit);

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    status: row.status,
    sourceType: row.sourceType ?? undefined,
    mismatchPercent: typeof row.mismatchPercent === 'number' ? row.mismatchPercent / 100 : undefined,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }));
}

export async function upsertComparisonRun(record: StoredRunRecord): Promise<StoredRunRecord> {
  const { db } = getDatabase();
  const now = new Date().toISOString();
  const mismatchRaw =
    typeof record.mismatchPercent === 'number' && Number.isFinite(record.mismatchPercent)
      ? Math.round(record.mismatchPercent * 100)
      : null;

  const normalized: StoredRunRecord = {
    ...record,
    id: String(record.id),
    name: String(record.name),
    createdAt: String(record.createdAt || now),
  };
  const payloadJson = JSON.stringify(normalized);

  await db
    .insert(comparisonRuns)
    .values({
      id: normalized.id,
      name: normalized.name,
      status: typeof normalized.status === 'string' ? normalized.status : 'unknown',
      sourceType: typeof normalized.sourceType === 'string' ? normalized.sourceType : null,
      mismatchPercent: mismatchRaw,
      createdAt: normalized.createdAt,
      updatedAt: now,
      payloadJson,
    })
    .onConflictDoUpdate({
      target: comparisonRuns.id,
      set: {
        name: normalized.name,
        status: typeof normalized.status === 'string' ? normalized.status : 'unknown',
        sourceType: typeof normalized.sourceType === 'string' ? normalized.sourceType : null,
        mismatchPercent: mismatchRaw,
        updatedAt: now,
        payloadJson,
      },
    });

  return normalized;
}

export async function deleteComparisonRun(id: string): Promise<boolean> {
  const { db } = getDatabase();
  const existing = await db
    .select({ id: comparisonRuns.id })
    .from(comparisonRuns)
    .where(eq(comparisonRuns.id, id))
    .limit(1);
  if (!existing.length) return false;
  await db.delete(comparisonRuns).where(eq(comparisonRuns.id, id));
  return true;
}

export async function clearComparisonRuns(): Promise<void> {
  const { db } = getDatabase();
  await db.delete(comparisonRuns);
}

export async function getAllSettings(): Promise<Record<string, unknown>> {
  const { db } = getDatabase();
  const rows = await db.select().from(appSettings);
  const out: Record<string, unknown> = {};
  for (const row of rows) {
    try {
      out[row.key] = JSON.parse(row.valueJson) as unknown;
    } catch {
      out[row.key] = row.valueJson;
    }
  }
  return out;
}

export async function setSettings(entries: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { db } = getDatabase();
  const now = new Date().toISOString();
  for (const [key, value] of Object.entries(entries)) {
    const cleanKey = key.trim();
    if (!cleanKey || cleanKey.length > 128) continue;
    const valueJson = JSON.stringify(value ?? null);
    await db
      .insert(appSettings)
      .values({ key: cleanKey, valueJson, updatedAt: now })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { valueJson, updatedAt: now },
      });
  }
  return getAllSettings();
}

export async function upsertBrowserJob(job: StoredJobRecord): Promise<void> {
  const { db } = getDatabase();
  await db
    .insert(browserJobs)
    .values({
      id: job.id,
      kind: job.kind,
      workspaceKey: job.workspaceKey,
      status: job.status,
      progress: Math.max(0, Math.min(100, Math.round(job.progress))),
      targetUrl: job.targetUrl,
      errorMessage: job.errorMessage,
      createdAt: job.createdAt,
      startedAt: job.startedAt,
      finishedAt: job.finishedAt,
      updatedAt: job.updatedAt,
    })
    .onConflictDoUpdate({
      target: browserJobs.id,
      set: {
        status: job.status,
        progress: Math.max(0, Math.min(100, Math.round(job.progress))),
        errorMessage: job.errorMessage,
        startedAt: job.startedAt,
        finishedAt: job.finishedAt,
        updatedAt: job.updatedAt,
      },
    });
}

export async function listRecentBrowserJobs(limit = 30): Promise<StoredJobRecord[]> {
  const safeLimit = Math.min(100, Math.max(1, Math.round(limit)));
  const { db } = getDatabase();
  const rows = await db
    .select()
    .from(browserJobs)
    .orderBy(desc(browserJobs.createdAt))
    .limit(safeLimit);

  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    workspaceKey: row.workspaceKey,
    status: row.status,
    progress: row.progress,
    targetUrl: row.targetUrl,
    errorMessage: row.errorMessage,
    createdAt: row.createdAt,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    updatedAt: row.updatedAt,
  }));
}

export async function exportStorageBundle(): Promise<{
  version: number;
  exportedAt: string;
  runs: StoredRunRecord[];
  settings: Record<string, unknown>;
}> {
  const [runs, settings] = await Promise.all([
    listComparisonRuns(MAX_LIST_RUNS),
    getAllSettings(),
  ]);
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    runs,
    settings,
  };
}

export async function importStorageBundle(bundle: {
  runs?: StoredRunRecord[];
  settings?: Record<string, unknown>;
}): Promise<{ importedRuns: number; importedSettings: number }> {
  let importedRuns = 0;
  let importedSettings = 0;

  if (Array.isArray(bundle.runs)) {
    for (const run of bundle.runs.slice(0, MAX_LIST_RUNS)) {
      if (!run || typeof run.id !== 'string' || typeof run.name !== 'string') continue;
      await upsertComparisonRun(run);
      importedRuns += 1;
    }
  }

  if (bundle.settings && typeof bundle.settings === 'object') {
    const entries = Object.entries(bundle.settings).filter(([k]) => k.trim().length > 0);
    if (entries.length > 0) {
      await setSettings(Object.fromEntries(entries));
      importedSettings = entries.length;
    }
  }

  return { importedRuns, importedSettings };
}

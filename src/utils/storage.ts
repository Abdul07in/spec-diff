import type { RegressionRun } from '../types/diff';

const HISTORY_KEY = 'specdiff_regression_history_v2';
const MIGRATED_FLAG_KEY = 'specdiff_sqlite_migrated_v1';
const MAX_SAVED_RUNS = 25;

function prepareRunForStorage(run: RegressionRun): RegressionRun {
  const MAX_DATA_URL_LEN = 450_000;
  return {
    ...run,
    baselineSrc: run.baselineSrc.length <= MAX_DATA_URL_LEN ? run.baselineSrc : '',
    actualSrc: run.actualSrc.length <= MAX_DATA_URL_LEN ? run.actualSrc : '',
  };
}

function isUserRun(r: unknown): r is RegressionRun {
  if (!r || typeof r !== 'object') return false;
  const candidate = r as Partial<RegressionRun>;
  return (
    typeof candidate.id === 'string' &&
    !candidate.id.startsWith('seed-') &&
    !candidate.id.startsWith('batch-')
  );
}

function toServerRecord(run: RegressionRun): Record<string, unknown> {
  return {
    ...prepareRunForStorage(run),
    name: run.title || run.id,
    createdAt: run.createdAt || new Date().toISOString(),
    sourceType: run.sourceKind,
  };
}

export function loadSavedRuns(): RegressionRun[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isUserRun);
  } catch {
    return [];
  }
}

export function saveRuns(runs: RegressionRun[]): void {
  const trimmed = runs.slice(0, MAX_SAVED_RUNS).map(prepareRunForStorage);
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
  } catch {
    try {
      const lightweight = runs.slice(0, 12).map((r) => ({
        ...r,
        baselineSrc: '',
        actualSrc: '',
      }));
      window.localStorage.setItem(HISTORY_KEY, JSON.stringify(lightweight));
    } catch {
      // Storage unavailable
    }
  }
}

/**
 * Loads durable runs from the local SQLite database via API.
 * Automatically performs a one-time migration of existing localStorage runs
 * so upgrading users never lose comparison history.
 */
export async function loadRunsFromServer(): Promise<RegressionRun[] | null> {
  if (typeof window === 'undefined') return null;

  try {
    const alreadyMigrated = window.localStorage.getItem(MIGRATED_FLAG_KEY) === '1';
    if (!alreadyMigrated) {
      const localRuns = loadSavedRuns();
      if (localRuns.length > 0) {
        const migrateRes = await fetch('/api/storage/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            version: 1,
            runs: localRuns.map(toServerRecord),
          }),
        });
        if (migrateRes.ok) {
          window.localStorage.setItem(MIGRATED_FLAG_KEY, '1');
        }
      } else {
        window.localStorage.setItem(MIGRATED_FLAG_KEY, '1');
      }
    }

    const res = await fetch('/api/runs?limit=50', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; runs?: unknown[] };
    if (!data.ok || !Array.isArray(data.runs)) return null;
    return data.runs.filter(isUserRun);
  } catch {
    return null;
  }
}

export async function syncRunsToServer(runs: RegressionRun[]): Promise<void> {
  if (typeof window === 'undefined') return;
  const userRuns = runs.filter(isUserRun).slice(0, MAX_SAVED_RUNS);
  if (userRuns.length === 0) return;

  try {
    await fetch('/api/storage/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        version: 1,
        runs: userRuns.map(toServerRecord),
      }),
    });
  } catch {
    // Offline fallback cache in localStorage already holds the latest snapshot.
  }
}

export async function deleteRunFromServer(runId: string): Promise<void> {
  if (typeof window === 'undefined' || !runId || runId.startsWith('seed-') || runId.startsWith('batch-')) {
    return;
  }
  try {
    await fetch(`/api/runs/${encodeURIComponent(runId)}`, { method: 'DELETE' });
  } catch {
    // Ignore transient network errors
  }
}

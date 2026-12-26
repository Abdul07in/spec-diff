import type { RegressionRun } from '../types/diff';

const HISTORY_KEY = 'specdiff_regression_history_v2';
const MAX_SAVED_RUNS = 25;

function prepareRunForStorage(run: RegressionRun): RegressionRun {
  const MAX_DATA_URL_LEN = 450_000;
  return {
    ...run,
    baselineSrc: run.baselineSrc.length <= MAX_DATA_URL_LEN ? run.baselineSrc : '',
    actualSrc: run.actualSrc.length <= MAX_DATA_URL_LEN ? run.actualSrc : '',
  };
}

export function loadSavedRuns(): RegressionRun[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r): r is RegressionRun =>
        Boolean(r && typeof r === 'object' && typeof r.id === 'string' && !r.id.startsWith('seed-') && !r.id.startsWith('batch-')),
    );
  } catch {
    return [];
  }
}

export function saveRuns(runs: RegressionRun[]): void {
  try {
    const trimmed = runs.slice(0, MAX_SAVED_RUNS).map(prepareRunForStorage);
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

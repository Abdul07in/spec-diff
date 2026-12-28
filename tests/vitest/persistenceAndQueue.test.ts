import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  closeDatabase,
  createDatabaseBackup,
  getAppliedMigrations,
  listDatabaseBackups,
  resetDatabaseForTests,
  restoreDatabaseFromBackup,
} from '../../src/server/db/client';
import {
  deleteComparisonRun,
  exportStorageBundle,
  getAllSettings,
  importStorageBundle,
  listComparisonRuns,
  setSettings,
  upsertComparisonRun,
} from '../../src/server/db/repository';
import {
  readEncryptedSecret,
  saveEncryptedSecret,
} from '../../src/server/db/secrets';
import {
  BoundedJobQueue,
  JobQueueError,
} from '../../src/server/jobs/jobQueue';

const tempDirs: string[] = [];

function makeTempDbEnv() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'specdiff-vitest-'));
  tempDirs.push(dir);
  const dbPath = path.join(dir, 'specdiff.sqlite');
  const backupDir = path.join(dir, 'backups');
  vi.stubEnv('SPECDIFF_DB_PATH', dbPath);
  vi.stubEnv('SPECDIFF_BACKUP_DIR', backupDir);
  vi.stubEnv('SPECDIFF_ENCRYPTION_KEY', 'test-encryption-key-material-32bytes');
  resetDatabaseForTests(dbPath);
  return { dir, dbPath, backupDir };
}

afterEach(() => {
  closeDatabase();
  vi.unstubAllEnvs();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('SQLite Drizzle persistence & encrypted secrets', () => {
  it('runs migrations idempotently and persists runs & settings across reopen', async () => {
    const { dbPath } = makeTempDbEnv();
    expect(getAppliedMigrations()).toContain('0001_initial');

    await upsertComparisonRun({
      id: 'run-1',
      name: 'Checkout header',
      status: 'failed',
      mismatchPercent: 2.5,
      createdAt: '2026-12-01T00:00:00.000Z',
    });
    await setSettings({ theme: 'dark', threshold: 0.12 });

    // Reopen database from disk to verify durability.
    resetDatabaseForTests(dbPath);
    const runs = await listComparisonRuns(10);
    expect(runs).toHaveLength(1);
    expect(runs[0]?.name).toBe('Checkout header');

    const settings = await getAllSettings();
    expect(settings['theme']).toBe('dark');
    expect(settings['threshold']).toBe(0.12);

    expect(await deleteComparisonRun('run-1')).toBe(true);
    expect(await listComparisonRuns(10)).toHaveLength(0);
  });

  it('encrypts secrets at rest with AES-256-GCM (never plaintext)', async () => {
    const { dbPath } = makeTempDbEnv();
    const secret = 'figd_ultra_sensitive_test_token_987654321';
    await saveEncryptedSecret('figma_test', secret);

    // Raw SQLite file contents must not contain the plaintext token.
    const rawFile = fs.readFileSync(dbPath);
    expect(rawFile.includes(Buffer.from(secret, 'utf8'))).toBe(false);

    expect(await readEncryptedSecret('figma_test')).toBe(secret);
  });

  it('supports JSON export/import and snapshot backup/restore', async () => {
    makeTempDbEnv();
    await upsertComparisonRun({
      id: 'run-backup',
      name: 'Initial Run',
      createdAt: '2026-12-01T00:00:00.000Z',
    });
    const backup = createDatabaseBackup();
    expect(listDatabaseBackups().map((b) => b.filename)).toContain(backup.filename);

    const exported = await exportStorageBundle();
    expect(exported.runs).toHaveLength(1);

    await deleteComparisonRun('run-backup');
    expect(await listComparisonRuns(10)).toHaveLength(0);

    restoreDatabaseFromBackup(backup.filename);
    const afterRestore = await listComparisonRuns(10);
    expect(afterRestore.map((r) => r.id)).toEqual(['run-backup']);

    await deleteComparisonRun('run-backup');
    const imported = await importStorageBundle({ runs: exported.runs, settings: { restored: true } });
    expect(imported.importedRuns).toBe(1);
    expect(imported.importedSettings).toBe(1);
  });
});

describe('Bounded local browser job queue', () => {
  it('enforces concurrency, queue bounds, and per-workspace quotas', async () => {
    const queue = new BoundedJobQueue({
      maxConcurrent: 1,
      maxQueued: 2,
      maxPerWorkspace: 2,
      defaultTimeoutMs: 5_000,
    });

    let releaseFirst!: () => void;
    const first = queue.enqueue({ kind: 'capture', workspaceKey: 'ws-a' }, async () => {
      await new Promise<void>((r) => { releaseFirst = r; });
      return 'done-1';
    });

    const second = queue.enqueue({ kind: 'capture', workspaceKey: 'ws-a' }, async () => 'done-2');

    // Third job in same workspace exceeds maxPerWorkspace=2
    expect(() =>
      queue.enqueue({ kind: 'capture', workspaceKey: 'ws-a' }, async () => 'blocked'),
    ).toThrow(JobQueueError);

    // Other workspace can fill remaining queued slot, then queue hits maxQueued=2
    const third = queue.enqueue({ kind: 'capture', workspaceKey: 'ws-b' }, async () => 'done-3');
    expect(() =>
      queue.enqueue({ kind: 'capture', workspaceKey: 'ws-c' }, async () => 'overflow'),
    ).toThrow(JobQueueError);

    releaseFirst();
    expect(await first.promise).toBe('done-1');
    expect(await second.promise).toBe('done-2');
    expect(await third.promise).toBe('done-3');
    expect(queue.getSnapshot().activeCount).toBe(0);
    expect(queue.getSnapshot().queuedCount).toBe(0);
  });

  it('cancels queued jobs cleanly and enforces timeouts', async () => {
    const queue = new BoundedJobQueue({
      maxConcurrent: 1,
      maxQueued: 4,
      maxPerWorkspace: 4,
      defaultTimeoutMs: 60,
    });

    const timedOut = queue.enqueue({ kind: 'flow', timeoutMs: 500 }, async (ctx) => {
      await new Promise<void>((resolve) => {
        ctx.signal.addEventListener('abort', () => resolve(), { once: true });
      });
      return 'never';
    });
    const queued = queue.enqueue({ kind: 'capture' }, async () => 'cancelled');
    expect(queue.cancel(queued.jobId)).toBe(true);
    await expect(queued.promise).rejects.toThrow(/cancelled/i);

    await expect(timedOut.promise).rejects.toThrow(/timeout/i);
    await queue.shutdown();
  });
});

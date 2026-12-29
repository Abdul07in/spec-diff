import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/sqlite-proxy';
import { serverEnv } from '../env';
import * as schema from './schema';

const MIGRATION_0001_FALLBACK = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  id TEXT PRIMARY KEY NOT NULL,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS comparison_runs (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'unknown',
  source_type TEXT,
  mismatch_percent INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  payload_json TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_comparison_runs_created_at
  ON comparison_runs (created_at DESC);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY NOT NULL,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS browser_jobs (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL,
  workspace_key TEXT NOT NULL DEFAULT 'default',
  status TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  target_url TEXT,
  error_message TEXT,
  created_at TEXT NOT NULL,
  started_at TEXT,
  finished_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_browser_jobs_status
  ON browser_jobs (status);

CREATE INDEX IF NOT EXISTS idx_browser_jobs_workspace
  ON browser_jobs (workspace_key);

CREATE INDEX IF NOT EXISTS idx_browser_jobs_created_at
  ON browser_jobs (created_at DESC);

CREATE TABLE IF NOT EXISTS encrypted_secrets (
  key TEXT PRIMARY KEY NOT NULL,
  ciphertext TEXT NOT NULL,
  iv TEXT NOT NULL,
  auth_tag TEXT NOT NULL,
  expires_at TEXT,
  updated_at TEXT NOT NULL
);
`;

const ORDERED_MIGRATIONS: Array<{ id: string; file: string; fallbackSql: string }> = [
  { id: '0001_initial', file: '0001_initial.sql', fallbackSql: MIGRATION_0001_FALLBACK },
];

export type SpecDiffDatabase = ReturnType<typeof drizzle<typeof schema>>;

interface DbHandle {
  sqlite: DatabaseSync;
  db: SpecDiffDatabase;
  dbPath: string;
}

const g = globalThis as typeof globalThis & {
  __specDiffDbHandle?: DbHandle;
};

function runMigrations(sqlite: DatabaseSync): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedStmt = sqlite.prepare('SELECT id FROM schema_migrations');
  const applied = new Set(
    appliedStmt.all().map((row) => String(row['id'])),
  );

  const migrationsDir = path.join(process.cwd(), 'src', 'server', 'db', 'migrations');
  const insertMigration = sqlite.prepare(
    'INSERT OR IGNORE INTO schema_migrations (id, applied_at) VALUES (?, ?)',
  );

  for (const migration of ORDERED_MIGRATIONS) {
    if (applied.has(migration.id)) continue;
    const diskPath = path.join(migrationsDir, migration.file);
    const sql = fs.existsSync(diskPath)
      ? fs.readFileSync(diskPath, 'utf8')
      : migration.fallbackSql;

    sqlite.exec('BEGIN');
    try {
      sqlite.exec(sql);
      insertMigration.run(migration.id, new Date().toISOString());
      sqlite.exec('COMMIT');
    } catch (err) {
      sqlite.exec('ROLLBACK');
      throw err;
    }
  }
}

function createProxyDb(sqlite: DatabaseSync): SpecDiffDatabase {
  return drizzle<typeof schema>(
    async (sql, params, method) => {
      const boundParams = (params ?? []) as SQLInputValue[];
      const stmt = sqlite.prepare(sql);
      if (method === 'run') {
        const res = stmt.run(...boundParams);
        return { rows: [], changes: Number(res.changes), lastInsertRowid: Number(res.lastInsertRowid) };
      }

      stmt.setReturnArrays(true);
      if (method === 'get') {
        const row = stmt.get(...boundParams);
        return { rows: row ? (row as unknown as unknown[]) : undefined };
      }
      const rows = stmt.all(...boundParams);
      return { rows: rows as unknown as unknown[][] };
    },
    { schema },
  );
}

export function getDatabase(overridePath?: string): DbHandle {
  const targetPath = overridePath ?? serverEnv.dbPath;
  if (g.__specDiffDbHandle && g.__specDiffDbHandle.dbPath === targetPath) {
    return g.__specDiffDbHandle;
  }

  if (g.__specDiffDbHandle) {
    closeDatabase();
  }

  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const sqlite = new DatabaseSync(targetPath);
  if (targetPath !== ':memory:') {
    sqlite.exec('PRAGMA journal_mode = WAL;');
    sqlite.exec('PRAGMA synchronous = NORMAL;');
    sqlite.exec('PRAGMA cache_size = -16000;');
    sqlite.exec('PRAGMA mmap_size = 67108864;');
  }
  sqlite.exec('PRAGMA temp_store = MEMORY;');
  sqlite.exec('PRAGMA busy_timeout = 5000;');
  sqlite.exec('PRAGMA foreign_keys = ON;');

  runMigrations(sqlite);

  const handle: DbHandle = {
    sqlite,
    db: createProxyDb(sqlite),
    dbPath: targetPath,
  };
  g.__specDiffDbHandle = handle;
  return handle;
}

export function closeDatabase(): void {
  const handle = g.__specDiffDbHandle;
  if (!handle) return;
  g.__specDiffDbHandle = undefined;
  try {
    handle.sqlite.close();
  } catch {
    // Ignore close errors during shutdown
  }
}

export function resetDatabaseForTests(tempPath = ':memory:'): DbHandle {
  closeDatabase();
  return getDatabase(tempPath);
}

export interface BackupInfo {
  filename: string;
  sizeBytes: number;
  createdAt: string;
}

function assertSafeBackupFilename(filename: string): string {
  const clean = path.basename(filename);
  if (!/^specdiff-backup-[a-zA-Z0-9._-]+\.sqlite$/.test(clean) || clean !== filename) {
    throw new Error('Invalid backup filename.');
  }
  return clean;
}

export function createDatabaseBackup(): BackupInfo {
  const handle = getDatabase();
  if (handle.dbPath === ':memory:') {
    throw new Error('Cannot create a file backup of an in-memory database.');
  }
  const backupDir = serverEnv.backupDir;
  fs.mkdirSync(backupDir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `specdiff-backup-${stamp}.sqlite`;
  const destination = path.join(backupDir, filename);

  // Flush WAL pages cleanly into the main file before copying, or use VACUUM INTO.
  const escaped = destination.replace(/'/g, "''");
  handle.sqlite.exec(`VACUUM INTO '${escaped}'`);

  const stats = fs.statSync(destination);
  return {
    filename,
    sizeBytes: stats.size,
    createdAt: stats.mtime.toISOString(),
  };
}

export function listDatabaseBackups(): BackupInfo[] {
  const backupDir = serverEnv.backupDir;
  if (!fs.existsSync(backupDir)) return [];

  return fs
    .readdirSync(backupDir)
    .filter((file) => /^specdiff-backup-[a-zA-Z0-9._-]+\.sqlite$/.test(file))
    .map((filename) => {
      const fullPath = path.join(backupDir, filename);
      const stats = fs.statSync(fullPath);
      return {
        filename,
        sizeBytes: stats.size,
        createdAt: stats.mtime.toISOString(),
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function restoreDatabaseFromBackup(filename: string): { restored: string; safetyBackup: BackupInfo } {
  const clean = assertSafeBackupFilename(filename);
  const backupDir = serverEnv.backupDir;
  const sourcePath = path.join(backupDir, clean);
  if (!fs.existsSync(sourcePath)) {
    throw new Error('Selected backup file was not found.');
  }

  const handle = getDatabase();
  if (handle.dbPath === ':memory:') {
    throw new Error('Cannot restore into an in-memory database.');
  }

  const safetyBackup = createDatabaseBackup();
  const dbPath = handle.dbPath;
  closeDatabase();

  // Remove stale WAL/SHM files before restoring the snapshot.
  for (const suffix of ['-wal', '-shm']) {
    const sidecar = `${dbPath}${suffix}`;
    if (fs.existsSync(sidecar)) {
      fs.unlinkSync(sidecar);
    }
  }
  fs.copyFileSync(sourcePath, dbPath);

  // Reopen and ensure migrations are current.
  getDatabase(dbPath);
  return { restored: clean, safetyBackup };
}

export function getAppliedMigrations(): string[] {
  const handle = getDatabase();
  return handle.sqlite
    .prepare('SELECT id FROM schema_migrations ORDER BY id ASC')
    .all()
    .map((row) => String(row['id']));
}

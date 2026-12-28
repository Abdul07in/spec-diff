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

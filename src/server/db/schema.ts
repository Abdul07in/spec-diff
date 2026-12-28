import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const comparisonRuns = sqliteTable(
  'comparison_runs',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    status: text('status').notNull().default('unknown'),
    sourceType: text('source_type'),
    mismatchPercent: integer('mismatch_percent'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    payloadJson: text('payload_json').notNull(),
  },
  (table) => [
    index('idx_comparison_runs_created_at').on(table.createdAt),
  ],
);

export const appSettings = sqliteTable('app_settings', {
  key: text('key').primaryKey(),
  valueJson: text('value_json').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const browserJobs = sqliteTable(
  'browser_jobs',
  {
    id: text('id').primaryKey(),
    kind: text('kind').notNull(),
    workspaceKey: text('workspace_key').notNull().default('default'),
    status: text('status').notNull(),
    progress: integer('progress').notNull().default(0),
    targetUrl: text('target_url'),
    errorMessage: text('error_message'),
    createdAt: text('created_at').notNull(),
    startedAt: text('started_at'),
    finishedAt: text('finished_at'),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_browser_jobs_status').on(table.status),
    index('idx_browser_jobs_workspace').on(table.workspaceKey),
    index('idx_browser_jobs_created_at').on(table.createdAt),
  ],
);

export const encryptedSecrets = sqliteTable('encrypted_secrets', {
  key: text('key').primaryKey(),
  ciphertext: text('ciphertext').notNull(),
  iv: text('iv').notNull(),
  authTag: text('auth_tag').notNull(),
  expiresAt: text('expires_at'),
  updatedAt: text('updated_at').notNull(),
});

export const schemaMigrations = sqliteTable('schema_migrations', {
  id: text('id').primaryKey(),
  appliedAt: text('applied_at').notNull(),
});

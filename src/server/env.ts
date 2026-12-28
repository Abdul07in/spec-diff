import path from 'node:path';

function parseBool(raw: string | undefined, fallback = false): boolean {
  if (raw === undefined || raw.trim() === '') return fallback;
  const v = raw.trim().toLowerCase();
  return v === 'true' || v === '1' || v === 'yes';
}

function parsePositiveInt(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/**
 * Centralized, server-only environment accessors.
 * Preserves local-first defaults and never exposes private secrets to clients.
 */
export const serverEnv = {
  get nodeEnv(): string {
    return process.env['NODE_ENV'] || 'development';
  },
  get isProduction(): boolean {
    return this.nodeEnv === 'production';
  },
  get appUrl(): string {
    return (process.env['APP_URL'] || 'http://localhost:3000').replace(/\/+$/, '');
  },
  get port(): number {
    return parsePositiveInt(process.env['SPECDIFF_PORT'], 3000, 1, 65535);
  },
  get allowLanAccess(): boolean {
    return parseBool(process.env['ALLOW_LAN_ACCESS'], false);
  },
  get host(): string {
    const explicit = process.env['HOST']?.trim();
    if (!this.allowLanAccess) {
      // Without explicit opt-in, always restrict binding to loopback
      if (explicit === '::1' || explicit === '127.0.0.1' || explicit === 'localhost') {
        return explicit;
      }
      return '127.0.0.1';
    }
    return explicit || '0.0.0.0';
  },
  get lanAuthToken(): string | undefined {
    const token = process.env['SPECDIFF_LAN_AUTH_TOKEN']?.trim();
    return token ? token : undefined;
  },
  get geminiApiKey(): string | undefined {
    const raw = process.env['GEMINI_API_KEY']?.trim();
    if (!raw || raw === 'MY_GEMINI_API_KEY') return undefined;
    return raw;
  },
  get figmaClientId(): string | undefined {
    return process.env['FIGMA_CLIENT_ID']?.trim() || undefined;
  },
  get figmaClientSecret(): string | undefined {
    return process.env['FIGMA_CLIENT_SECRET']?.trim() || undefined;
  },
  get figmaAccessToken(): string | undefined {
    return process.env['FIGMA_ACCESS_TOKEN']?.trim() || undefined;
  },
  get allowLocalTargets(): boolean {
    return parseBool(process.env['ALLOW_LOCAL_TARGETS'], false);
  },
  get allowInsecureTls(): boolean {
    return parseBool(process.env['ALLOW_INSECURE_TLS'], false);
  },
  get chromeNoSandbox(): boolean {
    return parseBool(process.env['CHROME_NO_SANDBOX'], false);
  },
  get chromePath(): string | undefined {
    return (
      process.env['CHROME_PATH']?.trim() ||
      process.env['BROWSER_PATH']?.trim() ||
      undefined
    );
  },
  get dbPath(): string {
    const raw = process.env['SPECDIFF_DB_PATH']?.trim();
    if (raw === ':memory:') return ':memory:';
    if (raw) return path.resolve(raw);
    return path.join(process.cwd(), '.specdiff', 'specdiff.sqlite');
  },
  get backupDir(): string {
    const raw = process.env['SPECDIFF_BACKUP_DIR']?.trim();
    if (raw) return path.resolve(raw);
    return path.join(path.dirname(this.dbPath === ':memory:' ? process.cwd() : this.dbPath), 'backups');
  },
  get encryptionKey(): string | undefined {
    const raw = process.env['SPECDIFF_ENCRYPTION_KEY']?.trim();
    return raw || undefined;
  },
  get maxConcurrentJobs(): number {
    return parsePositiveInt(process.env['MAX_CONCURRENT_JOBS'], 2, 1, 8);
  },
  get maxQueuedJobs(): number {
    return parsePositiveInt(process.env['MAX_QUEUED_JOBS'], 16, 1, 100);
  },
  get maxJobsPerWorkspace(): number {
    return parsePositiveInt(process.env['MAX_JOBS_PER_WORKSPACE'], 6, 1, 50);
  },
  get isFigmaOAuthConfigured(): boolean {
    return Boolean(this.figmaClientId && this.figmaClientSecret);
  },
  get isFigmaServerTokenConfigured(): boolean {
    return Boolean(this.figmaAccessToken);
  },
} as const;

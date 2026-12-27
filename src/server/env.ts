/**
 * Centralized, server-only environment accessors.
 * Preserves existing environment variable names without exposing private secrets to clients.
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
    return process.env['ALLOW_LOCAL_TARGETS']?.trim().toLowerCase() === 'true';
  },
  get chromePath(): string | undefined {
    return (
      process.env['CHROME_PATH']?.trim() ||
      process.env['BROWSER_PATH']?.trim() ||
      undefined
    );
  },
  get isFigmaOAuthConfigured(): boolean {
    return Boolean(this.figmaClientId && this.figmaClientSecret);
  },
  get isFigmaServerTokenConfigured(): boolean {
    return Boolean(this.figmaAccessToken);
  },
} as const;

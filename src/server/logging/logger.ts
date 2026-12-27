type LogLevel = 'info' | 'warn' | 'error';

function formatLog(level: LogLevel, scope: string, message: string, meta?: Record<string, unknown>) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    scope,
    message,
    ...(meta ? { meta } : {}),
  };
  return JSON.stringify(entry);
}

/**
 * Lightweight structured server logger. Avoid passing tokens, cookies, or secrets in `meta`.
 */
export const logger = {
  info(scope: string, message: string, meta?: Record<string, unknown>) {
    console.log(formatLog('info', scope, message, meta));
  },
  warn(scope: string, message: string, meta?: Record<string, unknown>) {
    console.warn(formatLog('warn', scope, message, meta));
  },
  error(scope: string, message: string, meta?: Record<string, unknown>) {
    console.error(formatLog('error', scope, message, meta));
  },
};

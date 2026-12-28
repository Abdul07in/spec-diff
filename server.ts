import { createServer } from 'node:http';
import { parse } from 'node:url';
import next from 'next';
import { serverEnv } from './src/server/env';
import { assertValidLanConfig } from './src/server/security/requestGuard';

// Validate LAN security posture before opening any listening socket.
assertValidLanConfig();

const dev = !serverEnv.isProduction;
const hostname = serverEnv.host;
const port = serverEnv.port;

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

let shuttingDown = false;

async function shutdown(server: ReturnType<typeof createServer>, signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n> Received ${signal}, shutting down SpecDiff cleanly...`);

  const forceExit = setTimeout(() => {
    console.error('> Forced exit after shutdown timeout.');
    process.exit(1);
  }, 8_000);
  forceExit.unref?.();

  try {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    const [
      { shutdownAllBrowserSessions },
      { closeAllLiveSessions },
      { getBrowserJobQueue },
      { closeDatabase },
    ] = await Promise.all([
      import('./server/cdpBrowser'),
      import('./server/liveBrowserManager'),
      import('./src/server/jobs/jobQueue'),
      import('./src/server/db/client'),
    ]);
    await getBrowserJobQueue().shutdown().catch(() => {});
    await closeAllLiveSessions().catch(() => {});
    await shutdownAllBrowserSessions().catch(() => {});
    closeDatabase();
  } catch (err) {
    console.error('> Error during shutdown cleanup:', err);
  } finally {
    clearTimeout(forceExit);
    process.exit(0);
  }
}

async function start() {
  await app.prepare();

  const server = createServer((req, res) => {
    const parsedUrl = parse(req.url || '/', true);
    void handle(req, res, parsedUrl);
  });

  server.listen(port, hostname, () => {
    const modeLabel = serverEnv.allowLanAccess ? 'LAN OPT-IN (auth required)' : 'local loopback only';
    console.log(`> SpecDiff (Next.js) ready on http://${hostname}:${port} [${modeLabel}]`);
    if (serverEnv.allowLocalTargets) {
      console.log('> Local target inspection: ENABLED (localhost / 127.0.0.1 / ::1)');
    }
  });

  process.on('SIGINT', () => void shutdown(server, 'SIGINT'));
  process.on('SIGTERM', () => void shutdown(server, 'SIGTERM'));
}

start().catch((err) => {
  console.error('Failed to start Next.js server:', err);
  process.exit(1);
});

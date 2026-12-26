import { createServer } from 'node:http';
import { parse } from 'node:url';
import next from 'next';

const dev = process.env.NODE_ENV !== 'production';
const hostname = process.env.HOST || '0.0.0.0';
const port = Number(process.env.PORT) || 3000;

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

async function start() {
  await app.prepare();

  const server = createServer((req, res) => {
    const parsedUrl = parse(req.url || '/', true);
    void handle(req, res, parsedUrl);
  });

  server.listen(port, hostname, () => {
    console.log(`> SpecDiff (Next.js) ready on http://localhost:${port}`);
  });
}

start().catch((err) => {
  console.error('Failed to start Next.js server:', err);
  process.exit(1);
});

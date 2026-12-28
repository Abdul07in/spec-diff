# SpecDiff

Local-first visual regression testing, DOM diffing, and Browser X-Ray studio built with **Next.js 16**, **React 19**, **Tailwind CSS v4**, **Drizzle ORM + SQLite**, and a zero-dependency **CDP headless Chromium engine**.

---

## Requirements

- **Node.js 22.x** (uses Node 22 built-in `node:sqlite` — no C++ native addons or `node-gyp` build required on Windows, macOS, or Linux)
- **Package manager**: `bun` (recommended, keeps `bun.lock` consistent) or `npm`
- **Browser**: Google Chrome, Chromium, Brave, or Microsoft Edge installed locally (auto-detected, or set `CHROME_PATH`)
- **Supported OS**: Linux, macOS, and Windows (x64 & arm64)

---

## Quick Start

```bash
# Install dependencies (keeps bun.lock consistent)
bun install

# Copy environment template (optional; defaults work out of the box)
cp .env.example .env.local

# Run locally with loopback target inspection enabled (Linux, macOS, Windows)
npm run local
```

Open `http://127.0.0.1:3000`.

### Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Starts Next.js custom server (`server.ts`) bound to `127.0.0.1:3000` |
| `npm run local` | Cross-platform launcher enabling `ALLOW_LOCAL_TARGETS=true` for testing local apps |
| `npm run build` | Builds production Next.js bundle |
| `npm run start` | Runs production server bound to `127.0.0.1:3000` |
| `npm run typecheck` | Runs TypeScript check (`tsc --noEmit`) |
| `npm run lint` | Runs repository static hygiene & security checks (`scripts/lint.mjs`) |
| `npm test` | Runs Vitest unit & API tests |
| `npm run test:e2e` | Runs Playwright end-to-end tests against `http://127.0.0.1:3000` |

---

## Security & Network Configuration

### Local Loopback Default
- SpecDiff binds to **`127.0.0.1`** by default so it is unreachable from your local network or the public internet.
- State-changing API requests (`POST`, `PUT`, `PATCH`, `DELETE`) enforce **same-origin / `APP_URL` verification**.

### Explicit LAN Opt-In
Only enable LAN access on trusted private networks:

```env
ALLOW_LAN_ACCESS=true
SPECDIFF_LAN_AUTH_TOKEN="<at-least-16-random-characters>"
```

- The server **fails closed at startup** if `ALLOW_LAN_ACCESS=true` and `SPECDIFF_LAN_AUTH_TOKEN` is missing or shorter than 16 characters.
- When enabled, every API call requires authentication via:
  - `Authorization: Bearer <token>`,
  - `X-SpecDiff-Token: <token>`, or
  - Session cookie issued by `POST /api/auth/lan` (`DELETE /api/auth/lan` signs out).

### Local Target Inspection & URL Safety
- `ALLOW_LOCAL_TARGETS=true` allows inspecting loopback URLs (`localhost`, `127.0.0.1`, `::1`) for local development servers running on other ports.
- Private LAN ranges, link-local metadata endpoints, non-HTTP(S) schemes, and embedded credentials on external URLs remain blocked.
- Redirects and CDP document navigations are validated before allowing navigation.

### Browser Isolation & Platform Limits
- **Chromium sandboxing stays ON by default** on macOS, Windows, and non-root Linux.
- The `--no-sandbox` flag is only added when `CHROME_NO_SANDBOX=true` or when running inside a Linux `uid === 0` container where Chromium cannot start its sandbox.
- **TLS verification stays strict by default.** Set `ALLOW_INSECURE_TLS=true` only when testing local self-signed dev certificates.
- Remote debugging is always bound to `--remote-debugging-address=127.0.0.1`.
- Graceful shutdown (`SIGINT` / `SIGTERM`) drains the job queue, closes live browser sessions, terminates spawned Chromium processes, and closes SQLite cleanly.

---

## Local SQLite Persistence, Secrets & Backups

SpecDiff stores durable records locally in **SQLite** using **Node 22 `node:sqlite`** and **Drizzle ORM** (`drizzle-orm/sqlite-proxy`) — zero external cloud services or native module rebuilds.

- **Database path**: `.specdiff/specdiff.sqlite` (override with `SPECDIFF_DB_PATH`, supports `:memory:` for tests)
- **Backups directory**: `.specdiff/backups/` (override with `SPECDIFF_BACKUP_DIR`)
- **Node 22 notice**: Node 22 logs an `ExperimentalWarning` for `node:sqlite`; this is expected and safe for local SQLite workloads.
- **Encrypted secrets**: Persisted Figma OAuth sessions are encrypted with **AES-256-GCM** using `SPECDIFF_ENCRYPTION_KEY` (or a generated `0600` `.specdiff/.master.key` file next to the database). Plaintext tokens are never written to SQLite.

### Automatic Migration from `localStorage`
On first load after upgrading, existing browser `localStorage` comparison history (`specdiff_regression_history_v2`) is automatically imported into SQLite via `POST /api/storage/import`.

### Backup, Restore & Rollback
Use **Settings → Local Database & Backups** or the HTTP API:

- **Create snapshot**: `POST /api/storage/backup` (uses `VACUUM INTO` for a consistent point-in-time SQLite file)
- **List snapshots**: `GET /api/storage/backup`
- **Restore / rollback**: `POST /api/storage/restore` with `{ "filename": "<backup-file>" }` (automatically captures a safety backup before overwriting the active database)
- **Export JSON bundle**: `GET /api/storage/export`
- **Import JSON bundle**: `POST /api/storage/import`

---

## Bounded Local Browser Job Queue

All browser captures, DOM inspections, and automated flows run through a single-machine bounded queue:

| Env Var | Default | Description |
| --- | --- | --- |
| `MAX_CONCURRENT_JOBS` | `2` | Maximum simultaneous headless Chromium jobs |
| `MAX_QUEUED_JOBS` | `16` | Maximum queued jobs before returning `429` |
| `MAX_JOBS_PER_WORKSPACE` | `6` | Active + queued cap per workspace header (`X-Workspace-Id`) |

Inspect queue status via `GET /api/jobs` and cancel running/queued jobs via `POST /api/jobs/:id/cancel`.

---

## Troubleshooting

- **Browser not found**: Install Chrome/Chromium/Edge or set `CHROME_PATH` in `.env.local` to the full executable path.
- **Sandbox failure in Linux Docker/CI**: Run as a non-root user with user namespaces enabled, or explicitly set `CHROME_NO_SANDBOX=true` only inside isolated containers.
- **Local app on another port blocked**: Start SpecDiff with `npm run local` (or set `ALLOW_LOCAL_TARGETS=true`).
- **`ALLOW_LAN_ACCESS=true` refuses to start**: Set `SPECDIFF_LAN_AUTH_TOKEN` to a random string of at least 16 characters.
- **Large image diff rejected**: `comparePixelBuffers` enforces a maximum of 25,000,000 pixels per image to prevent out-of-memory crashes.
- **External Figma download rejected**: Image downloads stream with a strict 10 MB byte cap, `image/*` content-type validation, and redirect allow-list checks.

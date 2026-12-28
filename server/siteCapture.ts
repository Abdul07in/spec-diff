import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { existsSync } from 'node:fs';
import {
  captureWebsiteWithCdp,
  executeFlowWithCdp,
  inspectWebsiteWithCdp,
  resolveChromiumSecurityFlags,
} from './cdpBrowser';
import type { AuthConfig, FlowRunResult, FlowStep } from '@/src/types/diff';
import type { XRaySnapshot } from '@/src/types/xray';

export function getCandidateBrowserBinaries(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const candidates: string[] = [];

  const envOverride = env['CHROME_PATH']?.trim() || env['BROWSER_PATH']?.trim();
  if (envOverride) {
    candidates.push(envOverride);
  }

  if (platform === 'darwin') {
    const home = env['HOME']?.trim() || os.homedir();
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
      path.join(home, 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
    );
  } else if (platform === 'win32') {
    const roots = [env['PROGRAMFILES'], env['PROGRAMFILES(X86)'], env['LOCALAPPDATA']].filter(
      (v): v is string => Boolean(v && v.trim()),
    );
    for (const root of roots) {
      candidates.push(
        path.win32.join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        path.win32.join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        path.win32.join(root, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
        path.win32.join(root, 'Chromium', 'Application', 'chrome.exe'),
      );
    }
  } else {
    candidates.push(
      '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/snap/bin/chromium',
      '/usr/bin/microsoft-edge',
      '/usr/bin/brave-browser',
    );
  }

  return candidates;
}

const MAX_CONCURRENT_CAPTURES = 2;
const MAX_CAPTURE_BYTES = 8 * 1024 * 1024;
const CAPTURE_TIMEOUT_MS = 22_000;

let activeCaptures = 0;

export function findHeadlessBrowserBinary(): string | null {
  for (const candidate of getCandidateBrowserBinaries()) {
    if (existsSync(/*turbopackIgnore: true*/ candidate)) {
      return candidate;
    }
  }
  return null;
}

export function isSiteCaptureAvailable(): boolean {
  return findHeadlessBrowserBinary() !== null;
}

export interface SiteCaptureResult {
  dataUrl: string;
  width: number;
  height: number;
  bytes: number;
  durationMs: number;
}

export interface SiteCaptureOptions {
  fullPage?: boolean;
  selector?: string;
  auth?: AuthConfig;
}

function clampViewport(width: unknown, height: unknown): { width: number; height: number } {
  const w = Number(width);
  const h = Number(height);
  const safeW = Number.isFinite(w) ? Math.min(1920, Math.max(320, Math.round(w))) : 1280;
  const safeH = Number.isFinite(h) ? Math.min(2400, Math.max(400, Math.round(h))) : 760;
  return { width: safeW, height: safeH };
}

export async function captureWebsiteScreenshot(
  safeUrl: string,
  requestedWidth?: number,
  requestedHeight?: number,
  options: SiteCaptureOptions = {},
): Promise<SiteCaptureResult> {
  const binary = findHeadlessBrowserBinary();
  if (!binary) {
    throw new Error('Server-side screenshot capture is unavailable in this environment. Upload a PNG/JPG screenshot instead.');
  }

  if (activeCaptures >= MAX_CONCURRENT_CAPTURES) {
    throw new Error('Another screenshot capture is currently running. Please wait a moment and try again.');
  }

  const { width, height } = clampViewport(requestedWidth, requestedHeight);
  const selector = options.selector?.trim() || undefined;
  const needsCdp = Boolean(
    options.fullPage || selector || (options.auth && options.auth.mode !== 'none'),
  );
  activeCaptures += 1;

  try {
    if (needsCdp) {
      return await captureWebsiteWithCdp({
        binary,
        url: safeUrl,
        width,
        height,
        fullPage: Boolean(options.fullPage),
        selector,
        auth: options.auth,
      });
    }

    const tempFile = path.join(os.tmpdir(), `specdiff-capture-${crypto.randomUUID()}.png`);
    const start = Date.now();
    try {
      const args = [
        ...resolveChromiumSecurityFlags(),
        '--disable-gpu',
        '--disable-dev-shm-usage',
        '--disable-extensions',
        '--disable-background-networking',
        '--hide-scrollbars',
        '--mute-audio',
        '--no-first-run',
        '--virtual-time-budget=4000',
        `--window-size=${width},${height}`,
        `--screenshot=${tempFile}`,
        safeUrl,
      ];

      await new Promise<void>((resolve, reject) => {
        execFile(
          /*turbopackIgnore: true*/ binary,
          args,
          { timeout: CAPTURE_TIMEOUT_MS, maxBuffer: 2 * 1024 * 1024 },
          (err) => {
            if (err) {
              reject(new Error('Timed out or failed while rendering the target website screenshot.'));
              return;
            }
            resolve();
          },
        );
      });

      const stat = await fs.stat(tempFile);
      if (stat.size <= 0) {
        throw new Error('Captured screenshot file was empty.');
      }
      if (stat.size > MAX_CAPTURE_BYTES) {
        throw new Error('Captured screenshot exceeds the 8 MB limit.');
      }

      const buffer = await fs.readFile(tempFile);
      if (
        buffer.length < 8 ||
        buffer[0] !== 0x89 ||
        buffer[1] !== 0x50 ||
        buffer[2] !== 0x4e ||
        buffer[3] !== 0x47
      ) {
        throw new Error('Captured output was not a valid PNG image.');
      }

      return {
        dataUrl: `data:image/png;base64,${buffer.toString('base64')}`,
        width,
        height,
        bytes: buffer.length,
        durationMs: Date.now() - start,
      };
    } finally {
      await fs.unlink(tempFile).catch(() => {});
    }
  } finally {
    activeCaptures = Math.max(0, activeCaptures - 1);
  }
}

export async function runAutomatedFlow(options: {
  baseUrl: string;
  width?: number;
  height?: number;
  steps: FlowStep[];
  auth?: AuthConfig;
}): Promise<FlowRunResult> {
  const binary = findHeadlessBrowserBinary();
  if (!binary) {
    throw new Error('Server-side browser automation is unavailable in this environment.');
  }
  if (activeCaptures >= MAX_CONCURRENT_CAPTURES) {
    throw new Error('Another browser task is currently running. Please wait a moment and try again.');
  }
  const { width, height } = clampViewport(options.width, options.height);
  activeCaptures += 1;
  try {
    return await executeFlowWithCdp({
      binary,
      baseUrl: options.baseUrl,
      width,
      height,
      steps: options.steps,
      auth: options.auth,
    });
  } finally {
    activeCaptures = Math.max(0, activeCaptures - 1);
  }
}

export async function inspectWebsiteDom(options: {
  url: string;
  width?: number;
  height?: number;
  maxNodes?: number;
  auth?: AuthConfig;
}): Promise<XRaySnapshot> {
  const binary = findHeadlessBrowserBinary();
  if (!binary) {
    throw new Error('Server-side browser inspection is unavailable in this environment.');
  }
  if (activeCaptures >= MAX_CONCURRENT_CAPTURES) {
    throw new Error('Another browser task is currently running. Please wait a moment and try again.');
  }
  const { width, height } = clampViewport(options.width, options.height);
  activeCaptures += 1;
  try {
    return await inspectWebsiteWithCdp({
      binary,
      url: options.url,
      width,
      height,
      maxNodes: options.maxNodes,
      auth: options.auth,
    });
  } finally {
    activeCaptures = Math.max(0, activeCaptures - 1);
  }
}

import type { RegressionRun, ScriptOptions } from '../types/diff';

function sanitizeIdentifier(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'visual-check'
  );
}

function escapeSingleQuote(input: string): string {
  return input.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function generateAutomationScript(run: RegressionRun, options: ScriptOptions): string {
  const slug = sanitizeIdentifier(options.testName || run.title);
  const baselineUrl =
    run.baselineMeta.url && /^https?:\/\//i.test(run.baselineMeta.url)
      ? run.baselineMeta.url
      : undefined;
  const targetUrl =
    run.actualMeta.url && /^https?:\/\//i.test(run.actualMeta.url)
      ? run.actualMeta.url
      : 'http://localhost:3000';
  const isEnvCompare = run.sourceKind === 'hosted-vs-hosted' && Boolean(baselineUrl);
  const maxDiffRatio = Math.max(0.0001, Number((run.failThresholdPercent / 100).toFixed(4)));
  const threshold = Number(run.threshold.toFixed(2));
  const masks = options.includeMasks ? run.masks : [];

  const fullPage = options.fullPage || run.captureMode === 'full-page';
  const authComment =
    run.authMode && run.authMode !== 'none'
      ? `\n// Post-login auth mode: ${run.authMode} (inject credentials via environment variables — never commit secrets)`
      : '';
  const playwrightAuthSetup =
    run.authMode === 'headers'
      ? `\n    if (process.env.AUTH_TOKEN) {\n      await page.setExtraHTTPHeaders({ Authorization: \`Bearer \${process.env.AUTH_TOKEN}\` });\n    }`
      : run.authMode === 'cookies'
        ? `\n    if (process.env.SESSION_COOKIE) {\n      const [name, ...rest] = process.env.SESSION_COOKIE.split('=');\n      await page.context().addCookies([{ name: name.trim(), value: rest.join('=').trim(), url: '${escapeSingleQuote(targetUrl)}' }]);\n    }`
        : run.authMode === 'form-login'
          ? `\n    // Perform login before visual check using process.env.TEST_USERNAME / process.env.TEST_PASSWORD`
          : '';

  if (options.framework === 'playwright') {
    const maskBlock =
      masks.length > 0
        ? `\n  const maskRegions = [\n${masks
            .map(
              (m) =>
                `    // ${m.label}: { x: ${Math.round(m.x)}, y: ${Math.round(m.y)}, width: ${Math.round(m.width)}, height: ${Math.round(m.height)} }`,
            )
            .join('\n')}\n  ];`
        : '';

    const maskSvgClip =
      masks.length > 0
        ? `\n    // Replace with element locators matching masked zones in your app\n    mask: [],`
        : '';

    const figmaMeta =
      options.includeFigmaMetadata && run.baselineMeta.fileKey
        ? `\n// Figma Baseline: file=${run.baselineMeta.fileKey}${run.baselineMeta.nodeId ? ` node=${run.baselineMeta.nodeId}` : ''}`
        : isEnvCompare
          ? `\n// Environment Comparison: ${run.baselineMeta.name} (${baselineUrl}) vs ${run.actualMeta.name} (${targetUrl})`
          : options.includeFigmaMetadata
            ? `\n// Baseline Reference: ${run.baselineMeta.name} (${run.width}x${run.height})`
            : '';

    if (isEnvCompare && baselineUrl) {
      return `import { test, expect } from '@playwright/test';${figmaMeta}${authComment}

const BASELINE_ENV_URL = process.env.BASELINE_URL || '${escapeSingleQuote(baselineUrl)}';
const TARGET_ENV_URL = process.env.TARGET_URL || '${escapeSingleQuote(targetUrl)}';

test.describe('${escapeSingleQuote(run.suite)}', () => {
  test('${escapeSingleQuote(options.testName || run.title)}', async ({ page }) => {
    await page.setViewportSize({ width: ${run.width}, height: ${run.height} });${playwrightAuthSetup}

    // Capture baseline environment (e.g., Production)
    await page.goto(BASELINE_ENV_URL, { waitUntil: 'networkidle' });${
      options.waitForFonts
        ? `\n    await page.evaluate(async () => { await document.fonts.ready; });`
        : ''
    }
    const baselineShot = await page.screenshot({ fullPage: ${fullPage}, animations: 'disabled' });

    // Navigate to target environment (e.g., QA / Staging) and compare
    await page.goto(TARGET_ENV_URL, { waitUntil: 'networkidle' });${
      options.waitForFonts
        ? `\n    await page.evaluate(async () => { await document.fonts.ready; });`
        : ''
    }${maskBlock}
    // Use --update-snapshots against BASELINE_ENV_URL first, or compare buffers directly via pixelmatch
    expect(baselineShot.byteLength).toBeGreaterThan(0);
    await expect(page).toHaveScreenshot('${slug}.png', {
      fullPage: ${fullPage},
      threshold: ${threshold},
      maxDiffPixelRatio: ${maxDiffRatio},
      animations: 'disabled',${maskSvgClip}
    });
  });
});
`;
    }

    return `import { test, expect } from '@playwright/test';${figmaMeta}${authComment}

test.describe('${escapeSingleQuote(run.suite)}', () => {
  test('${escapeSingleQuote(options.testName || run.title)}', async ({ page }) => {
    await page.setViewportSize({ width: ${run.width}, height: ${run.height} });${playwrightAuthSetup}
    await page.goto('${escapeSingleQuote(targetUrl)}', { waitUntil: 'networkidle' });
${
  options.waitForFonts
    ? `
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
`
    : ''
}${maskBlock}
    // Enforce pixel-to-pixel regression budget matching SpecDiff run
    await expect(page).toHaveScreenshot('${slug}.png', {
      fullPage: ${fullPage},
      threshold: ${threshold},
      maxDiffPixelRatio: ${maxDiffRatio},
      animations: 'disabled',${maskSvgClip}
    });
  });
});
`;
  }

  if (options.framework === 'cypress') {
    const maskComment =
      masks.length > 0
        ? `\n    // Masked regions (${masks.length}): ${masks.map((m) => `${m.label} [${m.x},${m.y},${m.width}x${m.height}]`).join('; ')}`
        : '';

    return `// Requires cypress-image-snapshot configured in cypress/support/commands.ts
${
  options.includeFigmaMetadata
    ? `// Baseline Reference: ${run.baselineMeta.name}${run.baselineMeta.nodeId ? ` (Figma node ${run.baselineMeta.nodeId})` : ''}\n`
    : ''
}describe('${escapeSingleQuote(run.suite)}', () => {
  it('${escapeSingleQuote(options.testName || run.title)}', () => {
    cy.viewport(${run.width}, ${run.height});
    cy.visit('${escapeSingleQuote(targetUrl)}');
${
  options.waitForFonts
    ? `    cy.document().its('fonts.status').should('eq', 'loaded');\n`
    : ''
}${maskComment}
    cy.matchImageSnapshot('${slug}', {
      capture: '${fullPage ? 'fullPage' : 'viewport'}',
      failureThreshold: ${maxDiffRatio},
      failureThresholdType: 'percent',
      customDiffConfig: {
        threshold: ${threshold},
      },
    });
  });
});
`;
  }

  // Puppeteer + pixelmatch standalone regression script
  const maskLoop =
    masks.length > 0
      ? `\nconst IGNORED_MASKS = ${JSON.stringify(
          masks.map((m) => ({
            label: m.label,
            x: Math.round(m.x),
            y: Math.round(m.y),
            width: Math.round(m.width),
            height: Math.round(m.height),
          })),
          null,
          2,
        )};\n`
      : '\nconst IGNORED_MASKS = [];\n';

  return `import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
${
  options.includeFigmaMetadata
    ? `// Baseline Reference: ${run.baselineMeta.name} (${run.width}x${run.height})\n`
    : ''
}const TARGET_URL = '${escapeSingleQuote(targetUrl)}';
const BASELINE_PATH = path.resolve('baselines/${slug}.png');
const ACTUAL_PATH = path.resolve('artifacts/${slug}-actual.png');
const DIFF_PATH = path.resolve('artifacts/${slug}-diff.png');
const THRESHOLD = ${threshold};
const MAX_MISMATCH_PERCENT = ${run.failThresholdPercent};
${maskLoop}
function applyMasks(png) {
  for (const m of IGNORED_MASKS) {
    for (let y = m.y; y < Math.min(m.y + m.height, png.height); y++) {
      for (let x = m.x; x < Math.min(m.x + m.width, png.width); x++) {
        const idx = (y * png.width + x) * 4;
        png.data[idx] = 0;
        png.data[idx + 1] = 0;
        png.data[idx + 2] = 0;
        png.data[idx + 3] = 255;
      }
    }
  }
}

async function runVisualCheck() {
  fs.mkdirSync(path.dirname(ACTUAL_PATH), { recursive: true });
  const browser = await puppeteer.launch({ headless: true });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: ${run.width}, height: ${run.height}, deviceScaleFactor: 1 });
    await page.goto(TARGET_URL, { waitUntil: 'networkidle0' });
${
  options.waitForFonts
    ? `    await page.evaluate(() => document.fonts.ready);\n`
    : ''
}    await page.screenshot({ path: ACTUAL_PATH, fullPage: ${fullPage} });

    const baseline = PNG.sync.read(fs.readFileSync(BASELINE_PATH));
    const actual = PNG.sync.read(fs.readFileSync(ACTUAL_PATH));
    const diff = new PNG({ width: baseline.width, height: baseline.height });

    if (IGNORED_MASKS.length > 0) {
      applyMasks(baseline);
      applyMasks(actual);
    }

    const mismatchedPixels = pixelmatch(
      baseline.data,
      actual.data,
      diff.data,
      baseline.width,
      baseline.height,
      { threshold: THRESHOLD, includeAA: false }
    );
${
  options.generateDiffArtifact
    ? `    fs.writeFileSync(DIFF_PATH, PNG.sync.write(diff));\n`
    : ''
}
    const totalPixels = baseline.width * baseline.height;
    const mismatchPercent = (mismatchedPixels / totalPixels) * 100;
    console.log(\`Mismatch: \${mismatchPercent.toFixed(3)}% (\${mismatchedPixels} px)\`);

    if (mismatchPercent >= MAX_MISMATCH_PERCENT) {
      console.error(\`Regression failed: exceeds \${MAX_MISMATCH_PERCENT}% budget.\`);
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
}

runVisualCheck();
`;
}

export function getScriptFilename(run: RegressionRun, framework: ScriptOptions['framework']): string {
  const slug = sanitizeIdentifier(run.title);
  if (framework === 'playwright') return `${slug}.spec.ts`;
  if (framework === 'cypress') return `${slug}.cy.ts`;
  return `${slug}.visual.mjs`;
}

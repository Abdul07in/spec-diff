import test from 'node:test';
import assert from 'node:assert/strict';
import { comparePixelBuffers, evaluateRegressionStatus } from './pixelDiff';
import { parseComparisonUrl } from './figmaUrl';
import { generateAutomationScript, getScriptFilename } from './scriptGenerator';
import { buildHtmlReport, buildJsonReport, escapeHtml } from './reportGenerator';
import { DEFAULT_DIFF_OPTIONS } from '../types/diff';
import type { RegressionRun } from '../types/diff';

function makeSolidBuffer(w: number, h: number, r: number, g: number, b: number, a = 255) {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    buf[p] = r;
    buf[p + 1] = g;
    buf[p + 2] = b;
    buf[p + 3] = a;
  }
  return buf;
}

function paintRect(
  buf: Uint8ClampedArray,
  bufW: number,
  x0: number,
  y0: number,
  rw: number,
  rh: number,
  r: number,
  g: number,
  b: number,
) {
  for (let y = y0; y < y0 + rh; y++) {
    for (let x = x0; x < x0 + rw; x++) {
      const p = (y * bufW + x) * 4;
      buf[p] = r;
      buf[p + 1] = g;
      buf[p + 2] = b;
      buf[p + 3] = 255;
    }
  }
}

test('comparePixelBuffers returns 100% match for identical buffers', () => {
  const a = makeSolidBuffer(40, 40, 255, 255, 255);
  const b = makeSolidBuffer(40, 40, 255, 255, 255);
  const result = comparePixelBuffers(a, b, 40, 40, DEFAULT_DIFF_OPTIONS);

  assert.equal(result.mismatchedPixels, 0);
  assert.equal(result.mismatchPercent, 0);
  assert.equal(result.matchPercent, 100);
  assert.equal(result.status, 'passed');
  assert.equal(result.regions.length, 0);
});

test('comparePixelBuffers detects rectangular diff region accurately', () => {
  const a = makeSolidBuffer(100, 100, 255, 255, 255);
  const b = makeSolidBuffer(100, 100, 255, 255, 255);
  paintRect(b, 100, 20, 30, 10, 10, 29, 78, 216);

  const result = comparePixelBuffers(a, b, 100, 100, {
    ...DEFAULT_DIFF_OPTIONS,
    ignoreAntialiasing: false,
  });

  assert.equal(result.mismatchedPixels, 100);
  assert.equal(result.mismatchPercent, 1);
  assert.equal(result.status, 'warning');
  assert.equal(result.regions.length, 1);
  assert.equal(result.regions[0].x, 20);
  assert.equal(result.regions[0].y, 30);
  assert.equal(result.regions[0].width, 10);
  assert.equal(result.regions[0].height, 10);
});

test('comparePixelBuffers respects mask regions and excludes them from mismatch', () => {
  const a = makeSolidBuffer(100, 100, 255, 255, 255);
  const b = makeSolidBuffer(100, 100, 255, 255, 255);
  paintRect(b, 100, 10, 10, 20, 20, 220, 38, 38);

  const result = comparePixelBuffers(a, b, 100, 100, {
    ...DEFAULT_DIFF_OPTIONS,
    ignoreAntialiasing: false,
    masks: [{ id: 'm1', label: 'Dynamic banner', x: 8, y: 8, width: 24, height: 24 }],
  });

  assert.equal(result.mismatchedPixels, 0);
  assert.equal(result.ignoredPixels, 24 * 24);
  assert.equal(result.status, 'passed');
});

test('evaluateRegressionStatus obeys warn and fail thresholds', () => {
  assert.equal(evaluateRegressionStatus(0.2, 0.5, 2.0), 'passed');
  assert.equal(evaluateRegressionStatus(0.5, 0.5, 2.0), 'warning');
  assert.equal(evaluateRegressionStatus(1.99, 0.5, 2.0), 'warning');
  assert.equal(evaluateRegressionStatus(2.0, 0.5, 2.0), 'failed');
});

test('comparePixelBuffers throws on mismatched buffer dimensions', () => {
  const a = makeSolidBuffer(10, 10, 0, 0, 0);
  const b = makeSolidBuffer(12, 10, 0, 0, 0);
  assert.throws(() => comparePixelBuffers(a, b, 10, 10, DEFAULT_DIFF_OPTIONS));
});

test('parseComparisonUrl parses Figma design links and Figma Make hosted URLs', () => {
  const design = parseComparisonUrl(
    'https://www.figma.com/design/ABC123xyz/My-File?node-id=104-220&t=123',
  );
  assert.equal(design.valid, true);
  assert.equal(design.kind, 'design');
  assert.equal(design.fileKey, 'ABC123xyz');
  assert.equal(design.nodeId, '104:220');

  const make = parseComparisonUrl('https://my-app-preview.figma.site/pricing');
  assert.equal(make.valid, true);
  assert.equal(make.kind, 'make');

  const badScheme = parseComparisonUrl('javascript:alert(1)');
  assert.equal(badScheme.valid, false);

  const badFigma = parseComparisonUrl('https://www.figma.com/community/file/123');
  assert.equal(badFigma.valid, false);
});

const sampleRun: RegressionRun = {
  id: 'run-1',
  suite: 'Marketing Site',
  title: 'Pricing Page <script>alert(1)</script>',
  description: 'Check CTA & layout',
  sourceKind: 'figma-make',
  baselineMeta: {
    kind: 'figma-design',
    name: 'Figma Desktop Frame',
    fileKey: 'NW4821PxDiff',
    nodeId: '104:220',
    viewport: '1280×760',
    capturedAt: '2026-12-25T10:00:00.000Z',
  },
  actualMeta: {
    kind: 'figma-make',
    name: 'staging.figma.site',
    url: 'https://staging.figma.site/pricing',
    viewport: '1280×760',
    capturedAt: '2026-12-25T10:00:00.000Z',
  },
  baselineSrc: 'data:image/png;base64,AAAA',
  actualSrc: 'data:image/png;base64,BBBB',
  width: 1280,
  height: 760,
  mismatchPercent: 1.42,
  matchPercent: 98.58,
  mismatchedPixels: 13814,
  regionCount: 1,
  criticalCount: 1,
  status: 'warning',
  threshold: 0.1,
  failThresholdPercent: 2.0,
  createdAt: '2026-12-25T10:00:00.000Z',
  regions: [
    {
      id: 'r1',
      index: 1,
      x: 400,
      y: 220,
      width: 160,
      height: 44,
      pixelCount: 1200,
      areaPercent: 0.123,
      avgDelta: 0.42,
      maxDelta: 0.78,
      severity: 'critical',
      category: 'Color Drift',
      label: 'Body Center · Color Drift',
      description: 'CTA color shifted from cobalt to indigo.',
      ignored: false,
    },
  ],
  masks: [],
};

test('generateAutomationScript outputs valid Playwright, Cypress, and Puppeteer scripts', () => {
  const pw = generateAutomationScript(sampleRun, {
    framework: 'playwright',
    includeMasks: true,
    fullPage: false,
    waitForFonts: true,
    generateDiffArtifact: true,
    includeFigmaMetadata: true,
    testName: 'Pricing CTA regression',
  });
  assert.match(pw, /@playwright\/test/);
  assert.match(pw, /toHaveScreenshot\('pricing-cta-regression\.png'/);
  assert.match(pw, /width: 1280, height: 760/);
  assert.equal(getScriptFilename(sampleRun, 'playwright').endsWith('.spec.ts'), true);

  const cy = generateAutomationScript(sampleRun, {
    framework: 'cypress',
    includeMasks: false,
    fullPage: true,
    waitForFonts: true,
    generateDiffArtifact: false,
    includeFigmaMetadata: true,
    testName: 'Pricing page visual',
  });
  assert.match(cy, /cy\.matchImageSnapshot/);
  assert.equal(getScriptFilename(sampleRun, 'cypress').endsWith('.cy.ts'), true);

  const pup = generateAutomationScript(sampleRun, {
    framework: 'puppeteer',
    includeMasks: false,
    fullPage: false,
    waitForFonts: true,
    generateDiffArtifact: true,
    includeFigmaMetadata: true,
    testName: 'Pricing pixelmatch',
  });
  assert.match(pup, /pixelmatch/);
  assert.match(pup, /process\.exitCode = 1/);
  assert.equal(getScriptFilename(sampleRun, 'puppeteer').endsWith('.visual.mjs'), true);
});

test('reportGenerator safely escapes HTML and produces valid JSON report', () => {
  assert.equal(escapeHtml('<b>"x"</b>'), '&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
  const html = buildHtmlReport(sampleRun, 'data:image/png;base64,CCCC', 'console.log("<hi>")');
  assert.equal(html.includes('<script>alert(1)</script>'), false);
  assert.equal(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), true);
  assert.equal(html.includes('Body Center · Color Drift'), true);

  const parsedJson = JSON.parse(buildJsonReport(sampleRun));
  assert.equal(parsedJson.tool, 'SpecDiff');
  assert.equal(parsedJson.metrics.mismatchPercent, 1.42);
  assert.equal(parsedJson.regions.length, 1);
});

test('generateAutomationScript emits dual-environment URLs for QA vs Prod runs', () => {
  const envRun: RegressionRun = {
    ...sampleRun,
    sourceKind: 'hosted-vs-hosted',
    baselineMeta: {
      kind: 'hosted-vs-hosted',
      name: 'Production',
      url: 'https://app.example.com/pricing',
      viewport: '1280×760',
      capturedAt: '2026-12-25T10:00:00.000Z',
    },
    actualMeta: {
      kind: 'hosted-vs-hosted',
      name: 'QA',
      url: 'https://qa.example.com/pricing',
      viewport: '1280×760',
      capturedAt: '2026-12-25T10:00:00.000Z',
    },
  };
  const script = generateAutomationScript(envRun, {
    framework: 'playwright',
    includeMasks: false,
    fullPage: false,
    waitForFonts: true,
    generateDiffArtifact: true,
    includeFigmaMetadata: true,
    testName: 'Pricing QA vs Prod',
  });
  assert.match(script, /BASELINE_ENV_URL/);
  assert.match(script, /https:\/\/app\.example\.com\/pricing/);
  assert.match(script, /TARGET_ENV_URL/);
  assert.match(script, /https:\/\/qa\.example\.com\/pricing/);
});

test('flowHelpers clamps full-page dimensions and parses cookies/headers/storage safely', async () => {
  const {
    clampFullPageDimensions,
    parseCookieLines,
    parseHeaderLines,
    parseStorageLines,
    redactAuthSummary,
    sanitizeFlowStepForLog,
    validateFlowSteps,
    stripFlowSecrets,
    createStarterFlowTemplates,
    generateFlowAutomationScript,
  } = await import('./flowHelpers');

  const clamped = clampFullPageDimensions(1280, 24000, 10000);
  assert.equal(clamped.width, 1280);
  assert.equal(clamped.height, 10000);
  assert.equal(clamped.truncated, true);

  const cookies = parseCookieLines('session_id=abc123; theme=light');
  assert.equal(cookies.length, 2);
  assert.equal(cookies[0].name, 'session_id');
  assert.equal(cookies[0].value, 'abc123');

  const headers = parseHeaderLines('Authorization: Bearer tok123\nHost: evil.com\nX-Env: qa');
  assert.equal(headers.length, 2);
  assert.equal(headers[0].name, 'Authorization');
  assert.equal(headers[1].name, 'X-Env');

  const storage = parseStorageLines('auth_token=xyz\nlocale=en-US');
  assert.equal(storage.length, 2);
  assert.equal(storage[0].key, 'auth_token');

  assert.equal(redactAuthSummary({ mode: 'headers', headers }), 'Headers (2)');
  assert.equal(redactAuthSummary({ mode: 'none' }), 'None');

  const masked = sanitizeFlowStepForLog({
    id: 'p1',
    action: 'fill',
    label: 'Password',
    selector: '#password',
    value: 'SuperSecret123!',
    secret: true,
  });
  assert.equal(masked.detail.includes('SuperSecret123!'), false);
  assert.equal(masked.detail.includes('••••••••'), true);

  const badAction = validateFlowSteps([{ action: 'eval', value: 'alert(1)' }]);
  assert.equal(badAction.ok, false);

  const missingSelector = validateFlowSteps([{ action: 'click' }]);
  assert.equal(missingSelector.ok, false);

  const goodFlow = validateFlowSteps([
    { id: '1', action: 'goto', url: 'https://example.com' },
    { id: '2', action: 'fill', selector: '#pw', value: 'secret', secret: true },
    { id: '3', action: 'checkpoint', label: 'After Login', fullPage: true },
  ]);
  assert.equal(goodFlow.ok, true);

  const templates = createStarterFlowTemplates();
  assert.equal(templates.length, 2);
  const loginFlow = {
    ...templates[0],
    targetUrl: 'https://qa.example.com/login',
    steps: templates[0].steps.map((s) => (s.secret ? { ...s, value: 'DO_NOT_LEAK' } : s)),
  };
  const stripped = stripFlowSecrets(loginFlow);
  assert.equal(stripped.steps.some((s) => s.value === 'DO_NOT_LEAK'), false);

  const pwScript = generateFlowAutomationScript(loginFlow, 'playwright');
  assert.equal(pwScript.includes('DO_NOT_LEAK'), false);
  assert.match(pwScript, /process\.env\.TEST_PASSWORD/);
  assert.match(pwScript, /fullPage: true/);

  const cyScript = generateFlowAutomationScript(loginFlow, 'cypress');
  assert.equal(cyScript.includes('DO_NOT_LEAK'), false);
  assert.match(cyScript, /Cypress\.env\('TEST_PASSWORD'\)/);

  const pupScript = generateFlowAutomationScript(loginFlow, 'puppeteer');
  assert.equal(pupScript.includes('DO_NOT_LEAK'), false);
  assert.match(pupScript, /process\.env\.TEST_PASSWORD/);
});

test('generateAutomationScript honors run.captureMode full-page and authMode placeholders', () => {
  const authFullRun: RegressionRun = {
    ...sampleRun,
    captureMode: 'full-page',
    authMode: 'headers',
  };
  const pw = generateAutomationScript(authFullRun, {
    framework: 'playwright',
    includeMasks: false,
    fullPage: false,
    waitForFonts: true,
    generateDiffArtifact: false,
    includeFigmaMetadata: true,
    testName: 'Post-login full page',
  });
  assert.match(pw, /fullPage: true/);
  assert.match(pw, /process\.env\.AUTH_TOKEN/);
});


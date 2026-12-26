import type {
  AuthConfig,
  CookieEntry,
  FlowDefinition,
  FlowStep,
  FlowStepAction,
  HeaderEntry,
  ScriptFramework,
  StorageEntry,
} from '../types/diff';

export const MAX_FLOW_STEPS = 25;
export const MAX_FULL_PAGE_HEIGHT = 10_000;
export const MAX_STEP_TIMEOUT_MS = 15_000;
export const DEFAULT_STEP_TIMEOUT_MS = 8_000;

export const ALLOWED_FLOW_ACTIONS: readonly FlowStepAction[] = [
  'goto',
  'fill',
  'click',
  'press',
  'wait',
  'scroll',
  'assertText',
  'assertVisible',
  'checkpoint',
] as const;

export const ALLOWED_PRESS_KEYS = new Set([
  'Enter',
  'Tab',
  'Escape',
  'Space',
  'ArrowDown',
  'ArrowUp',
  'ArrowLeft',
  'ArrowRight',
  'Backspace',
]);

export function clampFullPageDimensions(
  width: number,
  height: number,
  maxHeight = MAX_FULL_PAGE_HEIGHT,
): { width: number; height: number; truncated: boolean } {
  const safeW = Number.isFinite(width) ? Math.min(1920, Math.max(320, Math.round(width))) : 1280;
  const rawH = Number.isFinite(height) ? Math.max(400, Math.round(height)) : 760;
  const truncated = rawH > maxHeight;
  const safeH = Math.min(maxHeight, rawH);
  return { width: safeW, height: safeH, truncated };
}

export function redactAuthSummary(auth?: AuthConfig): string {
  if (!auth || auth.mode === 'none') return 'None';
  if (auth.mode === 'cookies') {
    const count = auth.cookies?.length ?? 0;
    return `Cookies (${count})`;
  }
  if (auth.mode === 'headers') {
    const count = auth.headers?.length ?? 0;
    return `Headers (${count})`;
  }
  if (auth.mode === 'localStorage') {
    const count = auth.storage?.length ?? 0;
    return `LocalStorage (${count})`;
  }
  if (auth.mode === 'form-login') {
    return 'Form Login';
  }
  return 'None';
}

export function sanitizeFlowStepForLog(step: FlowStep): {
  action: FlowStepAction;
  label: string;
  detail: string;
} {
  const label = step.label?.trim() || defaultStepLabel(step);
  switch (step.action) {
    case 'goto':
      return { action: step.action, label, detail: step.url || '' };
    case 'fill':
      return {
        action: step.action,
        label,
        detail: `${step.selector || ''} = ${step.secret ? '••••••••' : (step.value || '').slice(0, 40)}`,
      };
    case 'click':
    case 'assertVisible':
      return { action: step.action, label, detail: step.selector || '' };
    case 'press':
      return { action: step.action, label, detail: step.value || 'Enter' };
    case 'wait':
      return {
        action: step.action,
        label,
        detail: step.selector ? `selector ${step.selector}` : `${Math.min(5000, Number(step.value) || 500)}ms`,
      };
    case 'scroll':
      return { action: step.action, label, detail: step.value || 'bottom' };
    case 'assertText':
      return {
        action: step.action,
        label,
        detail: `${step.selector ? `${step.selector}: ` : ''}"${(step.value || '').slice(0, 40)}"`,
      };
    case 'checkpoint':
      return {
        action: step.action,
        label,
        detail: step.fullPage ? 'Full scrollable capture' : 'Viewport capture',
      };
    default:
      return { action: step.action, label, detail: '' };
  }
}

export function defaultStepLabel(step: Partial<FlowStep>): string {
  switch (step.action) {
    case 'goto':
      return 'Navigate to page';
    case 'fill':
      return step.secret ? 'Enter secret field' : 'Fill input field';
    case 'click':
      return 'Click element';
    case 'press':
      return `Press ${step.value || 'Enter'}`;
    case 'wait':
      return step.selector ? 'Wait for element' : 'Pause';
    case 'scroll':
      return `Scroll ${step.value || 'bottom'}`;
    case 'assertText':
      return 'Verify text';
    case 'assertVisible':
      return 'Verify visible';
    case 'checkpoint':
      return 'Capture checkpoint';
    default:
      return 'Step';
  }
}

export function parseCookieLines(raw: string): CookieEntry[] {
  const entries: CookieEntry[] = [];
  const trimmed = raw.trim();
  if (!trimmed) return entries;

  // Support either semicolon-separated Cookie header or newline-separated name=value pairs
  const parts = trimmed.includes('\n') ? trimmed.split(/\r?\n/) : trimmed.split(';');
  for (const part of parts) {
    const clean = part.trim();
    if (!clean) continue;
    const eq = clean.indexOf('=');
    if (eq <= 0) continue;
    const name = clean.slice(0, eq).trim();
    const value = clean.slice(eq + 1).trim();
    if (!name || name.length > 128 || value.length > 4096) continue;
    if (/[\r\n;]/.test(name) || /[\r\n]/.test(value)) continue;
    entries.push({ name, value, path: '/' });
    if (entries.length >= 25) break;
  }
  return entries;
}

export function parseHeaderLines(raw: string): HeaderEntry[] {
  const FORBIDDEN = new Set([
    'host',
    'content-length',
    'connection',
    'keep-alive',
    'transfer-encoding',
    'upgrade',
    'proxy-authorization',
    'origin',
    'referer',
  ]);
  const entries: HeaderEntry[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const clean = line.trim();
    if (!clean) continue;
    const colon = clean.indexOf(':');
    if (colon <= 0) continue;
    const name = clean.slice(0, colon).trim();
    const value = clean.slice(colon + 1).trim();
    if (!name || !value || name.length > 128 || value.length > 4096) continue;
    if (FORBIDDEN.has(name.toLowerCase())) continue;
    if (!/^[a-zA-Z0-9-]+$/.test(name)) continue;
    entries.push({ name, value });
    if (entries.length >= 12) break;
  }
  return entries;
}

export function parseStorageLines(raw: string): StorageEntry[] {
  const entries: StorageEntry[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const clean = line.trim();
    if (!clean) continue;
    const eq = clean.indexOf('=');
    if (eq <= 0) continue;
    const key = clean.slice(0, eq).trim();
    const value = clean.slice(eq + 1).trim();
    if (!key || key.length > 128 || value.length > 4096) continue;
    entries.push({ key, value });
    if (entries.length >= 20) break;
  }
  return entries;
}

export function validateFlowSteps(
  rawSteps: unknown,
): { ok: true; steps: FlowStep[] } | { ok: false; error: string } {
  if (!Array.isArray(rawSteps) || rawSteps.length === 0) {
    return { ok: false, error: 'Add at least one step to the automated flow.' };
  }
  if (rawSteps.length > MAX_FLOW_STEPS) {
    return { ok: false, error: `Flows are limited to ${MAX_FLOW_STEPS} steps.` };
  }

  const allowedSet = new Set<string>(ALLOWED_FLOW_ACTIONS);
  const validated: FlowStep[] = [];

  for (let i = 0; i < rawSteps.length; i++) {
    const s = rawSteps[i] as Record<string, unknown> | null;
    if (!s || typeof s !== 'object') {
      return { ok: false, error: `Step ${i + 1} is invalid.` };
    }
    const action = typeof s.action === 'string' ? s.action : '';
    if (!allowedSet.has(action)) {
      return { ok: false, error: `Step ${i + 1} uses an unsupported action "${action}".` };
    }

    const id =
      typeof s.id === 'string' && s.id.trim() ? s.id.trim().slice(0, 64) : `step-${i + 1}`;
    const label = typeof s.label === 'string' ? s.label.trim().slice(0, 80) : undefined;
    const selector = typeof s.selector === 'string' ? s.selector.trim() : undefined;
    const value = typeof s.value === 'string' ? s.value : undefined;
    const url = typeof s.url === 'string' ? s.url.trim() : undefined;
    const secret = Boolean(s.secret);
    const fullPage = Boolean(s.fullPage);
    const rawTimeout = Number(s.timeoutMs);
    const timeoutMs = Number.isFinite(rawTimeout)
      ? Math.min(MAX_STEP_TIMEOUT_MS, Math.max(500, Math.round(rawTimeout)))
      : DEFAULT_STEP_TIMEOUT_MS;

    if (selector && selector.length > 300) {
      return { ok: false, error: `Step ${i + 1} selector is too long (max 300 characters).` };
    }
    if (value && value.length > 1000) {
      return { ok: false, error: `Step ${i + 1} value is too long (max 1000 characters).` };
    }
    if (url && url.length > 2048) {
      return { ok: false, error: `Step ${i + 1} URL is too long.` };
    }

    if ((action === 'fill' || action === 'click' || action === 'assertVisible') && !selector) {
      return { ok: false, error: `Step ${i + 1} (${action}) requires a CSS selector.` };
    }
    if (action === 'assertText' && !value?.trim()) {
      return { ok: false, error: `Step ${i + 1} (assertText) requires expected text.` };
    }
    if (action === 'press') {
      const key = value?.trim() || 'Enter';
      if (!ALLOWED_PRESS_KEYS.has(key)) {
        return { ok: false, error: `Step ${i + 1}: unsupported key "${key}".` };
      }
    }

    validated.push({
      id,
      action: action as FlowStepAction,
      label,
      selector,
      value,
      url,
      secret,
      fullPage,
      timeoutMs,
    });
  }

  return { ok: true, steps: validated };
}

export function hasSecretFlowData(flow: FlowDefinition): boolean {
  return flow.steps.some((s) => s.action === 'fill' && s.secret);
}

/**
 * Return a safe copy of a FlowDefinition with secret input values cleared for persistence.
 */
export function stripFlowSecrets(flow: FlowDefinition): FlowDefinition {
  return {
    ...flow,
    steps: flow.steps.map((s) => (s.secret ? { ...s, value: '' } : s)),
  };
}

export function createStarterFlowTemplates(): FlowDefinition[] {
  return [
    {
      id: 'template-login',
      name: 'Full Login Flow',
      suite: 'Auth Flows',
      description:
        'Open the login page, capture before state, sign in with credentials, verify dashboard renders, and capture post-login state.',
      baselineUrl: '',
      baselineLabel: 'Production',
      targetUrl: '',
      targetLabel: 'QA',
      compareDual: false,
      width: 1280,
      height: 760,
      steps: [
        { id: 'st-1', action: 'goto', label: 'Open login page', url: '' },
        { id: 'st-2', action: 'checkpoint', label: 'Login Screen', fullPage: false },
        {
          id: 'st-3',
          action: 'fill',
          label: 'Enter email',
          selector: 'input[type="email"]',
          value: '',
          secret: false,
        },
        {
          id: 'st-4',
          action: 'fill',
          label: 'Enter password',
          selector: 'input[type="password"]',
          value: '',
          secret: true,
        },
        {
          id: 'st-5',
          action: 'click',
          label: 'Submit login form',
          selector: 'button[type="submit"]',
        },
        { id: 'st-6', action: 'wait', label: 'Wait for redirect', value: '1500' },
        { id: 'st-7', action: 'checkpoint', label: 'Post-Login View', fullPage: true },
      ],
    },
    {
      id: 'template-journey',
      name: 'Full-Page Scroll Journey',
      suite: 'Marketing QA',
      description:
        'Inspect above-the-fold layout, scroll through lazy-loaded sections to the footer, and capture a full scrollable page checkpoint.',
      baselineUrl: '',
      baselineLabel: 'Production',
      targetUrl: '',
      targetLabel: 'QA',
      compareDual: true,
      width: 1280,
      height: 760,
      steps: [
        { id: 'sj-1', action: 'goto', label: 'Open entry URL', url: '' },
        { id: 'sj-2', action: 'checkpoint', label: 'Above the Fold', fullPage: false },
        { id: 'sj-3', action: 'scroll', label: 'Scroll to bottom', value: 'bottom' },
        { id: 'sj-4', action: 'wait', label: 'Allow lazy images to settle', value: '600' },
        { id: 'sj-5', action: 'scroll', label: 'Return to top', value: 'top' },
        { id: 'sj-6', action: 'checkpoint', label: 'Full Scrollable Page', fullPage: true },
      ],
    },
  ];
}

function escapeSingleQuote(input: string): string {
  return input.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function sanitizeSlug(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'flow-checkpoint'
  );
}

export function generateFlowAutomationScript(
  flow: FlowDefinition,
  framework: ScriptFramework,
): string {
  const slug = sanitizeSlug(flow.name);
  const startUrl =
    flow.targetUrl.trim() || flow.baselineUrl.trim() || 'https://your-app.example.com';

  if (framework === 'playwright') {
    const lines: string[] = [
      `import { test, expect } from '@playwright/test';`,
      '',
      `const START_URL = process.env.TARGET_URL || '${escapeSingleQuote(startUrl)}';`,
      '',
      `test.describe('${escapeSingleQuote(flow.suite || 'Automated Flows')}', () => {`,
      `  test('${escapeSingleQuote(flow.name || 'Visual Flow')}', async ({ page }) => {`,
      `    await page.setViewportSize({ width: ${flow.width}, height: ${flow.height} });`,
    ];

    let secretIndex = 0;
    for (const step of flow.steps) {
      const label = step.label || defaultStepLabel(step);
      lines.push(`    // ${label}`);
      switch (step.action) {
        case 'goto': {
          const dest = step.url?.trim() ? `'${escapeSingleQuote(step.url.trim())}'` : 'START_URL';
          lines.push(`    await page.goto(${dest}, { waitUntil: 'networkidle' });`);
          break;
        }
        case 'fill': {
          const sel = escapeSingleQuote(step.selector || '');
          if (step.secret) {
            secretIndex += 1;
            const envKey = secretIndex === 1 ? 'TEST_PASSWORD' : `TEST_SECRET_${secretIndex}`;
            lines.push(`    await page.locator('${sel}').fill(process.env.${envKey} ?? '');`);
          } else {
            lines.push(`    await page.locator('${sel}').fill('${escapeSingleQuote(step.value || '')}');`);
          }
          break;
        }
        case 'click':
          lines.push(`    await page.locator('${escapeSingleQuote(step.selector || '')}').click();`);
          break;
        case 'press':
          lines.push(`    await page.keyboard.press('${escapeSingleQuote(step.value || 'Enter')}');`);
          break;
        case 'wait':
          if (step.selector) {
            lines.push(`    await page.locator('${escapeSingleQuote(step.selector)}').waitFor({ state: 'visible' });`);
          } else {
            lines.push(`    await page.waitForTimeout(${Math.min(5000, Number(step.value) || 500)});`);
          }
          break;
        case 'scroll':
          if (step.value === 'top') {
            lines.push(`    await page.evaluate(() => window.scrollTo(0, 0));`);
          } else if (step.value === 'bottom' || !step.value) {
            lines.push(`    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));`);
          } else {
            lines.push(`    await page.evaluate(() => window.scrollTo(0, ${Math.max(0, Number(step.value) || 0)}));`);
          }
          break;
        case 'assertVisible':
          lines.push(`    await expect(page.locator('${escapeSingleQuote(step.selector || '')}')).toBeVisible();`);
          break;
        case 'assertText':
          if (step.selector) {
            lines.push(`    await expect(page.locator('${escapeSingleQuote(step.selector)}')).toContainText('${escapeSingleQuote(step.value || '')}');`);
          } else {
            lines.push(`    await expect(page.locator('body')).toContainText('${escapeSingleQuote(step.value || '')}');`);
          }
          break;
        case 'checkpoint':
          lines.push(`    await page.evaluate(async () => { await document.fonts.ready; });`);
          lines.push(`    await expect(page).toHaveScreenshot('${slug}-${sanitizeSlug(label)}.png', {`);
          lines.push(`      fullPage: ${Boolean(step.fullPage)},`);
          lines.push(`      animations: 'disabled',`);
          lines.push(`    });`);
          break;
      }
    }

    lines.push(`  });`, `});`, '');
    return lines.join('\n');
  }

  if (framework === 'cypress') {
    const lines: string[] = [
      `// Requires cypress-image-snapshot configured in cypress/support/commands.ts`,
      `describe('${escapeSingleQuote(flow.suite || 'Automated Flows')}', () => {`,
      `  it('${escapeSingleQuote(flow.name || 'Visual Flow')}', () => {`,
      `    cy.viewport(${flow.width}, ${flow.height});`,
    ];

    let secretIndex = 0;
    for (const step of flow.steps) {
      const label = step.label || defaultStepLabel(step);
      lines.push(`    // ${label}`);
      switch (step.action) {
        case 'goto': {
          const dest = step.url?.trim() || startUrl;
          lines.push(`    cy.visit('${escapeSingleQuote(dest)}');`);
          break;
        }
        case 'fill': {
          const sel = escapeSingleQuote(step.selector || '');
          if (step.secret) {
            secretIndex += 1;
            const envKey = secretIndex === 1 ? 'TEST_PASSWORD' : `TEST_SECRET_${secretIndex}`;
            lines.push(`    cy.get('${sel}').clear().type(Cypress.env('${envKey}') || '', { log: false });`);
          } else {
            lines.push(`    cy.get('${sel}').clear().type('${escapeSingleQuote(step.value || '')}');`);
          }
          break;
        }
        case 'click':
          lines.push(`    cy.get('${escapeSingleQuote(step.selector || '')}').click();`);
          break;
        case 'press':
          lines.push(`    cy.focused().type('{${escapeSingleQuote((step.value || 'Enter').toLowerCase())}}');`);
          break;
        case 'wait':
          if (step.selector) {
            lines.push(`    cy.get('${escapeSingleQuote(step.selector)}').should('be.visible');`);
          } else {
            lines.push(`    cy.wait(${Math.min(5000, Number(step.value) || 500)});`);
          }
          break;
        case 'scroll':
          lines.push(`    cy.scrollTo('${step.value === 'top' ? 'top' : 'bottom'}');`);
          break;
        case 'assertVisible':
          lines.push(`    cy.get('${escapeSingleQuote(step.selector || '')}').should('be.visible');`);
          break;
        case 'assertText':
          lines.push(`    cy.get('${escapeSingleQuote(step.selector || 'body')}').should('contain.text', '${escapeSingleQuote(step.value || '')}');`);
          break;
        case 'checkpoint':
          lines.push(`    cy.matchImageSnapshot('${slug}-${sanitizeSlug(label)}', { capture: '${step.fullPage ? 'fullPage' : 'viewport'}' });`);
          break;
      }
    }

    lines.push(`  });`, `});`, '');
    return lines.join('\n');
  }

  // Puppeteer
  const lines: string[] = [
    `import fs from 'node:fs';`,
    `import path from 'node:path';`,
    `import puppeteer from 'puppeteer';`,
    '',
    `const START_URL = process.env.TARGET_URL || '${escapeSingleQuote(startUrl)}';`,
    '',
    `async function runFlow() {`,
    `  fs.mkdirSync('artifacts', { recursive: true });`,
    `  const browser = await puppeteer.launch({ headless: true });`,
    `  try {`,
    `    const page = await browser.newPage();`,
    `    await page.setViewport({ width: ${flow.width}, height: ${flow.height}, deviceScaleFactor: 1 });`,
  ];

  let secretIndex = 0;
  for (const step of flow.steps) {
    const label = step.label || defaultStepLabel(step);
    lines.push(`    // ${label}`);
    switch (step.action) {
      case 'goto': {
        const dest = step.url?.trim() ? `'${escapeSingleQuote(step.url.trim())}'` : 'START_URL';
        lines.push(`    await page.goto(${dest}, { waitUntil: 'networkidle0' });`);
        break;
      }
      case 'fill': {
        const sel = escapeSingleQuote(step.selector || '');
        if (step.secret) {
          secretIndex += 1;
          const envKey = secretIndex === 1 ? 'TEST_PASSWORD' : `TEST_SECRET_${secretIndex}`;
          lines.push(`    await page.type('${sel}', process.env.${envKey} ?? '');`);
        } else {
          lines.push(`    await page.type('${sel}', '${escapeSingleQuote(step.value || '')}');`);
        }
        break;
      }
      case 'click':
        lines.push(`    await page.click('${escapeSingleQuote(step.selector || '')}');`);
        break;
      case 'press':
        lines.push(`    await page.keyboard.press('${escapeSingleQuote(step.value || 'Enter')}');`);
        break;
      case 'wait':
        if (step.selector) {
          lines.push(`    await page.waitForSelector('${escapeSingleQuote(step.selector)}');`);
        } else {
          lines.push(`    await new Promise((r) => setTimeout(r, ${Math.min(5000, Number(step.value) || 500)}));`);
        }
        break;
      case 'scroll':
        lines.push(
          step.value === 'top'
            ? `    await page.evaluate(() => window.scrollTo(0, 0));`
            : `    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));`,
        );
        break;
      case 'assertVisible':
        lines.push(`    await page.waitForSelector('${escapeSingleQuote(step.selector || '')}', { visible: true });`);
        break;
      case 'assertText':
        lines.push(
          `    const found = await page.evaluate((sel, text) => (document.querySelector(sel || 'body')?.textContent || '').includes(text), '${escapeSingleQuote(step.selector || '')}', '${escapeSingleQuote(step.value || '')}');`,
          `    if (!found) throw new Error('Expected text not found');`,
        );
        break;
      case 'checkpoint':
        lines.push(`    await page.evaluate(() => document.fonts.ready);`);
        lines.push(`    await page.screenshot({ path: path.resolve('artifacts/${slug}-${sanitizeSlug(label)}.png'), fullPage: ${Boolean(step.fullPage)} });`);
        break;
    }
  }

  lines.push(`  } finally {`, `    await browser.close();`, `  }`, `}`, '', `runFlow();`, '');
  return lines.join('\n');
}

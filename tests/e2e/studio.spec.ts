import { expect, test } from '@playwright/test';

test.describe('SpecDiff Studio core workflows', () => {
  test('loads landing page, navigates to studio, syncs tab URLs, Back/Forward, and reloads cleanly', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/');
    await expect(page).toHaveTitle(/SpecDiff/i);
    await expect(page.getByRole('heading', { name: /Catch every visual shift/i })).toBeVisible();

    // Navigate to the main comparison studio
    await page.getByRole('link', { name: /Try a comparison/i }).first().click();
    await page.waitForURL(/\/studio/);
    await expect(page).toHaveTitle(/SpecDiff Studio/i);
    await expect(page.getByRole('button', { name: /New Comparison|Compare/i }).first()).toBeVisible({
      timeout: 15_000,
    });

    // Open Browser X-Ray and verify URL stays synchronized
    await page.getByRole('button', { name: /Browser X-Ray|X-Ray/i }).first().click();
    await page.waitForURL(/\/studio\?tab=xray/);
    await expect(page.getByRole('button', { name: /Compare/i }).first()).toBeVisible({
      timeout: 10_000,
    });

    // Open Settings and verify Local Database & Backups card renders + URL syncs
    await page.getByRole('button', { name: /Settings/i }).first().click();
    await page.waitForURL(/\/studio\?tab=settings/);
    await expect(page.getByText(/Local Database & Backups/i)).toBeVisible({
      timeout: 10_000,
    });

    // Refresh preserves active tab from URL
    await page.reload();
    await expect(page.getByText(/Local Database & Backups/i)).toBeVisible({
      timeout: 15_000,
    });

    // Browser Back returns to X-Ray
    await page.goBack();
    await page.waitForURL(/\/studio\?tab=xray/);
    await expect(page.locator('nav [aria-current="page"]')).toContainText(/X-Ray/i);

    // Client-side brand link returns to overview
    await page.getByRole('link', { name: /SpecDiff/i }).first().click();
    await page.waitForURL(/\/$/);
    await expect(page.getByRole('heading', { name: /Catch every visual shift/i })).toBeVisible();

    // Filter out benign HMR/WebSocket notices in dev mode
    const realErrors = consoleErrors.filter((e) => !/websocket|hmr|hydration|ERR_NAME_NOT_RESOLVED/i.test(e));
    expect(realErrors).toEqual([]);
  });

  test('redirects direct section routes to studio tabs and returns 404 for unknown routes', async ({ request }) => {
    for (const [route, expected] of [
      ['/compare', '/studio?tab=compare'],
      ['/xray', '/studio?tab=xray'],
      ['/flows', '/studio?tab=flows'],
      ['/history', '/studio?tab=history'],
      ['/settings', '/studio?tab=settings'],
    ]) {
      const res = await request.get(route, { maxRedirects: 0 });
      expect([307, 308]).toContain(res.status());
      expect(res.headers()['location']).toBe(expected);
    }

    const missing = await request.get('/does-not-exist-route');
    expect(missing.status()).toBe(404);
  });

  test('exposes config flags, job queue state, and SQLite persistence endpoints', async ({ request }) => {
    const cfg = await request.get('/api/config');
    expect(cfg.ok()).toBe(true);
    const cfgJson = await cfg.json();
    expect(cfgJson.dbConfigured).toBe(true);
    expect(cfgJson.dbMode).toBe('sqlite');

    const jobs = await request.get('/api/jobs');
    expect(jobs.ok()).toBe(true);
    const jobsJson = await jobs.json();
    expect(jobsJson.ok).toBe(true);
    expect(typeof jobsJson.maxConcurrent).toBe('number');
  });
});

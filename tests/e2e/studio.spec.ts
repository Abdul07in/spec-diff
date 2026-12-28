import { expect, test } from '@playwright/test';

test.describe('SpecDiff Studio core workflows', () => {
  test('loads landing page, navigates to studio, switches to X-Ray and Settings backups', async ({ page }) => {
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
    await expect(page.getByRole('button', { name: /New Comparison|Compare/i }).first()).toBeVisible({
      timeout: 15_000,
    });

    // Open Browser X-Ray and verify Compare mode toggle is visible
    await page.getByRole('button', { name: /Browser X-Ray|X-Ray/i }).first().click();
    await expect(page.getByRole('button', { name: /Compare/i }).first()).toBeVisible({
      timeout: 10_000,
    });

    // Open Settings and verify Local Database & Backups card renders
    await page.getByRole('button', { name: /Settings/i }).first().click();
    await expect(page.getByText(/Local Database & Backups/i)).toBeVisible({
      timeout: 10_000,
    });

    // Filter out benign HMR/WebSocket notices in dev mode
    const realErrors = consoleErrors.filter((e) => !/websocket|hmr|hydration|ERR_NAME_NOT_RESOLVED/i.test(e));
    expect(realErrors).toEqual([]);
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

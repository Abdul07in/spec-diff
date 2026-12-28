import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError, apiGet } from '../../src/lib/apiClient';
import {
  activeTabSchema,
  buildStudioUrl,
  comparisonFormSchema,
  diffOptionsSchema,
  parseStudioTab,
  parseValidRuns,
  regressionRunSchema,
  storageBundleSchema,
  xrayPreferencesSchema,
} from '../../src/schemas';
import {
  useSettingsStore,
  useStudioStore,
  useXRayStore,
} from '../../src/stores';

beforeEach(() => {
  useStudioStore.getState().resetForTests();
  useXRayStore.getState().resetForTests();
  useSettingsStore.getState().resetForTests();
  vi.restoreAllMocks();
});

describe('Shared Zod schemas', () => {
  it('applies safe defaults and rejects out-of-range values for diff options', () => {
    const defaults = diffOptionsSchema.parse({});
    expect(defaults.threshold).toBe(0.1);
    expect(defaults.ignoreAntialiasing).toBe(true);
    expect(defaults.diffColor).toEqual([225, 29, 72]);

    expect(diffOptionsSchema.safeParse({ threshold: 2 }).success).toBe(false);
    expect(diffOptionsSchema.safeParse({ diffColor: [300, 0, 0] }).success).toBe(false);
  });

  it('validates comparison forms and X-Ray preferences cleanly', () => {
    expect(comparisonFormSchema.safeParse({ title: '' }).success).toBe(false);
    const form = comparisonFormSchema.parse({ title: '  Hero Header  ' });
    expect(form.title).toBe('Hero Header');
    expect(form.width).toBe(1280);

    const prefs = xrayPreferencesSchema.parse({ viewportId: '1440', panelWidth: 500 });
    expect(prefs.viewportId).toBe('1440');
    expect(xrayPreferencesSchema.safeParse({ panelWidth: 100 }).success).toBe(false);
  });

  it('filters malformed or seeded runs via parseValidRuns without throwing', () => {
    const validRun = {
      id: 'run-user-1',
      suite: 'Checkout',
      title: 'Button alignment',
      description: '',
      sourceKind: 'hosted-vs-hosted',
      baselineMeta: { kind: 'hosted-vs-hosted', name: 'Prod', viewport: '1280×760', capturedAt: '2026-12-28T00:00:00Z' },
      actualMeta: { kind: 'hosted-vs-hosted', name: 'Local', viewport: '1280×760', capturedAt: '2026-12-28T00:00:00Z' },
      baselineSrc: '',
      actualSrc: '',
      width: 1280,
      height: 760,
      mismatchPercent: 1.2,
      matchPercent: 98.8,
      mismatchedPixels: 1200,
      regionCount: 1,
      criticalCount: 0,
      status: 'warning',
      threshold: 0.1,
      failThresholdPercent: 2,
      createdAt: '2026-12-28T00:00:00Z',
      regions: [],
      masks: [],
    };
    expect(regressionRunSchema.safeParse(validRun).success).toBe(true);

    const parsed = parseValidRuns([
      validRun,
      { ...validRun, id: 'seed-1' },
      { ...validRun, id: 'batch-1' },
      { id: 'corrupt-only-id' },
      null,
    ]);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.id).toBe('run-user-1');

    expect(storageBundleSchema.safeParse({ version: 1, runs: [validRun], settings: {} }).success).toBe(true);
    expect(storageBundleSchema.safeParse({ version: 99 }).success).toBe(false);
  });

  it('validates studio tab params and builds clean canonical URLs', () => {
    expect(activeTabSchema.safeParse('xray').success).toBe(true);
    expect(activeTabSchema.safeParse('unknown').success).toBe(false);
    expect(parseStudioTab('settings')).toBe('settings');
    expect(parseStudioTab('invalid')).toBe('compare');
    expect(parseStudioTab(null)).toBe('compare');

    expect(buildStudioUrl('compare')).toBe('/studio');
    expect(buildStudioUrl('compare', 'run-42')).toBe('/studio?run=run-42');
    expect(buildStudioUrl('report', 'run-42')).toBe('/studio?tab=report&run=run-42');
    expect(buildStudioUrl('xray', 'run-42')).toBe('/studio?tab=xray');
    expect(buildStudioUrl('settings', '  ')).toBe('/studio?tab=settings');
  });
});

describe('Zod-validated apiClient', () => {
  it('throws ApiClientError when server returns invalid payload shape', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ wrongField: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    await expect(apiGet('/api/test', xrayPreferencesSchema.required())).rejects.toBeInstanceOf(
      ApiClientError,
    );
  });
});

describe('Zustand stores', () => {
  it('updates Studio state cleanly with value and functional updaters', () => {
    const store = useStudioStore.getState();
    store.setActiveTab('xray');
    store.setZoom(125);
    store.setZoom((prev) => prev + 25);
    store.toggleSidebarCollapsed();

    const next = useStudioStore.getState();
    expect(next.activeTab).toBe('xray');
    expect(next.zoom).toBe(150);
    expect(next.sidebarCollapsed).toBe(true);
  });

  it('fetches and Zod-validates server config and backups in stores', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ siteCaptureAvailable: true, localTargetsEnabled: true }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            backups: [{ filename: 'specdiff-backup-1.sqlite', sizeBytes: 4096, createdAt: '2026-12-28T00:00:00Z' }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );

    await useStudioStore.getState().fetchServerConfig();
    expect(useStudioStore.getState().siteCaptureAvailable).toBe(true);
    expect(useStudioStore.getState().localTargetsEnabled).toBe(true);

    await useSettingsStore.getState().loadBackups();
    expect(useSettingsStore.getState().backups).toHaveLength(1);
    expect(useSettingsStore.getState().backups[0]?.filename).toBe('specdiff-backup-1.sqlite');
  });

  it('updates X-Ray store state cleanly', () => {
    const xray = useXRayStore.getState();
    xray.setWorkspaceMode('compare');
    xray.setViewportId('1440');
    xray.setPanelWidth((w) => w + 40);
    xray.setSelectedNodeId(42);

    const next = useXRayStore.getState();
    expect(next.workspaceMode).toBe('compare');
    expect(next.viewportId).toBe('1440');
    expect(next.panelWidth).toBe(480);
    expect(next.selectedNodeId).toBe(42);
  });
});

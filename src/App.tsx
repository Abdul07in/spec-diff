'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  Camera,
  Download,
  FileBarChart2,
  FileCode2,
  Frame,
  GitCompareArrows,
  Globe,
  ImageUp,
  Loader2,
  Maximize2,
  Menu,
  Minimize2,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  RefreshCw,
  ScanEye,
  ScanSearch,
  Search,
  Sun,
  Workflow,
} from 'lucide-react';
import { Button } from '@/src/components/ui/button';
import { useTheme } from './components/ThemeProvider';
import { useUnit } from './components/UnitProvider';
import { PWAInstallButton } from './components/PWAInstallButton';
import { Sidebar, type ActiveTab } from './components/Sidebar';
import type { EditRunPayload } from './components/EditRunModal';
import type { RegionAnnotationPatch } from './components/InspectorRail';
import type {
  EnqueueCapturePayload,
  NewComparisonPayload,
} from './components/NewComparisonModal';
import {
  deleteRunFromServer,
  loadRunsFromServer,
  loadSavedRuns,
  saveRuns,
  syncRunsToServer,
  upsertRunToServer,
} from './utils/storage';
import { evictDiffWorkerCache } from './utils/diffRunner';
import { mergeRegionAnnotations } from './utils/issueExport';
import { apiPost } from './lib/apiClient';
import {
  buildStudioUrl,
  parseStudioTab,
  sanitizeRunParam,
  siteCaptureResponseSchema,
} from './schemas';
import { useStudioStore } from './stores';
import {
  DEFAULT_DIFF_OPTIONS,
  HIGHLIGHT_COLORS,
  type AuthConfig,
  type AuthMode,
  type CaptureJob,
  type CaptureJobLeg,
  type CaptureMode,
  type ComparisonMode,
  type ComparisonSourceKind,
  type DiffOptions,
  type DiffRegion,
  type FigmaAuthStatus,
  type HighlightColorId,
  type MaskRect,
  type RegressionRun,
  type ScriptOptions,
} from './types/diff';

const ViewFallback = () => (
  <div className="flex-1 flex items-center justify-center gap-2 p-10 text-sm text-muted-foreground">
    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
    Loading view...
  </div>
);

const CompareWorkspace = dynamic(
  () => import('./components/CompareWorkspace').then((m) => m.CompareWorkspace),
  { ssr: false, loading: ViewFallback },
);

const HistoryView = dynamic(
  () => import('./components/HistoryView').then((m) => m.HistoryView),
  { ssr: false, loading: ViewFallback },
);

const ReportView = dynamic(
  () => import('./components/ReportView').then((m) => m.ReportView),
  { ssr: false, loading: ViewFallback },
);

const ScriptView = dynamic(
  () => import('./components/ScriptView').then((m) => m.ScriptView),
  { ssr: false, loading: ViewFallback },
);

const SettingsView = dynamic(
  () => import('./components/SettingsView').then((m) => m.SettingsView),
  { ssr: false, loading: ViewFallback },
);

const FlowsView = dynamic(
  () => import('./components/FlowsView').then((m) => m.FlowsView),
  { ssr: false, loading: ViewFallback },
);

const XRayView = dynamic(
  () => import('./components/XRayView').then((m) => m.XRayView),
  { ssr: false, loading: ViewFallback },
);

const NewComparisonModal = dynamic(
  () => import('./components/NewComparisonModal').then((m) => m.NewComparisonModal),
  { ssr: false },
);

const EditRunModal = dynamic(
  () => import('./components/EditRunModal').then((m) => m.EditRunModal),
  { ssr: false },
);

const Toaster = dynamic(
  () => import('@/src/components/ui/sonner').then((m) => m.Toaster),
  { ssr: false },
);

const CaptureJobsTray = dynamic(
  () => import('./components/CaptureJobsTray').then((m) => m.CaptureJobsTray),
  { ssr: false },
);

const SearchCommandModal = dynamic(
  () => import('./components/SearchCommandModal').then((m) => m.SearchCommandModal),
  { ssr: false },
);

interface PixelCacheEntry {
  width: number;
  height: number;
  baselinePixels: Uint8ClampedArray;
  actualPixels: Uint8ClampedArray;
  baselineSrc: string;
  actualSrc: string;
}

async function notify(kind: 'success' | 'error' | 'info', message: string) {
  const { toast } = await import('sonner');
  toast[kind](message);
}

interface CaptureResultMeta {
  dataUrl: string;
  width: number;
  height: number;
  bytes?: number;
  durationMs?: number;
}

async function captureUrlPng(
  url: string,
  width = 1280,
  height = 760,
  signal?: AbortSignal,
  captureMode: CaptureMode = 'viewport',
  auth?: AuthConfig,
  selector?: string,
): Promise<CaptureResultMeta> {
  const cleanSelector = selector?.trim() || undefined;
  const data = await apiPost(
    '/api/site/capture',
    siteCaptureResponseSchema,
    {
      url,
      width,
      height,
      fullPage: captureMode === 'full-page',
      auth,
      selector: cleanSelector,
    },
    { signal },
  );
  if (!data.ok || !data.dataUrl) {
    throw new Error(data.error || `Failed to capture ${url}`);
  }
  return {
    dataUrl: data.dataUrl,
    width: data.width ?? width,
    height: data.height ?? height,
    bytes: data.bytes,
    durationMs: data.durationMs,
  };
}

function isJobActive(job: CaptureJob): boolean {
  return job.status === 'queued' || job.status === 'capturing' || job.status === 'diffing';
}

const LAUNCHER_CARDS: {
  id: ComparisonSourceKind;
  title: string;
  description: string;
  icon: typeof GitCompareArrows;
}[] = [
  {
    id: 'hosted-vs-hosted',
    title: 'Live URL vs Live URL',
    description:
      'Capture two live sites (or a specific CSS element) and highlight pixel regressions.',
    icon: GitCompareArrows,
  },
  {
    id: 'figma-make',
    title: 'Figma vs Live URL',
    description:
      'Compare a Figma design frame against a live hosted or localhost website URL.',
    icon: Globe,
  },
  {
    id: 'screenshot-vs-url',
    title: 'Screenshot vs Live URL',
    description:
      'Upload a baseline screenshot and diff it directly against any live website or element.',
    icon: Camera,
  },
  {
    id: 'upload',
    title: 'Upload Image Pair',
    description:
      'Drop any baseline and actual PNG, JPG, WebP, or SVG pair for instant pixel diffing.',
    icon: ImageUp,
  },
];

function syncStudioUrl(
  tab: ActiveTab,
  runId: string | null | undefined,
  historyMode: 'push' | 'replace' = 'replace',
) {
  if (typeof window === 'undefined' || window.location.pathname !== '/studio') return;
  const nextUrl = buildStudioUrl(tab, runId);
  const currentUrl = `${window.location.pathname}${window.location.search}`;
  if (nextUrl === currentUrl) return;
  if (historyMode === 'push') {
    window.history.pushState(window.history.state, '', nextUrl);
  } else {
    window.history.replaceState(window.history.state, '', nextUrl);
  }
}

export default function App({
  initialTab = 'compare',
  initialRunId,
}: {
  initialTab?: ActiveTab;
  initialRunId?: string;
} = {}) {
  const { resolvedTheme, toggleTheme } = useTheme();
  const { fmtPair } = useUnit();
  const {
    activeTab,
    mobileNavOpen,
    searchOpen,
    focusMode,
    sidebarCollapsed,
    hasInteracted,
    runs,
    activeRunId,
    hydrated,
    computing,
    siteCaptureAvailable,
    localTargetsEnabled,
    captureJobs,
    jobsTrayExpanded,
    mode,
    showDiffInSideBySide,
    showBoxes,
    drawMaskMode,
    zoom,
    overlayOpacity,
    highlightId,
    diffOptions,
    selectedRegionId,
    diffDataUrl,
    aaSkipped,
    ignoredPx,
    passDurationMs,
    generatedScript,
    scriptOptions,
    modalOpen,
    editModalOpen,
    modalInitialMode,
    xrayTarget,
    figmaStatus,
    setActiveTab,
    setMobileNavOpen,
    setSearchOpen,
    setFocusMode,
    setSidebarCollapsed,
    toggleSidebarCollapsed,
    setHasInteracted,
    setRuns,
    setActiveRunId,
    setHydrated,
    setComputing,
    setCaptureJobs,
    setJobsTrayExpanded,
    setMode,
    setShowDiffInSideBySide,
    setShowBoxes,
    setDrawMaskMode,
    setZoom,
    setOverlayOpacity,
    setHighlightId,
    setDiffOptions,
    setSelectedRegionId,
    setDiffDataUrl,
    setAaSkipped,
    setIgnoredPx,
    setPassDurationMs,
    setGeneratedScript,
    setScriptOptions,
    setModalOpen,
    setEditModalOpen,
    setModalInitialMode,
    setXrayTarget,
    refreshFigmaStatus,
    fetchServerConfig,
  } = useStudioStore(
    useShallow((s) => ({
      activeTab: s.activeTab,
      mobileNavOpen: s.mobileNavOpen,
      searchOpen: s.searchOpen,
      focusMode: s.focusMode,
      sidebarCollapsed: s.sidebarCollapsed,
      hasInteracted: s.hasInteracted,
      runs: s.runs,
      activeRunId: s.activeRunId,
      hydrated: s.hydrated,
      computing: s.computing,
      siteCaptureAvailable: s.siteCaptureAvailable,
      localTargetsEnabled: s.localTargetsEnabled,
      captureJobs: s.captureJobs,
      jobsTrayExpanded: s.jobsTrayExpanded,
      mode: s.mode,
      showDiffInSideBySide: s.showDiffInSideBySide,
      showBoxes: s.showBoxes,
      drawMaskMode: s.drawMaskMode,
      zoom: s.zoom,
      overlayOpacity: s.overlayOpacity,
      highlightId: s.highlightId,
      diffOptions: s.diffOptions,
      selectedRegionId: s.selectedRegionId,
      diffDataUrl: s.diffDataUrl,
      aaSkipped: s.aaSkipped,
      ignoredPx: s.ignoredPx,
      passDurationMs: s.passDurationMs,
      generatedScript: s.generatedScript,
      scriptOptions: s.scriptOptions,
      modalOpen: s.modalOpen,
      editModalOpen: s.editModalOpen,
      modalInitialMode: s.modalInitialMode,
      xrayTarget: s.xrayTarget,
      figmaStatus: s.figmaStatus,
      setActiveTab: s.setActiveTab,
      setMobileNavOpen: s.setMobileNavOpen,
      setSearchOpen: s.setSearchOpen,
      setFocusMode: s.setFocusMode,
      setSidebarCollapsed: s.setSidebarCollapsed,
      toggleSidebarCollapsed: s.toggleSidebarCollapsed,
      setHasInteracted: s.setHasInteracted,
      setRuns: s.setRuns,
      setActiveRunId: s.setActiveRunId,
      setHydrated: s.setHydrated,
      setComputing: s.setComputing,
      setCaptureJobs: s.setCaptureJobs,
      setJobsTrayExpanded: s.setJobsTrayExpanded,
      setMode: s.setMode,
      setShowDiffInSideBySide: s.setShowDiffInSideBySide,
      setShowBoxes: s.setShowBoxes,
      setDrawMaskMode: s.setDrawMaskMode,
      setZoom: s.setZoom,
      setOverlayOpacity: s.setOverlayOpacity,
      setHighlightId: s.setHighlightId,
      setDiffOptions: s.setDiffOptions,
      setSelectedRegionId: s.setSelectedRegionId,
      setDiffDataUrl: s.setDiffDataUrl,
      setAaSkipped: s.setAaSkipped,
      setIgnoredPx: s.setIgnoredPx,
      setPassDurationMs: s.setPassDurationMs,
      setGeneratedScript: s.setGeneratedScript,
      setScriptOptions: s.setScriptOptions,
      setModalOpen: s.setModalOpen,
      setEditModalOpen: s.setEditModalOpen,
      setModalInitialMode: s.setModalInitialMode,
      setXrayTarget: s.setXrayTarget,
      refreshFigmaStatus: s.refreshFigmaStatus,
      fetchServerConfig: s.fetchServerConfig,
    })),
  );

  const requestedRunIdRef = useRef<string | undefined>(initialRunId);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.pathname === '/studio') {
      const params = new URLSearchParams(window.location.search);
      setActiveTab(parseStudioTab(params.get('tab')));
      return;
    }
    setActiveTab(initialTab);
  }, [initialTab, setActiveTab]);

  useEffect(() => {
    requestedRunIdRef.current = initialRunId;
    if (!initialRunId) return;
    if (runsRef.current.some((r) => r.id === initialRunId)) {
      setActiveRunId(initialRunId);
    }
  }, [initialRunId, setActiveRunId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      if (window.location.pathname !== '/studio') return;
      const params = new URLSearchParams(window.location.search);
      const nextTab = parseStudioTab(params.get('tab'));
      const nextRunId = sanitizeRunParam(params.get('run'));
      setActiveTab(nextTab);
      if (nextRunId && runsRef.current.some((r) => r.id === nextRunId)) {
        setActiveRunId(nextRunId);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [setActiveTab, setActiveRunId]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('specdiff-sidebar-collapsed');
      if (saved === '1') setSidebarCollapsed(true);
    } catch {
      // Ignore storage errors
    }
  }, [setSidebarCollapsed]);

  useEffect(() => {
    const saved = loadSavedRuns();
    const requestedId = requestedRunIdRef.current;
    if (saved.length > 0) {
      for (const r of saved) lastSyncedRunsRef.current.set(r.id, r);
      setRuns(saved);
      const target = (requestedId && saved.find((r) => r.id === requestedId)) || saved[0];
      setActiveRunId(target.id);
      setScriptOptions((prev) => ({ ...prev, testName: target.title }));
    }
    setHydrated(true);

    // Hydrate durable history from SQLite (Zod-validated) and migrate legacy localStorage runs once.
    void loadRunsFromServer().then((serverRuns) => {
      if (!serverRuns || serverRuns.length === 0) return;
      for (const r of serverRuns) lastSyncedRunsRef.current.set(r.id, r);
      setRuns((prev) => {
        const byId = new Map<string, RegressionRun>();
        for (const run of serverRuns) byId.set(run.id, run);
        for (const run of prev) {
          if (!byId.has(run.id)) byId.set(run.id, run);
        }
        return Array.from(byId.values());
      });
      if (requestedId) {
        const matched = serverRuns.find((r) => r.id === requestedId);
        if (matched) {
          setActiveRunId(matched.id);
          setScriptOptions((prev) => ({ ...prev, testName: matched.title }));
        }
      }
    });

    void refreshFigmaStatus();
    void fetchServerConfig();
  }, [
    fetchServerConfig,
    refreshFigmaStatus,
    setActiveRunId,
    setHydrated,
    setRuns,
    setScriptOptions,
  ]);

  const MAX_PIXEL_CACHE_ENTRIES = 6;
  const pixelCacheRef = useRef<Map<string, PixelCacheEntry>>(new Map());
  const lastSyncedRunsRef = useRef<Map<string, RegressionRun>>(new Map());
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());

  const setPixelCacheEntry = useCallback((runId: string, entry: PixelCacheEntry) => {
    const cache = pixelCacheRef.current;
    if (cache.has(runId)) {
      cache.delete(runId);
    } else if (cache.size >= MAX_PIXEL_CACHE_ENTRIES) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) {
        cache.delete(oldestKey);
        evictDiffWorkerCache(oldestKey);
      }
    }
    cache.set(runId, entry);
  }, []);

  const deletePixelCacheEntry = useCallback((runId: string) => {
    pixelCacheRef.current.delete(runId);
    evictDiffWorkerCache(runId);
  }, []);

  const diffOptionsRef = useRef(diffOptions);
  diffOptionsRef.current = diffOptions;
  const highlightIdRef = useRef(highlightId);
  highlightIdRef.current = highlightId;
  const runsRef = useRef(runs);
  runsRef.current = runs;

  useEffect(() => {
    return () => {
      for (const ctrl of abortControllersRef.current.values()) {
        ctrl.abort();
      }
      abortControllersRef.current.clear();
    };
  }, []);

  const activeJobs = useMemo(
    () => captureJobs.filter(isJobActive),
    [captureJobs],
  );

  const activeJobsByRunId = useMemo(() => {
    const map: Record<string, CaptureJob> = {};
    for (const job of captureJobs) {
      if (isJobActive(job)) {
        map[job.runId] = job;
      }
    }
    return map;
  }, [captureJobs]);

  const activeRun = useMemo(
    () => runs.find((r) => r.id === activeRunId) ?? runs[0] ?? null,
    [runs, activeRunId],
  );

  useEffect(() => {
    if (activeRun) {
      setScriptOptions((prev) => ({ ...prev, testName: activeRun.title }));
    }
  }, [activeRun?.id]);

  // Lazily compute automation script only when a run exists and report/scripts view is needed
  useEffect(() => {
    if (!activeRun || (activeTab !== 'report' && activeTab !== 'scripts')) {
      return;
    }
    let cancelled = false;
    import('./engine/scriptGenerator').then(({ generateAutomationScript }) => {
      if (!cancelled) {
        setGeneratedScript(generateAutomationScript(activeRun, scriptOptions));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeRun, scriptOptions, activeTab]);

  const ensurePixelsLoaded = useCallback(async (run: RegressionRun) => {
    const cache = pixelCacheRef.current;
    const cached = cache.get(run.id);
    if (cached && cached.baselineSrc === run.baselineSrc && cached.actualSrc === run.actualSrc) {
      // Touch entry for LRU order
      cache.delete(run.id);
      cache.set(run.id, cached);
      return cached;
    }

    if (cached) {
      deletePixelCacheEntry(run.id);
    }

    if (run.baselineSrc && run.actualSrc && !run.isLiveFrame) {
      const { rasterizePair } = await import('./utils/canvasHelpers');
      const raster = await rasterizePair(run.baselineSrc, run.actualSrc);
      const entry: PixelCacheEntry = {
        ...raster,
        baselineSrc: run.baselineSrc,
        actualSrc: run.actualSrc,
      };
      setPixelCacheEntry(run.id, entry);
      return entry;
    }

    return null;
  }, [deletePixelCacheEntry, setPixelCacheEntry]);

  const activeMasksKey = activeRun ? JSON.stringify(activeRun.masks) : '';

  const hasComputedInitialDiffRef = useRef(false);

  useEffect(() => {
    if (!activeRun || activeRun.isLiveFrame) {
      setDiffDataUrl('');
      setAaSkipped(0);
      setIgnoredPx(0);
      setPassDurationMs(0);
      return;
    }

    let cancelled = false;
    let idleId: number | null = null;
    let timerId: number | null = null;

    const runDiffPass = async () => {
      hasComputedInitialDiffRef.current = true;
      setComputing(true);
      try {
        const pixels = await ensurePixelsLoaded(activeRun);
        if (cancelled || !pixels) {
          setComputing(false);
          return;
        }
        const [{ runPixelDiffAsync }, { diffBufferToDataUrl }] = await Promise.all([
          import('./utils/diffRunner'),
          import('./utils/canvasHelpers'),
        ]);
        const effectiveOptions: DiffOptions = {
          ...diffOptions,
          diffColor: HIGHLIGHT_COLORS[highlightId].rgb,
          masks: activeRun.masks,
        };
        const result = await runPixelDiffAsync(
          pixels.baselinePixels,
          pixels.actualPixels,
          pixels.width,
          pixels.height,
          effectiveOptions,
          { cacheKey: activeRun.id },
        );
        if (cancelled) return;

        const dataUrl = diffBufferToDataUrl(
          result.diffData,
          result.width,
          result.height,
        );
        setDiffDataUrl(dataUrl);
        setAaSkipped(result.antialiasedPixels);
        setIgnoredPx(result.ignoredPixels);
        setPassDurationMs(result.durationMs);

        setRuns((prev) =>
          prev.map((r) => {
            if (r.id !== activeRun.id) return r;
            const changed =
              r.mismatchPercent !== result.mismatchPercent ||
              r.status !== result.status ||
              r.regions.length !== result.regions.length ||
              r.threshold !== effectiveOptions.threshold;
            if (!changed) return r;
            return {
              ...r,
              baselineSrc: pixels.baselineSrc,
              actualSrc: pixels.actualSrc,
              mismatchPercent: result.mismatchPercent,
              matchPercent: result.matchPercent,
              mismatchedPixels: result.mismatchedPixels,
              regionCount: result.regions.length,
              criticalCount: result.regions.filter((rg) => rg.severity === 'critical').length,
              status: result.status,
              threshold: effectiveOptions.threshold,
              regions: mergeRegionAnnotations(r.regions, result.regions),
            };
          }),
        );
      } catch (err) {
        console.error('Diff computation failed:', err);
      } finally {
        if (!cancelled) setComputing(false);
      }
    };

    if (!hasComputedInitialDiffRef.current && typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      idleId = (window as Window & { requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback(
        () => {
          if (!cancelled) void runDiffPass();
        },
        { timeout: 1500 },
      );
    } else {
      timerId = window.setTimeout(() => {
        if (!cancelled) void runDiffPass();
      }, hasComputedInitialDiffRef.current ? 40 : 250);
    }

    return () => {
      cancelled = true;
      if (idleId !== null && typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
        (window as Window & { cancelIdleCallback: (id: number) => void }).cancelIdleCallback(idleId);
      }
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, [
    activeRun?.id,
    activeRun?.isLiveFrame,
    activeMasksKey,
    diffOptions.threshold,
    diffOptions.ignoreAntialiasing,
    diffOptions.diffMaskOnly,
    diffOptions.alpha,
    diffOptions.failThresholdPercent,
    highlightId,
    ensurePixelsLoaded,
  ]);

  useEffect(() => {
    if (!hydrated) return;
    const t = window.setTimeout(() => {
      saveRuns(runs);

      // Persist only changed or added runs instead of re-uploading all 25 runs + screenshots.
      const synced = lastSyncedRunsRef.current;
      const dirty: RegressionRun[] = [];
      const currentIds = new Set<string>();
      for (const run of runs) {
        currentIds.add(run.id);
        if (synced.get(run.id) !== run) {
          dirty.push(run);
        }
      }
      for (const id of Array.from(synced.keys())) {
        if (!currentIds.has(id)) synced.delete(id);
      }
      if (dirty.length === 1) {
        const target = dirty[0];
        synced.set(target.id, target);
        void upsertRunToServer(target);
      } else if (dirty.length > 1) {
        for (const run of dirty) synced.set(run.id, run);
        void syncRunsToServer(dirty);
      }
    }, 300);
    return () => window.clearTimeout(t);
  }, [runs, hydrated]);

  const handleSelectTab = (tab: ActiveTab) => {
    setHasInteracted(true);
    setActiveTab(tab);
    syncStudioUrl(tab, useStudioStore.getState().activeRunId, 'push');
  };

  const handleSelectRun = (runId: string) => {
    setHasInteracted(true);
    const currentTab = useStudioStore.getState().activeTab;
    const nextTab: ActiveTab =
      currentTab === 'report' || currentTab === 'scripts' ? currentTab : 'compare';
    setActiveRunId(runId);
    setActiveTab(nextTab);
    setSelectedRegionId(null);
    setDrawMaskMode(false);
    syncStudioUrl(nextTab, runId, currentTab === nextTab ? 'replace' : 'push');
  };

  const handleAddMask = (mask: MaskRect) => {
    if (!activeRun) return;
    setRuns((prev) =>
      prev.map((r) =>
        r.id === activeRun.id ? { ...r, masks: [...r.masks, mask] } : r,
      ),
    );
    setDrawMaskMode(false);
    void notify('success', `Added ${mask.label}`);
  };

  const handleMaskRegion = (region: DiffRegion) => {
    if (!activeRun) return;
    const mask: MaskRect = {
      id: `mask-${Date.now()}-${region.index}`,
      label: `Defect #${region.index} (${region.category})`,
      x: Math.max(0, region.x - 2),
      y: Math.max(0, region.y - 2),
      width: Math.min(activeRun.width - region.x + 2, region.width + 4),
      height: Math.min(activeRun.height - region.y + 2, region.height + 4),
    };
    setRuns((prev) =>
      prev.map((r) =>
        r.id === activeRun.id ? { ...r, masks: [...r.masks, mask] } : r,
      ),
    );
    setSelectedRegionId(null);
    void notify('success', `Masked region #${region.index}`);
  };

  const handleRemoveMask = (maskId: string) => {
    if (!activeRun) return;
    setRuns((prev) =>
      prev.map((r) =>
        r.id === activeRun.id
          ? { ...r, masks: r.masks.filter((m) => m.id !== maskId) }
          : r,
      ),
    );
    void notify('info', 'Ignore mask removed');
  };

  const handleUpdateRegionAnnotation = (regionId: string, patch: RegionAnnotationPatch) => {
    if (!activeRun) return;
    setRuns((prev) =>
      prev.map((r) =>
        r.id === activeRun.id
          ? {
              ...r,
              regions: r.regions.map((reg) =>
                reg.id === regionId ? { ...reg, ...patch } : reg,
              ),
            }
          : r,
      ),
    );
  };

  const handleOpenInXRay = (url: string, selector?: string) => {
    setXrayTarget({ url, selector });
    setActiveTab('xray');
    syncStudioUrl('xray', null, 'push');
  };

  const handleDeleteRun = (runId: string) => {
    const runningJobs = captureJobs.filter((j) => j.runId === runId);
    for (const job of runningJobs) {
      abortControllersRef.current.get(job.id)?.abort();
    }
    if (runningJobs.length > 0) {
      setCaptureJobs((prev) => prev.filter((j) => j.runId !== runId));
    }
    deletePixelCacheEntry(runId);
    lastSyncedRunsRef.current.delete(runId);
    setRuns((prev) => {
      const next = prev.filter((r) => r.id !== runId);
      if (runId === activeRunId && next.length > 0) {
        setActiveRunId(next[0].id);
        syncStudioUrl(useStudioStore.getState().activeTab, next[0].id, 'replace');
      } else if (next.length === 0) {
        setActiveRunId('');
        syncStudioUrl(useStudioStore.getState().activeTab, null, 'replace');
      }
      saveRuns(next);
      return next;
    });
    void deleteRunFromServer(runId);
    void notify('success', 'Regression run deleted');
  };

  const updateJob = useCallback(
    (jobId: string, updater: (job: CaptureJob) => CaptureJob) => {
      setCaptureJobs((prev) => prev.map((j) => (j.id === jobId ? updater(j) : j)));
    },
    [],
  );

  const executeCaptureJob = useCallback(
    async (job: CaptureJob) => {
      const controller = new AbortController();
      abortControllersRef.current.set(job.id, controller);
      const { signal } = controller;

      const isDual =
        job.sourceKind === 'hosted-vs-hosted' && Boolean(job.baselineUrl) && !job.baselineSrc;

      updateJob(job.id, (j) => ({
        ...j,
        status: 'capturing',
        progress: 12,
        stage: isDual
          ? `Capturing ${j.baselineName} & ${j.actualName} in parallel...`
          : `Capturing ${j.actualName}...`,
        error: undefined,
        finishedAt: undefined,
        legs: j.legs.map((l) => ({ ...l, status: 'capturing', error: undefined })),
      }));

      try {
        let baselineSrc = job.baselineSrc || '';
        let actualSrc = '';
        let baseWidth = job.width;
        let baseHeight = job.height;
        let actualWidth = job.width;
        let actualHeight = job.height;

        if (isDual && job.baselineUrl) {
          let completedLegs = 0;
          const basePromise = captureUrlPng(
            job.baselineUrl,
            job.width,
            job.height,
            signal,
            job.captureMode ?? 'viewport',
            job.authConfig,
            job.targetSelector,
          ).then((res) => {
            completedLegs += 1;
            updateJob(job.id, (j) => ({
              ...j,
              progress: completedLegs === 1 ? 48 : 80,
              stage:
                completedLegs === 1
                  ? `${j.baselineName} captured. Waiting for ${j.actualName}...`
                  : 'Both screenshots captured. Computing pixel diff...',
              legs: j.legs.map((l) =>
                l.role === 'baseline'
                  ? { ...l, status: 'done', bytes: res.bytes, durationMs: res.durationMs }
                  : l,
              ),
            }));
            return res;
          });

          const targetPromise = captureUrlPng(
            job.actualUrl,
            job.width,
            job.height,
            signal,
            job.captureMode ?? 'viewport',
            job.authConfig,
            job.targetSelector,
          ).then((res) => {
            completedLegs += 1;
            updateJob(job.id, (j) => ({
              ...j,
              progress: completedLegs === 1 ? 48 : 80,
              stage:
                completedLegs === 1
                  ? `${j.actualName} captured. Waiting for ${j.baselineName}...`
                  : 'Both screenshots captured. Computing pixel diff...',
              legs: j.legs.map((l) =>
                l.role === 'target'
                  ? { ...l, status: 'done', bytes: res.bytes, durationMs: res.durationMs }
                  : l,
              ),
            }));
            return res;
          });

          const [baseRes, targetRes] = await Promise.all([basePromise, targetPromise]);
          baselineSrc = baseRes.dataUrl;
          baseWidth = baseRes.width;
          baseHeight = baseRes.height;
          actualSrc = targetRes.dataUrl;
          actualWidth = targetRes.width;
          actualHeight = targetRes.height;
        } else {
          const targetRes = await captureUrlPng(
            job.actualUrl,
            job.width,
            job.height,
            signal,
            job.captureMode ?? 'viewport',
            job.authConfig,
            job.targetSelector,
          );
          actualSrc = targetRes.dataUrl;
          actualWidth = targetRes.width;
          actualHeight = targetRes.height;
          updateJob(job.id, (j) => ({
            ...j,
            progress: 78,
            stage: 'Screenshot captured. Computing pixel diff...',
            legs: j.legs.map((l) =>
              l.role === 'target'
                ? {
                    ...l,
                    status: 'done',
                    bytes: targetRes.bytes,
                    durationMs: targetRes.durationMs,
                  }
                : l,
            ),
          }));
        }

        if (signal.aborted) return;

        if (!baselineSrc) {
          throw new Error('Missing baseline screenshot for pixel diff.');
        }

        updateJob(job.id, (j) => ({
          ...j,
          status: 'diffing',
          progress: 88,
          stage: 'Rasterizing & comparing pixels...',
        }));

        const [{ rasterizePair }, { runPixelDiffAsync }] = await Promise.all([
          import('./utils/canvasHelpers'),
          import('./utils/diffRunner'),
        ]);
        const raster = await rasterizePair(baselineSrc, actualSrc);
        if (signal.aborted) return;

        const currentRun = runsRef.current.find((r) => r.id === job.runId);
        const currentDiffOptions = diffOptionsRef.current;
        const currentHighlight = highlightIdRef.current;

        const result = await runPixelDiffAsync(
          raster.baselinePixels,
          raster.actualPixels,
          raster.width,
          raster.height,
          {
            ...currentDiffOptions,
            diffColor: HIGHLIGHT_COLORS[currentHighlight].rgb,
            masks: currentRun?.masks ?? [],
          },
        );
        if (signal.aborted) return;

        evictDiffWorkerCache(job.runId);
        setPixelCacheEntry(job.runId, {
          ...raster,
          baselineSrc,
          actualSrc,
        });

        const ts = new Date().toISOString();
        setRuns((prev) =>
          prev.map((r) => {
            if (r.id !== job.runId) return r;
            return {
              ...r,
              baselineSrc,
              actualSrc,
              width: raster.width,
              height: raster.height,
              mismatchPercent: result.mismatchPercent,
              matchPercent: result.matchPercent,
              mismatchedPixels: result.mismatchedPixels,
              regionCount: result.regions.length,
              criticalCount: result.regions.filter((rg) => rg.severity === 'critical').length,
              status: result.status,
              threshold: currentDiffOptions.threshold,
              failThresholdPercent: currentDiffOptions.failThresholdPercent,
              isLiveFrame: false,
              captureMode: job.captureMode ?? r.captureMode,
              targetSelector: job.targetSelector ?? r.targetSelector,
              authMode: job.authConfig?.mode ?? r.authMode,
              regions: mergeRegionAnnotations(r.regions, result.regions),
              baselineMeta: {
                ...r.baselineMeta,
                name: isDual ? `${job.baselineName} (${baseWidth}×${baseHeight})` : r.baselineMeta.name,
                viewport: `${raster.width}×${raster.height}`,
                capturedAt: ts,
              },
              actualMeta: {
                ...r.actualMeta,
                name: `${job.actualName} (${actualWidth}×${actualHeight})`,
                viewport: `${raster.width}×${raster.height}`,
                capturedAt: ts,
              },
            };
          }),
        );

        updateJob(job.id, (j) => ({
          ...j,
          status: 'completed',
          progress: 100,
          stage: `Complete · ${result.regions.length} diff region${result.regions.length === 1 ? '' : 's'}`,
          matchPercent: result.matchPercent,
          finishedAt: Date.now(),
        }));

        void notify('success', `${job.title}: ${result.matchPercent.toFixed(2)}% match`);
      } catch (err) {
        if (signal.aborted) {
          updateJob(job.id, (j) => ({
            ...j,
            status: 'cancelled',
            stage: 'Cancelled by user',
            finishedAt: Date.now(),
            legs: j.legs.map((l) =>
              l.status === 'capturing' || l.status === 'pending'
                ? { ...l, status: 'skipped' }
                : l,
            ),
          }));
          return;
        }
        const message = err instanceof Error ? err.message : 'Unable to capture website.';
        updateJob(job.id, (j) => ({
          ...j,
          status: 'failed',
          stage: 'Capture failed',
          error: message,
          finishedAt: Date.now(),
          legs: j.legs.map((l) =>
            l.status === 'capturing' || l.status === 'pending'
              ? { ...l, status: 'failed', error: message }
              : l,
          ),
        }));
        void notify('error', `${job.title}: ${message}`);
      } finally {
        abortControllersRef.current.delete(job.id);
      }
    },
    [updateJob],
  );

  const enqueueCaptureForRun = useCallback(
    (payload: EnqueueCapturePayload, existingRunId?: string) => {
      setHasInteracted(true);
      const ts = new Date().toISOString();
      const runId = existingRunId ?? `run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const isDual =
        payload.sourceKind === 'hosted-vs-hosted' &&
        Boolean(payload.baselineUrl) &&
        !payload.baselineSrc;

      if (!existingRunId) {
        const placeholderRun: RegressionRun = {
          id: runId,
          suite: payload.suite,
          title: payload.title,
          description: isDual
            ? `Async pixel comparison: ${payload.baselineName} vs. ${payload.actualName}.`
            : `Async pixel comparison against ${payload.actualName}.`,
          sourceKind: payload.sourceKind,
          captureMode: payload.captureMode ?? 'viewport',
          targetSelector: payload.targetSelector,
          authMode: payload.authConfig?.mode,
          baselineMeta: {
            kind: isDual ? 'hosted-vs-hosted' : 'figma-design',
            name: payload.baselineName,
            url: payload.baselineUrl,
            viewport: `${payload.width}×${payload.height}`,
            capturedAt: ts,
          },
          actualMeta: {
            kind: isDual ? 'hosted-vs-hosted' : 'figma-make',
            name: payload.actualName,
            url: payload.actualUrl,
            viewport: `${payload.width}×${payload.height}`,
            capturedAt: ts,
          },
          baselineSrc: payload.baselineSrc || '',
          actualSrc: '',
          width: payload.width,
          height: payload.height,
          mismatchPercent: 0,
          matchPercent: 100,
          mismatchedPixels: 0,
          regionCount: 0,
          criticalCount: 0,
          status: 'passed',
          threshold: diffOptionsRef.current.threshold,
          failThresholdPercent: diffOptionsRef.current.failThresholdPercent,
          createdAt: ts,
          isLiveFrame: true,
          regions: [],
          masks: [],
        };
        setRuns((prev) => [placeholderRun, ...prev]);
        setActiveRunId(runId);
        setActiveTab('compare');
        syncStudioUrl('compare', runId, 'push');
      }

      const legs: CaptureJobLeg[] = isDual && payload.baselineUrl
        ? [
            { role: 'baseline', label: payload.baselineName, url: payload.baselineUrl, status: 'pending' },
            { role: 'target', label: payload.actualName, url: payload.actualUrl, status: 'pending' },
          ]
        : [
            { role: 'target', label: payload.actualName, url: payload.actualUrl, status: 'pending' },
          ];

      const job: CaptureJob = {
        id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        runId,
        title: payload.title,
        suite: payload.suite,
        sourceKind: payload.sourceKind,
        captureMode: payload.captureMode ?? 'viewport',
        targetSelector: payload.targetSelector,
        authConfig: payload.authConfig,
        width: payload.width,
        height: payload.height,
        status: 'queued',
        progress: 5,
        stage: 'Queued for background capture...',
        startedAt: Date.now(),
        baselineSrc: payload.baselineSrc,
        baselineUrl: payload.baselineUrl,
        baselineName: payload.baselineName,
        actualUrl: payload.actualUrl,
        actualName: payload.actualName,
        legs,
      };

      setCaptureJobs((prev) => [job, ...prev]);
      setJobsTrayExpanded(true);
      void executeCaptureJob(job);
      void notify('info', `Queued async capture: ${payload.title}`);
    },
    [executeCaptureJob],
  );

  const handleCancelCaptureJob = useCallback(
    (jobId: string) => {
      const ctrl = abortControllersRef.current.get(jobId);
      if (ctrl) {
        ctrl.abort();
      } else {
        updateJob(jobId, (j) => ({
          ...j,
          status: 'cancelled',
          stage: 'Cancelled by user',
          finishedAt: Date.now(),
        }));
      }
    },
    [updateJob],
  );

  const handleRetryCaptureJob = useCallback(
    (jobId: string) => {
      const target = captureJobs.find((j) => j.id === jobId);
      if (!target) return;
      const restarted: CaptureJob = {
        ...target,
        status: 'queued',
        progress: 5,
        stage: 'Retrying background capture...',
        startedAt: Date.now(),
        finishedAt: undefined,
        error: undefined,
        legs: target.legs.map((l) => ({
          ...l,
          status: 'pending',
          bytes: undefined,
          durationMs: undefined,
          error: undefined,
        })),
      };
      setCaptureJobs((prev) => prev.map((j) => (j.id === jobId ? restarted : j)));
      setJobsTrayExpanded(true);
      void executeCaptureJob(restarted);
    },
    [captureJobs, executeCaptureJob],
  );

  const handleDismissCaptureJob = useCallback((jobId: string) => {
    setCaptureJobs((prev) => prev.filter((j) => j.id !== jobId));
  }, []);

  const handleClearFinishedJobs = useCallback(() => {
    setCaptureJobs((prev) => prev.filter(isJobActive));
  }, []);

  const handleCaptureLiveRun = () => {
    if (!activeRun || !activeRun.actualMeta.url) return;
    if (activeJobsByRunId[activeRun.id]) return;
    const isDual =
      activeRun.sourceKind === 'hosted-vs-hosted' && Boolean(activeRun.baselineMeta.url);
    if (!isDual && !activeRun.baselineSrc) {
      void notify('error', 'Attach a baseline image before capturing pixel diffs.');
      return;
    }
    enqueueCaptureForRun(
      {
        title: activeRun.title,
        suite: activeRun.suite,
        sourceKind: activeRun.sourceKind,
        captureMode: activeRun.captureMode ?? 'viewport',
        targetSelector: activeRun.targetSelector,
        width: activeRun.width || 1280,
        height: activeRun.height || 760,
        baselineName: activeRun.baselineMeta.name.replace(/\s*\(\d+×\d+\)$/, ''),
        baselineSrc: isDual ? undefined : activeRun.baselineSrc,
        baselineUrl: isDual ? activeRun.baselineMeta.url : undefined,
        actualName: activeRun.actualMeta.name.replace(/\s*\(\d+×\d+\)$/, ''),
        actualUrl: activeRun.actualMeta.url,
      },
      activeRun.id,
    );
  };

  const handleRecaptureAll = () => {
    const urlRuns = runs.filter(
      (r) => Boolean(r.actualMeta.url) && !activeJobsByRunId[r.id],
    );
    if (urlRuns.length === 0) return;
    for (const run of urlRuns) {
      const isDual = run.sourceKind === 'hosted-vs-hosted' && Boolean(run.baselineMeta.url);
      if (!isDual && !run.baselineSrc) continue;
      enqueueCaptureForRun(
        {
          title: run.title,
          suite: run.suite,
          sourceKind: run.sourceKind,
          captureMode: run.captureMode ?? 'viewport',
          targetSelector: run.targetSelector,
          width: run.width || 1280,
          height: run.height || 760,
          baselineName: run.baselineMeta.name.replace(/\s*\(\d+×\d+\)$/, ''),
          baselineSrc: isDual ? undefined : run.baselineSrc,
          baselineUrl: isDual ? run.baselineMeta.url : undefined,
          actualName: run.actualMeta.name.replace(/\s*\(\d+×\d+\)$/, ''),
          actualUrl: run.actualMeta.url!,
        },
        run.id,
      );
    }
  };

  const handleCreateComparison = async (payload: NewComparisonPayload) => {
    setHasInteracted(true);
    const id = `run-${Date.now()}`;
    const ts = new Date().toISOString();

    if (payload.isLiveFrame) {
      const isDualHosted = payload.sourceKind === 'hosted-vs-hosted';
      const liveRun: RegressionRun = {
        id,
        suite: payload.suite,
        title: payload.title,
        description: isDualHosted
          ? `Live side-by-side comparison: ${payload.baselineName} vs. ${payload.actualName}.`
          : 'Live side-by-side comparison against hosted website URL.',
        sourceKind: payload.sourceKind,
        captureMode: payload.captureMode ?? 'viewport',
        targetSelector: payload.targetSelector,
        baselineMeta: {
          kind: isDualHosted ? 'hosted-vs-hosted' : 'figma-design',
          name: payload.baselineName,
          url: payload.baselineUrl,
          viewport: 'Live',
          capturedAt: ts,
        },
        actualMeta: {
          kind: isDualHosted ? 'hosted-vs-hosted' : 'figma-make',
          name: payload.actualName,
          url: payload.actualUrl,
          viewport: 'Live',
          capturedAt: ts,
        },
        baselineSrc: payload.baselineSrc,
        actualSrc: '',
        width: 1280,
        height: 760,
        mismatchPercent: 0,
        matchPercent: 100,
        mismatchedPixels: 0,
        regionCount: 0,
        criticalCount: 0,
        status: 'passed',
        threshold: diffOptions.threshold,
        failThresholdPercent: diffOptions.failThresholdPercent,
        createdAt: ts,
        isLiveFrame: true,
        regions: [],
        masks: [],
      };
      setRuns((prev) => [liveRun, ...prev]);
      setActiveRunId(id);
      setActiveTab('compare');
      syncStudioUrl('compare', id, 'push');
      void notify('success', 'Live comparison opened');
      return;
    }

    const [{ rasterizePair }, { comparePixelBuffers }] = await Promise.all([
      import('./utils/canvasHelpers'),
      import('./engine/pixelDiff'),
    ]);
    const raster = await rasterizePair(payload.baselineSrc, payload.actualSrc);
    const result = comparePixelBuffers(
      raster.baselinePixels,
      raster.actualPixels,
      raster.width,
      raster.height,
      {
        ...diffOptions,
        diffColor: HIGHLIGHT_COLORS[highlightId].rgb,
        masks: [],
      },
    );

    setPixelCacheEntry(id, {
      ...raster,
      baselineSrc: payload.baselineSrc,
      actualSrc: payload.actualSrc,
    });

    const newRun: RegressionRun = {
      id,
      suite: payload.suite,
      title: payload.title,
      description: `Pixel comparison (${payload.baselineName} vs ${payload.actualName}).`,
      sourceKind: payload.sourceKind,
      captureMode: payload.captureMode ?? 'viewport',
      targetSelector: payload.targetSelector,
      authMode: payload.authMode,
      baselineMeta: {
        kind:
          payload.sourceKind === 'figma-design'
            ? 'figma-design'
            : payload.sourceKind === 'hosted-vs-hosted'
              ? 'hosted-vs-hosted'
              : 'upload',
        name: payload.baselineName,
        url: payload.baselineUrl,
        fileKey: payload.baselineFileKey,
        nodeId: payload.baselineNodeId,
        viewport: `${raster.width}×${raster.height}`,
        capturedAt: ts,
      },
      actualMeta: {
        kind:
          payload.sourceKind === 'figma-make'
            ? 'figma-make'
            : payload.sourceKind === 'screenshot-vs-url'
              ? 'screenshot-vs-url'
              : payload.sourceKind === 'hosted-vs-hosted'
                ? 'hosted-vs-hosted'
                : 'upload',
        name: payload.actualName,
        url: payload.actualUrl,
        viewport: `${raster.width}×${raster.height}`,
        capturedAt: ts,
      },
      baselineSrc: payload.baselineSrc,
      actualSrc: payload.actualSrc,
      width: raster.width,
      height: raster.height,
      mismatchPercent: result.mismatchPercent,
      matchPercent: result.matchPercent,
      mismatchedPixels: result.mismatchedPixels,
      regionCount: result.regions.length,
      criticalCount: result.regions.filter((r) => r.severity === 'critical').length,
      status: result.status,
      threshold: diffOptions.threshold,
      failThresholdPercent: diffOptions.failThresholdPercent,
      createdAt: ts,
      regions: result.regions,
      masks: [],
    };

    setRuns((prev) => [newRun, ...prev]);
    setActiveRunId(id);
    setSelectedRegionId(null);
    setActiveTab('compare');
    syncStudioUrl('compare', id, 'push');
    void notify('success', `Diff complete: ${result.matchPercent.toFixed(2)}% match`);
  };

  const handleQuickExportReport = async () => {
    if (!activeRun) return;
    const [{ buildHtmlReport }, { generateAutomationScript }, { downloadTextFile }] =
      await Promise.all([
        import('./engine/reportGenerator'),
        import('./engine/scriptGenerator'),
        import('./utils/canvasHelpers'),
      ]);
    const script = generatedScript || generateAutomationScript(activeRun, scriptOptions);
    const html = buildHtmlReport(activeRun, diffDataUrl, script);
    const slug =
      activeRun.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'specdiff-report';
    downloadTextFile(html, `${slug}-report.html`, 'text/html;charset=utf-8');
    void notify('success', 'HTML report downloaded');
  };

  const handleSaveRunEdits = async (payload: EditRunPayload) => {
    const existing = runsRef.current.find((r) => r.id === payload.runId);
    if (!existing) return;

    const ts = new Date().toISOString();
    const isDual = payload.sourceKind === 'hosted-vs-hosted';
    const hasBothImages = Boolean(payload.baselineSrc && payload.actualSrc);
    const imagesChanged =
      payload.baselineSrc !== existing.baselineSrc ||
      payload.actualSrc !== existing.actualSrc;

    // Sync global threshold controls so the toolbar stays consistent with the edited run
    setDiffOptions((prev) => ({
      ...prev,
      threshold: payload.threshold,
      failThresholdPercent: payload.failThresholdPercent,
      warnThresholdPercent: Math.min(prev.warnThresholdPercent, Math.max(0.05, payload.failThresholdPercent * 0.5)),
    }));

    if (imagesChanged || payload.recaptureAfterSave) {
      deletePixelCacheEntry(payload.runId);
    }

    if (hasBothImages && !payload.recaptureAfterSave) {
      const [{ rasterizePair }, { comparePixelBuffers }] = await Promise.all([
        import('./utils/canvasHelpers'),
        import('./engine/pixelDiff'),
      ]);
      const raster = await rasterizePair(payload.baselineSrc, payload.actualSrc);
      const result = comparePixelBuffers(
        raster.baselinePixels,
        raster.actualPixels,
        raster.width,
        raster.height,
        {
          ...diffOptionsRef.current,
          threshold: payload.threshold,
          failThresholdPercent: payload.failThresholdPercent,
          diffColor: HIGHLIGHT_COLORS[highlightIdRef.current].rgb,
          masks: existing.masks,
        },
      );
      evictDiffWorkerCache(payload.runId);
      setPixelCacheEntry(payload.runId, {
        ...raster,
        baselineSrc: payload.baselineSrc,
        actualSrc: payload.actualSrc,
      });

      setRuns((prev) =>
        prev.map((r) => {
          if (r.id !== payload.runId) return r;
          return {
            ...r,
            title: payload.title,
            suite: payload.suite,
            sourceKind: payload.sourceKind,
            description: `Pixel comparison (${payload.baselineName} vs ${payload.actualName}).`,
            width: raster.width,
            height: raster.height,
            baselineSrc: payload.baselineSrc,
            actualSrc: payload.actualSrc,
            mismatchPercent: result.mismatchPercent,
            matchPercent: result.matchPercent,
            mismatchedPixels: result.mismatchedPixels,
            regionCount: result.regions.length,
            criticalCount: result.regions.filter((rg) => rg.severity === 'critical').length,
            status: result.status,
            threshold: payload.threshold,
            failThresholdPercent: payload.failThresholdPercent,
            isLiveFrame: false,
            regions: mergeRegionAnnotations(r.regions, result.regions),
            baselineMeta: {
              ...r.baselineMeta,
              kind: isDual
                ? 'hosted-vs-hosted'
                : payload.sourceKind === 'figma-design'
                  ? 'figma-design'
                  : 'upload',
              name: isDual
                ? `${payload.baselineName} (${raster.width}×${raster.height})`
                : payload.baselineName,
              url: payload.baselineUrl,
              fileKey: payload.baselineFileKey,
              nodeId: payload.baselineNodeId,
              viewport: `${raster.width}×${raster.height}`,
              capturedAt: imagesChanged ? ts : r.baselineMeta.capturedAt,
            },
            actualMeta: {
              ...r.actualMeta,
              kind: isDual
                ? 'hosted-vs-hosted'
                : payload.sourceKind === 'figma-make'
                  ? 'figma-make'
                  : 'upload',
              name: payload.actualUrl
                ? `${payload.actualName} (${raster.width}×${raster.height})`
                : payload.actualName,
              url: payload.actualUrl,
              viewport: `${raster.width}×${raster.height}`,
              capturedAt: imagesChanged ? ts : r.actualMeta.capturedAt,
            },
          };
        }),
      );
      void notify('success', 'Run settings updated');
      return;
    }

    // Update metadata immediately (and optionally kick off async re-capture)
    setRuns((prev) =>
      prev.map((r) => {
        if (r.id !== payload.runId) return r;
        return {
          ...r,
          title: payload.title,
          suite: payload.suite,
          sourceKind: payload.sourceKind,
          width: payload.width,
          height: payload.height,
          baselineSrc: payload.recaptureAfterSave && isDual ? '' : payload.baselineSrc,
          actualSrc: payload.recaptureAfterSave ? '' : payload.actualSrc,
          threshold: payload.threshold,
          failThresholdPercent: payload.failThresholdPercent,
          isLiveFrame: payload.recaptureAfterSave || !hasBothImages ? true : r.isLiveFrame,
          baselineMeta: {
            ...r.baselineMeta,
            kind: isDual ? 'hosted-vs-hosted' : 'figma-design',
            name: payload.baselineName,
            url: payload.baselineUrl,
            fileKey: payload.baselineFileKey,
            nodeId: payload.baselineNodeId,
            viewport: `${payload.width}×${payload.height}`,
          },
          actualMeta: {
            ...r.actualMeta,
            kind: isDual ? 'hosted-vs-hosted' : 'figma-make',
            name: payload.actualName,
            url: payload.actualUrl,
            viewport: `${payload.width}×${payload.height}`,
          },
        };
      }),
    );

    if (payload.recaptureAfterSave && payload.actualUrl) {
      enqueueCaptureForRun(
        {
          title: payload.title,
          suite: payload.suite,
          sourceKind: payload.sourceKind,
          captureMode: payload.captureMode ?? 'viewport',
          authConfig: payload.authConfig,
          width: payload.width,
          height: payload.height,
          baselineName: payload.baselineName,
          baselineSrc: isDual ? undefined : payload.baselineSrc,
          baselineUrl: isDual ? payload.baselineUrl : undefined,
          actualName: payload.actualName,
          actualUrl: payload.actualUrl,
        },
        payload.runId,
      );
      return;
    }

    void notify('success', 'Run settings updated');
  };

  const handleCompareCheckpointPair = async (payload: {
    title: string;
    suite: string;
    baselineName: string;
    baselineUrl: string;
    baselineSrc: string;
    actualName: string;
    actualUrl: string;
    actualSrc: string;
    fullPage: boolean;
    authMode?: AuthMode;
  }) => {
    await handleCreateComparison({
      title: payload.title,
      suite: payload.suite,
      sourceKind: 'hosted-vs-hosted',
      captureMode: payload.fullPage ? 'full-page' : 'viewport',
      authMode: payload.authMode,
      baselineName: payload.baselineName,
      baselineSrc: payload.baselineSrc,
      baselineUrl: payload.baselineUrl,
      actualName: payload.actualName,
      actualSrc: payload.actualSrc,
      actualUrl: payload.actualUrl,
    });
  };

  const enteredFullscreenRef = useRef(false);

  const applyFocusMode = useCallback(
    (next: boolean) => {
      setFocusMode(next);
      if (typeof document === 'undefined') return;
      if (next) {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          document.documentElement
            .requestFullscreen()
            .then(() => {
              enteredFullscreenRef.current = true;
            })
            .catch(() => {
              enteredFullscreenRef.current = false;
            });
        }
      } else if (document.fullscreenElement && document.exitFullscreen) {
        enteredFullscreenRef.current = false;
        document.exitFullscreen().catch(() => {});
      }
    },
    [setFocusMode],
  );

  const toggleFocusMode = useCallback(() => {
    applyFocusMode(!focusMode);
  }, [applyFocusMode, focusMode]);

  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement && enteredFullscreenRef.current) {
        enteredFullscreenRef.current = false;
        setFocusMode(false);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, [setFocusMode]);

  // Global keyboard shortcuts: Cmd/Ctrl+K (or '/') opens Search; 1-4/B/M/R control Compare view
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setHasInteracted(true);
        setSearchOpen((open) => !open);
        return;
      }
      if (modalOpen || editModalOpen || searchOpen || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        setHasInteracted(true);
        setSearchOpen(true);
        return;
      }
      if (e.key === '\\') {
        e.preventDefault();
        toggleFocusMode();
        return;
      }
      if (e.key === 'Escape' && focusMode) {
        applyFocusMode(false);
        return;
      }
      if (activeTab !== 'compare' || !activeRun) return;
      if (e.key === '1') setMode('side-by-side');
      else if (e.key === '2') setMode('slider');
      else if (e.key === '3') setMode('overlay');
      else if (e.key === '4') setMode('diff');
      else if (e.key.toLowerCase() === 'b') setShowBoxes((v) => !v);
      else if (e.key.toLowerCase() === 'm' && !activeRun.isLiveFrame) {
        setDrawMaskMode((v) => !v);
      } else if (
        e.key.toLowerCase() === 'r' &&
        activeRun.actualMeta.url &&
        siteCaptureAvailable
      ) {
        handleCaptureLiveRun();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const openModalWithMode = (kind: ComparisonSourceKind) => {
    setHasInteracted(true);
    setModalInitialMode(kind);
    setModalOpen(true);
  };

  const isFullHeightWorkspace =
    activeTab === 'xray' || (activeTab === 'compare' && Boolean(activeRun));

  return (
    <div
      className={
        isFullHeightWorkspace
          ? 'min-h-screen flex bg-background text-foreground lg:h-screen lg:overflow-hidden'
          : 'min-h-screen flex bg-background text-foreground'
      }
    >
      {!focusMode && (
        <Sidebar
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          runs={runs}
          activeRunId={activeRun?.id ?? ''}
          activeJobsByRunId={activeJobsByRunId}
          onSelectRun={handleSelectRun}
          onOpenNewModal={() => openModalWithMode('hosted-vs-hosted')}
          onOpenSearch={() => {
            setHasInteracted(true);
            setSearchOpen(true);
          }}
          mobileOpen={mobileNavOpen}
          onCloseMobile={() => setMobileNavOpen(false)}
          collapsed={sidebarCollapsed}
          onToggleCollapse={toggleSidebarCollapsed}
        />
      )}

      <div
        className={
          isFullHeightWorkspace
            ? 'flex-1 min-w-0 min-h-0 flex flex-col lg:h-full lg:overflow-hidden'
            : 'flex-1 min-w-0 flex flex-col'
        }
      >
        {/* Top header bar (hidden in full-screen Focus mode for maximum canvas room) */}
        {!focusMode && (
        <header className="h-14 sticky top-0 z-30 bg-card border-b border-border px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 no-print shrink-0">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden -ml-1 shrink-0"
            >
              <Menu className="size-5" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={toggleSidebarCollapsed}
              aria-label={sidebarCollapsed ? 'Expand navigation menu' : 'Collapse navigation menu'}
              title={sidebarCollapsed ? 'Expand menu' : 'Collapse menu'}
              className="hidden lg:inline-flex -ml-2 shrink-0 text-muted-foreground hover:text-foreground"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="size-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="size-4" aria-hidden="true" />
              )}
            </Button>
            <div className="flex items-center gap-2 text-[13px] min-w-0 truncate">
              <span className="text-muted-foreground whitespace-nowrap hidden sm:inline">
                {activeRun ? activeRun.suite : 'Workspace'}
              </span>
              {activeRun && (
                <span className="text-muted-foreground hidden sm:inline" aria-hidden="true">
                  /
                </span>
              )}
              <span className="font-semibold text-foreground truncate">
                {activeTab === 'flows'
                  ? 'Automated Flows'
                  : activeTab === 'xray'
                    ? 'Browser X-Ray'
                    : activeTab === 'history'
                      ? 'Runs & Reports'
                      : activeTab === 'settings'
                        ? 'Settings'
                        : activeRun
                          ? activeRun.title
                          : 'SpecDiff'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {activeJobs.length > 0 && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setJobsTrayExpanded(true)}
                data-testid="header-capture-status"
                className="font-mono text-xs tabular-nums px-2 sm:px-3"
              >
                <Loader2 className="size-3.5 animate-spin text-primary" aria-hidden="true" />
                <span className="hidden sm:inline">
                  Capturing {activeJobs.length} ({Math.round(
                    activeJobs.reduce((acc, j) => acc + j.progress, 0) / activeJobs.length,
                  )}%)
                </span>
                <span className="sm:hidden">
                  {Math.round(
                    activeJobs.reduce((acc, j) => acc + j.progress, 0) / activeJobs.length,
                  )}%
                </span>
              </Button>
            )}
            {activeRun && (activeTab === 'compare' || activeTab === 'report' || activeTab === 'scripts') && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setHasInteracted(true);
                    setEditModalOpen(true);
                  }}
                  aria-label="Edit run settings"
                  data-testid="edit-run-button"
                  className="px-2 md:px-3"
                >
                  <Pencil className="size-3.5" aria-hidden="true" />
                  <span className="hidden md:inline">Edit</span>
                </Button>
                {activeRun.actualMeta.url && siteCaptureAvailable && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleCaptureLiveRun}
                    disabled={Boolean(activeJobsByRunId[activeRun.id])}
                    aria-label="Re-capture run screenshots"
                    data-testid="recapture-run-button"
                    className="px-2 md:px-3"
                  >
                    <RefreshCw
                      className={`size-3.5 ${activeJobsByRunId[activeRun.id] ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span className="hidden md:inline">
                      {activeJobsByRunId[activeRun.id]
                        ? `${Math.round(activeJobsByRunId[activeRun.id].progress)}%`
                        : 'Re-capture'}
                    </span>
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleQuickExportReport}
                  className="hidden sm:inline-flex"
                >
                  <Download className="size-3.5" aria-hidden="true" />
                  <span className="hidden lg:inline">Export Report</span>
                </Button>
              </>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => {
                setHasInteracted(true);
                setSearchOpen(true);
              }}
              aria-label="Search tests and reports"
              title="Search tests and reports (Ctrl+K)"
              data-testid="header-search-button"
              className="lg:hidden text-muted-foreground hover:text-foreground shrink-0"
            >
              <Search className="size-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={toggleFocusMode}
              aria-label="Expand workspace focus mode"
              title="Focus canvas (\\)"
              data-testid="header-focus-button"
              className="hidden sm:inline-flex text-muted-foreground hover:text-foreground shrink-0"
            >
              <Maximize2 className="size-4" aria-hidden="true" />
            </Button>
            <PWAInstallButton variant="header" localTargetsEnabled={localTargetsEnabled} />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={toggleTheme}
              aria-label={resolvedTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={resolvedTheme === 'dark' ? 'Light mode' : 'Dark mode'}
              data-testid="theme-toggle-button"
              className="text-muted-foreground hover:text-foreground shrink-0"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="size-4" aria-hidden="true" />
              ) : (
                <Moon className="size-4" aria-hidden="true" />
              )}
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => openModalWithMode('hosted-vs-hosted')}
              aria-label="New Comparison"
              className="px-2.5 sm:px-3"
            >
              <Plus className="size-4" aria-hidden="true" />
              <span className="sm:hidden">New</span>
              <span className="hidden sm:inline">New Comparison</span>
            </Button>
          </div>
        </header>
        )}

        {/* Floating Exit Focus button when in non-canvas views or quick exit */}
        {focusMode && (activeTab !== 'compare' || !activeRun) && activeTab !== 'xray' && (
          <button
            type="button"
            onClick={() => applyFocusMode(false)}
            data-testid="exit-focus-pill"
            className="fixed top-3 right-4 z-40 inline-flex items-center gap-1.5 rounded-lg border border-border bg-card/95 px-3 py-1.5 text-xs font-medium text-foreground shadow-md backdrop-blur-sm hover:bg-muted transition-colors cursor-pointer no-print"
          >
            <Minimize2 className="size-3.5" aria-hidden="true" />
            <span>Exit Focus</span>
          </button>
        )}

        {/* Contextual sub-navigation uniting Visual Diff, Report, and Test Script for the active run */}
        {!focusMode && activeRun && (activeTab === 'compare' || activeTab === 'report' || activeTab === 'scripts') && (
          <div
            role="tablist"
            aria-label="Active comparison views"
            data-testid="run-context-tabs"
            className="flex items-center gap-1 border-b border-border bg-card/70 px-3 sm:px-6 h-10 shrink-0 no-print overflow-x-auto"
          >
            {(
              [
                { id: 'compare', label: 'Visual Diff', icon: ScanSearch },
                { id: 'report', label: 'Report', icon: FileBarChart2 },
                { id: 'scripts', label: 'Test Script', icon: FileCode2 },
              ] as const
            ).map((sub) => {
              const Icon = sub.icon;
              const selected = activeTab === sub.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => handleSelectTab(sub.id)}
                  className={`relative inline-flex h-10 items-center gap-1.5 px-3 text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    selected
                      ? 'text-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{sub.label}</span>
                  {selected && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-1.5 bottom-0 h-0.5 rounded-full bg-primary"
                    />
                  )}
                </button>
              );
            })}
            <div className="ml-auto hidden sm:flex items-center gap-2 text-[11px] text-muted-foreground tabular-nums whitespace-nowrap shrink-0">
              <span>{fmtPair(activeRun.width, activeRun.height)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">
                {activeRun.isLiveFrame ? 'Live frame' : `${activeRun.mismatchPercent.toFixed(2)}% diff`}
              </span>
            </div>
          </div>
        )}

        {activeTab === 'settings' ? (
          <main className="flex-1 overflow-y-auto">
            <SettingsView
              figmaStatus={figmaStatus}
              onRefreshFigmaStatus={refreshFigmaStatus}
              diffOptions={diffOptions}
              onChangeDiffOptions={setDiffOptions}
              siteCaptureAvailable={siteCaptureAvailable}
              localTargetsEnabled={localTargetsEnabled}
            />
          </main>
        ) : activeTab === 'flows' ? (
          <main className="flex-1 overflow-y-auto">
            <FlowsView
              siteCaptureAvailable={siteCaptureAvailable}
              onCompareCheckpointPair={handleCompareCheckpointPair}
            />
          </main>
        ) : activeTab === 'xray' ? (
          <main
            className={
              focusMode
                ? 'flex-1 min-h-0 flex flex-col lg:h-screen lg:overflow-hidden'
                : 'flex-1 min-h-0 flex flex-col lg:h-[calc(100vh-3.5rem)] lg:overflow-hidden'
            }
          >
            <XRayView
              siteCaptureAvailable={siteCaptureAvailable}
              initialUrl={xrayTarget?.url}
              focusSelector={xrayTarget?.selector}
              focusMode={focusMode}
              onToggleFocusMode={toggleFocusMode}
            />
          </main>
        ) : activeTab === 'history' ? (
          <main className="flex-1 overflow-y-auto">
            <HistoryView
              runs={runs}
              activeRunId={activeRun?.id ?? ''}
              activeJobsByRunId={activeJobsByRunId}
              onOpenRun={(id) => {
                setHasInteracted(true);
                setActiveRunId(id);
                setSelectedRegionId(null);
                setDrawMaskMode(false);
                setActiveTab('compare');
                syncStudioUrl('compare', id, 'push');
              }}
              onOpenRunReport={(id) => {
                setHasInteracted(true);
                setActiveRunId(id);
                setSelectedRegionId(null);
                setDrawMaskMode(false);
                setActiveTab('report');
                syncStudioUrl('report', id, 'push');
              }}
              onOpenRunScript={(id) => {
                setHasInteracted(true);
                setActiveRunId(id);
                setSelectedRegionId(null);
                setDrawMaskMode(false);
                setActiveTab('scripts');
                syncStudioUrl('scripts', id, 'push');
              }}
              onDeleteRun={handleDeleteRun}
              onRecaptureAll={handleRecaptureAll}
              onOpenNewModal={() => openModalWithMode('hosted-vs-hosted')}
              batchRunning={activeJobs.length > 0}
              siteCaptureAvailable={siteCaptureAvailable}
            />
          </main>
        ) : !activeRun ? (
          <main className="flex-1 flex items-center justify-center p-6 sm:p-10">
            <div className="w-full max-w-2xl space-y-6 text-center">
              <div className="space-y-2">
                <div className="mx-auto flex size-12 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                  <ScanEye className="size-6" aria-hidden="true" />
                </div>
                <h1 className="font-display text-[24px] font-bold tracking-tight text-foreground">
                  Start a real visual comparison
                </h1>
                <p className="text-sm text-muted-foreground max-w-lg mx-auto">
                  Compare two live websites pixel-by-pixel, check a Figma frame against a deployed build, or upload screenshots to inspect exact differences and generate CI test scripts.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                {LAUNCHER_CARDS.map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => openModalWithMode(card.id)}
                      className="flex flex-col items-start gap-2 rounded-lg border border-border bg-card p-4 text-left text-card-foreground shadow-xs transition-colors hover:border-primary/50 hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5">
                        <span className="flex size-8 items-center justify-center rounded-md bg-accent text-accent-foreground shrink-0">
                          <Icon className="size-4" aria-hidden="true" />
                        </span>
                        <span className="font-semibold text-sm text-foreground">{card.title}</span>
                      </span>
                      <span className="text-xs text-muted-foreground leading-relaxed">
                        {card.description}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 pt-1 text-xs text-muted-foreground">
                <button
                  type="button"
                  onClick={() => openModalWithMode('figma-design')}
                  className="inline-flex items-center gap-1.5 hover:text-foreground transition-colors cursor-pointer"
                >
                  <Frame className="size-3.5 text-primary" aria-hidden="true" />
                  Import a Figma Frame URL
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => handleSelectTab('flows')}
                  className="inline-flex items-center gap-1.5 hover:text-foreground transition-colors cursor-pointer"
                >
                  <Workflow className="size-3.5 text-primary" aria-hidden="true" />
                  Compare across interactive states with Automated Flows
                </button>
              </div>
            </div>
          </main>
        ) : activeTab === 'compare' ? (
          <CompareWorkspace
            run={activeRun}
            diffDataUrl={diffDataUrl}
            mode={mode}
            onChangeMode={setMode}
            zoom={zoom}
            onChangeZoom={setZoom}
            overlayOpacity={overlayOpacity}
            onChangeOverlayOpacity={setOverlayOpacity}
            highlightId={highlightId}
            onChangeHighlightId={setHighlightId}
            diffOptions={diffOptions}
            onChangeDiffOptions={setDiffOptions}
            showBoxes={showBoxes}
            onChangeShowBoxes={setShowBoxes}
            showDiffInSideBySide={showDiffInSideBySide}
            onChangeShowDiffInSideBySide={setShowDiffInSideBySide}
            drawMaskMode={drawMaskMode}
            onChangeDrawMaskMode={setDrawMaskMode}
            selectedRegionId={selectedRegionId}
            onSelectRegion={setSelectedRegionId}
            onAddMask={handleAddMask}
            onMaskRegion={handleMaskRegion}
            onRemoveMask={handleRemoveMask}
            onUpdateRegionAnnotation={handleUpdateRegionAnnotation}
            onOpenInXRay={handleOpenInXRay}
            antialiasedPixels={aaSkipped}
            ignoredPixels={ignoredPx}
            durationMs={passDurationMs}
            computing={computing}
            onOpenNewWithActualUpload={() => openModalWithMode('figma-make')}
            siteCaptureAvailable={siteCaptureAvailable}
            capturingLive={Boolean(activeJobsByRunId[activeRun.id])}
            onCaptureLiveRun={handleCaptureLiveRun}
            activeJob={activeJobsByRunId[activeRun.id]}
            onCancelCaptureJob={handleCancelCaptureJob}
            focusMode={focusMode}
            onToggleFocusMode={toggleFocusMode}
          />
        ) : activeTab === 'report' ? (
          <main className="flex-1 overflow-y-auto">
            <ReportView
              run={activeRun}
              diffDataUrl={diffDataUrl}
              generatedScript={generatedScript}
            />
          </main>
        ) : (
          <main className="flex-1 overflow-y-auto">
            <ScriptView
              run={activeRun}
              options={scriptOptions}
              onChangeOptions={setScriptOptions}
            />
          </main>
        )}
      </div>

      {modalOpen && (
        <NewComparisonModal
          open={modalOpen}
          initialMode={modalInitialMode}
          onClose={() => setModalOpen(false)}
          onSubmit={handleCreateComparison}
          onEnqueueCapture={(payload) => enqueueCaptureForRun(payload)}
          figmaConnected={figmaStatus.connected}
          siteCaptureAvailable={siteCaptureAvailable}
          onOpenSettings={() => handleSelectTab('settings')}
          onOpenFlows={() => handleSelectTab('flows')}
        />
      )}
      {editModalOpen && activeRun && (
        <EditRunModal
          open={editModalOpen}
          run={activeRun}
          siteCaptureAvailable={siteCaptureAvailable}
          onClose={() => setEditModalOpen(false)}
          onSave={handleSaveRunEdits}
        />
      )}
      {captureJobs.length > 0 && (
        <CaptureJobsTray
          jobs={captureJobs}
          expanded={jobsTrayExpanded}
          onToggleExpanded={() => setJobsTrayExpanded((e) => !e)}
          onCancelJob={handleCancelCaptureJob}
          onRetryJob={handleRetryCaptureJob}
          onInspectRun={(runId) => {
            setHasInteracted(true);
            setActiveRunId(runId);
            setSelectedRegionId(null);
            setDrawMaskMode(false);
            setActiveTab('compare');
            syncStudioUrl('compare', runId, 'push');
          }}
          onDismissJob={handleDismissCaptureJob}
          onClearFinished={handleClearFinishedJobs}
        />
      )}
      {searchOpen && (
        <SearchCommandModal
          open={searchOpen}
          onClose={() => setSearchOpen(false)}
          runs={runs}
          onOpenRun={(runId, destination) => {
            setHasInteracted(true);
            setActiveRunId(runId);
            setSelectedRegionId(null);
            setDrawMaskMode(false);
            setActiveTab(destination);
            syncStudioUrl(destination, runId, 'push');
          }}
          onSelectTab={handleSelectTab}
          onOpenNewComparison={() => openModalWithMode('hosted-vs-hosted')}
          onToggleTheme={toggleTheme}
          resolvedTheme={resolvedTheme}
        />
      )}
      {hasInteracted && <Toaster />}
    </div>
  );
}

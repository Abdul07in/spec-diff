import { create } from 'zustand';
import type { ActiveTab } from '@/src/components/Sidebar';
import { apiGet } from '@/src/lib/apiClient';
import {
  figmaAuthStatusSchema,
  serverConfigResponseSchema,
} from '@/src/schemas';
import {
  DEFAULT_DIFF_OPTIONS,
  type CaptureJob,
  type ComparisonMode,
  type ComparisonSourceKind,
  type DiffOptions,
  type FigmaAuthStatus,
  type HighlightColorId,
  type RegressionRun,
  type ScriptOptions,
} from '@/src/types/diff';

type StateUpdater<T> = T | ((prev: T) => T);

function resolveUpdater<T>(updater: StateUpdater<T>, prev: T): T {
  return typeof updater === 'function' ? (updater as (p: T) => T)(prev) : updater;
}

const DEFAULT_SCRIPT_OPTIONS: ScriptOptions = {
  framework: 'playwright',
  includeMasks: true,
  fullPage: false,
  waitForFonts: true,
  generateDiffArtifact: true,
  includeFigmaMetadata: true,
  testName: '',
};

const DEFAULT_FIGMA_STATUS: FigmaAuthStatus = {
  connected: false,
  oauthConfigured: false,
  serverTokenConfigured: false,
  user: null,
};

export interface StudioState {
  // Navigation & shell UI
  activeTab: ActiveTab;
  mobileNavOpen: boolean;
  searchOpen: boolean;
  focusMode: boolean;
  sidebarCollapsed: boolean;
  hasInteracted: boolean;

  // Durable runs & hydration
  runs: RegressionRun[];
  activeRunId: string;
  hydrated: boolean;
  computing: boolean;
  siteCaptureAvailable: boolean;
  localTargetsEnabled: boolean;

  // Capture job tray
  captureJobs: CaptureJob[];
  jobsTrayExpanded: boolean;

  // Comparison view controls
  mode: ComparisonMode;
  showDiffInSideBySide: boolean;
  showBoxes: boolean;
  drawMaskMode: boolean;
  zoom: number;
  overlayOpacity: number;
  highlightId: HighlightColorId;
  diffOptions: DiffOptions;
  selectedRegionId: string | null;

  // Computed diff output metrics
  diffDataUrl: string;
  aaSkipped: number;
  ignoredPx: number;
  passDurationMs: number;
  generatedScript: string;

  // Script export options
  scriptOptions: ScriptOptions;

  // Modals & cross-view handoffs
  modalOpen: boolean;
  editModalOpen: boolean;
  modalInitialMode: ComparisonSourceKind;
  xrayTarget: { url: string; selector?: string } | null;

  // Integration status
  figmaStatus: FigmaAuthStatus;

  // Actions
  setActiveTab: (updater: StateUpdater<ActiveTab>) => void;
  setMobileNavOpen: (updater: StateUpdater<boolean>) => void;
  setSearchOpen: (updater: StateUpdater<boolean>) => void;
  setFocusMode: (updater: StateUpdater<boolean>) => void;
  setSidebarCollapsed: (updater: StateUpdater<boolean>) => void;
  toggleSidebarCollapsed: () => void;
  setHasInteracted: (updater: StateUpdater<boolean>) => void;

  setRuns: (updater: StateUpdater<RegressionRun[]>) => void;
  setActiveRunId: (updater: StateUpdater<string>) => void;
  setHydrated: (hydrated: boolean) => void;
  setComputing: (computing: boolean) => void;
  setSiteCaptureAvailable: (available: boolean) => void;
  setLocalTargetsEnabled: (enabled: boolean) => void;

  setCaptureJobs: (updater: StateUpdater<CaptureJob[]>) => void;
  setJobsTrayExpanded: (updater: StateUpdater<boolean>) => void;

  setMode: (updater: StateUpdater<ComparisonMode>) => void;
  setShowDiffInSideBySide: (updater: StateUpdater<boolean>) => void;
  setShowBoxes: (updater: StateUpdater<boolean>) => void;
  setDrawMaskMode: (updater: StateUpdater<boolean>) => void;
  setZoom: (updater: StateUpdater<number>) => void;
  setOverlayOpacity: (updater: StateUpdater<number>) => void;
  setHighlightId: (updater: StateUpdater<HighlightColorId>) => void;
  setDiffOptions: (updater: StateUpdater<DiffOptions>) => void;
  setSelectedRegionId: (updater: StateUpdater<string | null>) => void;

  setDiffDataUrl: (url: string) => void;
  setAaSkipped: (count: number) => void;
  setIgnoredPx: (count: number) => void;
  setPassDurationMs: (ms: number) => void;
  setGeneratedScript: (script: string) => void;

  setScriptOptions: (updater: StateUpdater<ScriptOptions>) => void;

  setModalOpen: (updater: StateUpdater<boolean>) => void;
  setEditModalOpen: (updater: StateUpdater<boolean>) => void;
  setModalInitialMode: (updater: StateUpdater<ComparisonSourceKind>) => void;
  setXrayTarget: (updater: StateUpdater<{ url: string; selector?: string } | null>) => void;

  setFigmaStatus: (status: FigmaAuthStatus) => void;

  // Async actions (Zod-validated)
  refreshFigmaStatus: () => Promise<void>;
  fetchServerConfig: () => Promise<void>;
  resetForTests: () => void;
}

const initialData = {
  activeTab: 'compare' as ActiveTab,
  mobileNavOpen: false,
  searchOpen: false,
  focusMode: false,
  sidebarCollapsed: false,
  hasInteracted: false,
  runs: [] as RegressionRun[],
  activeRunId: '',
  hydrated: false,
  computing: false,
  siteCaptureAvailable: false,
  localTargetsEnabled: false,
  captureJobs: [] as CaptureJob[],
  jobsTrayExpanded: true,
  mode: 'side-by-side' as ComparisonMode,
  showDiffInSideBySide: true,
  showBoxes: true,
  drawMaskMode: false,
  zoom: 100,
  overlayOpacity: 0.5,
  highlightId: 'crimson' as HighlightColorId,
  diffOptions: DEFAULT_DIFF_OPTIONS,
  selectedRegionId: null as string | null,
  diffDataUrl: '',
  aaSkipped: 0,
  ignoredPx: 0,
  passDurationMs: 0,
  generatedScript: '',
  scriptOptions: DEFAULT_SCRIPT_OPTIONS,
  modalOpen: false,
  editModalOpen: false,
  modalInitialMode: 'hosted-vs-hosted' as ComparisonSourceKind,
  xrayTarget: null as { url: string; selector?: string } | null,
  figmaStatus: DEFAULT_FIGMA_STATUS,
};

export const useStudioStore = create<StudioState>()((set, get) => ({
  ...initialData,

  setActiveTab: (updater) => set((s) => ({ activeTab: resolveUpdater(updater, s.activeTab) })),
  setMobileNavOpen: (updater) =>
    set((s) => ({ mobileNavOpen: resolveUpdater(updater, s.mobileNavOpen) })),
  setSearchOpen: (updater) => set((s) => ({ searchOpen: resolveUpdater(updater, s.searchOpen) })),
  setFocusMode: (updater) => set((s) => ({ focusMode: resolveUpdater(updater, s.focusMode) })),
  setSidebarCollapsed: (updater) =>
    set((s) => ({ sidebarCollapsed: resolveUpdater(updater, s.sidebarCollapsed) })),
  toggleSidebarCollapsed: () => {
    const next = !get().sidebarCollapsed;
    set({ sidebarCollapsed: next });
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('specdiff-sidebar-collapsed', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
    }
  },
  setHasInteracted: (updater) =>
    set((s) => ({ hasInteracted: resolveUpdater(updater, s.hasInteracted) })),

  setRuns: (updater) => set((s) => ({ runs: resolveUpdater(updater, s.runs) })),
  setActiveRunId: (updater) =>
    set((s) => ({ activeRunId: resolveUpdater(updater, s.activeRunId) })),
  setHydrated: (hydrated) => set({ hydrated }),
  setComputing: (computing) => set({ computing }),
  setSiteCaptureAvailable: (siteCaptureAvailable) => set({ siteCaptureAvailable }),
  setLocalTargetsEnabled: (localTargetsEnabled) => set({ localTargetsEnabled }),

  setCaptureJobs: (updater) =>
    set((s) => ({ captureJobs: resolveUpdater(updater, s.captureJobs) })),
  setJobsTrayExpanded: (updater) =>
    set((s) => ({ jobsTrayExpanded: resolveUpdater(updater, s.jobsTrayExpanded) })),

  setMode: (updater) => set((s) => ({ mode: resolveUpdater(updater, s.mode) })),
  setShowDiffInSideBySide: (updater) =>
    set((s) => ({ showDiffInSideBySide: resolveUpdater(updater, s.showDiffInSideBySide) })),
  setShowBoxes: (updater) => set((s) => ({ showBoxes: resolveUpdater(updater, s.showBoxes) })),
  setDrawMaskMode: (updater) =>
    set((s) => ({ drawMaskMode: resolveUpdater(updater, s.drawMaskMode) })),
  setZoom: (updater) => set((s) => ({ zoom: resolveUpdater(updater, s.zoom) })),
  setOverlayOpacity: (updater) =>
    set((s) => ({ overlayOpacity: resolveUpdater(updater, s.overlayOpacity) })),
  setHighlightId: (updater) =>
    set((s) => ({ highlightId: resolveUpdater(updater, s.highlightId) })),
  setDiffOptions: (updater) =>
    set((s) => ({ diffOptions: resolveUpdater(updater, s.diffOptions) })),
  setSelectedRegionId: (updater) =>
    set((s) => ({ selectedRegionId: resolveUpdater(updater, s.selectedRegionId) })),

  setDiffDataUrl: (diffDataUrl) => set({ diffDataUrl }),
  setAaSkipped: (aaSkipped) => set({ aaSkipped }),
  setIgnoredPx: (ignoredPx) => set({ ignoredPx }),
  setPassDurationMs: (passDurationMs) => set({ passDurationMs }),
  setGeneratedScript: (generatedScript) => set({ generatedScript }),

  setScriptOptions: (updater) =>
    set((s) => ({ scriptOptions: resolveUpdater(updater, s.scriptOptions) })),

  setModalOpen: (updater) => set((s) => ({ modalOpen: resolveUpdater(updater, s.modalOpen) })),
  setEditModalOpen: (updater) =>
    set((s) => ({ editModalOpen: resolveUpdater(updater, s.editModalOpen) })),
  setModalInitialMode: (updater) =>
    set((s) => ({ modalInitialMode: resolveUpdater(updater, s.modalInitialMode) })),
  setXrayTarget: (updater) => set((s) => ({ xrayTarget: resolveUpdater(updater, s.xrayTarget) })),

  setFigmaStatus: (figmaStatus) => set({ figmaStatus }),

  refreshFigmaStatus: async () => {
    try {
      const data = await apiGet('/api/auth/status', figmaAuthStatusSchema);
      set({
        figmaStatus: {
          connected: data.connected,
          oauthConfigured: data.oauthConfigured,
          serverTokenConfigured: data.serverTokenConfigured,
          redirectUri: data.redirectUri,
          user: data.user
            ? {
                id: data.user.id,
                handle: data.user.handle,
                email: data.user.email,
                imgUrl: data.user.imgUrl,
              }
            : null,
        },
      });
    } catch {
      // Keep current status on transient network errors
    }
  },

  fetchServerConfig: async () => {
    try {
      const data = await apiGet('/api/config', serverConfigResponseSchema);
      set({
        siteCaptureAvailable: data.siteCaptureAvailable,
        localTargetsEnabled: data.localTargetsEnabled,
      });
    } catch {
      set({ siteCaptureAvailable: false, localTargetsEnabled: false });
    }
  },

  resetForTests: () => set({ ...initialData }),
}));

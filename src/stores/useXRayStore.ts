import { create } from 'zustand';
import { xrayPreferencesSchema } from '@/src/schemas';
import type {
  XRayBoxBand,
  XRayInspectorTab,
  XRayMode,
  XRayStyleSection,
} from '@/src/types/xray';

const PREFS_KEY = 'specdiff-xray-prefs-v1';

type StateUpdater<T> = T | ((prev: T) => T);

function resolveUpdater<T>(updater: StateUpdater<T>, prev: T): T {
  return typeof updater === 'function' ? (updater as (p: T) => T)(prev) : updater;
}

function savePrefs(state: {
  viewportId: string;
  panelWidth: number;
  showDimensions: boolean;
  showFlexGridBadges: boolean;
  showBoxGuides: boolean;
}) {
  if (typeof window === 'undefined') return;
  try {
    const validated = xrayPreferencesSchema.safeParse(state);
    if (validated.success) {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(validated.data));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export interface XRayStoreState {
  workspaceMode: 'single' | 'compare';
  urlInput: string;
  viewportId: string;
  mode: XRayMode;
  inspectorTab: XRayInspectorTab;
  styleSection: XRayStyleSection;
  htmlMode: 'outer' | 'inner';
  cssQuery: string;
  showDimensions: boolean;
  showFlexGridBadges: boolean;
  showBoxGuides: boolean;
  zoom: number;
  panelOpen: boolean;
  panelWidth: number;
  aiOpen: boolean;
  selectedNodeId: number | null;
  hoveredNodeId: number | null;
  hoveredBoxBand: XRayBoxBand;

  setWorkspaceMode: (updater: StateUpdater<'single' | 'compare'>) => void;
  setUrlInput: (updater: StateUpdater<string>) => void;
  setViewportId: (updater: StateUpdater<string>) => void;
  setMode: (updater: StateUpdater<XRayMode>) => void;
  setInspectorTab: (updater: StateUpdater<XRayInspectorTab>) => void;
  setStyleSection: (updater: StateUpdater<XRayStyleSection>) => void;
  setHtmlMode: (updater: StateUpdater<'outer' | 'inner'>) => void;
  setCssQuery: (updater: StateUpdater<string>) => void;
  setShowDimensions: (updater: StateUpdater<boolean>) => void;
  setShowFlexGridBadges: (updater: StateUpdater<boolean>) => void;
  setShowBoxGuides: (updater: StateUpdater<boolean>) => void;
  setZoom: (updater: StateUpdater<number>) => void;
  setPanelOpen: (updater: StateUpdater<boolean>) => void;
  setPanelWidth: (updater: StateUpdater<number>) => void;
  setAiOpen: (updater: StateUpdater<boolean>) => void;
  setSelectedNodeId: (updater: StateUpdater<number | null>) => void;
  setHoveredNodeId: (updater: StateUpdater<number | null>) => void;
  setHoveredBoxBand: (updater: StateUpdater<XRayBoxBand>) => void;
  hydratePreferences: () => void;
  resetForTests: () => void;
}

const initialState = {
  workspaceMode: 'single' as 'single' | 'compare',
  urlInput: 'https://example.com',
  viewportId: '1280',
  mode: 'browse' as XRayMode,
  inspectorTab: 'overview' as XRayInspectorTab,
  styleSection: 'computed' as XRayStyleSection,
  htmlMode: 'outer' as 'outer' | 'inner',
  cssQuery: '',
  showDimensions: true,
  showFlexGridBadges: true,
  showBoxGuides: false,
  zoom: 1,
  panelOpen: true,
  panelWidth: 440,
  aiOpen: false,
  selectedNodeId: null as number | null,
  hoveredNodeId: null as number | null,
  hoveredBoxBand: null as XRayBoxBand,
};

export const useXRayStore = create<XRayStoreState>()((set, get) => ({
  ...initialState,

  setWorkspaceMode: (u) => set((s) => ({ workspaceMode: resolveUpdater(u, s.workspaceMode) })),
  setUrlInput: (u) => set((s) => ({ urlInput: resolveUpdater(u, s.urlInput) })),
  setViewportId: (u) =>
    set((s) => {
      const viewportId = resolveUpdater(u, s.viewportId);
      savePrefs({ ...s, viewportId });
      return { viewportId };
    }),
  setMode: (u) => set((s) => ({ mode: resolveUpdater(u, s.mode) })),
  setInspectorTab: (u) => set((s) => ({ inspectorTab: resolveUpdater(u, s.inspectorTab) })),
  setStyleSection: (u) => set((s) => ({ styleSection: resolveUpdater(u, s.styleSection) })),
  setHtmlMode: (u) => set((s) => ({ htmlMode: resolveUpdater(u, s.htmlMode) })),
  setCssQuery: (u) => set((s) => ({ cssQuery: resolveUpdater(u, s.cssQuery) })),
  setShowDimensions: (u) =>
    set((s) => {
      const showDimensions = resolveUpdater(u, s.showDimensions);
      savePrefs({ ...s, showDimensions });
      return { showDimensions };
    }),
  setShowFlexGridBadges: (u) =>
    set((s) => {
      const showFlexGridBadges = resolveUpdater(u, s.showFlexGridBadges);
      savePrefs({ ...s, showFlexGridBadges });
      return { showFlexGridBadges };
    }),
  setShowBoxGuides: (u) =>
    set((s) => {
      const showBoxGuides = resolveUpdater(u, s.showBoxGuides);
      savePrefs({ ...s, showBoxGuides });
      return { showBoxGuides };
    }),
  setZoom: (u) => set((s) => ({ zoom: resolveUpdater(u, s.zoom) })),
  setPanelOpen: (u) => set((s) => ({ panelOpen: resolveUpdater(u, s.panelOpen) })),
  setPanelWidth: (u) =>
    set((s) => {
      const panelWidth = resolveUpdater(u, s.panelWidth);
      savePrefs({ ...s, panelWidth });
      return { panelWidth };
    }),
  setAiOpen: (u) => set((s) => ({ aiOpen: resolveUpdater(u, s.aiOpen) })),
  setSelectedNodeId: (u) => set((s) => ({ selectedNodeId: resolveUpdater(u, s.selectedNodeId) })),
  setHoveredNodeId: (u) => set((s) => ({ hoveredNodeId: resolveUpdater(u, s.hoveredNodeId) })),
  setHoveredBoxBand: (u) => set((s) => ({ hoveredBoxBand: resolveUpdater(u, s.hoveredBoxBand) })),

  hydratePreferences: () => {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(PREFS_KEY);
      if (!raw) return;
      const parsed = xrayPreferencesSchema.safeParse(JSON.parse(raw));
      if (parsed.success) {
        set({
          viewportId: parsed.data.viewportId,
          panelWidth: parsed.data.panelWidth,
          showDimensions: parsed.data.showDimensions,
          showFlexGridBadges: parsed.data.showFlexGridBadges,
          showBoxGuides: parsed.data.showBoxGuides,
        });
      }
    } catch {
      // Ignore malformed stored preferences
    }
    void get();
  },

  resetForTests: () => set({ ...initialState }),
}));

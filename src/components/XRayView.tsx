'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useXRayStore } from '@/src/stores';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Box,
  Check,
  Code2,
  Copy,
  Crosshair,
  Download,
  FileCode2,
  GitCompareArrows,
  Globe,
  Grid3x3,
  Hand,
  Layers,
  LayoutGrid,
  Loader2,
  Microscope,
  Minus,
  MousePointer2,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RotateCw,
  Search,
  Sparkles,
  Square,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { Badge } from '@/src/components/ui/badge';
import { Button } from '@/src/components/ui/button';
import { Card } from '@/src/components/ui/card';
import { Input } from '@/src/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/src/components/ui/select';
import { Separator } from '@/src/components/ui/separator';
import { Tabs, TabsList, TabsTrigger } from '@/src/components/ui/tabs';
import { Toggle } from '@/src/components/ui/toggle';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import { XRayAiPanel } from './xray/XRayAiPanel';
import { XRayBoxModel } from './xray/XRayBoxModel';
import { XRayComparePanel } from './xray/XRayComparePanel';
import { XRayDomTree } from './xray/XRayDomTree';
import { XRayOverlay } from './xray/XRayOverlay';
import { InfiniteCanvas } from './InfiniteCanvas';
import { UnitToggle } from './shared/UnitToggle';
import { useUnit } from './UnitProvider';
import { extractDomSnapshotInPage } from '@/src/utils/xrayDomExtractor';
import {
  buildCombinedSnippet,
  buildElementContextJson,
  buildElementCssBlock,
  buildNodeMap,
  clampPanelWidth,
  filterCssEntries,
  findAncestorChain,
  formatHtml,
  formatNodeLabel,
  hitTestNodeAtPoint,
  isColorCssValue,
  summarizeSnapshot,
} from '@/src/utils/xrayHelpers';
import { cn } from '@/src/lib/utils';
import {
  XRAY_FORWARD_KEYS as FORWARD_KEYS,
  XRAY_INSPECTOR_TABS as INSPECTOR_TABS,
  XRAY_STYLE_SECTIONS as STYLE_SECTIONS,
  XRAY_VIEWPORT_PRESETS as VIEWPORT_PRESETS,
} from '@/src/components/xray/xrayShared';
import type {
  LiveBrowserResponse,
  LiveScrollState,
  XRayBoxBand,
  XRayInspectorTab,
  XRayMode,
  XRayNode,
  XRaySnapshot,
  XRayStyleSection,
} from '@/src/types/xray';

interface XRayViewProps {
  siteCaptureAvailable: boolean;
  initialUrl?: string;
  focusSelector?: string;
  focusMode?: boolean;
  onToggleFocusMode?: () => void;
}

export function XRayView({
  siteCaptureAvailable,
  initialUrl,
  focusSelector,
  focusMode = false,
  onToggleFocusMode,
}: XRayViewProps) {
  const { fmt, fmtPair, convertCss } = useUnit();
  const {
    workspaceMode,
    urlInput,
    viewportId,
    mode,
    inspectorTab,
    styleSection,
    htmlMode,
    cssQuery,
    showDimensions,
    showFlexGridBadges,
    showBoxGuides,
    zoom,
    panelOpen,
    panelWidth,
    aiOpen,
    selectedNodeId,
    hoveredNodeId,
    hoveredBoxBand,
    setWorkspaceMode,
    setUrlInput,
    setViewportId,
    setMode,
    setInspectorTab,
    setStyleSection,
    setHtmlMode,
    setCssQuery,
    setShowDimensions,
    setShowFlexGridBadges,
    setShowBoxGuides,
    setZoom,
    setPanelOpen,
    setPanelWidth,
    setAiOpen,
    setSelectedNodeId,
    setHoveredNodeId,
    setHoveredBoxBand,
    hydratePreferences,
  } = useXRayStore(
    useShallow((s) => ({
      workspaceMode: s.workspaceMode,
      urlInput: s.urlInput,
      viewportId: s.viewportId,
      mode: s.mode,
      inspectorTab: s.inspectorTab,
      styleSection: s.styleSection,
      htmlMode: s.htmlMode,
      cssQuery: s.cssQuery,
      showDimensions: s.showDimensions,
      showFlexGridBadges: s.showFlexGridBadges,
      showBoxGuides: s.showBoxGuides,
      zoom: s.zoom,
      panelOpen: s.panelOpen,
      panelWidth: s.panelWidth,
      aiOpen: s.aiOpen,
      selectedNodeId: s.selectedNodeId,
      hoveredNodeId: s.hoveredNodeId,
      hoveredBoxBand: s.hoveredBoxBand,
      setWorkspaceMode: s.setWorkspaceMode,
      setUrlInput: s.setUrlInput,
      setViewportId: s.setViewportId,
      setMode: s.setMode,
      setInspectorTab: s.setInspectorTab,
      setStyleSection: s.setStyleSection,
      setHtmlMode: s.setHtmlMode,
      setCssQuery: s.setCssQuery,
      setShowDimensions: s.setShowDimensions,
      setShowFlexGridBadges: s.setShowFlexGridBadges,
      setShowBoxGuides: s.setShowBoxGuides,
      setZoom: s.setZoom,
      setPanelOpen: s.setPanelOpen,
      setPanelWidth: s.setPanelWidth,
      setAiOpen: s.setAiOpen,
      setSelectedNodeId: s.setSelectedNodeId,
      setHoveredNodeId: s.setHoveredNodeId,
      setHoveredBoxBand: s.setHoveredBoxBand,
      hydratePreferences: s.hydratePreferences,
    })),
  );

  useEffect(() => {
    hydratePreferences();
  }, [hydratePreferences]);

  useEffect(() => {
    const trimmed = initialUrl?.trim();
    if (trimmed) {
      setUrlInput(trimmed);
      setWorkspaceMode('single');
    }
  }, [initialUrl, setUrlInput, setWorkspaceMode]);

  const [snapshot, setSnapshot] = useState<XRaySnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [error, setError] = useState('');

  // Live interactive browser state
  const [liveSessionId, setLiveSessionId] = useState<string | null>(null);
  const [liveFrameUrl, setLiveFrameUrl] = useState<string>('');
  const [liveTitle, setLiveTitle] = useState('');
  const [liveCurrentUrl, setLiveCurrentUrl] = useState('');
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);
  const [scrollState, setScrollState] = useState<LiveScrollState>({
    scrollX: 0,
    scrollY: 0,
    scrollWidth: 1280,
    scrollHeight: 800,
    viewportWidth: 1280,
    viewportHeight: 800,
  });
  const [clickRipple, setClickRipple] = useState<{ x: number; y: number; id: number } | null>(null);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const canvasRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const resizingRef = useRef<{ startX: number; startWidth: number } | null>(null);
  const liveSessionIdRef = useRef<string | null>(null);
  liveSessionIdRef.current = liveSessionId;

  const wheelAccumRef = useRef<{ dx: number; dy: number; x: number; y: number }>({
    dx: 0,
    dy: 0,
    x: 640,
    y: 400,
  });
  const wheelTimerRef = useRef<number | null>(null);
  const wheelInFlightRef = useRef(false);

  const activePreset = useMemo(
    () => VIEWPORT_PRESETS.find((v) => v.id === viewportId) ?? VIEWPORT_PRESETS[0],
    [viewportId],
  );

  const nodeMap = useMemo(
    () => (snapshot ? buildNodeMap(snapshot.nodes) : new Map<number, XRayNode>()),
    [snapshot],
  );

  const selectedNode = selectedNodeId !== null ? (nodeMap.get(selectedNodeId) ?? null) : null;
  const hoveredNode = hoveredNodeId !== null ? (nodeMap.get(hoveredNodeId) ?? null) : null;

  const ancestorChain = useMemo(
    () => (selectedNode ? findAncestorChain(selectedNode.id, nodeMap) : []),
    [selectedNode, nodeMap],
  );

  const elementContextJson = useMemo(
    () => (selectedNode ? buildElementContextJson(selectedNode, nodeMap) : ''),
    [selectedNode, nodeMap],
  );

  // Close live headless Chromium session when leaving Browser X-Ray
  useEffect(() => {
    return () => {
      if (wheelTimerRef.current) window.clearTimeout(wheelTimerRef.current);
      const sid = liveSessionIdRef.current;
      if (sid) {
        fetch('/api/xray/live/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: sid, action: 'close' }),
          keepalive: true,
        }).catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!resizingRef.current) return;
      const delta = resizingRef.current.startX - e.clientX;
      setPanelWidth(clampPanelWidth(resizingRef.current.startWidth + delta));
    };
    const onUp = () => {
      resizingRef.current = null;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  const flashCopied = (key: string) => {
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1400);
  };

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      flashCopied(key);
    } catch {
      // Clipboard API unavailable
    }
  };

  const exportElementJson = () => {
    if (!selectedNode || !elementContextJson) return;
    const blob = new Blob([elementContextJson], { type: 'application/json;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    const safeTag = selectedNode.tag.replace(/[^a-z0-9_-]/gi, '');
    a.download = `xray-${safeTag}-${selectedNode.id}.json`;
    a.click();
    URL.revokeObjectURL(objectUrl);
    flashCopied('json-export');
  };

  const fitZoomForSize = useCallback((docWidth: number) => {
    const container = canvasRef.current;
    if (!container) {
      setZoom(1);
      return;
    }
    const availW = Math.max(280, container.clientWidth - 40);
    const ratio = availW / Math.max(1, docWidth);
    setZoom(Math.min(1, Math.max(0.25, Math.round(ratio * 20) / 20)));
  }, []);

  const applyLiveResponse = useCallback(
    (data: LiveBrowserResponse, shouldFitZoom = false) => {
      setLiveSessionId(data.sessionId);
      setLiveFrameUrl(data.frameDataUrl);
      setLiveTitle(data.title);
      setLiveCurrentUrl(data.url);
      setUrlInput(data.url);
      setCanGoBack(data.canGoBack);
      setCanGoForward(data.canGoForward);
      setScrollState(data.scroll);

      if (data.snapshot) {
        setSnapshot(data.snapshot);
        setSelectedNodeId((prev) => {
          if (prev && data.snapshot!.nodes.some((n) => n.id === prev)) return prev;
          const initial =
            data.snapshot!.nodes.find((n) => ['h1', 'h2', 'main', 'header', 'section'].includes(n.tag)) ??
            data.snapshot!.nodes.find((n) => ['p', 'a', 'button', 'nav'].includes(n.tag)) ??
            data.snapshot!.nodes[0];
          return initial?.id ?? null;
        });
      }

      if (shouldFitZoom) {
        window.requestAnimationFrame(() =>
          fitZoomForSize(data.scroll.viewportWidth || activePreset.width),
        );
      }
    },
    [fitZoomForSize, activePreset.width],
  );

  const sendLiveAction = useCallback(
    async (
      payload: Record<string, unknown>,
      options: { showBusy?: boolean; fitZoom?: boolean } = {},
    ) => {
      const sid = liveSessionIdRef.current;
      if (!sid) return null;
      if (options.showBusy) setBusyAction(true);
      setError('');
      try {
        const res = await fetch('/api/xray/live/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: sid, ...payload }),
        });
        const data = (await res.json()) as LiveBrowserResponse;
        if (!res.ok || !data.ok) {
          throw new Error(data.error || 'Live browser action failed.');
        }
        applyLiveResponse(data, options.fitZoom);
        return data;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Live browser action failed.';
        setError(msg);
        if (msg.toLowerCase().includes('expired') || msg.toLowerCase().includes('closed')) {
          setLiveSessionId(null);
        }
        return null;
      } finally {
        if (options.showBusy) setBusyAction(false);
      }
    },
    [applyLiveResponse],
  );

  const startLiveBrowser = useCallback(
    async (targetUrl?: string) => {
      const url = (targetUrl ?? urlInput).trim();
      if (!url) {
        setError('Enter a website URL to open.');
        return;
      }
      setLoading(true);
      setError('');

      // If a live session is already active, navigate it cleanly instead of relaunching Chrome
      if (liveSessionIdRef.current) {
        const navigated = await sendLiveAction(
          { action: 'goto', url, includeDom: true },
          { showBusy: false, fitZoom: false },
        );
        setLoading(false);
        if (navigated) {
          setMode('browse');
          return;
        }
      }

      try {
        const res = await fetch('/api/xray/live/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url,
            width: activePreset.width,
            height: activePreset.height,
          }),
        });
        const data = (await res.json()) as LiveBrowserResponse;
        if (!res.ok || !data.ok) {
          throw new Error(data.error || 'Failed to launch live browser view.');
        }
        setHoveredNodeId(null);
        setMode('browse');
        applyLiveResponse(data, true);
        setPanelOpen(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to start live browser view.');
      } finally {
        setLoading(false);
      }
    },
    [urlInput, activePreset, sendLiveAction, applyLiveResponse],
  );

  const stopLiveBrowser = useCallback(async () => {
    const sid = liveSessionIdRef.current;
    setLiveSessionId(null);
    if (!sid) return;
    await fetch('/api/xray/live/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sid, action: 'close' }),
    }).catch(() => {});
  }, []);

  const inspectCurrentApp = useCallback(() => {
    void stopLiveBrowser();
    setLiveFrameUrl('');
    setError('');
    const start = performance.now();
    try {
      const extracted = extractDomSnapshotInPage({
        maxNodes: 650,
        maxHtmlLength: 10000,
        ignoreAttribute: 'data-xray-ignore',
      });
      const liveSnap: XRaySnapshot = {
        ...extracted,
        source: 'live-app',
        durationMs: Math.max(1, Math.round(performance.now() - start)),
      };
      setSnapshot(liveSnap);
      setHoveredNodeId(null);
      const initial =
        liveSnap.nodes.find((n) => ['header', 'nav', 'main', 'aside'].includes(n.tag)) ??
        liveSnap.nodes[0];
      setSelectedNodeId(initial?.id ?? null);
      setPanelOpen(true);
      setMode('xray');
      window.requestAnimationFrame(() => fitZoomForSize(liveSnap.documentSize.width));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read live DOM.');
    }
  }, [stopLiveBrowser, fitZoomForSize]);

  // Switch modes cleanly: entering an inspection mode while live syncs the current viewport DOM!
  const handleModeChange = useCallback(
    (nextMode: XRayMode) => {
      setMode(nextMode);
      setHoveredNodeId(null);
      if (nextMode !== 'browse' && liveSessionIdRef.current) {
        void sendLiveAction({ action: 'inspect', includeDom: true }, { showBusy: true });
      }
      if (nextMode === 'browse' && surfaceRef.current) {
        surfaceRef.current.focus();
      }
    },
    [sendLiveAction],
  );

  // Resize live headless Chromium viewport when preset dropdown changes
  const handleViewportChange = (nextId: string) => {
    setViewportId(nextId);
    const preset = VIEWPORT_PRESETS.find((v) => v.id === nextId);
    if (preset && liveSessionIdRef.current) {
      void sendLiveAction(
        { action: 'resize', width: preset.width, height: preset.height, includeDom: true },
        { showBusy: true, fitZoom: true },
      );
    }
  };

  // Throttled real mouse-wheel scrolling over the live browser viewport
  const flushWheel = useCallback(async () => {
    if (wheelInFlightRef.current || !liveSessionIdRef.current) return;
    const { dx, dy, x, y } = wheelAccumRef.current;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    wheelAccumRef.current = { dx: 0, dy: 0, x, y };
    wheelInFlightRef.current = true;
    try {
      await sendLiveAction({ action: 'scroll', deltaX: dx, deltaY: dy, x, y, includeDom: false });
    } finally {
      wheelInFlightRef.current = false;
      if (Math.abs(wheelAccumRef.current.dx) >= 1 || Math.abs(wheelAccumRef.current.dy) >= 1) {
        void flushWheel();
      }
    }
  }, [sendLiveAction]);

  const handleLiveWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!liveSessionId || mode !== 'browse') return;
    e.preventDefault();
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    wheelAccumRef.current.dx += e.deltaX;
    wheelAccumRef.current.dy += e.deltaY;
    wheelAccumRef.current.x = (e.clientX - rect.left) / zoom;
    wheelAccumRef.current.y = (e.clientY - rect.top) / zoom;
    if (wheelTimerRef.current) window.clearTimeout(wheelTimerRef.current);
    wheelTimerRef.current = window.setTimeout(() => {
      void flushWheel();
    }, 40);
  };

  const handleSurfaceKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!liveSessionId || mode !== 'browse') return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (FORWARD_KEYS.has(e.key)) {
      e.preventDefault();
      void sendLiveAction({ action: 'key', key: e.key, includeDom: e.key === 'Enter' });
      return;
    }
    if (e.key.length === 1) {
      e.preventDefault();
      void sendLiveAction({ action: 'type', text: e.key });
    }
  };

  const handleSurfacePointer = (
    e: React.MouseEvent<HTMLDivElement>,
    action: 'hover' | 'select',
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const docX = (e.clientX - rect.left) / zoom;
    const docY = (e.clientY - rect.top) / zoom;

    if (mode === 'browse') {
      if (action === 'select' && liveSessionId) {
        surfaceRef.current?.focus();
        const rippleId = Date.now();
        setClickRipple({ x: docX, y: docY, id: rippleId });
        window.setTimeout(() => {
          setClickRipple((curr) => (curr?.id === rippleId ? null : curr));
        }, 420);
        void sendLiveAction(
          { action: 'click', x: docX, y: docY, includeDom: true },
          { showBusy: true },
        );
      }
      return;
    }

    if (!snapshot) return;
    const hit = hitTestNodeAtPoint(snapshot.nodes, docX, docY);
    if (action === 'hover') {
      setHoveredNodeId(hit?.id ?? null);
    } else if (hit) {
      setSelectedNodeId(hit.id);
      setPanelOpen(true);
      if (mode === 'deep') {
        setInspectorTab('styles');
      }
    }
  };

  const handleStartResize = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    resizingRef.current = { startX: e.clientX, startWidth: panelWidth };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  };

  const surfaceWidth = liveSessionId
    ? scrollState.viewportWidth || activePreset.width
    : snapshot?.documentSize.width || activePreset.width;
  const surfaceHeight = liveSessionId
    ? scrollState.viewportHeight || activePreset.height
    : snapshot?.documentSize.height || activePreset.height;

  const maxScrollY = Math.max(0, scrollState.scrollHeight - scrollState.viewportHeight);
  const canScrollPage = Boolean(liveSessionId && maxScrollY > 4);

  const renderCssTable = (entries: Record<string, string>) => {
    const filtered = filterCssEntries(entries, cssQuery);
    if (filtered.length === 0) {
      return (
        <div className="py-6 text-center text-xs text-muted-foreground">
          {cssQuery ? `No properties matching "${cssQuery}".` : 'No style properties available.'}
        </div>
      );
    }
    return (
      <div className="divide-y divide-border rounded-md border border-border bg-card">
        {filtered.map(([prop, val]) => (
          <div
            key={prop}
            className="grid grid-cols-[minmax(115px,42%)_1fr] gap-2 px-2.5 py-1.5 font-mono text-[11px] items-start hover:bg-muted/40"
          >
            <span className="text-primary break-all">{prop}</span>
            <span className="flex items-center gap-1.5 text-foreground break-all min-w-0">
              {isColorCssValue(val) && (
                <span
                  className="inline-block size-2.5 rounded-xs border border-border shrink-0"
                  style={{ backgroundColor: val }}
                  aria-hidden="true"
                />
              )}
              <span>{convertCss(val)}</span>
            </span>
          </div>
        ))}
      </div>
    );
  };

  const renderInspectorContent = () => {
    if (!selectedNode) {
      return (
        <div className="flex flex-col items-center justify-center gap-2 py-12 px-4 text-center text-xs text-muted-foreground">
          <Crosshair className="size-6 text-muted-foreground/60" aria-hidden="true" />
          <p>
            {liveSessionId && mode === 'browse'
              ? 'Switch to Select, X-Ray, or Deep Inspect mode to inspect elements on the current view.'
              : 'Hover and click any element on the canvas to inspect it.'}
          </p>
        </div>
      );
    }

    switch (inspectorTab) {
      case 'overview': {
        const attrEntries = Object.entries(selectedNode.attributes);
        return (
          <div className="space-y-4">
            <Card className="p-3 gap-2.5 shadow-none bg-muted/35">
              <div className="flex items-center justify-between gap-2">
                <div className="font-mono text-xs font-semibold text-primary truncate">
                  {formatNodeLabel(selectedNode)}
                </div>
                <span className="font-mono text-[11px] text-muted-foreground shrink-0 tabular-nums">
                  {fmtPair(selectedNode.rect.width, selectedNode.rect.height)}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <Badge variant="secondary" className="font-mono text-[10px] px-1.5 py-0 h-5">
                  {selectedNode.layout.display}
                </Badge>
                <Badge variant="secondary" className="font-mono text-[10px] px-1.5 py-0 h-5">
                  {selectedNode.layout.position}
                </Badge>
                {selectedNode.layout.isFlex && (
                  <Badge variant="secondary" className="font-mono text-[10px] px-1.5 py-0 h-5 bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800/70">
                    flex
                  </Badge>
                )}
                {selectedNode.layout.isGrid && (
                  <Badge variant="secondary" className="font-mono text-[10px] px-1.5 py-0 h-5 bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200 dark:bg-fuchsia-950/60 dark:text-fuchsia-300 dark:border-fuchsia-800/70">
                    grid
                  </Badge>
                )}
                {selectedNode.reactMeta?.componentName && (
                  <Badge variant="info" className="font-mono text-[10px] px-1.5 py-0 h-5">
                    &lt;{selectedNode.reactMeta.componentName}&gt;
                  </Badge>
                )}
                {selectedNode.inShadowRoot && (
                  <Badge variant="secondary" className="font-mono text-[10px] px-1.5 py-0 h-5 bg-teal-50 text-teal-700 border-teal-200">
                    Shadow DOM
                  </Badge>
                )}
                {selectedNode.inIframe && (
                  <Badge variant="warning" className="font-mono text-[10px] px-1.5 py-0 h-5">
                    iframe
                  </Badge>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <code className="flex-1 min-w-0 truncate rounded-md bg-card px-2 py-1 font-mono text-[11px] text-foreground border border-border">
                  {selectedNode.selector}
                </code>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-xs"
                  onClick={() => void copyText(selectedNode.selector, 'selector')}
                  aria-label="Copy CSS selector"
                  className="size-7 shrink-0"
                >
                  {copiedKey === 'selector' ? (
                    <Check className="size-3.5 text-emerald-700 dark:text-emerald-400" />
                  ) : (
                    <Copy className="size-3.5" />
                  )}
                </Button>
              </div>
            </Card>

            <div className="space-y-2">
              <div className="text-xs font-medium text-muted-foreground">Export &amp; Copy</div>
              <div className="grid grid-cols-2 gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void copyText(formatHtml(selectedNode.outerHTML), 'html')}
                  className="h-8 text-xs"
                >
                  {copiedKey === 'html' ? (
                    <Check className="size-3.5 text-emerald-700 dark:text-emerald-400" />
                  ) : (
                    <Copy className="size-3.5 text-muted-foreground" />
                  )}
                  Copy HTML
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void copyText(convertCss(buildElementCssBlock(selectedNode, true)), 'css')}
                  className="h-8 text-xs"
                >
                  {copiedKey === 'css' ? (
                    <Check className="size-3.5 text-emerald-700 dark:text-emerald-400" />
                  ) : (
                    <Copy className="size-3.5 text-muted-foreground" />
                  )}
                  Copy CSS
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void copyText(buildCombinedSnippet(selectedNode), 'combined')}
                  className="h-8 text-xs"
                >
                  {copiedKey === 'combined' ? (
                    <Check className="size-3.5 text-emerald-700 dark:text-emerald-400" />
                  ) : (
                    <FileCode2 className="size-3.5 text-muted-foreground" />
                  )}
                  HTML + CSS
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={exportElementJson}
                  className="h-8 text-xs"
                >
                  {copiedKey === 'json-export' ? (
                    <Check className="size-3.5 text-emerald-700 dark:text-emerald-400" />
                  ) : (
                    <Download className="size-3.5 text-muted-foreground" />
                  )}
                  Export JSON
                </Button>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setAiOpen(true)}
                className="w-full h-8 text-xs bg-accent text-accent-foreground hover:bg-accent/80 border border-primary/20"
              >
                <Sparkles className="size-3.5 text-primary" />
                Explain, Debug or Recreate with AI
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-2 font-mono text-xs">
              <Card className="p-2.5 gap-0.5 shadow-none bg-muted/40">
                <div className="font-sans text-[11px] text-muted-foreground">Size</div>
                <div className="text-foreground font-medium tabular-nums">
                  {fmtPair(selectedNode.rect.width, selectedNode.rect.height, ' × ')}
                </div>
              </Card>
              <Card className="p-2.5 gap-0.5 shadow-none bg-muted/40">
                <div className="font-sans text-[11px] text-muted-foreground">Position</div>
                <div className="text-foreground font-medium tabular-nums">
                  x: {fmt(selectedNode.rect.x, { includeUnit: false })} · y: {fmt(selectedNode.rect.y)}
                </div>
              </Card>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-muted-foreground">
                Attributes ({attrEntries.length})
              </div>
              {attrEntries.length === 0 ? (
                <Card className="p-3 shadow-none bg-muted/25 text-xs text-muted-foreground">
                  No HTML attributes on this element.
                </Card>
              ) : (
                <div className="divide-y divide-border rounded-md border border-border bg-card">
                  {attrEntries.map(([k, v]) => (
                    <div
                      key={k}
                      className="grid grid-cols-[minmax(90px,36%)_1fr] gap-2 px-2.5 py-1.5 font-mono text-[11px]"
                    >
                      <span className="text-amber-700 dark:text-amber-400 break-all">{k}</span>
                      <span className="text-emerald-700 dark:text-emerald-400 break-all">{v || '""'}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      }

      case 'html': {
        const raw = htmlMode === 'outer' ? selectedNode.outerHTML : selectedNode.innerHTML;
        const formatted = formatHtml(raw);
        return (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <ToggleGroup
                type="single"
                value={htmlMode}
                onValueChange={(val) => {
                  if (val === 'outer' || val === 'inner') setHtmlMode(val);
                }}
                aria-label="HTML mode"
                className="inline-flex rounded-md border border-border bg-muted/60 p-0.5 gap-0"
              >
                <ToggleGroupItem
                  value="outer"
                  variant="default"
                  size="sm"
                  className="h-6 rounded-sm px-2.5 py-1 text-[11px] font-medium data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-xs"
                >
                  outerHTML
                </ToggleGroupItem>
                <ToggleGroupItem
                  value="inner"
                  variant="default"
                  size="sm"
                  className="h-6 rounded-sm px-2.5 py-1 text-[11px] font-medium data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-xs"
                >
                  innerHTML
                </ToggleGroupItem>
              </ToggleGroup>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => void copyText(formatted, 'html-tab')}
                className="h-7 px-2.5"
              >
                {copiedKey === 'html-tab' ? (
                  <>
                    <Check className="size-3 text-emerald-700 dark:text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="size-3 text-muted-foreground" />
                    Copy
                  </>
                )}
              </Button>
            </div>
            <pre className="rounded-md border border-border bg-muted/40 p-3 overflow-x-auto font-mono text-[11px] leading-relaxed text-foreground whitespace-pre max-h-[540px]">
              {formatted || '<!-- empty element -->'}
            </pre>
          </div>
        );
      }

      case 'styles': {
        return (
          <div className="space-y-2.5">
            <div className="relative">
              <Search className="size-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                type="text"
                value={cssQuery}
                onChange={(e) => setCssQuery(e.target.value)}
                placeholder="Search CSS property or value..."
                aria-label="Search CSS properties"
                className="h-8 pl-8 text-xs"
              />
            </div>

            <ToggleGroup
              type="single"
              value={styleSection}
              onValueChange={(val) => {
                if (val) setStyleSection(val as typeof styleSection);
              }}
              aria-label="Style section"
              className="flex flex-wrap gap-1 w-full justify-start border-b border-border pb-2 rounded-none"
            >
              {STYLE_SECTIONS.map((sec) => {
                const count =
                  sec.id === 'rules'
                    ? selectedNode.matchedRules.length
                    : sec.id === 'inherited'
                      ? selectedNode.inheritedStyles.length
                      : sec.id === 'variables'
                        ? Object.keys(selectedNode.cssVariables).length
                        : sec.id === 'before'
                          ? selectedNode.pseudoBefore ? 1 : 0
                          : sec.id === 'after'
                            ? selectedNode.pseudoAfter ? 1 : 0
                            : undefined;
                return (
                  <ToggleGroupItem
                    key={sec.id}
                    value={sec.id}
                    variant="default"
                    size="sm"
                    className="h-6 rounded-md px-2 py-1 text-[11px] font-medium border border-transparent data-[state=on]:bg-accent data-[state=on]:text-accent-foreground data-[state=on]:border-primary/25"
                  >
                    {sec.label}
                    {count !== undefined ? ` (${count})` : ''}
                  </ToggleGroupItem>
                );
              })}
            </ToggleGroup>

            {styleSection === 'computed' && renderCssTable(selectedNode.computedStyles)}
            {styleSection === 'variables' && renderCssTable(selectedNode.cssVariables)}

            {styleSection === 'before' &&
              (selectedNode.pseudoBefore ? (
                <div className="space-y-2">
                  <div className="rounded-md border border-border bg-muted/40 px-2.5 py-1.5 font-mono text-[11px]">
                    <span className="text-primary">content: </span>
                    <span className="text-emerald-700 dark:text-emerald-400">{selectedNode.pseudoBefore.content}</span>
                  </div>
                  {renderCssTable(selectedNode.pseudoBefore.styles)}
                </div>
              ) : (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  No active <code className="font-mono">::before</code> pseudo-element.
                </div>
              ))}

            {styleSection === 'after' &&
              (selectedNode.pseudoAfter ? (
                <div className="space-y-2">
                  <div className="rounded-md border border-border bg-muted/40 px-2.5 py-1.5 font-mono text-[11px]">
                    <span className="text-primary">content: </span>
                    <span className="text-emerald-700 dark:text-emerald-400">{selectedNode.pseudoAfter.content}</span>
                  </div>
                  {renderCssTable(selectedNode.pseudoAfter.styles)}
                </div>
              ) : (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  No active <code className="font-mono">::after</code> pseudo-element.
                </div>
              ))}

            {styleSection === 'inherited' &&
              (selectedNode.inheritedStyles.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  No inherited styles recorded.
                </div>
              ) : (
                <div className="divide-y divide-border rounded-md border border-border bg-card">
                  {selectedNode.inheritedStyles
                    .filter((item) => {
                      const q = cssQuery.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        item.property.toLowerCase().includes(q) ||
                        item.value.toLowerCase().includes(q) ||
                        item.sourceSelector.toLowerCase().includes(q)
                      );
                    })
                    .map((item) => (
                      <div key={item.property} className="px-2.5 py-1.5 font-mono text-[11px] space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-primary">{item.property}</span>
                          <span className="text-[10px] text-muted-foreground truncate">
                            from {item.sourceSelector}
                          </span>
                        </div>
                        <div className="text-foreground break-all">{item.value}</div>
                      </div>
                    ))}
                </div>
              ))}

            {styleSection === 'rules' &&
              (selectedNode.matchedRules.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  No accessible stylesheet rules matched (cross-origin stylesheets are restricted by the browser).
                </div>
              ) : (
                <div className="space-y-2">
                  {selectedNode.matchedRules.map((rule, idx) => (
                    <div
                      key={`${rule.selector}-${idx}`}
                      className="rounded-md border border-border bg-card overflow-hidden"
                    >
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-border bg-muted/50 font-mono text-[11px]">
                        <span className="text-foreground font-medium truncate">{rule.selector}</span>
                        <span className="text-[10px] text-muted-foreground shrink-0">
                          {rule.stylesheet}
                        </span>
                      </div>
                      {rule.media && (
                        <div className="px-2.5 py-1 bg-muted/30 font-mono text-[10px] text-violet-700 dark:text-violet-300 border-b border-border">
                          @media {rule.media}
                        </div>
                      )}
                      <div className="px-2.5 py-1.5 space-y-0.5 font-mono text-[11px]">
                        {Object.entries(rule.declarations).map(([k, v]) => (
                          <div key={k} className="break-all">
                            <span className="text-primary">{k}</span>
                            <span className="text-muted-foreground">: </span>
                            <span className="text-foreground">{v}</span>
                            <span className="text-muted-foreground">;</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ))}
          </div>
        );
      }

      case 'box-model':
        return (
          <XRayBoxModel
            node={selectedNode}
            hoveredBand={hoveredBoxBand}
            onHoverBand={setHoveredBoxBand}
          />
        );

      case 'dom-tree':
        return snapshot ? (
          <div className="h-[460px]">
            <XRayDomTree
              rootNodeId={snapshot.rootNodeId}
              nodeMap={nodeMap}
              selectedNodeId={selectedNodeId}
              onSelectNode={(id) => setSelectedNodeId(id)}
              onHoverNode={setHoveredNodeId}
            />
          </div>
        ) : null;

      case 'layout': {
        const l = selectedNode.layout;
        const rows = (items: Array<[string, string]>) => (
          <div className="divide-y divide-border rounded-md border border-border bg-card font-mono text-[11px]">
            {items.map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                <span className="text-muted-foreground">{k}</span>
                <span className="text-foreground text-right break-all">{v}</span>
              </div>
            ))}
          </div>
        );

        return (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-muted-foreground">Display &amp; Positioning</div>
              {rows([
                ['display', l.display],
                ['position', l.position],
                ['box-sizing', l.boxSizing],
                ['z-index', l.zIndex],
                ['overflow', `${l.overflowX} / ${l.overflowY}`],
                ['inset (T/R/B/L)', `${l.top} / ${l.right} / ${l.bottom} / ${l.left}`],
              ])}
            </div>

            {l.isFlex && (
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-violet-700 dark:text-violet-300">Flexbox Container</div>
                {rows([
                  ['flex-direction', l.flexDirection],
                  ['flex-wrap', l.flexWrap],
                  ['justify-content', l.justifyContent],
                  ['align-items', l.alignItems],
                  ['align-content', l.alignContent],
                  ['gap', l.gap],
                ])}
              </div>
            )}

            {l.isGrid && (
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-fuchsia-700 dark:text-fuchsia-300">CSS Grid Container</div>
                {rows([
                  ['grid-template-columns', l.gridTemplateColumns],
                  ['grid-template-rows', l.gridTemplateRows],
                  ['grid-auto-flow', l.gridAutoFlow],
                  ['row-gap / col-gap', `${l.rowGap} / ${l.columnGap}`],
                ])}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-muted-foreground">Self Placement</div>
              {rows([
                ['flex', l.flex],
                ['align-self', l.alignSelf],
                ['grid-column', l.gridColumn],
                ['grid-row', l.gridRow],
              ])}
            </div>
          </div>
        );
      }

      case 'context': {
        const children = selectedNode.childIds
          .map((id) => nodeMap.get(id))
          .filter((n): n is NonNullable<typeof n> => Boolean(n));
        const siblings = selectedNode.siblingIds
          .map((id) => nodeMap.get(id))
          .filter((n): n is NonNullable<typeof n> => Boolean(n));

        return (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-muted-foreground">
                Ancestor Chain ({ancestorChain.length})
              </div>
              <div className="flex flex-wrap gap-1 rounded-md border border-border bg-muted/25 p-2">
                {ancestorChain.map((anc, i) => (
                  <Button
                    key={anc.id}
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => setSelectedNodeId(anc.id)}
                    onMouseEnter={() => setHoveredNodeId(anc.id)}
                    onMouseLeave={() => setHoveredNodeId(null)}
                    className={cn(
                      'h-6 font-mono text-[11px] px-1.5 py-0.5 rounded-sm',
                      i === ancestorChain.length - 1
                        ? 'bg-accent text-accent-foreground border-primary/30 font-medium'
                        : 'bg-card text-muted-foreground hover:text-foreground hover:bg-muted',
                    )}
                  >
                    {anc.tag}
                    {anc.domId ? `#${anc.domId}` : ''}
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-muted-foreground">
                Direct Children ({children.length})
              </div>
              {children.length === 0 ? (
                <Card className="p-3 shadow-none bg-muted/25 text-xs text-muted-foreground">
                  No direct child elements.
                </Card>
              ) : (
                <div className="divide-y divide-border rounded-md border border-border bg-card">
                  {children.map((ch) => (
                    <Button
                      key={ch.id}
                      type="button"
                      variant="ghost"
                      onClick={() => setSelectedNodeId(ch.id)}
                      onMouseEnter={() => setHoveredNodeId(ch.id)}
                      onMouseLeave={() => setHoveredNodeId(null)}
                      className="h-auto w-full flex items-center justify-between gap-2 rounded-none px-2.5 py-1.5 text-left font-mono text-[11px] font-normal hover:bg-muted/50"
                    >
                      <span className="text-primary truncate">{formatNodeLabel(ch)}</span>
                      <span className="text-muted-foreground shrink-0 tabular-nums">
                        {Math.round(ch.rect.width)}×{Math.round(ch.rect.height)}
                      </span>
                    </Button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-muted-foreground">
                Siblings ({siblings.length})
              </div>
              {siblings.length === 0 ? (
                <Card className="p-3 shadow-none bg-muted/25 text-xs text-muted-foreground">
                  No sibling elements.
                </Card>
              ) : (
                <div className="divide-y divide-border rounded-md border border-border bg-card">
                  {siblings.map((sib) => (
                    <Button
                      key={sib.id}
                      type="button"
                      variant="ghost"
                      onClick={() => setSelectedNodeId(sib.id)}
                      onMouseEnter={() => setHoveredNodeId(sib.id)}
                      onMouseLeave={() => setHoveredNodeId(null)}
                      className="h-auto w-full flex items-center justify-between gap-2 rounded-none px-2.5 py-1.5 text-left font-mono text-[11px] font-normal hover:bg-muted/50"
                    >
                      <span className="text-foreground truncate">{formatNodeLabel(sib)}</span>
                      <span className="text-muted-foreground shrink-0 tabular-nums">
                        {Math.round(sib.rect.width)}×{Math.round(sib.rect.height)}
                      </span>
                    </Button>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      }
    }
  };

  return (
    <div
      data-xray-ignore="true"
      className={cn(
        'flex flex-1 min-h-0 flex-col bg-background text-foreground lg:overflow-hidden',
        focusMode ? 'lg:h-screen' : 'lg:h-[calc(100vh-3.5rem)]',
      )}
    >
      {/* Top browser navigation bar matching SpecDiff */}
      {!focusMode && (
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-card px-3 sm:px-6 py-2 shrink-0">
        <Tabs
          value={workspaceMode}
          onValueChange={(v) => {
            const next = v as 'single' | 'compare';
            setWorkspaceMode(next);
            if (next === 'compare') {
              void stopLiveBrowser();
            }
          }}
          className="shrink-0"
        >
          <TabsList aria-label="Browser X-Ray workspace mode" className="h-8">
            <TabsTrigger value="single" className="h-7 px-2.5 text-xs">
              <Globe className="size-3.5" aria-hidden="true" />
              <span>Single Live</span>
            </TabsTrigger>
            <TabsTrigger value="compare" className="h-7 px-2.5 text-xs">
              <GitCompareArrows className="size-3.5" aria-hidden="true" />
              <span>Compare</span>
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {workspaceMode !== 'compare' && (
          <>
            {liveSessionId && (
              <div className="flex items-center gap-0.5 shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={!canGoBack || busyAction}
                  onClick={() => void sendLiveAction({ action: 'back', includeDom: true }, { showBusy: true })}
                  aria-label="Go back"
                  className="size-8"
                >
                  <ArrowLeft className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={!canGoForward || busyAction}
                  onClick={() => void sendLiveAction({ action: 'forward', includeDom: true }, { showBusy: true })}
                  aria-label="Go forward"
                  className="size-8"
                >
                  <ArrowRight className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={busyAction}
                  onClick={() => void sendLiveAction({ action: 'reload', includeDom: true }, { showBusy: true })}
                  aria-label="Reload page"
                  className="size-8"
                >
                  <RotateCw className={cn('size-3.5', busyAction && 'animate-spin')} />
                </Button>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void startLiveBrowser();
              }}
              className="flex flex-1 min-w-[200px] items-center gap-2"
            >
              <div className="relative flex-1 min-w-0">
                <Globe className="size-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://example.com"
                  aria-label="Website URL for live browsing and inspection"
                  className="h-8 pl-8 font-mono text-xs"
                />
              </div>
              <Button
                type="submit"
                size="sm"
                disabled={loading || !siteCaptureAvailable}
                className="h-8 shrink-0"
              >
                {loading ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Globe className="size-3.5" aria-hidden="true" />
                )}
                <span>{liveSessionId ? 'Go' : 'Open Live'}</span>
              </Button>
              {focusSelector && (
                <code
                  className="hidden xl:inline-flex items-center h-7 px-2 rounded-md border border-primary/30 bg-primary/10 text-[11px] font-mono text-primary max-w-[160px] truncate"
                  title={`Focused selector from Compare: ${focusSelector}`}
                  data-testid="xray-focus-selector"
                >
                  {focusSelector}
                </code>
              )}
              {liveSessionId && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void stopLiveBrowser()}
                  aria-label="End live session"
                  className="h-8 px-2.5 shrink-0"
                >
                  <Square className="size-3 text-rose-600 dark:text-rose-400" />
                  <span className="hidden sm:inline">Stop</span>
                </Button>
              )}
            </form>

            <div className="flex items-center gap-2 shrink-0">
              <Select value={viewportId} onValueChange={handleViewportChange}>
                <SelectTrigger
                  size="sm"
                  aria-label="Browser viewport size"
                  className="bg-background font-mono text-xs"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {VIEWPORT_PRESETS.map((v) => (
                    <SelectItem key={v.id} value={v.id} className="font-mono text-xs">
                      {v.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={inspectCurrentApp}
                className="h-8"
              >
                <Layers className="size-3.5 text-primary" aria-hidden="true" />
                <span className="hidden sm:inline">Inspect This App</span>
                <span className="sm:hidden">Live DOM</span>
              </Button>

            </div>
          </>
        )}
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          onClick={() => setPanelOpen((v) => !v)}
          aria-label={panelOpen ? 'Collapse inspector panel' : 'Expand inspector panel'}
          className="size-8 ml-auto"
        >
          {panelOpen ? (
            <PanelRightClose className="size-4" />
          ) : (
            <PanelRightOpen className="size-4" />
          )}
        </Button>
      </div>
      )}

      {workspaceMode === 'compare' ? (
        <XRayComparePanel
          siteCaptureAvailable={siteCaptureAvailable}
          focusMode={focusMode}
          onToggleFocusMode={onToggleFocusMode}
          inspectorOpen={panelOpen}
          inspectorWidth={panelWidth}
          onInspectorResizeStart={handleStartResize}
        />
      ) : (
      /* Main split workspace: live browser canvas + resizable inspector rail */
      <div className="flex flex-1 min-h-0 flex-col lg:flex-row">
        <div className="relative flex flex-1 min-h-[420px] min-w-0 flex-col bg-muted/30">
          {/* Floating mode & overlay toolbar */}
          {!focusMode && (
          <div className="z-20 mx-3 sm:mx-4 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card/95 px-2.5 py-1.5 shadow-xs backdrop-blur-xs shrink-0">
            <Tabs value={mode} onValueChange={(v) => handleModeChange(v as XRayMode)}>
              <TabsList aria-label="Browser interaction and inspection mode" className="h-8">
                <TabsTrigger value="browse" disabled={!liveSessionId} className="text-xs px-2 sm:px-2.5 h-7">
                  <Hand className="size-3.5" aria-hidden="true" />
                  <span>Browse</span>
                </TabsTrigger>
                <TabsTrigger value="select" className="text-xs px-2 sm:px-2.5 h-7">
                  <MousePointer2 className="size-3.5" aria-hidden="true" />
                  <span>Select</span>
                </TabsTrigger>
                <TabsTrigger value="xray" className="text-xs px-2 sm:px-2.5 h-7">
                  <Grid3x3 className="size-3.5" aria-hidden="true" />
                  <span>X-Ray</span>
                </TabsTrigger>
                <TabsTrigger value="deep" className="text-xs px-2 sm:px-2.5 h-7">
                  <Microscope className="size-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Deep Inspect</span>
                  <span className="sm:hidden">Deep</span>
                </TabsTrigger>
              </TabsList>
            </Tabs>

            <div className="flex flex-wrap items-center gap-1.5">
              {mode !== 'browse' && (
                <>
                  <Toggle
                    pressed={showDimensions}
                    onPressedChange={setShowDimensions}
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-xs data-[state=on]:bg-accent data-[state=on]:text-accent-foreground data-[state=on]:border-primary/30"
                  >
                    Dims
                  </Toggle>
                  <Toggle
                    pressed={showFlexGridBadges}
                    onPressedChange={setShowFlexGridBadges}
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-xs data-[state=on]:bg-accent data-[state=on]:text-accent-foreground data-[state=on]:border-primary/30"
                  >
                    <LayoutGrid className="size-3" aria-hidden="true" />
                    Flex/Grid
                  </Toggle>
                  <UnitToggle testId="xray-unit-toggle" />
                  <Toggle
                    pressed={showBoxGuides}
                    onPressedChange={setShowBoxGuides}
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-xs data-[state=on]:bg-accent data-[state=on]:text-accent-foreground data-[state=on]:border-primary/30"
                  >
                    <Box className="size-3" aria-hidden="true" />
                    Box
                  </Toggle>
                  <Separator orientation="vertical" className="h-5 mx-0.5 hidden sm:block" />
                </>
              )}

              <div className="flex items-center gap-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => setZoom((z) => Math.max(0.25, Math.round((z - 0.1) * 100) / 100))}
                  aria-label="Zoom out"
                >
                  <Minus className="size-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => fitZoomForSize(surfaceWidth)}
                  className="font-mono text-xs tabular-nums min-w-[44px] h-7"
                >
                  {Math.round(zoom * 100)}%
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => setZoom((z) => Math.min(2, Math.round((z + 0.1) * 100) / 100))}
                  aria-label="Zoom in"
                >
                  <Plus className="size-3.5" />
                </Button>
              </div>
            </div>
          </div>
          )}

          {error && (
            <div className="mx-3 sm:mx-4 mt-2 shrink-0">
              <Alert variant="destructive" className="py-2.5">
                <AlertCircle className="size-4" />
                <AlertDescription className="text-xs">{error}</AlertDescription>
              </Alert>
            </div>
          )}

          {/* Canvas area — Figma-like infinite pan/zoom workbench */}
          <InfiniteCanvas
            viewportRef={canvasRef}
            applyCssScale={false}
            autoFit={false}
            zoom={zoom}
            onZoomChange={setZoom}
            onFitRequest={() => fitZoomForSize(surfaceWidth)}
            enableKeyboardShortcuts={!(mode === 'browse' && liveSessionId)}
            allowWheelPan={!(mode === 'browse' && liveSessionId)}
            focusMode={focusMode}
            onToggleFocusMode={onToggleFocusMode}
            hudStart={
              focusMode ? (
                <ToggleGroup
                  type="single"
                  value={mode}
                  onValueChange={(val) => {
                    if (val) handleModeChange(val as typeof mode);
                  }}
                  aria-label="Browser interaction and inspection mode"
                  className="flex items-center gap-0.5 rounded-md bg-muted/80 p-0.5"
                >
                  {(
                    [
                      { id: 'browse', label: 'Browse', icon: Hand, disabled: !liveSessionId },
                      { id: 'select', label: 'Select', icon: MousePointer2, disabled: false },
                      { id: 'xray', label: 'X-Ray', icon: Grid3x3, disabled: false },
                      { id: 'deep', label: 'Deep', icon: Microscope, disabled: false },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    return (
                      <ToggleGroupItem
                        key={item.id}
                        value={item.id}
                        variant="default"
                        size="sm"
                        disabled={item.disabled}
                        aria-label={item.label}
                        title={item.label}
                        className="h-6 gap-1 rounded px-1.5 text-[11px] data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-xs"
                      >
                        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                        <span className="hidden md:inline">{item.label}</span>
                      </ToggleGroupItem>
                    );
                  })}
                </ToggleGroup>
              ) : undefined
            }
            minHeightClass="min-h-[340px]"
            contentClassName="p-3 sm:p-5 pb-20"
          >
            {loading ? (
              <div className="flex h-full min-h-[280px] flex-col items-center justify-center gap-3 text-muted-foreground">
                <Loader2 className="size-6 animate-spin text-primary" />
                <div className="text-sm font-medium text-foreground">
                  Launching live browser view...
                </div>
                <div className="text-xs font-mono">{urlInput}</div>
              </div>
            ) : !liveFrameUrl && !snapshot ? (
              <div className="flex h-full min-h-[300px] flex-col items-center justify-center gap-4 text-center px-4">
                <div className="flex size-12 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                  <Code2 className="size-6" aria-hidden="true" />
                </div>
                <div className="space-y-1.5 max-w-md">
                  <h2 className="font-display text-lg font-bold tracking-tight text-foreground">
                    Live Browser View &amp; Deep Inspector
                  </h2>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Open any live website to scroll, click links, navigate back/forward, and type
                    interactively—then switch to Select, X-Ray, or Deep Inspect at any moment to
                    inspect elements, styles, box model, and DOM hierarchy.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button
                    type="button"
                    disabled={!siteCaptureAvailable}
                    onClick={() => void startLiveBrowser('https://example.com')}
                    size="sm"
                  >
                    <Globe className="size-3.5" />
                    Open example.com Live
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-start gap-2.5">
                {/* Compact status & scroll bar */}
                <div className="flex w-full flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    {liveSessionId && (
                      <Badge variant="success" className="text-[10px] px-1.5 py-0 h-5 shrink-0">
                        Live
                      </Badge>
                    )}
                    <span className="font-semibold text-foreground truncate max-w-[260px]">
                      {liveTitle || snapshot?.title}
                    </span>
                    {snapshot && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[11px]">{summarizeSnapshot(snapshot)}</span>
                      </>
                    )}
                    {liveCurrentUrl && (
                      <span className="font-mono text-[11px] truncate max-w-[260px] hidden xl:inline">
                        {liveCurrentUrl}
                      </span>
                    )}
                    {busyAction && (
                      <Loader2 className="size-3.5 animate-spin text-primary shrink-0" aria-label="Updating live view" />
                    )}
                  </div>

                  {canScrollPage && (
                    <div className="flex items-center gap-1 font-mono text-[11px] tabular-nums shrink-0">
                      <span className="text-muted-foreground mr-1">
                        {scrollState.scrollY}/{maxScrollY}px
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-xs"
                        aria-label="Scroll up"
                        disabled={scrollState.scrollY <= 0}
                        onClick={() =>
                          void sendLiveAction({
                            action: 'scroll',
                            scrollToY: Math.max(0, scrollState.scrollY - Math.round(scrollState.viewportHeight * 0.7)),
                            includeDom: mode !== 'browse',
                          })
                        }
                        className="size-6"
                      >
                        <ArrowUp className="size-3" />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-xs"
                        aria-label="Scroll down"
                        disabled={scrollState.scrollY >= maxScrollY}
                        onClick={() =>
                          void sendLiveAction({
                            action: 'scroll',
                            scrollToY: Math.min(maxScrollY, scrollState.scrollY + Math.round(scrollState.viewportHeight * 0.7)),
                            includeDom: mode !== 'browse',
                          })
                        }
                        className="size-6"
                      >
                        <ArrowDown className="size-3" />
                      </Button>
                    </div>
                  )}
                </div>

                {/* Scaled interactive browser surface */}
                <div
                  className="relative overflow-hidden rounded-lg border border-border bg-card shadow-sm"
                  style={{
                    width: Math.max(1, surfaceWidth * zoom),
                    height: Math.max(1, surfaceHeight * zoom),
                  }}
                >
                  <div
                    ref={surfaceRef}
                    tabIndex={mode === 'browse' && liveSessionId ? 0 : -1}
                    data-testid="xray-inspection-surface"
                    onWheel={handleLiveWheel}
                    onKeyDown={handleSurfaceKeyDown}
                    onMouseMove={(e) => handleSurfacePointer(e, 'hover')}
                    onMouseLeave={() => setHoveredNodeId(null)}
                    onClick={(e) => handleSurfacePointer(e, 'select')}
                    className={cn(
                      'relative origin-top-left outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                      mode === 'browse' && liveSessionId ? 'cursor-pointer' : 'cursor-crosshair',
                    )}
                    style={{
                      width: surfaceWidth,
                      height: surfaceHeight,
                      transform: `scale(${zoom})`,
                    }}
                  >
                    {(liveFrameUrl || snapshot?.screenshotDataUrl) && (
                      <img
                        src={liveFrameUrl || snapshot?.screenshotDataUrl}
                        alt={`Live browser view of ${liveTitle || snapshot?.title || urlInput}`}
                        draggable={false}
                        className="block w-full h-full object-cover object-top select-none pointer-events-none"
                      />
                    )}

                    {/* Subtle click ripple in Browse mode */}
                    {clickRipple && mode === 'browse' && (
                      <div
                        className="pointer-events-none absolute size-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary bg-primary/20 animate-ping"
                        style={{ left: clickRipple.x, top: clickRipple.y }}
                        aria-hidden="true"
                      />
                    )}

                    {/* X-Ray overlay shown in Select / X-Ray / Deep Inspect modes */}
                    {mode !== 'browse' && snapshot && (
                      <XRayOverlay
                        snapshot={snapshot}
                        mode={mode}
                        selectedNode={selectedNode}
                        hoveredNode={hoveredNode}
                        hoveredBoxBand={hoveredBoxBand}
                        showDimensions={showDimensions}
                        showFlexGridBadges={showFlexGridBadges}
                        showBoxGuides={showBoxGuides}
                      />
                    )}
                  </div>
                </div>

                {liveSessionId && mode === 'browse' && (
                  <p className="text-[11px] text-muted-foreground">
                    Scroll with your mouse wheel or arrows, click links/buttons to navigate, or click directly into an input and type. Switch to{' '}
                    <span className="font-medium text-foreground">Select</span>,{' '}
                    <span className="font-medium text-foreground">X-Ray</span>, or{' '}
                    <span className="font-medium text-foreground">Deep Inspect</span> to inspect the current view.
                  </p>
                )}

                {snapshot && snapshot.warnings.length > 0 && (
                  <div className="space-y-1 pt-1">
                    {snapshot.warnings.map((w, i) => (
                      <p key={i} className="text-[11px] text-amber-700 dark:text-amber-400 font-mono">
                        Note: {w}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </InfiniteCanvas>
        </div>

        {/* Desktop resize handle */}
        {panelOpen && !focusMode && (
          <div
            onMouseDown={handleStartResize}
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize inspector panel"
            className="hidden lg:block w-1 shrink-0 cursor-col-resize bg-border hover:bg-primary/50 transition-colors"
          />
        )}

        {/* Right: Resizable & Collapsible 7-tab Inspector Rail */}
        {panelOpen && !focusMode && (
          <aside
            className="flex flex-col border-t lg:border-t-0 lg:border-l border-border bg-card shrink-0 min-h-[340px] lg:min-h-0 max-h-[60vh] lg:max-h-none w-full lg:w-[var(--xray-panel-w)]"
            style={{ ['--xray-panel-w' as string]: `${panelWidth}px` }}
          >
            <div className="flex items-center border-b border-border bg-card shrink-0">
              <Tabs
                value={inspectorTab}
                onValueChange={(val) => setInspectorTab(val as typeof inspectorTab)}
                className="flex-1 min-w-0 gap-0"
              >
                <TabsList className="h-auto w-full justify-start overflow-x-auto rounded-none bg-transparent px-1.5 pt-1 pb-0 gap-0.5">
                  {INSPECTOR_TABS.map((tab) => (
                    <TabsTrigger
                      key={tab.id}
                      value={tab.id}
                      className="whitespace-nowrap rounded-none border-b-2 border-transparent px-2 py-1.5 text-[11px] font-medium shrink-0 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-foreground"
                    >
                      {tab.label}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
              <div className="flex items-center px-2 border-l border-border shrink-0">
                <Button
                  type="button"
                  variant={aiOpen ? 'default' : 'outline'}
                  size="xs"
                  onClick={() => setAiOpen((v) => !v)}
                  aria-pressed={aiOpen}
                  className="h-6 px-2 text-[11px]"
                >
                  <Sparkles className="size-3" />
                  AI
                </Button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-3.5">
              {renderInspectorContent()}
            </div>

            {aiOpen && (
              <div className="h-[300px] shrink-0">
                <XRayAiPanel
                  selectedNode={selectedNode}
                  pageUrl={liveCurrentUrl || snapshot?.url || urlInput}
                  elementContextJson={elementContextJson}
                  onClose={() => setAiOpen(false)}
                />
              </div>
            )}
          </aside>
        )}
      </div>
      )}
    </div>
  );
}

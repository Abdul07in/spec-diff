'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  Columns2,
  Copy,
  Download,
  FileCode2,
  Frame,
  GitCompareArrows,
  Grid3x3,
  ImageUp,
  Layers,
  Link2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Minus,
  Play,
  Plus,
  RotateCw,
  ScanLine,
  Search,
  SlidersHorizontal,
  Sparkles,
  Square,
  X,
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
import { Slider } from '@/src/components/ui/slider';
import { Tabs, TabsList, TabsTrigger } from '@/src/components/ui/tabs';
import { Toggle } from '@/src/components/ui/toggle';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import { XRayAiPanel } from './XRayAiPanel';
import { XRayBoxModel } from './XRayBoxModel';
import { XRayDomTree } from './XRayDomTree';
import { XRayOverlay } from './XRayOverlay';
import { InfiniteCanvas } from '../InfiniteCanvas';
import {
  ComparisonModeSwitcher,
  ComparisonStatusShell,
  DiffScanlineOverlay,
  SplitDividerHandle,
  SplitStageHeader,
  useSplitDrag,
} from '../shared/ComparisonPrimitives';
import { FixPromptDialog } from '../shared/FixPromptDialog';
import { UnitToggle } from '../shared/UnitToggle';
import { useUnit } from '../UnitProvider';
import type { FixPromptDomChange } from '@/src/utils/fixPromptBuilder';
import { compareXRaySnapshots, type XRayDiffReport } from '@/src/utils/xrayDiff';
import {
  buildCombinedSnippet,
  buildElementContextJson,
  buildElementCssBlock,
  buildNodeMap,
  filterCssEntries,
  findAncestorChain,
  formatHtml,
  formatNodeLabel,
  hitTestNodeAtPoint,
  isColorCssValue,
} from '@/src/utils/xrayHelpers';
import { cn } from '@/src/lib/utils';
import {
  DEFAULT_DIFF_OPTIONS,
  HIGHLIGHT_COLORS,
  type ComparisonMode,
  type DiffRegion,
} from '@/src/types/diff';
import {
  closeLiveSessionBeacon,
  XRAY_COMPARE_STYLE_SECTIONS as STYLE_SECTIONS,
  XRAY_VIEWPORT_PRESETS as VIEWPORT_PRESETS,
} from './xrayShared';
import type {
  LiveBrowserResponse,
  XRayBoxBand,
  XRayNode,
  XRaySnapshot,
  XRayStyleSection,
} from '@/src/types/xray';

type CompareSourceMode = 'site-vs-site' | 'site-vs-figma';
type CompareStage = 'idle' | 'loading-live' | 'live' | 'comparing' | 'ready';
type DiffKindFilter = 'all' | 'changed' | 'added' | 'removed';
type CompareInspectorTab =
  | 'diffs'
  | 'overview'
  | 'html'
  | 'styles'
  | 'box-model'
  | 'dom-tree'
  | 'layout'
  | 'context';

interface XRayComparePanelProps {
  siteCaptureAvailable: boolean;
  focusMode?: boolean;
  onToggleFocusMode?: () => void;
  inspectorOpen: boolean;
  inspectorWidth: number;
  onInspectorResizeStart: (event: MouseEvent<HTMLDivElement>) => void;
}

interface LiveSlot {
  sessionId: string;
  frameUrl: string;
  url: string;
  title: string;
  width: number;
  height: number;
  busy: boolean;
}

const INSPECTOR_TABS: { id: CompareInspectorTab; label: string }[] = [
  { id: 'diffs', label: 'Diffs' },
  { id: 'overview', label: 'Info' },
  { id: 'html', label: 'HTML' },
  { id: 'styles', label: 'Styles' },
  { id: 'box-model', label: 'Box' },
  { id: 'dom-tree', label: 'DOM' },
  { id: 'layout', label: 'Layout' },
  { id: 'context', label: 'Ctx' },
];

const DOM_DIFF_PAGE_SIZE = 30;
const LIVE_POLL_INTERVAL_MS = 1800;

export function XRayComparePanel({
  siteCaptureAvailable,
  focusMode = false,
  onToggleFocusMode,
  inspectorOpen,
  inspectorWidth,
  onInspectorResizeStart,
}: XRayComparePanelProps) {
  const { fmtPair, fmtCoords, convertCss } = useUnit();
  const [sourceMode, setSourceMode] = useState<CompareSourceMode>('site-vs-site');
  const [viewportId, setViewportId] = useState('1280');
  const [stage, setStage] = useState<CompareStage>('idle');

  const [baselineUrl, setBaselineUrl] = useState('https://example.com');
  const [targetUrl, setTargetUrl] = useState('https://example.com');
  const [figmaUrl, setFigmaUrl] = useState('');
  const [figmaDataUrl, setFigmaDataUrl] = useState('');
  const [figmaLabel, setFigmaLabel] = useState('');
  const [importingFigma, setImportingFigma] = useState(false);

  const [error, setError] = useState('');

  // Live preview sessions (active while user waits for SPA loaders to finish)
  const [baseLive, setBaseLive] = useState<LiveSlot | null>(null);
  const [targetLive, setTargetLive] = useState<LiveSlot | null>(null);
  const baseLiveRef = useRef<LiveSlot | null>(null);
  const targetLiveRef = useRef<LiveSlot | null>(null);
  baseLiveRef.current = baseLive;
  targetLiveRef.current = targetLive;
  const pollBusyRef = useRef(false);

  // Frozen comparison result
  const [baselineSnap, setBaselineSnap] = useState<XRaySnapshot | null>(null);
  const [targetSnap, setTargetSnap] = useState<XRaySnapshot | null>(null);
  const [baselineImg, setBaselineImg] = useState('');
  const [targetImg, setTargetImg] = useState('');
  const [diffImg, setDiffImg] = useState('');
  const [diffWidth, setDiffWidth] = useState(1280);
  const [diffHeight, setDiffHeight] = useState(800);
  const [matchPercent, setMatchPercent] = useState<number | null>(null);
  const [mismatchPercent, setMismatchPercent] = useState<number | null>(null);
  const [regions, setRegions] = useState<DiffRegion[]>([]);
  const [domDiff, setDomDiff] = useState<XRayDiffReport | null>(null);
  const [resultSourceMode, setResultSourceMode] = useState<CompareSourceMode>('site-vs-site');
  const [resultBaselineLabel, setResultBaselineLabel] = useState('');
  const [resultTargetLabel, setResultTargetLabel] = useState('');

  // View & overlay options (X-Ray selected by default!)
  const [viewMode, setViewMode] = useState<ComparisonMode>('side-by-side');
  const [sliderPos, setSliderPos] = useState(50);
  const [draggingSlider, setDraggingSlider] = useState(false);
  const [sliderInteracted, setSliderInteracted] = useState(false);
  const sliderTrackRef = useRef<HTMLDivElement>(null);
  useSplitDrag({
    dragging: draggingSlider,
    containerRef: sliderTrackRef,
    onChange: setSliderPos,
    onStop: () => setDraggingSlider(false),
  });
  const [overlayOpacity, setOverlayOpacity] = useState(0.5);
  const [showXRay, setShowXRay] = useState(true);
  const [showDiffBoxes, setShowDiffBoxes] = useState(true);
  const [showDims, setShowDims] = useState(false);
  const [syncScroll, setSyncScroll] = useState(true);
  const [zoom, setZoom] = useState(0.45);
  const [autoFit, setAutoFit] = useState(true);

  // Inspector state
  const [inspectorTab, setInspectorTab] = useState<CompareInspectorTab>('diffs');
  const [diffSubTab, setDiffSubTab] = useState<'pixels' | 'dom'>('dom');
  const [diffKindFilter, setDiffKindFilter] = useState<DiffKindFilter>('all');
  const [diffSearch, setDiffSearch] = useState('');
  const [visibleDiffCount, setVisibleDiffCount] = useState(DOM_DIFF_PAGE_SIZE);
  const [styleSection, setStyleSection] = useState<XRayStyleSection>('computed');
  const [cssQuery, setCssQuery] = useState('');
  const [htmlMode, setHtmlMode] = useState<'outer' | 'inner'>('outer');
  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<number | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<number | null>(null);
  const [hoveredBoxBand, setHoveredBoxBand] = useState<XRayBoxBand>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [fixPromptOpen, setFixPromptOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const baseScrollRef = useRef<HTMLDivElement>(null);
  const targetScrollRef = useRef<HTMLDivElement>(null);
  const syncingScrollRef = useRef(false);
  const liveWheelAccumRef = useRef<{ dx: number; dy: number; side: 'base' | 'target' }>({
    dx: 0,
    dy: 0,
    side: 'target',
  });
  const liveWheelTimerRef = useRef<number | null>(null);

  const activePreset = useMemo(
    () => VIEWPORT_PRESETS.find((v) => v.id === viewportId) ?? VIEWPORT_PRESETS[0],
    [viewportId],
  );

  const targetNodeMap = useMemo(
    () => (targetSnap ? buildNodeMap(targetSnap.nodes) : new Map<number, XRayNode>()),
    [targetSnap],
  );
  const selectedNode = selectedNodeId !== null ? (targetNodeMap.get(selectedNodeId) ?? null) : null;
  const hoveredNode = hoveredNodeId !== null ? (targetNodeMap.get(hoveredNodeId) ?? null) : null;
  const ancestorChain = useMemo(
    () => (selectedNode ? findAncestorChain(selectedNode.id, targetNodeMap) : []),
    [selectedNode, targetNodeMap],
  );
  const elementContextJson = useMemo(
    () => (selectedNode ? buildElementContextJson(selectedNode, targetNodeMap) : ''),
    [selectedNode, targetNodeMap],
  );

  const hasResult = stage === 'ready' && Boolean(baselineImg && targetImg);
  const isLiveMode = stage === 'live';

  const computeFitZoom = useCallback(
    (containerW: number, targetW: number, currentViewMode: ComparisonMode) => {
      if (containerW <= 0 || targetW <= 0) return 0.25;
      const horizontalPad = containerW < 640 ? 28 : 48;
      const raw =
        currentViewMode === 'side-by-side'
          ? (containerW - horizontalPad - 12) / 2 / targetW
          : (containerW - horizontalPad) / targetW;
      return Math.min(1, Math.max(0.1, Math.floor(raw * 100) / 100));
    },
    [],
  );

  useEffect(() => {
    const el = canvasRef.current;
    if (!el || (!hasResult && !isLiveMode) || !autoFit) return;
    const widthRef = isLiveMode ? activePreset.width : diffWidth;
    const effectiveMode: ComparisonMode = isLiveMode ? 'side-by-side' : viewMode;
    const applyFit = () => {
      setZoom(computeFitZoom(el.clientWidth, widthRef, effectiveMode));
    };
    applyFit();
    const observer = new ResizeObserver(applyFit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasResult, isLiveMode, autoFit, diffWidth, activePreset.width, viewMode, computeFitZoom]);

  // Clean up any open live browser sessions on unmount
  useEffect(() => {
    return () => {
      closeLiveSessionBeacon(baseLiveRef.current?.sessionId);
      closeLiveSessionBeacon(targetLiveRef.current?.sessionId);
    };
  }, []);

  const closeAllLiveSessions = useCallback(async () => {
    const ids = [baseLiveRef.current?.sessionId, targetLiveRef.current?.sessionId].filter(
      (id): id is string => Boolean(id),
    );
    setBaseLive(null);
    setTargetLive(null);
    await Promise.all(
      ids.map((sessionId) =>
        fetch('/api/xray/live/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId, action: 'close' }),
        }).catch(() => {}),
      ),
    );
  }, []);

  const sendSlotAction = useCallback(
    async (
      side: 'base' | 'target',
      payload: Record<string, unknown>,
      options: { showBusy?: boolean; includeDom?: boolean } = {},
    ): Promise<LiveBrowserResponse | null> => {
      const slot = side === 'base' ? baseLiveRef.current : targetLiveRef.current;
      if (!slot) return null;
      const setter = side === 'base' ? setBaseLive : setTargetLive;
      if (options.showBusy) {
        setter((prev) => (prev ? { ...prev, busy: true } : prev));
      }
      try {
        const res = await fetch('/api/xray/live/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId: slot.sessionId,
            includeDom: options.includeDom ?? false,
            ...payload,
          }),
        });
        const data = (await res.json()) as LiveBrowserResponse;
        if (!res.ok || !data.ok) {
          throw new Error(data.error || 'Live preview action failed.');
        }
        setter((prev) =>
          prev && prev.sessionId === slot.sessionId
            ? {
                ...prev,
                frameUrl: data.frameDataUrl || prev.frameUrl,
                url: data.url || prev.url,
                title: data.title || prev.title,
                width: data.scroll?.viewportWidth || prev.width,
                height: data.scroll?.viewportHeight || prev.height,
                busy: false,
              }
            : prev,
        );
        return data;
      } catch (err) {
        setter((prev) => (prev ? { ...prev, busy: false } : prev));
        if (options.showBusy) {
          setError(err instanceof Error ? err.message : 'Unable to update live preview.');
        }
        return null;
      }
    },
    [],
  );

  // Lightweight background frame polling while user waits for SPA loaders to finish
  useEffect(() => {
    if (stage !== 'live') return;
    let cancelled = false;
    const tick = async () => {
      if (cancelled || pollBusyRef.current) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      pollBusyRef.current = true;
      try {
        const tasks: Promise<unknown>[] = [];
        if (baseLiveRef.current && !baseLiveRef.current.busy) {
          tasks.push(sendSlotAction('base', { action: 'frame' }, { includeDom: false }));
        }
        if (targetLiveRef.current && !targetLiveRef.current.busy) {
          tasks.push(sendSlotAction('target', { action: 'frame' }, { includeDom: false }));
        }
        await Promise.all(tasks);
      } finally {
        pollBusyRef.current = false;
      }
    };
    const handleVisibility = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        void tick();
      }
    };
    const timer = window.setInterval(() => {
      void tick();
    }, LIVE_POLL_INTERVAL_MS);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [stage, sendSlotAction]);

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
    a.download = `xray-${selectedNode.tag}-${selectedNode.id}.json`;
    a.click();
    URL.revokeObjectURL(objectUrl);
    flashCopied('json');
  };

  const handleUploadFigma = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Upload a PNG, JPG, or WebP Figma export image.');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setError('Image exceeds the 12 MB upload limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setFigmaDataUrl(String(reader.result || ''));
      setFigmaLabel(file.name);
      setError('');
    };
    reader.readAsDataURL(file);
  };

  const handleImportFigmaFrame = async () => {
    if (!figmaUrl.trim()) {
      setError('Paste a Figma frame URL (Right-click frame → Copy link).');
      return;
    }
    setImportingFigma(true);
    setError('');
    try {
      const res = await fetch('/api/figma/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ url: figmaUrl.trim() }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        dataUrl?: string;
        fileKey?: string;
        nodeId?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.dataUrl) {
        throw new Error(data.error || 'Could not export Figma frame.');
      }
      setFigmaDataUrl(data.dataUrl);
      setFigmaLabel(`Figma ${data.fileKey?.slice(0, 6) ?? ''} · ${data.nodeId ?? ''}`.trim());
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to import Figma frame. Connect Figma in Settings or upload a PNG.',
      );
    } finally {
      setImportingFigma(false);
    }
  };

  const startLiveOne = async (url: string): Promise<LiveSlot> => {
    const res = await fetch('/api/xray/live/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url,
        width: activePreset.width,
        height: activePreset.height,
        includeDom: false,
      }),
    });
    const data = (await res.json()) as LiveBrowserResponse;
    if (!res.ok || !data.ok || !data.sessionId) {
      throw new Error(data.error || `Failed to load ${url}`);
    }
    return {
      sessionId: data.sessionId,
      frameUrl: data.frameDataUrl || '',
      url: data.url || url,
      title: data.title || url,
      width: data.scroll?.viewportWidth || activePreset.width,
      height: data.scroll?.viewportHeight || activePreset.height,
      busy: false,
    };
  };

  const handleLoadAndPreview = useCallback(async () => {
    setError('');
    const tUrl = targetUrl.trim();
    if (!tUrl) {
      setError('Enter a target website URL.');
      return;
    }
    if (sourceMode === 'site-vs-site' && !baselineUrl.trim()) {
      setError('Enter a baseline website URL.');
      return;
    }
    if (sourceMode === 'site-vs-figma' && !figmaDataUrl) {
      setError('Import a Figma frame URL or upload a Figma design PNG first.');
      return;
    }

    await closeAllLiveSessions();
    setStage('loading-live');
    setAutoFit(true);

    try {
      if (sourceMode === 'site-vs-site') {
        const [bSlot, tSlot] = await Promise.all([
          startLiveOne(baselineUrl.trim()),
          startLiveOne(tUrl),
        ]);
        setBaseLive(bSlot);
        setTargetLive(tSlot);
      } else {
        const tSlot = await startLiveOne(tUrl);
        setBaseLive(null);
        setTargetLive(tSlot);
      }
      setStage('live');
    } catch (err) {
      await closeAllLiveSessions();
      setStage('idle');
      setError(err instanceof Error ? err.message : 'Unable to open live previews.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceMode, baselineUrl, targetUrl, figmaDataUrl, activePreset, closeAllLiveSessions]);

  const handleStopAndCompare = useCallback(async () => {
    const bSlot = baseLiveRef.current;
    const tSlot = targetLiveRef.current;
    if (!tSlot) return;

    setStage('comparing');
    setError('');
    pollBusyRef.current = true;

    try {
      let bSnap: XRaySnapshot | null = null;
      let tSnap: XRaySnapshot | null = null;
      let baseImgSrc = '';
      let targetImgSrc = '';

      if (sourceMode === 'site-vs-site' && bSlot) {
        const [bRes, tRes] = await Promise.all([
          sendSlotAction('base', { action: 'inspect' }, { includeDom: true }),
          sendSlotAction('target', { action: 'inspect' }, { includeDom: true }),
        ]);
        bSnap = bRes?.snapshot ?? null;
        tSnap = tRes?.snapshot ?? null;
        baseImgSrc = bSnap?.screenshotDataUrl || bRes?.frameDataUrl || bSlot.frameUrl;
        targetImgSrc = tSnap?.screenshotDataUrl || tRes?.frameDataUrl || tSlot.frameUrl;
      } else {
        const tRes = await sendSlotAction('target', { action: 'inspect' }, { includeDom: true });
        tSnap = tRes?.snapshot ?? null;
        baseImgSrc = figmaDataUrl;
        targetImgSrc = tSnap?.screenshotDataUrl || tRes?.frameDataUrl || tSlot.frameUrl;
      }

      // Immediately release headless Chromium processes after freezing both snapshots
      await closeAllLiveSessions();

      if (!baseImgSrc || !targetImgSrc) {
        throw new Error('Could not capture both frames for comparison.');
      }

      const [{ rasterizePair, diffBufferToDataUrl }, { runPixelDiffAsync }] = await Promise.all([
        import('@/src/utils/canvasHelpers'),
        import('@/src/utils/diffRunner'),
      ]);

      const raster = await rasterizePair(baseImgSrc, targetImgSrc);
      const result = await runPixelDiffAsync(
        raster.baselinePixels,
        raster.actualPixels,
        raster.width,
        raster.height,
        {
          ...DEFAULT_DIFF_OPTIONS,
          diffColor: HIGHLIGHT_COLORS.crimson.rgb,
          masks: [],
        },
      );
      const diffDataUrl = diffBufferToDataUrl(result.diffData, result.width, result.height);

      setBaselineSnap(bSnap);
      setTargetSnap(tSnap);
      setBaselineImg(baseImgSrc);
      setTargetImg(targetImgSrc);
      setDiffImg(diffDataUrl);
      setDiffWidth(result.width);
      setDiffHeight(result.height);
      setMatchPercent(result.matchPercent);
      setMismatchPercent(result.mismatchPercent);
      setRegions(result.regions);
      setSelectedRegionId(result.regions[0]?.id ?? null);
      setResultSourceMode(sourceMode);
      setResultBaselineLabel(
        sourceMode === 'site-vs-figma'
          ? figmaLabel || 'Figma frame'
          : bSlot?.url || baselineUrl.trim(),
      );
      setResultTargetLabel(tSlot.url || targetUrl.trim());

      const report = bSnap && tSnap ? compareXRaySnapshots(bSnap, tSnap) : null;
      setDomDiff(report);
      setDiffKindFilter('all');
      setDiffSearch('');
      setVisibleDiffCount(DOM_DIFF_PAGE_SIZE);
      setDiffSubTab(
        report && report.summary.changed + report.summary.added + report.summary.removed > 0
          ? 'dom'
          : 'pixels',
      );
      setInspectorTab('diffs');

      const initialNode =
        tSnap?.nodes.find((n) => ['h1', 'h2', 'main', 'header', 'section'].includes(n.tag)) ??
        tSnap?.nodes.find((n) => ['p', 'a', 'button'].includes(n.tag)) ??
        tSnap?.nodes[0];
      setSelectedNodeId(initialNode?.id ?? null);
      setAutoFit(true);
      setStage('ready');
    } catch (err) {
      await closeAllLiveSessions();
      setStage('idle');
      setError(err instanceof Error ? err.message : 'Unable to compute X-Ray comparison.');
    } finally {
      pollBusyRef.current = false;
    }
  }, [
    sourceMode,
    figmaDataUrl,
    figmaLabel,
    baselineUrl,
    targetUrl,
    sendSlotAction,
    closeAllLiveSessions,
  ]);

  const handleCancelLive = useCallback(async () => {
    await closeAllLiveSessions();
    setStage(baselineImg && targetImg ? 'ready' : 'idle');
  }, [closeAllLiveSessions, baselineImg, targetImg]);

  const scrollLiveSides = useCallback(
    (primarySide: 'base' | 'target', deltaY: number, deltaX = 0) => {
      const sides: Array<'base' | 'target'> =
        syncScroll && sourceMode === 'site-vs-site' && baseLiveRef.current && targetLiveRef.current
          ? ['base', 'target']
          : [primarySide];
      void Promise.all(
        sides.map((s) =>
          sendSlotAction(
            s,
            { action: 'scroll', deltaX: Math.round(deltaX), deltaY: Math.round(deltaY) },
            { showBusy: false, includeDom: false },
          ),
        ),
      );
    },
    [syncScroll, sourceMode, sendSlotAction],
  );

  const handleLiveWheel = useCallback(
    (side: 'base' | 'target', e: React.WheelEvent<HTMLDivElement>) => {
      if (!syncScroll && !e.currentTarget) return;
      e.preventDefault();
      liveWheelAccumRef.current.dx += e.deltaX;
      liveWheelAccumRef.current.dy += e.deltaY;
      liveWheelAccumRef.current.side = side;
      if (liveWheelTimerRef.current !== null) return;
      liveWheelTimerRef.current = window.setTimeout(() => {
        liveWheelTimerRef.current = null;
        const { dx, dy, side: activeSide } = liveWheelAccumRef.current;
        liveWheelAccumRef.current = { dx: 0, dy: 0, side: activeSide };
        if (Math.abs(dx) > 0 || Math.abs(dy) > 0) {
          scrollLiveSides(activeSide, dy, dx);
        }
      }, 90);
    },
    [syncScroll, scrollLiveSides],
  );

  const handleSyncedScroll = useCallback(
    (from: 'base' | 'target', e: React.UIEvent<HTMLDivElement>) => {
      if (!syncScroll || syncingScrollRef.current) return;
      const other = from === 'base' ? targetScrollRef.current : baseScrollRef.current;
      if (!other) return;
      syncingScrollRef.current = true;
      other.scrollTop = e.currentTarget.scrollTop;
      other.scrollLeft = e.currentTarget.scrollLeft;
      window.requestAnimationFrame(() => {
        syncingScrollRef.current = false;
      });
    },
    [syncScroll],
  );

  useEffect(() => {
    return () => {
      if (liveWheelTimerRef.current !== null) {
        window.clearTimeout(liveWheelTimerRef.current);
      }
    };
  }, []);

  const handleLiveClick = (
    side: 'base' | 'target',
    e: React.MouseEvent<HTMLDivElement>,
    slot: LiveSlot,
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / Math.max(1, rect.width)) * slot.width);
    const y = Math.round(((e.clientY - rect.top) / Math.max(1, rect.height)) * slot.height);
    void sendSlotAction(side, { action: 'click', x, y }, { showBusy: true, includeDom: false });
  };

  const handleSelectRegion = (region: DiffRegion) => {
    setSelectedRegionId(region.id);
    if (targetSnap) {
      const cx = region.x + region.width / 2;
      const cy = region.y + region.height / 2;
      const hit = hitTestNodeAtPoint(targetSnap.nodes, cx, cy);
      if (hit) setSelectedNodeId(hit.id);
    }
  };

  const handleTargetPointer = (
    e: React.MouseEvent<HTMLDivElement>,
    action: 'hover' | 'select',
  ) => {
    if (!targetSnap) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const docX = (e.clientX - rect.left) / zoom;
    const docY = (e.clientY - rect.top) / zoom;
    const hit = hitTestNodeAtPoint(targetSnap.nodes, docX, docY);
    if (action === 'hover') {
      setHoveredNodeId(hit?.id ?? null);
    } else if (hit) {
      setSelectedNodeId(hit.id);
      setInspectorTab('overview');
    }
  };

  const filteredDomDiffs = useMemo(() => {
    if (!domDiff) return [];
    const q = diffSearch.trim().toLowerCase();
    return domDiff.items.filter((item) => {
      if (diffKindFilter !== 'all' && item.kind !== diffKindFilter) return false;
      if (!q) return true;
      if (item.label.toLowerCase().includes(q) || item.selector.toLowerCase().includes(q)) {
        return true;
      }
      return item.changes.some(
        (c) =>
          c.property.toLowerCase().includes(q) ||
          c.baseline.toLowerCase().includes(q) ||
          c.target.toLowerCase().includes(q),
      );
    });
  }, [domDiff, diffKindFilter, diffSearch]);

  const visibleDomDiffs = useMemo(
    () => filteredDomDiffs.slice(0, visibleDiffCount),
    [filteredDomDiffs, visibleDiffCount],
  );

  const fixPromptPayload = useMemo((): {
    region: DiffRegion;
    targetSelector?: string;
    domChanges: FixPromptDomChange[];
  } | null => {
    const activeRegion = selectedRegionId
      ? regions.find((r) => r.id === selectedRegionId) ?? null
      : null;

    if (selectedNode) {
      const matchedItem = domDiff?.items.find(
        (item) =>
          item.kind === 'changed' &&
          (item.targetNodeId === selectedNode.id || item.selector === selectedNode.selector),
      );
      if (matchedItem && matchedItem.changes.length > 0) {
        const w = Math.max(1, Math.round(selectedNode.rect.width));
        const h = Math.max(1, Math.round(selectedNode.rect.height));
        const areaPercent = diffWidth * diffHeight > 0 ? Math.min(100, ((w * h) / (diffWidth * diffHeight)) * 100) : 0;
        const syntheticRegion: DiffRegion = {
          id: `xray-node-${selectedNode.id}`,
          index: activeRegion?.index ?? 1,
          x: Math.max(0, Math.round(selectedNode.rect.x)),
          y: Math.max(0, Math.round(selectedNode.rect.y)),
          width: w,
          height: h,
          pixelCount: activeRegion?.pixelCount ?? w * h,
          areaPercent: activeRegion?.areaPercent ?? areaPercent,
          avgDelta: activeRegion?.avgDelta ?? 0,
          maxDelta: activeRegion?.maxDelta ?? 0,
          severity: activeRegion?.severity ?? 'major',
          category: activeRegion?.category ?? 'Layout Shift',
          label: formatNodeLabel(selectedNode),
          description: `${matchedItem.changes.length} computed DOM/CSS propert${matchedItem.changes.length === 1 ? 'y' : 'ies'} changed between A (Baseline) and B (Target).`,
          ignored: false,
          targetSelector: selectedNode.selector,
        };
        return {
          region: syntheticRegion,
          targetSelector: selectedNode.selector,
          domChanges: matchedItem.changes.map((c) => ({
            selector: matchedItem.selector,
            property: c.property,
            baseline: c.baseline,
            target: c.target,
          })),
        };
      }
      // If user clicked a node inside a selected diff region, keep using the active diff region
      if (!activeRegion) return null;
    }

    if (!activeRegion) return null;

    // Collect DOM/CSS changes for elements overlapping this diff region
    const domChanges: FixPromptDomChange[] = [];
    if (domDiff) {
      const rx1 = activeRegion.x;
      const ry1 = activeRegion.y;
      const rx2 = rx1 + activeRegion.width;
      const ry2 = ry1 + activeRegion.height;
      for (const item of domDiff.items) {
        if (item.kind !== 'changed' || item.targetNodeId === undefined) continue;
        const node = targetNodeMap.get(item.targetNodeId);
        if (!node) continue;
        const nx1 = node.rect.x;
        const ny1 = node.rect.y;
        const nx2 = nx1 + node.rect.width;
        const ny2 = ny1 + node.rect.height;
        const overlaps = nx1 < rx2 && nx2 > rx1 && ny1 < ry2 && ny2 > ry1;
        if (!overlaps) continue;
        for (const c of item.changes) {
          domChanges.push({
            selector: item.selector,
            property: c.property,
            baseline: c.baseline,
            target: c.target,
          });
          if (domChanges.length >= 15) break;
        }
        if (domChanges.length >= 15) break;
      }
    }

    return {
      region: activeRegion,
      targetSelector: selectedNode?.selector || activeRegion.targetSelector,
      domChanges,
    };
  }, [selectedNode, selectedRegionId, regions, domDiff, targetNodeMap, diffWidth, diffHeight]);

  const renderDiffBoxes = () => {
    if (!showDiffBoxes || regions.length === 0) return null;
    return (
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        {regions.map((r) => {
          const active = r.id === selectedRegionId;
          return (
            <div
              key={r.id}
              className={cn(
                'absolute border rounded-xs',
                active
                  ? 'border-rose-600 bg-rose-500/20 border-2'
                  : 'border-rose-500/70 bg-rose-500/10',
              )}
              style={{ left: r.x, top: r.y, width: r.width, height: r.height }}
            />
          );
        })}
      </div>
    );
  };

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
                />
              )}
              <span>{convertCss(val)}</span>
            </span>
          </div>
        ))}
      </div>
    );
  };

  const renderInspectorBody = () => {
    if (inspectorTab === 'diffs') {
      if (isLiveMode || stage === 'loading-live' || stage === 'comparing') {
        return (
          <Card className="p-4 shadow-none bg-muted/30 space-y-2 text-xs">
            <div className="font-semibold text-foreground">Waiting for pages to finish loading</div>
            <p className="text-muted-foreground leading-relaxed">
              Watch both live previews until any site loaders or spinners disappear. Click anywhere
              on a preview to close popups, scroll, or refresh—then click{' '}
              <span className="font-medium text-foreground">Stop &amp; Compare</span> to freeze and
              diff both views with your selected options.
            </p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              <Badge variant={showXRay ? 'info' : 'secondary'}>
                X-Ray: {showXRay ? 'On' : 'Off'}
              </Badge>
              <Badge variant={showDiffBoxes ? 'info' : 'secondary'}>
                Diff Boxes: {showDiffBoxes ? 'On' : 'Off'}
              </Badge>
              <Badge variant={showDims ? 'info' : 'secondary'}>
                Dims: {showDims ? 'On' : 'Off'}
              </Badge>
            </div>
          </Card>
        );
      }

      if (!hasResult) {
        return (
          <div className="py-10 px-3 text-center text-xs text-muted-foreground space-y-1.5">
            <p className="font-medium text-foreground">No comparison yet</p>
            <p>
              Choose your default overlay options above, click{' '}
              <span className="font-medium text-foreground">Load &amp; Preview</span>, wait for
              loaders to clear, then click{' '}
              <span className="font-medium text-foreground">Stop &amp; Compare</span>.
            </p>
          </div>
        );
      }

      return (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Card className="p-2.5 gap-0.5 shadow-none bg-muted/40">
              <div className="text-[11px] text-muted-foreground">Visual match</div>
              <div className="font-mono text-base font-semibold tabular-nums text-foreground">
                {matchPercent !== null ? `${matchPercent.toFixed(2)}%` : '—'}
              </div>
            </Card>
            <Card className="p-2.5 gap-0.5 shadow-none bg-muted/40">
              <div className="text-[11px] text-muted-foreground">Mismatch</div>
              <div className="font-mono text-base font-semibold tabular-nums text-foreground">
                {mismatchPercent !== null ? `${mismatchPercent.toFixed(2)}%` : '—'}
              </div>
            </Card>
          </div>

          <div className="flex items-center gap-1 border-b border-border pb-2">
            <Button
              type="button"
              variant={diffSubTab === 'pixels' ? 'secondary' : 'ghost'}
              size="xs"
              onClick={() => setDiffSubTab('pixels')}
              className={cn(diffSubTab === 'pixels' && 'bg-accent text-accent-foreground')}
            >
              Pixel Regions ({regions.length})
            </Button>
            {domDiff && (
              <Button
                type="button"
                variant={diffSubTab === 'dom' ? 'secondary' : 'ghost'}
                size="xs"
                onClick={() => setDiffSubTab('dom')}
                className={cn(diffSubTab === 'dom' && 'bg-accent text-accent-foreground')}
              >
                DOM / CSS ({domDiff.summary.changed + domDiff.summary.added + domDiff.summary.removed})
              </Button>
            )}
          </div>

          {diffSubTab === 'pixels' ? (
            regions.length === 0 ? (
              <Card className="p-3 shadow-none bg-muted/25 text-xs text-emerald-700 dark:text-emerald-400">
                No pixel differences detected between the two views.
              </Card>
            ) : (
              <div className="space-y-1.5">
                {regions.map((r) => (
                  <Button
                    key={r.id}
                    type="button"
                    variant="ghost"
                    onClick={() => handleSelectRegion(r)}
                    className={cn(
                      'h-auto w-full block text-left rounded-md border p-2.5 text-xs font-normal whitespace-normal space-y-1',
                      selectedRegionId === r.id
                        ? 'border-primary bg-accent/50 hover:bg-accent/60'
                        : 'border-border bg-card hover:bg-muted/40',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">
                        #{r.index} {r.category}
                      </span>
                      <Badge
                        variant={
                          r.severity === 'critical'
                            ? 'destructive'
                            : r.severity === 'major'
                              ? 'warning'
                              : 'info'
                        }
                        className="text-[10px] px-1.5 py-0 h-4"
                      >
                        {r.severity}
                      </Badge>
                    </div>
                    <div className="font-mono text-[11px] text-muted-foreground tabular-nums">
                      {r.width}×{r.height} px · x:{r.x}, y:{r.y}
                    </div>
                  </Button>
                ))}
              </div>
            )
          ) : domDiff ? (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1">
                {(['all', 'changed', 'added', 'removed'] as DiffKindFilter[]).map((kind) => {
                  const count =
                    kind === 'all'
                      ? domDiff.items.length
                      : kind === 'changed'
                        ? domDiff.summary.changed
                        : kind === 'added'
                          ? domDiff.summary.added
                          : domDiff.summary.removed;
                  const active = diffKindFilter === kind;
                  return (
                    <Button
                      key={kind}
                      type="button"
                      variant={active ? 'secondary' : 'outline'}
                      size="xs"
                      onClick={() => {
                        setDiffKindFilter(kind);
                        setVisibleDiffCount(DOM_DIFF_PAGE_SIZE);
                      }}
                      className={cn(
                        'h-6 rounded-md px-2 py-0.5 text-[11px] font-medium capitalize',
                        active
                          ? 'bg-accent text-accent-foreground border-primary/30'
                          : 'bg-card text-muted-foreground border-border hover:bg-muted',
                      )}
                    >
                      {kind} ({count})
                    </Button>
                  );
                })}
              </div>

              <div className="relative">
                <Search className="size-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  value={diffSearch}
                  onChange={(e) => {
                    setDiffSearch(e.target.value);
                    setVisibleDiffCount(DOM_DIFF_PAGE_SIZE);
                  }}
                  placeholder="Filter selector or property..."
                  className="h-8 pl-8 text-xs"
                />
              </div>

              {visibleDomDiffs.length === 0 ? (
                <Card className="p-3 shadow-none bg-muted/25 text-xs text-muted-foreground">
                  {diffSearch
                    ? `No diffs matching "${diffSearch}".`
                    : 'DOM structure and computed styles match across both sites.'}
                </Card>
              ) : (
                <div className="space-y-1.5">
                  {visibleDomDiffs.map((item) => (
                    <Button
                      key={item.key}
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        if (item.targetNodeId) setSelectedNodeId(item.targetNodeId);
                      }}
                      className="h-auto w-full block text-left rounded-md border border-border bg-card hover:bg-muted/40 p-2.5 space-y-1.5 font-normal whitespace-normal"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-medium text-primary truncate">
                          {item.label}
                        </span>
                        <Badge
                          variant={
                            item.kind === 'changed'
                              ? 'warning'
                              : item.kind === 'added'
                                ? 'success'
                                : 'destructive'
                          }
                          className="text-[10px] px-1.5 py-0 h-4 shrink-0"
                        >
                          {item.kind}
                        </Badge>
                      </div>
                      {item.changes.length > 0 && (
                        <div className="space-y-0.5 font-mono text-[10px]">
                          {item.changes.slice(0, 5).map((ch) => (
                            <div key={ch.property} className="truncate">
                              <span className="text-muted-foreground">{ch.property}: </span>
                              <span className="text-rose-700 dark:text-rose-400 line-through">{convertCss(ch.baseline)}</span>
                              <span className="text-muted-foreground"> → </span>
                              <span className="text-emerald-700 dark:text-emerald-400">{convertCss(ch.target)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </Button>
                  ))}

                  {filteredDomDiffs.length > visibleDomDiffs.length && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full h-8 text-xs"
                      onClick={() => setVisibleDiffCount((c) => c + DOM_DIFF_PAGE_SIZE)}
                    >
                      Show more ({filteredDomDiffs.length - visibleDomDiffs.length} remaining)
                    </Button>
                  )}
                </div>
              )}
            </div>
          ) : null}
        </div>
      );
    }

    if (!selectedNode) {
      return (
        <div className="py-10 px-3 text-center text-xs text-muted-foreground">
          Click any element on the target website after comparing to inspect its HTML, styles, box
          model, and layout.
        </div>
      );
    }

    switch (inspectorTab) {
      case 'overview':
        return (
          <div className="space-y-3">
            <Card className="p-3 gap-2 shadow-none bg-muted/35">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-primary truncate">
                  {formatNodeLabel(selectedNode)}
                </span>
                <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                  {fmtPair(selectedNode.rect.width, selectedNode.rect.height)}
                </span>
              </div>
              <code className="block truncate rounded-md border border-border bg-card px-2 py-1 font-mono text-[11px]">
                {selectedNode.selector}
              </code>
            </Card>
            <div className="grid grid-cols-2 gap-1.5">
              <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={() => void copyText(formatHtml(selectedNode.outerHTML), 'html')}>
                {copiedKey === 'html' ? <Check className="size-3.5 text-emerald-700 dark:text-emerald-400" /> : <Copy className="size-3.5" />}
                HTML
              </Button>
              <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={() => void copyText(convertCss(buildElementCssBlock(selectedNode, true)), 'css')}>
                {copiedKey === 'css' ? <Check className="size-3.5 text-emerald-700 dark:text-emerald-400" /> : <Copy className="size-3.5" />}
                CSS
              </Button>
              <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={() => void copyText(buildCombinedSnippet(selectedNode), 'both')}>
                {copiedKey === 'both' ? <Check className="size-3.5 text-emerald-700 dark:text-emerald-400" /> : <FileCode2 className="size-3.5" />}
                HTML+CSS
              </Button>
              <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={exportElementJson}>
                {copiedKey === 'json' ? <Check className="size-3.5 text-emerald-700 dark:text-emerald-400" /> : <Download className="size-3.5" />}
                JSON
              </Button>
            </div>
            <Button type="button" variant="secondary" size="sm" className="w-full h-8 text-xs bg-accent text-accent-foreground border border-primary/20" onClick={() => setAiOpen(true)}>
              <Sparkles className="size-3.5 text-primary" />
              Ask AI to Fix or Recreate
            </Button>
          </div>
        );

      case 'html': {
        const raw = htmlMode === 'outer' ? selectedNode.outerHTML : selectedNode.innerHTML;
        const formatted = formatHtml(raw);
        return (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <ToggleGroup
                type="single"
                value={htmlMode}
                onValueChange={(val) => {
                  if (val === 'outer' || val === 'inner') setHtmlMode(val);
                }}
                aria-label="HTML mode"
                className="inline-flex rounded-md border border-border bg-muted/60 p-0.5 gap-0"
              >
                <ToggleGroupItem value="outer" variant="default" size="sm" className="h-6 px-2 py-0.5 text-[11px] rounded-sm data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-xs">outer</ToggleGroupItem>
                <ToggleGroupItem value="inner" variant="default" size="sm" className="h-6 px-2 py-0.5 text-[11px] rounded-sm data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-xs">inner</ToggleGroupItem>
              </ToggleGroup>
              <Button type="button" variant="outline" size="xs" onClick={() => void copyText(formatted, 'html-c')}>
                {copiedKey === 'html-c' ? <Check className="size-3 text-emerald-700 dark:text-emerald-400" /> : <Copy className="size-3" />}
                Copy
              </Button>
            </div>
            <pre className="rounded-md border border-border bg-muted/40 p-2.5 overflow-x-auto font-mono text-[11px] whitespace-pre max-h-[460px]">
              {formatted}
            </pre>
          </div>
        );
      }

      case 'styles':
        return (
          <div className="space-y-2">
            <div className="relative">
              <Search className="size-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input value={cssQuery} onChange={(e) => setCssQuery(e.target.value)} placeholder="Search CSS..." className="h-8 pl-8 text-xs" />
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
              {STYLE_SECTIONS.map((s) => (
                <ToggleGroupItem
                  key={s.id}
                  value={s.id}
                  variant="default"
                  size="sm"
                  className="h-6 rounded-md px-2 py-0.5 text-[11px] data-[state=on]:bg-accent data-[state=on]:text-accent-foreground data-[state=on]:border data-[state=on]:border-primary/25"
                >
                  {s.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            {styleSection === 'computed' && renderCssTable(selectedNode.computedStyles)}
            {styleSection === 'variables' && renderCssTable(selectedNode.cssVariables)}
            {styleSection === 'before' && (selectedNode.pseudoBefore ? renderCssTable(selectedNode.pseudoBefore.styles) : <p className="text-xs text-muted-foreground py-4 text-center">No ::before</p>)}
            {styleSection === 'after' && (selectedNode.pseudoAfter ? renderCssTable(selectedNode.pseudoAfter.styles) : <p className="text-xs text-muted-foreground py-4 text-center">No ::after</p>)}
            {styleSection === 'inherited' && renderCssTable(Object.fromEntries(selectedNode.inheritedStyles.map((i) => [i.property, i.value])))}
            {styleSection === 'rules' && (
              selectedNode.matchedRules.length === 0 ? (
                <p className="text-xs text-muted-foreground py-4 text-center">No accessible stylesheet rules.</p>
              ) : (
                <div className="space-y-2">
                  {selectedNode.matchedRules.map((r, i) => (
                    <Card key={i} className="p-2 gap-1 shadow-none bg-muted/25 font-mono text-[11px]">
                      <div className="font-semibold text-foreground truncate">{r.selector}</div>
                      {Object.entries(r.declarations).map(([k, v]) => (
                        <div key={k}><span className="text-primary">{k}</span>: {v};</div>
                      ))}
                    </Card>
                  ))}
                </div>
              )
            )}
          </div>
        );

      case 'box-model':
        return <XRayBoxModel node={selectedNode} hoveredBand={hoveredBoxBand} onHoverBand={setHoveredBoxBand} />;

      case 'dom-tree':
        return targetSnap ? (
          <div className="h-[440px]">
            <XRayDomTree rootNodeId={targetSnap.rootNodeId} nodeMap={targetNodeMap} selectedNodeId={selectedNodeId} onSelectNode={setSelectedNodeId} onHoverNode={setHoveredNodeId} />
          </div>
        ) : null;

      case 'layout':
        return (
          <div className="divide-y divide-border rounded-md border border-border bg-card font-mono text-[11px]">
            {[
              ['display', selectedNode.layout.display],
              ['position', selectedNode.layout.position],
              ['flex-direction', selectedNode.layout.flexDirection],
              ['justify-content', selectedNode.layout.justifyContent],
              ['align-items', selectedNode.layout.alignItems],
              ['gap', selectedNode.layout.gap],
              ['grid-template-columns', selectedNode.layout.gridTemplateColumns],
              ['z-index', selectedNode.layout.zIndex],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2 px-2.5 py-1.5">
                <span className="text-muted-foreground">{k}</span>
                <span className="text-foreground text-right">{v}</span>
              </div>
            ))}
          </div>
        );

      case 'context':
        return (
          <div className="space-y-2">
            <div className="text-xs font-medium text-muted-foreground">Ancestors</div>
            <div className="flex flex-wrap gap-1">
              {ancestorChain.map((a) => (
                <Button key={a.id} type="button" variant="outline" size="xs" onClick={() => setSelectedNodeId(a.id)} className="h-6 font-mono text-[11px] rounded-sm bg-muted/40 px-1.5 py-0.5">
                  {a.tag}{a.domId ? `#${a.domId}` : ''}
                </Button>
              ))}
            </div>
          </div>
        );
    }
  };

  return (
    <div className="flex flex-1 min-h-0 flex-col bg-background lg:overflow-hidden">
      {/* Source setup bar */}
      {!focusMode && (
      <div className="border-b border-border bg-card px-3 sm:px-6 py-2.5 space-y-2.5 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Tabs
            value={sourceMode}
            onValueChange={(v) => {
              if (isLiveMode) return;
              setSourceMode(v as CompareSourceMode);
            }}
          >
            <TabsList className="h-8">
              <TabsTrigger value="site-vs-site" disabled={isLiveMode} className="text-xs h-7 px-2.5">
                <GitCompareArrows className="size-3.5" />
                <span>Website vs Website</span>
              </TabsTrigger>
              <TabsTrigger value="site-vs-figma" disabled={isLiveMode} className="text-xs h-7 px-2.5">
                <Frame className="size-3.5" />
                <span>Website vs Figma</span>
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={viewportId}
              disabled={isLiveMode || stage === 'loading-live' || stage === 'comparing'}
              onValueChange={setViewportId}
            >
              <SelectTrigger
                size="sm"
                aria-label="Comparison viewport"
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

            {isLiveMode ? (
              <>
                <Button
                  type="button"
                  size="sm"
                  className="h-8 bg-emerald-600 hover:bg-emerald-700 text-white"
                  onClick={() => void handleStopAndCompare()}
                >
                  <Square className="size-3 fill-current" />
                  <span>Stop &amp; Compare</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8"
                  onClick={() => void handleCancelLive()}
                >
                  Cancel
                </Button>
              </>
            ) : (
              <Button
                type="button"
                size="sm"
                className="h-8"
                disabled={stage === 'loading-live' || stage === 'comparing' || !siteCaptureAvailable}
                onClick={() => void handleLoadAndPreview()}
              >
                {stage === 'loading-live' || stage === 'comparing' ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Play className="size-3.5" />
                )}
                <span>
                  {stage === 'loading-live'
                    ? 'Loading...'
                    : stage === 'comparing'
                      ? 'Comparing...'
                      : hasResult
                        ? 'Reload Live'
                        : 'Load & Preview'}
                </span>
              </Button>
            )}
          </div>
        </div>

        {sourceMode === 'site-vs-site' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <div className="relative flex items-center">
              <span className="absolute left-2.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground pointer-events-none select-none">
                Base
              </span>
              <Input
                value={baselineUrl}
                onChange={(e) => setBaselineUrl(e.target.value)}
                disabled={isLiveMode}
                placeholder="https://prod.example.com"
                aria-label="Baseline website URL"
                className="h-8 pl-12 font-mono text-xs"
              />
            </div>
            <div className="relative flex items-center">
              <span className="absolute left-2.5 text-[10px] font-semibold uppercase tracking-wide text-primary pointer-events-none select-none">
                Target
              </span>
              <Input
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                disabled={isLiveMode}
                placeholder="https://staging.example.com"
                aria-label="Target website URL"
                className="h-8 pl-16 font-mono text-xs"
              />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_1fr_auto] gap-2">
            <div className="flex gap-1.5 min-w-0">
              <div className="relative flex-1 min-w-0 flex items-center">
                <span className="absolute left-2.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground pointer-events-none select-none">
                  Figma
                </span>
                <Input
                  value={figmaUrl}
                  onChange={(e) => setFigmaUrl(e.target.value)}
                  placeholder="Frame link (or upload PNG →)"
                  aria-label="Figma frame URL"
                  className="h-8 pl-13 font-mono text-xs"
                />
              </div>
              <Button type="button" variant="outline" size="sm" className="h-8 shrink-0" disabled={importingFigma} onClick={() => void handleImportFigmaFrame()}>
                {importingFigma ? <Loader2 className="size-3.5 animate-spin" /> : 'Import'}
              </Button>
            </div>
            <div className="relative min-w-0 flex items-center">
              <span className="absolute left-2.5 text-[10px] font-semibold uppercase tracking-wide text-primary pointer-events-none select-none">
                Site
              </span>
              <Input
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                disabled={isLiveMode}
                placeholder="https://staging.example.com"
                aria-label="Target website URL to compare against Figma"
                className="h-8 pl-11 font-mono text-xs"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => handleUploadFigma(e.target.files?.[0] ?? null)}
              />
              <Button type="button" variant="outline" size="sm" className="h-8" onClick={() => fileInputRef.current?.click()}>
                <ImageUp className="size-3.5" />
                <span>{figmaLabel ? 'Replace PNG' : 'Upload PNG'}</span>
              </Button>
            </div>
          </div>
        )}

        {sourceMode === 'site-vs-figma' && figmaDataUrl && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="success" className="h-5 text-[10px]">Figma Ready</Badge>
            <span className="truncate font-mono">{figmaLabel}</span>
          </div>
        )}
      </div>
      )}

      {/* Main split workspace — strictly height-constrained on desktop so page never stretches */}
      <div className="flex flex-1 min-h-0 flex-col lg:flex-row lg:overflow-hidden">
        <div className="flex flex-1 min-h-[380px] lg:min-h-0 min-w-0 flex-col bg-muted/30 lg:overflow-hidden">
          {/* Options & View Mode bar — visible by default with X-Ray pre-selected */}
          {!focusMode && (
          <div className="mx-3 sm:mx-4 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5 shadow-xs shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              {hasResult && !isLiveMode ? (
                <ComparisonModeSwitcher<ComparisonMode>
                  options={[
                    { id: 'side-by-side', label: 'Split', icon: Columns2 },
                    { id: 'slider', label: 'Slider', icon: SlidersHorizontal },
                    { id: 'overlay', label: 'Overlay', icon: Layers },
                    { id: 'diff', label: 'Diff', icon: ScanLine },
                  ]}
                  value={viewMode}
                  onChange={setViewMode}
                  ariaLabel="X-Ray comparison view mode"
                  className="min-w-[276px]"
                />
              ) : isLiveMode ? (
                <div className="flex items-center gap-2 px-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  <span className="inline-block size-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Live Preview — wait for loaders, then click Stop &amp; Compare</span>
                </div>
              ) : (
                <span className="px-1 text-xs text-muted-foreground">Default view options</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {hasResult && !isLiveMode && viewMode === 'overlay' && (
                <div className="flex items-center gap-2 px-2">
                  <span className="text-[11px] text-muted-foreground">Opacity</span>
                  <div className="w-20">
                    <Slider value={[overlayOpacity]} min={0} max={1} step={0.05} onValueChange={([v]) => setOverlayOpacity(v)} />
                  </div>
                </div>
              )}
              <Toggle pressed={showXRay} onPressedChange={setShowXRay} size="sm" variant="outline" className="h-7 px-2 text-xs data-[state=on]:bg-accent data-[state=on]:text-accent-foreground">
                <Grid3x3 className="size-3" />X-Ray
              </Toggle>
              <Toggle pressed={showDiffBoxes} onPressedChange={setShowDiffBoxes} size="sm" variant="outline" className="h-7 px-2 text-xs data-[state=on]:bg-accent data-[state=on]:text-accent-foreground">
                Diff Boxes
              </Toggle>
              <Toggle pressed={showDims} onPressedChange={setShowDims} size="sm" variant="outline" className="h-7 px-2 text-xs data-[state=on]:bg-accent data-[state=on]:text-accent-foreground">
                Dims
              </Toggle>
              <UnitToggle testId="xray-compare-unit-toggle" />
              <Toggle
                pressed={syncScroll}
                onPressedChange={setSyncScroll}
                size="sm"
                variant="outline"
                title="Synchronize scrolling across both side-by-side previews"
                className="h-7 px-2 text-xs data-[state=on]:bg-accent data-[state=on]:text-accent-foreground"
              >
                <Link2 className="size-3" />Sync Scroll
              </Toggle>
              {(hasResult || isLiveMode) && (
                <>
                  <Separator orientation="vertical" className="h-5 hidden sm:block" />
                  <div className="flex items-center gap-0.5">
                    <Button type="button" variant="ghost" size="icon-xs" aria-label="Zoom out" onClick={() => { setAutoFit(false); setZoom((z) => Math.max(0.1, Math.round((z - 0.1) * 100) / 100)); }}>
                      <Minus className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => setAutoFit(true)}
                      title="Click to fit side-by-side"
                      className="h-7 font-mono text-xs tabular-nums min-w-[40px] px-1.5 text-center hover:text-primary"
                    >
                      {Math.round(zoom * 100)}%
                    </Button>
                    <Button type="button" variant="ghost" size="icon-xs" aria-label="Zoom in" onClick={() => { setAutoFit(false); setZoom((z) => Math.min(2, Math.round((z + 0.1) * 100) / 100)); }}>
                      <Plus className="size-3.5" />
                    </Button>
                  </div>
                </>
              )}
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

          {/* Canvas — Figma-like infinite pan/zoom workbench */}
          <InfiniteCanvas
            viewportRef={canvasRef}
            applyCssScale={false}
            autoFit={false}
            zoom={zoom}
            onZoomChange={(nextZoom) => {
              setAutoFit(false);
              setZoom(nextZoom);
            }}
            onFitRequest={() => {
              setAutoFit(true);
              const el = canvasRef.current;
              if (el) {
                const widthRef = isLiveMode ? activePreset.width : diffWidth;
                const effectiveMode: ComparisonMode = isLiveMode ? 'side-by-side' : viewMode;
                setZoom(computeFitZoom(el.clientWidth, widthRef, effectiveMode));
              }
            }}
            focusMode={focusMode}
            onToggleFocusMode={onToggleFocusMode}
            hudStart={
              focusMode && hasResult && !isLiveMode ? (
                <>
                  <ToggleGroup
                    type="single"
                    value={viewMode}
                    onValueChange={(val) => {
                      if (val) setViewMode(val as ComparisonMode);
                    }}
                    aria-label="X-Ray comparison view mode"
                    className="flex items-center gap-0.5 rounded-md bg-muted/80 p-0.5"
                  >
                    {(
                      [
                        { id: 'side-by-side', label: 'Split', icon: Columns2 },
                        { id: 'slider', label: 'Slider', icon: SlidersHorizontal },
                        { id: 'overlay', label: 'Overlay', icon: Layers },
                        { id: 'diff', label: 'Diff', icon: ScanLine },
                      ] as const
                    ).map((m) => {
                      const Icon = m.icon;
                      return (
                        <ToggleGroupItem
                          key={m.id}
                          value={m.id}
                          variant="default"
                          size="sm"
                          aria-label={m.label}
                          title={m.label}
                          className="h-6 gap-1 rounded px-1.5 text-[11px] data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-xs"
                        >
                          <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                          <span className="hidden md:inline">{m.label}</span>
                        </ToggleGroupItem>
                      );
                    })}
                  </ToggleGroup>
                  <span className="mx-0.5 h-4 w-px bg-border shrink-0" aria-hidden="true" />
                  <Toggle
                    pressed={showXRay}
                    onPressedChange={setShowXRay}
                    variant="default"
                    size="sm"
                    aria-label="Toggle X-Ray overlay"
                    title="Toggle X-Ray overlay"
                    className="size-7 px-0 shrink-0"
                  >
                    <Grid3x3 className="size-3.5" aria-hidden="true" />
                  </Toggle>
                </>
              ) : undefined
            }
            minHeightClass="min-h-[340px]"
            contentClassName="p-3 sm:p-5 pb-20"
          >
            {stage === 'loading-live' ? (
              <div className="flex h-full min-h-[280px] flex-col items-center justify-center gap-3">
                <Loader2 className="size-6 animate-spin text-primary" />
                <div className="text-sm font-medium text-foreground">
                  Opening live previews...
                </div>
                <div className="text-xs text-muted-foreground">
                  Once visible, wait for any page loaders to finish and click Stop &amp; Compare.
                </div>
              </div>
            ) : stage === 'comparing' ? (
              <div className="flex h-full min-h-[280px] flex-col items-center justify-center gap-3">
                <Loader2 className="size-6 animate-spin text-primary" />
                <div className="text-sm font-medium text-foreground">
                  Freezing frames &amp; running X-Ray diff...
                </div>
              </div>
            ) : isLiveMode && targetLive ? (
              <div className="grid grid-cols-2 gap-3 sm:gap-4 items-start">
                {/* Left Live Side (Baseline website OR Figma frame) */}
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <span className="text-xs font-medium text-muted-foreground truncate">
                      {sourceMode === 'site-vs-figma'
                        ? `Figma: ${figmaLabel}`
                        : `Baseline: ${baseLive?.url || baselineUrl}`}
                    </span>
                    {sourceMode === 'site-vs-site' && baseLive && (
                      <div className="flex items-center gap-0.5 shrink-0">
                        <Button type="button" variant="ghost" size="icon-xs" title={syncScroll ? 'Scroll both up' : 'Scroll up'} onClick={() => scrollLiveSides('base', -450)}>
                          <ArrowUp className="size-3" />
                        </Button>
                        <Button type="button" variant="ghost" size="icon-xs" title={syncScroll ? 'Scroll both down' : 'Scroll down'} onClick={() => scrollLiveSides('base', 450)}>
                          <ArrowDown className="size-3" />
                        </Button>
                        <Button type="button" variant="ghost" size="icon-xs" title="Reload page" onClick={() => void sendSlotAction('base', { action: 'reload' }, { showBusy: true })}>
                          <RotateCw className={cn('size-3', baseLive.busy && 'animate-spin')} />
                        </Button>
                      </div>
                    )}
                  </div>
                  <div className="max-w-full overflow-hidden rounded-lg border border-border bg-card shadow-sm w-fit">
                    {sourceMode === 'site-vs-figma' ? (
                      <div style={{ width: Math.round(activePreset.width * zoom), height: Math.round(activePreset.height * zoom) }}>
                        <img src={figmaDataUrl} alt="Figma frame preview" className="block w-full h-full object-contain bg-muted/20" />
                      </div>
                    ) : baseLive ? (
                      <div
                        onClick={(e) => handleLiveClick('base', e, baseLive)}
                        onWheel={(e) => handleLiveWheel('base', e)}
                        title={syncScroll ? 'Click to interact · Wheel scrolls both pages' : 'Click to interact with live page'}
                        className="relative cursor-pointer"
                        style={{ width: Math.round(baseLive.width * zoom), height: Math.round(baseLive.height * zoom) }}
                      >
                        {baseLive.frameUrl && (
                          <img src={baseLive.frameUrl} alt="Baseline live preview" className="block w-full h-full object-cover object-top" />
                        )}
                      </div>
                    ) : null}
                  </div>
                </div>

                {/* Right Live Side (Target website) */}
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <span className="text-xs font-medium text-primary truncate">
                      Target: {targetLive.url || targetUrl}
                    </span>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <Button type="button" variant="ghost" size="icon-xs" title={syncScroll ? 'Scroll both up' : 'Scroll up'} onClick={() => scrollLiveSides('target', -450)}>
                        <ArrowUp className="size-3" />
                      </Button>
                      <Button type="button" variant="ghost" size="icon-xs" title={syncScroll ? 'Scroll both down' : 'Scroll down'} onClick={() => scrollLiveSides('target', 450)}>
                        <ArrowDown className="size-3" />
                      </Button>
                      <Button type="button" variant="ghost" size="icon-xs" title="Reload page" onClick={() => void sendSlotAction('target', { action: 'reload' }, { showBusy: true })}>
                        <RotateCw className={cn('size-3', targetLive.busy && 'animate-spin')} />
                      </Button>
                    </div>
                  </div>
                  <div className="max-w-full overflow-hidden rounded-lg border border-border bg-card shadow-sm w-fit">
                    <div
                      onClick={(e) => handleLiveClick('target', e, targetLive)}
                      onWheel={(e) => handleLiveWheel('target', e)}
                      title={syncScroll ? 'Click to interact · Wheel scrolls both pages' : 'Click to interact with live page'}
                      className="relative cursor-pointer"
                      style={{ width: Math.round(targetLive.width * zoom), height: Math.round(targetLive.height * zoom) }}
                    >
                      {targetLive.frameUrl && (
                        <img src={targetLive.frameUrl} alt="Target live preview" className="block w-full h-full object-cover object-top" />
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ) : !hasResult ? (
              <div className="flex h-full min-h-[280px] flex-col items-center justify-center gap-3 text-center px-4">
                <div className="flex size-12 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                  <GitCompareArrows className="size-6" />
                </div>
                <div className="space-y-1 max-w-md">
                  <h2 className="font-display text-lg font-bold text-foreground">
                    Load Live, Wait for Spinners, Then Compare
                  </h2>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Click <span className="font-medium text-foreground">Load &amp; Preview</span> to
                    open both websites side by side. Wait until page loaders clear, then hit{' '}
                    <span className="font-medium text-foreground">Stop &amp; Compare</span> to
                    inspect pixel and DOM/CSS diffs with X-Ray selected by default.
                  </p>
                </div>
              </div>
            ) : viewMode === 'side-by-side' ? (
              <div key="xray-sbs" className="animate-compare-view-in grid grid-cols-2 gap-3 sm:gap-4 items-start">
                <div className="space-y-1.5 min-w-0">
                  <div className="text-xs font-medium text-muted-foreground truncate">
                    {resultSourceMode === 'site-vs-figma'
                      ? `Figma: ${resultBaselineLabel}`
                      : `Baseline: ${resultBaselineLabel}`}
                  </div>
                  <div
                    ref={baseScrollRef}
                    onScroll={(e) => handleSyncedScroll('base', e)}
                    className="max-w-full overflow-auto rounded-lg border border-border bg-card shadow-sm w-fit"
                  >
                    <div
                      className="relative overflow-hidden"
                      style={{ width: Math.round(diffWidth * zoom), height: Math.round(diffHeight * zoom) }}
                    >
                      <div
                        className="relative origin-top-left"
                        style={{ width: diffWidth, height: diffHeight, transform: `scale(${zoom})` }}
                      >
                        <img src={baselineImg} alt="Baseline view" className="block w-full h-full object-cover object-top" />
                        {showXRay && baselineSnap && (
                          <XRayOverlay snapshot={baselineSnap} mode="xray" selectedNode={null} hoveredNode={null} hoveredBoxBand={null} showDimensions={showDims} showFlexGridBadges={showDims} showBoxGuides={false} maxNodes={180} />
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 min-w-0">
                  <div className="text-xs font-medium text-primary truncate">
                    Target: {resultTargetLabel} (click element to inspect)
                  </div>
                  <div
                    ref={targetScrollRef}
                    onScroll={(e) => handleSyncedScroll('target', e)}
                    className="max-w-full overflow-auto rounded-lg border border-border bg-card shadow-sm w-fit"
                  >
                    <div
                      className="relative overflow-hidden"
                      style={{ width: Math.round(diffWidth * zoom), height: Math.round(diffHeight * zoom) }}
                    >
                      <div
                        onMouseMove={(e) => handleTargetPointer(e, 'hover')}
                        onMouseLeave={() => setHoveredNodeId(null)}
                        onClick={(e) => handleTargetPointer(e, 'select')}
                        className="relative origin-top-left cursor-crosshair"
                        style={{ width: diffWidth, height: diffHeight, transform: `scale(${zoom})` }}
                      >
                        <img src={targetImg} alt="Target view" className="block w-full h-full object-cover object-top pointer-events-none" />
                        {renderDiffBoxes()}
                        {showXRay && targetSnap && (
                          <XRayOverlay snapshot={targetSnap} mode="xray" selectedNode={selectedNode} hoveredNode={hoveredNode} hoveredBoxBand={hoveredBoxBand} showDimensions={showDims} showFlexGridBadges={showDims} showBoxGuides={false} maxNodes={180} />
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : viewMode === 'slider' ? (
              <div key="xray-slider" className="animate-compare-view-in flex flex-col items-center">
                <SplitStageHeader
                  leftLabel={resultBaselineLabel || 'Baseline'}
                  rightLabel={resultTargetLabel || 'Target'}
                  positionPct={sliderPos}
                  maxWidth={Math.round(diffWidth * zoom)}
                />
                <div
                  ref={sliderTrackRef}
                  data-testid="xray-split-slider-stage"
                  className="relative overflow-hidden rounded-lg border border-border bg-card shadow-sm select-none"
                  style={{ width: Math.round(diffWidth * zoom), height: Math.round(diffHeight * zoom) }}
                >
                  <div
                    onMouseMove={(e) => {
                      if (!draggingSlider) handleTargetPointer(e, 'hover');
                    }}
                    onMouseLeave={() => setHoveredNodeId(null)}
                    onClick={(e) => {
                      if (!draggingSlider) handleTargetPointer(e, 'select');
                    }}
                    className="relative origin-top-left cursor-crosshair"
                    style={{ width: diffWidth, height: diffHeight, transform: `scale(${zoom})` }}
                  >
                    <img src={targetImg} alt="Target" className="absolute inset-0 w-full h-full object-cover object-top pointer-events-none" />
                    <div
                      className="absolute inset-0 overflow-hidden pointer-events-none"
                      style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
                    >
                      <img src={baselineImg} alt="Baseline" className="w-full h-full object-cover object-top pointer-events-none" />
                    </div>
                    {renderDiffBoxes()}
                    {showXRay && targetSnap && (
                      <XRayOverlay snapshot={targetSnap} mode="xray" selectedNode={selectedNode} hoveredNode={hoveredNode} hoveredBoxBand={hoveredBoxBand} showDimensions={showDims} showFlexGridBadges={showDims} showBoxGuides={false} maxNodes={180} />
                    )}
                  </div>
                  <SplitDividerHandle
                    positionPct={sliderPos}
                    ariaLabel="Drag X-Ray split divider"
                    interacted={sliderInteracted}
                    onInteract={() => setSliderInteracted(true)}
                    onChange={setSliderPos}
                    onPointerDown={() => setDraggingSlider(true)}
                  />
                </div>
              </div>
            ) : viewMode === 'overlay' ? (
              <div
                key="xray-overlay"
                className="animate-compare-view-in relative overflow-hidden rounded-lg border border-border bg-card shadow-sm"
                style={{ width: Math.round(diffWidth * zoom), height: Math.round(diffHeight * zoom) }}
              >
                <div
                  onMouseMove={(e) => handleTargetPointer(e, 'hover')}
                  onMouseLeave={() => setHoveredNodeId(null)}
                  onClick={(e) => handleTargetPointer(e, 'select')}
                  className="relative origin-top-left cursor-crosshair"
                  style={{ width: diffWidth, height: diffHeight, transform: `scale(${zoom})` }}
                >
                  <img src={baselineImg} alt="Baseline" className="absolute inset-0 w-full h-full object-cover object-top pointer-events-none" />
                  <img src={targetImg} alt="Target" className="absolute inset-0 w-full h-full object-cover object-top pointer-events-none" style={{ opacity: overlayOpacity }} />
                  {renderDiffBoxes()}
                  {showXRay && targetSnap && (
                    <XRayOverlay snapshot={targetSnap} mode="xray" selectedNode={selectedNode} hoveredNode={hoveredNode} hoveredBoxBand={hoveredBoxBand} showDimensions={showDims} showFlexGridBadges={showDims} showBoxGuides={false} maxNodes={180} />
                  )}
                </div>
              </div>
            ) : (
              <div
                key="xray-diff"
                className="animate-compare-view-in relative overflow-hidden rounded-lg border border-border bg-card shadow-sm"
                style={{ width: Math.round(diffWidth * zoom), height: Math.round(diffHeight * zoom) }}
              >
                <div
                  onMouseMove={(e) => handleTargetPointer(e, 'hover')}
                  onMouseLeave={() => setHoveredNodeId(null)}
                  onClick={(e) => handleTargetPointer(e, 'select')}
                  className="relative origin-top-left cursor-crosshair"
                  style={{ width: diffWidth, height: diffHeight, transform: `scale(${zoom})` }}
                >
                  <img src={diffImg} alt="Pixel diff map" className="block w-full h-full object-cover object-top pointer-events-none" />
                  {renderDiffBoxes()}
                  {showXRay && targetSnap && (
                    <XRayOverlay snapshot={targetSnap} mode="xray" selectedNode={selectedNode} hoveredNode={hoveredNode} hoveredBoxBand={hoveredBoxBand} showDimensions={showDims} showFlexGridBadges={showDims} showBoxGuides={false} maxNodes={180} />
                  )}
                </div>
                {diffImg && <DiffScanlineOverlay sweepKey={`xray-scan-${viewMode}`} />}
              </div>
            )}
          </InfiniteCanvas>

          {/* Theme-matched bottom status & X-Ray inspector strip */}
          {hasResult && !isLiveMode && (() => {
            const activeRegion = selectedRegionId
              ? regions.find((r) => r.id === selectedRegionId) ?? null
              : null;
            const activeRegionIdx = activeRegion
              ? regions.findIndex((r) => r.id === activeRegion.id)
              : -1;
            const hasSelection = Boolean(selectedNode || activeRegion);

            return (
              <ComparisonStatusShell active={hasSelection} testId="xray-compare-status-strip">
                {selectedNode ? (
                  <>
                    <div key={`xn-${selectedNode.id}`} className="animate-hero-overlay-in flex min-w-0 items-center gap-2 font-mono">
                      <span className="truncate font-semibold text-primary max-w-[260px]">
                        {formatNodeLabel(selectedNode)}
                      </span>
                      <span aria-hidden="true" className="text-muted-foreground/60">&middot;</span>
                      <span className="text-foreground/80">
                        {selectedNode.computedStyles?.display || selectedNode.layout?.display || 'block'}
                      </span>
                    </div>
                    <div key={`xnr-${selectedNode.id}`} className="animate-hero-overlay-in flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-muted-foreground tabular-nums">
                      <span>{fmtCoords(selectedNode.rect.x, selectedNode.rect.y)}</span>
                      <span>{fmtPair(selectedNode.rect.width, selectedNode.rect.height)}</span>
                      {selectedNode.computedStyles?.color && (
                        <span className="text-foreground/80">{selectedNode.computedStyles.color}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {fixPromptPayload && (
                        <Button
                          type="button"
                          size="xs"
                          onClick={() => setFixPromptOpen(true)}
                          data-testid="xray-fix-prompt-btn"
                          className="h-6 gap-1 rounded-md px-2 font-mono text-[10px]"
                        >
                          <Sparkles className="size-3" aria-hidden="true" />
                          Fix Prompt
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => setSelectedNodeId(null)}
                        aria-label="Clear selected element"
                        className="size-6 rounded-md text-muted-foreground hover:bg-background/80 hover:text-foreground"
                      >
                        <X className="size-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </>
                ) : activeRegion ? (
                  <>
                    <div key={`xr-${activeRegion.id}`} className="animate-hero-overlay-in flex min-w-0 items-center gap-2 font-mono">
                      <span className="font-semibold text-primary">#{activeRegion.index}</span>
                      <span className="truncate font-sans text-xs font-semibold text-foreground max-w-[220px]">
                        {activeRegion.label}
                      </span>
                    </div>
                    <div key={`xrc-${activeRegion.id}`} className="animate-hero-overlay-in flex items-center gap-3 font-mono text-[10px] text-muted-foreground tabular-nums">
                      <span>{fmtCoords(activeRegion.x, activeRegion.y)}</span>
                      <span>{fmtPair(activeRegion.width, activeRegion.height)}</span>
                      <span>
                        &Delta;{' '}
                        <span className="font-medium text-rose-700 dark:text-rose-300">
                          {Math.round(activeRegion.avgDelta * 100)}%
                        </span>
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      {regions.length > 1 && (
                        <div className="mr-1 inline-flex items-center gap-0.5 rounded-md bg-background/80 p-0.5 ring-1 ring-border">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            aria-label="Previous difference"
                            onClick={() => setSelectedRegionId(regions[(activeRegionIdx - 1 + regions.length) % regions.length].id)}
                            className="size-6 rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                          >
                            <ChevronLeft className="size-3.5" aria-hidden="true" />
                          </Button>
                          <span className="px-1 font-mono text-[10px] tabular-nums text-foreground">
                            {activeRegionIdx + 1}/{regions.length}
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            aria-label="Next difference"
                            onClick={() => setSelectedRegionId(regions[(activeRegionIdx + 1) % regions.length].id)}
                            className="size-6 rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                          >
                            <ChevronRight className="size-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      )}
                      {fixPromptPayload && (
                        <Button
                          type="button"
                          size="xs"
                          onClick={() => setFixPromptOpen(true)}
                          data-testid="xray-fix-prompt-btn"
                          className="h-6 gap-1 rounded-md px-2 font-mono text-[10px]"
                        >
                          <Sparkles className="size-3" aria-hidden="true" />
                          Fix Prompt
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => setSelectedRegionId(null)}
                        aria-label="Clear selected difference"
                        className="size-6 rounded-md text-muted-foreground hover:bg-background/80 hover:text-foreground"
                      >
                        <X className="size-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex min-w-0 items-center gap-2 truncate">
                      <span className="truncate font-medium text-foreground max-w-[160px]">
                        {resultBaselineLabel || 'Baseline'}
                      </span>
                      <span aria-hidden="true" className="text-muted-foreground/60">&rarr;</span>
                      <span className="truncate font-medium text-foreground max-w-[160px]">
                        {resultTargetLabel || 'Target'}
                      </span>
                    </div>
                    <span className="hidden xl:inline">
                      {viewMode === 'slider'
                        ? 'Drag the divider to compare baseline and target'
                        : 'Click any highlighted box or element to inspect DOM & CSS'}
                    </span>
                    <div className="flex items-center gap-2.5 shrink-0 font-mono text-[10px] tabular-nums">
                      {matchPercent !== null && (
                        <span className="font-medium text-emerald-700 dark:text-emerald-400">
                          {matchPercent.toFixed(2)}% match
                        </span>
                      )}
                      <span aria-hidden="true" className="text-border">|</span>
                      <span className="text-foreground">
                        {regions.length === 0 ? 'No diffs' : `${regions.length} diff${regions.length === 1 ? '' : 's'}`}
                      </span>
                    </div>
                  </>
                )}
              </ComparisonStatusShell>
            );
          })()}
        </div>

        {/* Right Inspector Rail — strictly bounded & independently scrollable */}
        {!focusMode && inspectorOpen && (
        <>
        <div
          onMouseDown={onInspectorResizeStart}
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize inspector panel"
          className="hidden lg:block w-1 shrink-0 cursor-col-resize bg-border hover:bg-primary/50 transition-colors"
        />
        <aside
          className="flex flex-col border-t lg:border-t-0 lg:border-l border-border bg-card shrink-0 min-h-[340px] lg:min-h-0 lg:h-full max-h-[60vh] lg:max-h-none w-full lg:w-[var(--xray-panel-w)] overflow-hidden"
          style={{ ['--xray-panel-w' as string]: `${inspectorWidth}px` }}
        >
          <div className="flex items-center border-b border-border shrink-0">
            <Tabs
              value={inspectorTab}
              onValueChange={(val) => setInspectorTab(val as typeof inspectorTab)}
              className="flex-1 min-w-0 gap-0"
            >
              <TabsList className="h-auto w-full justify-start overflow-x-auto rounded-none bg-transparent px-1.5 pt-1 pb-0 gap-0.5">
                {INSPECTOR_TABS.map((t) => (
                  <TabsTrigger
                    key={t.id}
                    value={t.id}
                    className="shrink-0 rounded-none border-b-2 border-transparent px-2 py-2 text-[11px] font-medium data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-foreground"
                  >
                    {t.label}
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
                className="h-6 px-2 text-[11px]"
              >
                <Sparkles className="size-3" />
                AI
              </Button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-3.5">{renderInspectorBody()}</div>

          {aiOpen && (
            <div className="h-[280px] shrink-0 border-t border-border">
              <XRayAiPanel
                selectedNode={selectedNode}
                pageUrl={resultTargetLabel || targetUrl}
                elementContextJson={elementContextJson}
                onClose={() => setAiOpen(false)}
              />
            </div>
          )}
        </aside>
        </>
        )}
      </div>

      <FixPromptDialog
        open={fixPromptOpen && Boolean(fixPromptPayload)}
        onOpenChange={setFixPromptOpen}
        title={resultTargetLabel || 'X-Ray Comparison'}
        suite={resultSourceMode === 'site-vs-figma' ? 'X-Ray vs Figma' : 'X-Ray Compare'}
        baselineLabel={resultBaselineLabel || 'Baseline'}
        baselineUrl={resultSourceMode === 'site-vs-site' ? resultBaselineLabel : undefined}
        actualLabel={resultTargetLabel || 'Target'}
        actualUrl={resultTargetLabel || undefined}
        baselineSrc={baselineImg}
        actualSrc={targetImg}
        diffSrc={diffImg || undefined}
        imageWidth={diffWidth}
        imageHeight={diffHeight}
        region={fixPromptPayload?.region ?? null}
        targetSelector={fixPromptPayload?.targetSelector}
        domChanges={fixPromptPayload?.domChanges}
      />
    </div>
  );
}

'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import {
  Hand,
  Maximize2,
  Minimize2,
  Minus,
  MousePointer2,
  Plus,
  RotateCcw,
  Scan,
} from 'lucide-react';
import { Button } from '@/src/components/ui/button';
import { Toggle } from '@/src/components/ui/toggle';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import { cn } from '@/src/lib/utils';
import {
  CANVAS_MAX_ZOOM,
  CANVAS_MIN_ZOOM,
  clampZoom,
  computeFitTransform,
  zoomAtPoint,
  type CanvasTransform,
} from '../utils/canvasTransform';

export type CanvasTool = 'pointer' | 'hand';

interface InfiniteCanvasProps {
  children: ReactNode;
  /** Unique key that triggers an optional auto-fit reset when content identity changes (e.g., run.id or view mode) */
  fitKey?: string;
  /** Controlled zoom value (0.15–4). If omitted, InfiniteCanvas manages zoom internally. */
  zoom?: number;
  /** Called whenever zoom changes (wheel pinch, +/- buttons, Fit, 100%, Reset). */
  onZoomChange?: (zoom: number) => void;
  /** Optional custom Fit handler (e.g., for X-Ray views that compute fit from document width). */
  onFitRequest?: () => void;
  /** When true (default), InfiniteCanvas applies CSS `scale(zoom)` to its content container. Set false if children already scale by `zoom`. */
  applyCssScale?: boolean;
  /** When true, automatically frames content inside the viewport on initial mount and whenever `fitKey` changes. */
  autoFit?: boolean;
  /** Padding around auto-fit content in viewport pixels. */
  fitPadding?: number;
  /** Whether the workspace is currently in full-screen Focus mode (hiding sidebars/inspectors). */
  focusMode?: boolean;
  /** Toggles Focus mode for maximum canvas breathing room. */
  onToggleFocusMode?: () => void;
  /** Optional extra CSS classes for the outer viewport. */
  className?: string;
  /** Optional extra CSS classes for the transformed inner artboard wrapper. */
  contentClassName?: string;
  /** Optional ref forwarded to the scrollable/viewport DOM element. */
  viewportRef?: React.RefObject<HTMLDivElement | null>;
  /** Allow disabling mouse wheel panning (e.g. when live-scrolling inside an embedded remote browser frame). */
  allowWheelPan?: boolean;
  /** Enable Space/H/V/Shift+1/Shift+0 canvas keyboard shortcuts (disable while typing inside a live remote frame). */
  enableKeyboardShortcuts?: boolean;
  /** Show compact floating HUD at bottom-center. */
  showHud?: boolean;
  /** Optional compact tool/mode controls rendered at the start of the hovering HUD (e.g., in Focus mode). */
  hudStart?: ReactNode;
  /** Minimum height for the canvas viewport. */
  minHeightClass?: string;
}

export function InfiniteCanvas({
  children,
  fitKey,
  zoom: controlledZoom,
  onZoomChange,
  onFitRequest,
  applyCssScale = true,
  autoFit = true,
  fitPadding = 36,
  focusMode = false,
  onToggleFocusMode,
  className,
  contentClassName,
  viewportRef: externalViewportRef,
  allowWheelPan = true,
  enableKeyboardShortcuts = true,
  showHud = true,
  hudStart,
  minHeightClass = 'min-h-[420px]',
}: InfiniteCanvasProps) {
  const internalViewportRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = externalViewportRef ?? internalViewportRef;
  const contentRef = useRef<HTMLDivElement | null>(null);

  const [tool, setTool] = useState<CanvasTool>('pointer');
  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [internalZoom, setInternalZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const zoom = controlledZoom !== undefined ? clampZoom(controlledZoom) : internalZoom;
  const effectiveTool: CanvasTool = spacePressed ? 'hand' : tool;

  const transformRef = useRef<CanvasTransform>({ x: pan.x, y: pan.y, zoom });
  transformRef.current = { x: pan.x, y: pan.y, zoom };

  const panDragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
  } | null>(null);

  const onZoomChangeRef = useRef(onZoomChange);
  onZoomChangeRef.current = onZoomChange;
  const onFitRequestRef = useRef(onFitRequest);
  onFitRequestRef.current = onFitRequest;

  const setZoomValue = useCallback(
    (nextZoom: number) => {
      const clamped = clampZoom(nextZoom);
      if (controlledZoom === undefined) {
        setInternalZoom(clamped);
      }
      onZoomChangeRef.current?.(clamped);
    },
    [controlledZoom],
  );

  const fitContentToViewport = useCallback(() => {
    if (onFitRequestRef.current) {
      onFitRequestRef.current();
      setPan({ x: 0, y: 0 });
      return;
    }
    const vp = viewportRef.current;
    const content = contentRef.current;
    if (!vp || !content) return;

    const vpW = vp.clientWidth;
    const vpH = vp.clientHeight;
    // Measure unscaled natural dimensions
    const naturalW = applyCssScale ? content.scrollWidth || content.offsetWidth : content.offsetWidth;
    const naturalH = applyCssScale ? content.scrollHeight || content.offsetHeight : content.offsetHeight;

    if (naturalW <= 0 || naturalH <= 0) return;

    const next = computeFitTransform({
      viewportWidth: vpW,
      viewportHeight: vpH,
      contentWidth: naturalW,
      contentHeight: naturalH,
      padding: fitPadding,
      maxFitZoom: 1,
    });

    setPan({ x: next.x, y: next.y });
    if (applyCssScale) {
      setZoomValue(next.zoom);
    }
  }, [applyCssScale, fitPadding, setZoomValue, viewportRef]);

  const resetView = useCallback(() => {
    setPan({ x: 0, y: 0 });
    setZoomValue(1);
  }, [setZoomValue]);

  const zoomByStep = useCallback(
    (delta: number) => {
      const vp = viewportRef.current;
      const cur = transformRef.current;
      const anchorX = vp ? vp.clientWidth / 2 : 0;
      const anchorY = vp ? vp.clientHeight / 2 : 0;
      const next = zoomAtPoint({
        current: cur,
        nextZoom: cur.zoom + delta,
        anchorX,
        anchorY,
      });
      if (applyCssScale) {
        setPan({ x: next.x, y: next.y });
      }
      setZoomValue(next.zoom);
    },
    [applyCssScale, setZoomValue, viewportRef],
  );

  // Auto-fit strictly on mount and when fitKey / applyCssScale / autoFit changes
  const fitRef = useRef(fitContentToViewport);
  fitRef.current = fitContentToViewport;

  useLayoutEffect(() => {
    if (!autoFit) return;
    if (!applyCssScale) {
      setPan({ x: 0, y: 0 });
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      fitRef.current();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [autoFit, applyCssScale, fitKey]);

  // Spacebar temporarily activates Hand pan tool (unless typing inside a form field or disabled)
  useEffect(() => {
    if (!enableKeyboardShortcuts) {
      setSpacePressed(false);
      return;
    }
    const isEditable = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      if (!el) return false;
      return (
        el.tagName === 'INPUT' ||
        el.tagName === 'TEXTAREA' ||
        el.tagName === 'SELECT' ||
        el.isContentEditable
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditable(e.target)) return;
      if (e.code === 'Space' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setSpacePressed(true);
      } else if (e.key.toLowerCase() === 'h' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        setTool('hand');
      } else if (e.key.toLowerCase() === 'v' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        setTool('pointer');
      } else if (e.shiftKey && e.key === '1') {
        e.preventDefault();
        fitContentToViewport();
      } else if (e.shiftKey && e.key === '0') {
        e.preventDefault();
        resetView();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };

    const onBlur = () => {
      setSpacePressed(false);
      setIsPanning(false);
      panDragRef.current = null;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [enableKeyboardShortcuts, fitContentToViewport, resetView]);

  // Native non-passive wheel listener for smooth Ctrl/Cmd+wheel zoom-to-cursor & trackpad panning
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;

    const onWheel = (e: WheelEvent) => {
      const isZoomGesture = e.ctrlKey || e.metaKey;
      if (isZoomGesture) {
        e.preventDefault();
        const rect = vp.getBoundingClientRect();
        const anchorX = e.clientX - rect.left;
        const anchorY = e.clientY - rect.top;
        const cur = transformRef.current;
        const factor = Math.exp(-e.deltaY * 0.0025);
        const nextZoom = clampZoom(cur.zoom * factor, CANVAS_MIN_ZOOM, CANVAS_MAX_ZOOM);
        const next = zoomAtPoint({
          current: cur,
          nextZoom,
          anchorX,
          anchorY,
        });
        if (applyCssScale) {
          setPan({ x: next.x, y: next.y });
        }
        setZoomValue(next.zoom);
        return;
      }

      if (allowWheelPan) {
        // Ignore wheel events that originate inside inner scrollable containers (like tall full-page sync-scroll panes)
        const target = e.target as HTMLElement | null;
        if (target && target !== vp) {
          let node: HTMLElement | null = target;
          while (node && node !== vp) {
            const style = window.getComputedStyle(node);
            const canScrollY =
              (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
              node.scrollHeight > node.clientHeight + 2;
            const canScrollX =
              (style.overflowX === 'auto' || style.overflowX === 'scroll') &&
              node.scrollWidth > node.clientWidth + 2;
            if ((canScrollY && Math.abs(e.deltaY) >= Math.abs(e.deltaX)) || (canScrollX && Math.abs(e.deltaX) > 0)) {
              return;
            }
            node = node.parentElement;
          }
        }
        e.preventDefault();
        const dx = e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX;
        const dy = e.shiftKey && e.deltaX === 0 ? 0 : e.deltaY;
        setPan((prev) => ({
          x: Math.round((prev.x - dx) * 100) / 100,
          y: Math.round((prev.y - dy) * 100) / 100,
        }));
      }
    };

    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, [allowWheelPan, applyCssScale, setZoomValue, viewportRef]);

  const handlePointerDownCapture = (e: ReactPointerEvent<HTMLDivElement>) => {
    const isMiddleButton = e.button === 1;
    const isPrimaryPan = e.button === 0 && effectiveTool === 'hand';
    if (!isMiddleButton && !isPrimaryPan) return;

    // Never hijack clicks on the floating HUD itself
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-canvas-hud="true"]')) return;

    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    panDragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: transformRef.current.x,
      startY: transformRef.current.y,
    };
    setIsPanning(true);
  };

  const handlePointerMoveCapture = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = panDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.preventDefault();
    setPan({
      x: Math.round((drag.startX + (e.clientX - drag.startClientX)) * 100) / 100,
      y: Math.round((drag.startY + (e.clientY - drag.startClientY)) * 100) / 100,
    });
  };

  const finishPanDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = panDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    panDragRef.current = null;
    setIsPanning(false);
  };

  const handleDoubleClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    // Only auto-fit when double-clicking the open background grid
    if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.canvasSurface === 'true') {
      fitContentToViewport();
    }
  };

  // Dynamic dot-grid scale for an authentic infinite Figma workbench feel
  const gridSpacing = Math.max(14, Math.min(40, Math.round(24 * (applyCssScale ? zoom : 1))));
  const gridOffsetX = ((pan.x % gridSpacing) + gridSpacing) % gridSpacing;
  const gridOffsetY = ((pan.y % gridSpacing) + gridSpacing) % gridSpacing;

  return (
    <div
      ref={viewportRef}
      data-canvas-viewport="true"
      onPointerDownCapture={handlePointerDownCapture}
      onPointerMoveCapture={handlePointerMoveCapture}
      onPointerUpCapture={finishPanDrag}
      onPointerCancelCapture={finishPanDrag}
      onDoubleClick={handleDoubleClick}
      className={cn(
        'relative flex-1 min-w-0 min-h-0 overflow-hidden select-none',
        'bg-[radial-gradient(circle,rgba(100,116,139,0.28)_1px,transparent_1px)] dark:bg-[radial-gradient(circle,rgba(148,163,184,0.18)_1px,transparent_1px)] bg-muted/40 dark:bg-background',
        minHeightClass,
        effectiveTool === 'hand'
          ? isPanning
            ? 'cursor-grabbing'
            : 'cursor-grab'
          : 'cursor-default',
        className,
      )}
      style={{
        backgroundSize: `${gridSpacing}px ${gridSpacing}px`,
        backgroundPosition: `${gridOffsetX}px ${gridOffsetY}px`,
      }}
    >
      {/* Infinite artboard transform plane */}
      <div
        data-canvas-surface="true"
        className={cn(
          'absolute inset-0 origin-top-left will-change-transform',
          effectiveTool === 'hand' && 'pointer-events-none',
        )}
        style={{
          transform: applyCssScale
            ? `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`
            : `translate3d(${pan.x}px, ${pan.y}px, 0)`,
        }}
      >
        <div
          ref={contentRef}
          data-canvas-content="true"
          className={cn('w-max min-w-full', contentClassName)}
        >
          {children}
        </div>
      </div>

      {/* Floating Figma-style bottom-center HUD */}
      {showHud && (
        <div
          data-canvas-hud="true"
          role="toolbar"
          aria-label="Canvas navigation controls"
          className="pointer-events-auto absolute bottom-3.5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-0.5 rounded-lg border border-border bg-card/95 px-1.5 py-1 shadow-md backdrop-blur-sm max-w-[calc(100%-1.5rem)] overflow-x-auto no-print"
        >
          {hudStart && (
            <>
              <div className="flex items-center gap-1 shrink-0">{hudStart}</div>
              <span className="mx-1 h-4 w-px bg-border shrink-0" aria-hidden="true" />
            </>
          )}
          {/* Tool switcher: Pointer vs Hand pan */}
          <ToggleGroup
            type="single"
            value={effectiveTool}
            onValueChange={(val) => {
              if (val === 'pointer' || val === 'hand') setTool(val);
            }}
            aria-label="Canvas tool"
            className="flex items-center gap-0.5 shrink-0"
          >
            <ToggleGroupItem
              value="pointer"
              variant="default"
              size="sm"
              title="Select / interact tool (V)"
              aria-label="Pointer tool"
              className="size-7 px-0 shrink-0"
            >
              <MousePointer2 className="size-3.5" aria-hidden="true" />
            </ToggleGroupItem>
            <ToggleGroupItem
              value="hand"
              variant="default"
              size="sm"
              title="Hand pan tool (H or hold Space)"
              aria-label="Hand pan tool"
              className="size-7 px-0 shrink-0"
            >
              <Hand className="size-3.5" aria-hidden="true" />
            </ToggleGroupItem>
          </ToggleGroup>

          <span className="mx-1 h-4 w-px bg-border shrink-0" aria-hidden="true" />

          {/* Zoom controls */}
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={() => zoomByStep(-0.15)}
            title="Zoom out (Ctrl + scroll)"
            aria-label="Zoom out"
            className="text-muted-foreground hover:text-foreground shrink-0"
          >
            <Minus className="size-3.5" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={resetView}
            title="Reset zoom to 100% (Shift+0)"
            aria-label={`${Math.round(zoom * 100)}% — reset zoom to 100%`}
            data-testid="canvas-zoom-readout"
            className="min-w-[46px] px-1.5 font-mono text-[11px] tabular-nums text-foreground shrink-0"
          >
            {Math.round(zoom * 100)}%
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={() => zoomByStep(0.15)}
            title="Zoom in (Ctrl + scroll)"
            aria-label="Zoom in"
            className="text-muted-foreground hover:text-foreground shrink-0"
          >
            <Plus className="size-3.5" aria-hidden="true" />
          </Button>

          <span className="mx-1 h-4 w-px bg-border shrink-0" aria-hidden="true" />

          {/* Fit & Reset */}
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={fitContentToViewport}
            title="Fit content to canvas (Shift+1)"
            aria-label="Fit to canvas"
            data-testid="canvas-fit-button"
            className="gap-1 px-2 text-[11px] text-muted-foreground hover:text-foreground shrink-0"
          >
            <Scan className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Fit</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={resetView}
            title="Reset pan and zoom (Shift+0)"
            aria-label="Reset view"
            className="text-muted-foreground hover:text-foreground shrink-0"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
          </Button>

          {onToggleFocusMode && (
            <>
              <span className="mx-1 h-4 w-px bg-border shrink-0" aria-hidden="true" />
              <Toggle
                pressed={focusMode}
                onPressedChange={() => onToggleFocusMode()}
                variant="default"
                size="sm"
                title={focusMode ? 'Exit focus canvas (\\)' : 'Expand canvas full screen (\\)'}
                aria-label={focusMode ? 'Exit focus mode' : 'Enter focus mode'}
                data-testid="canvas-focus-button"
                className="h-7 gap-1 px-2 text-[11px] shrink-0 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
              >
                {focusMode ? (
                  <Minimize2 className="size-3.5" aria-hidden="true" />
                ) : (
                  <Maximize2 className="size-3.5" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">{focusMode ? 'Exit' : 'Focus'}</span>
              </Toggle>
            </>
          )}
        </div>
      )}
    </div>
  );
}

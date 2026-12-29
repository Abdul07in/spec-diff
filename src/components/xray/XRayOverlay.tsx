'use client';

import { useMemo } from 'react';
import { computeHighlightBoxes, formatNodeLabel } from '@/src/utils/xrayHelpers';
import { useUnit } from '../UnitProvider';
import type { XRayBoxBand, XRayMode, XRayNode, XRaySnapshot } from '@/src/types/xray';

interface XRayOverlayProps {
  snapshot: XRaySnapshot;
  mode: XRayMode;
  selectedNode: XRayNode | null;
  hoveredNode: XRayNode | null;
  hoveredBoxBand: XRayBoxBand;
  showDimensions: boolean;
  showFlexGridBadges: boolean;
  showBoxGuides: boolean;
  maxNodes?: number;
}

export function XRayOverlay({
  snapshot,
  mode,
  selectedNode,
  hoveredNode,
  hoveredBoxBand,
  showDimensions,
  showFlexGridBadges,
  showBoxGuides,
  maxNodes,
}: XRayOverlayProps) {
  const { fmt, fmtPair } = useUnit();
  const docW = Math.max(1, snapshot.documentSize.width);
  const docH = Math.max(1, snapshot.documentSize.height);
  const isWireframeMode = snapshot.source === 'live-app';

  const xrayNodes = useMemo(() => {
    if (mode !== 'xray' && !isWireframeMode) return [];
    const minDim = maxNodes ? 8 : 4;
    const filtered = snapshot.nodes.filter((n) => {
      if (n.rect.width < minDim || n.rect.height < minDim) return false;
      const t = n.tag.toLowerCase();
      return t !== 'html';
    });
    if (!maxNodes || filtered.length <= maxNodes) return filtered;
    // Prioritize flex/grid containers and larger elements first
    return [...filtered]
      .sort((a, b) => {
        const aLayout = a.layout.isFlex || a.layout.isGrid ? 1 : 0;
        const bLayout = b.layout.isFlex || b.layout.isGrid ? 1 : 0;
        if (aLayout !== bLayout) return bLayout - aLayout;
        return b.rect.width * b.rect.height - a.rect.width * a.rect.height;
      })
      .slice(0, maxNodes);
  }, [snapshot.nodes, mode, isWireframeMode, maxNodes]);

  const activeNode = hoveredNode ?? selectedNode;
  const activeBoxes = useMemo(
    () => (activeNode ? computeHighlightBoxes(activeNode) : null),
    [activeNode],
  );
  const selectedBoxes = useMemo(
    () => (selectedNode ? computeHighlightBoxes(selectedNode) : null),
    [selectedNode],
  );

  const badgeText = useMemo(() => {
    if (!activeNode) return '';
    if (hoveredBoxBand) {
      if (hoveredBoxBand === 'content') {
        return `content ${fmtPair(activeNode.boxModel.content.width, activeNode.boxModel.content.height)}`;
      }
      const edges = activeNode.boxModel[hoveredBoxBand];
      return `${hoveredBoxBand} ${fmt(edges.top, { includeUnit: false })} ${fmt(edges.right, { includeUnit: false })} ${fmt(edges.bottom, { includeUnit: false })} ${fmt(edges.left)}`;
    }
    const base = formatNodeLabel(activeNode);
    return `${base}  ${fmtPair(activeNode.rect.width, activeNode.rect.height)}`;
  }, [activeNode, hoveredBoxBand, fmt, fmtPair]);

  return (
    <div
      className="pointer-events-none absolute inset-0 select-none"
      style={{ width: docW, height: docH }}
      aria-hidden="true"
    >
      {/* Clean light-mode architectural grid for live-app inspection */}
      {isWireframeMode && (
        <div
          className="absolute inset-0 bg-muted/40"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(100,116,139,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(100,116,139,0.12) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        />
      )}

      {/* X-Ray DOM boundary map */}
      {(mode === 'xray' || isWireframeMode) && (
        <svg
          width={docW}
          height={docH}
          viewBox={`0 0 ${docW} ${docH}`}
          className="absolute inset-0 overflow-visible"
        >
          {xrayNodes.map((node) => {
            const isFlex = node.layout.isFlex;
            const isGrid = node.layout.isGrid;
            const stroke = isGrid
              ? 'rgba(192, 38, 211, 0.7)'
              : isFlex
                ? 'rgba(109, 40, 217, 0.6)'
                : node.inShadowRoot
                  ? 'rgba(13, 148, 136, 0.65)'
                  : node.inIframe
                    ? 'rgba(217, 119, 6, 0.65)'
                    : 'rgba(37, 99, 235, 0.35)';
            const fill = isWireframeMode
              ? isGrid
                ? 'rgba(192, 38, 211, 0.05)'
                : isFlex
                  ? 'rgba(109, 40, 217, 0.04)'
                  : node.tag === 'button' || node.tag === 'a'
                    ? 'rgba(37, 99, 235, 0.09)'
                    : 'rgba(255, 255, 255, 0.55)'
              : 'transparent';
            return (
              <rect
                key={node.id}
                x={node.rect.x}
                y={node.rect.y}
                width={node.rect.width}
                height={node.rect.height}
                fill={fill}
                stroke={stroke}
                strokeWidth={isFlex || isGrid ? 1.25 : 0.75}
                strokeDasharray={isGrid ? '4 2' : isFlex ? '3 2' : undefined}
              />
            );
          })}
        </svg>
      )}

      {/* Wireframe text previews for live-app inspection */}
      {isWireframeMode &&
        xrayNodes
          .filter((n) => n.textPreview && n.rect.width >= 40 && n.rect.height >= 16)
          .slice(0, 120)
          .map((n) => (
            <div
              key={`txt-${n.id}`}
              className="absolute overflow-hidden whitespace-nowrap text-ellipsis px-1 text-[10px] leading-tight text-foreground/75 font-mono"
              style={{
                left: n.rect.x,
                top: n.rect.y + 1,
                maxWidth: Math.max(0, n.rect.width - 2),
                maxHeight: Math.max(0, n.rect.height - 2),
              }}
            >
              {n.textPreview}
            </div>
          ))}

      {/* Flex & Grid badges in X-Ray mode */}
      {mode === 'xray' &&
        showFlexGridBadges &&
        xrayNodes
          .filter(
            (n) => (n.layout.isFlex || n.layout.isGrid) && n.rect.width >= 48 && n.rect.height >= 24,
          )
          .slice(0, maxNodes ? 28 : 60)
          .map((n) => {
            const isGrid = n.layout.isGrid;
            return (
              <div
                key={`badge-${n.id}`}
                className={
                  isGrid
                    ? 'absolute px-1 py-0 text-[9px] font-mono font-semibold uppercase tracking-wide rounded-xs bg-fuchsia-700 text-white shadow-xs'
                    : 'absolute px-1 py-0 text-[9px] font-mono font-semibold uppercase tracking-wide rounded-xs bg-violet-700 text-white shadow-xs'
                }
                style={{
                  left: Math.max(0, n.rect.x),
                  top: Math.max(0, n.rect.y - 14),
                }}
              >
                {isGrid ? 'grid' : 'flex'}
                {showDimensions && n.rect.width >= 110
                  ? ` ${fmtPair(n.rect.width, n.rect.height)}`
                  : ''}
              </div>
            );
          })}

      {/* Persistent selected element outline */}
      {selectedNode && selectedBoxes && (
        <div
          className="absolute border-2 border-primary shadow-xs"
          style={{
            left: selectedBoxes.border.x,
            top: selectedBoxes.border.y,
            width: selectedBoxes.border.width,
            height: selectedBoxes.border.height,
          }}
        />
      )}

      {/* Active element box model bands (hover or selected) */}
      {activeNode && activeBoxes && (
        <>
          {(showBoxGuides || mode === 'deep' || hoveredBoxBand === 'margin') && (
            <div
              className="absolute transition-opacity duration-100"
              style={{
                left: activeBoxes.margin.x,
                top: activeBoxes.margin.y,
                width: activeBoxes.margin.width,
                height: activeBoxes.margin.height,
                backgroundColor:
                  hoveredBoxBand === 'margin'
                    ? 'rgba(249, 115, 22, 0.30)'
                    : 'rgba(249, 115, 22, 0.14)',
                border:
                  hoveredBoxBand === 'margin'
                    ? '1px dashed rgba(234, 88, 12, 0.95)'
                    : '1px dashed rgba(234, 88, 12, 0.5)',
              }}
            />
          )}

          {(showBoxGuides || hoveredBoxBand === 'border') && (
            <div
              className="absolute transition-opacity duration-100"
              style={{
                left: activeBoxes.border.x,
                top: activeBoxes.border.y,
                width: activeBoxes.border.width,
                height: activeBoxes.border.height,
                backgroundColor:
                  hoveredBoxBand === 'border'
                    ? 'rgba(234, 179, 8, 0.30)'
                    : 'rgba(234, 179, 8, 0.10)',
                border: '1px solid rgba(202, 138, 4, 0.75)',
              }}
            />
          )}

          {(showBoxGuides || mode === 'deep' || hoveredBoxBand === 'padding') && (
            <div
              className="absolute transition-opacity duration-100"
              style={{
                left: activeBoxes.padding.x,
                top: activeBoxes.padding.y,
                width: activeBoxes.padding.width,
                height: activeBoxes.padding.height,
                backgroundColor:
                  hoveredBoxBand === 'padding'
                    ? 'rgba(16, 185, 129, 0.30)'
                    : 'rgba(16, 185, 129, 0.14)',
                border:
                  hoveredBoxBand === 'padding'
                    ? '1px solid rgba(5, 150, 105, 0.95)'
                    : '1px solid rgba(5, 150, 105, 0.45)',
              }}
            />
          )}

          <div
            className="absolute transition-opacity duration-100"
            style={{
              left: activeBoxes.content.x,
              top: activeBoxes.content.y,
              width: activeBoxes.content.width,
              height: activeBoxes.content.height,
              backgroundColor:
                hoveredBoxBand === 'content'
                  ? 'rgba(37, 99, 235, 0.28)'
                  : hoveredNode
                    ? 'rgba(37, 99, 235, 0.18)'
                    : 'rgba(37, 99, 235, 0.08)',
              border: '1px solid rgba(37, 99, 235, 0.8)',
            }}
          />

          {/* Crosshair guide lines in Deep Inspect mode */}
          {mode === 'deep' && selectedNode && (
            <svg width={docW} height={docH} className="absolute inset-0 overflow-visible">
              <line
                x1={0}
                y1={activeBoxes.border.y}
                x2={docW}
                y2={activeBoxes.border.y}
                stroke="rgba(37, 99, 235, 0.38)"
                strokeDasharray="3 3"
                strokeWidth={1}
              />
              <line
                x1={activeBoxes.border.x}
                y1={0}
                x2={activeBoxes.border.x}
                y2={docH}
                stroke="rgba(37, 99, 235, 0.38)"
                strokeDasharray="3 3"
                strokeWidth={1}
              />
            </svg>
          )}

          {/* Floating tooltip label anchored inside visible bounds */}
          {(showDimensions || hoveredBoxBand) && badgeText && (
            <div
              className="absolute z-20 max-w-[320px] truncate rounded-sm bg-foreground px-2 py-0.5 font-mono text-[11px] font-medium text-background shadow-md"
              style={{
                left: Math.min(Math.max(4, activeBoxes.border.x), Math.max(4, docW - 220)),
                top:
                  activeBoxes.border.y >= 26
                    ? activeBoxes.border.y - 24
                    : activeBoxes.border.y + activeBoxes.border.height + 26 <= docH
                      ? activeBoxes.border.y + activeBoxes.border.height + 4
                      : Math.max(4, activeBoxes.border.y + 4),
              }}
            >
              {badgeText}
            </div>
          )}
        </>
      )}
    </div>
  );
}

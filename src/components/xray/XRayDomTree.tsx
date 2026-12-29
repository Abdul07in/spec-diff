'use client';

import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import { Badge } from '@/src/components/ui/badge';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';
import { cn } from '@/src/lib/utils';
import { findAncestorChain } from '@/src/utils/xrayHelpers';
import type { XRayNode } from '@/src/types/xray';

interface XRayDomTreeProps {
  rootNodeId: number;
  nodeMap: Map<number, XRayNode>;
  selectedNodeId: number | null;
  onSelectNode: (nodeId: number) => void;
  onHoverNode: (nodeId: number | null) => void;
}

export function XRayDomTree({
  rootNodeId,
  nodeMap,
  selectedNodeId,
  onSelectNode,
  onHoverNode,
}: XRayDomTreeProps) {
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Set<number>>(() => {
    const init = new Set<number>([rootNodeId]);
    const root = nodeMap.get(rootNodeId);
    if (root) {
      for (const cid of root.childIds.slice(0, 12)) {
        init.add(cid);
      }
    }
    return init;
  });

  useEffect(() => {
    if (selectedNodeId === null) return;
    const chain = findAncestorChain(selectedNodeId, nodeMap);
    if (chain.length === 0) return;
    setExpanded((prev) => {
      const next = new Set(prev);
      for (const ancestor of chain) next.add(ancestor.id);
      return next;
    });
  }, [selectedNodeId, nodeMap]);

  const normalizedQuery = query.trim().toLowerCase();

  const matchingIds = useMemo(() => {
    if (!normalizedQuery) return null;
    const hits = new Set<number>();
    for (const node of nodeMap.values()) {
      const hay = `${node.tag} ${node.domId} ${node.classes.join(' ')} ${node.textPreview} ${node.reactMeta?.componentName ?? ''}`.toLowerCase();
      if (hay.includes(normalizedQuery)) {
        hits.add(node.id);
      }
    }
    return hits;
  }, [nodeMap, normalizedQuery]);

  const toggleExpand = (id: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderBranch = (nodeId: number, depth: number): React.ReactNode => {
    const node = nodeMap.get(nodeId);
    if (!node) return null;

    if (matchingIds && !matchingIds.has(nodeId)) {
      return node.childIds.map((cid) => renderBranch(cid, depth));
    }

    const hasChildren = node.childIds.length > 0;
    const isExpanded = expanded.has(nodeId) || Boolean(matchingIds);
    const isSelected = selectedNodeId === nodeId;

    return (
      <div key={nodeId}>
        <div
          onMouseEnter={() => onHoverNode(nodeId)}
          onMouseLeave={() => onHoverNode(null)}
          className={cn(
            'group flex items-center gap-1 rounded-sm pr-2 py-0.5 font-mono text-[11px] leading-5 transition-colors',
            isSelected
              ? 'bg-accent text-accent-foreground font-medium'
              : 'text-foreground hover:bg-muted',
          )}
          style={{ paddingLeft: matchingIds ? 6 : Math.min(depth * 12 + 4, 160) }}
        >
          {hasChildren && !matchingIds ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={(e) => {
                e.stopPropagation();
                toggleExpand(nodeId);
              }}
              aria-label={isExpanded ? `Collapse ${node.tag}` : `Expand ${node.tag}`}
              className="size-4 p-0 text-muted-foreground hover:text-foreground hover:bg-transparent shrink-0"
            >
              {isExpanded ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
            </Button>
          ) : (
            <span className="size-4 shrink-0" />
          )}

          <Button
            type="button"
            variant="ghost"
            onClick={() => onSelectNode(nodeId)}
            className="h-auto flex flex-1 min-w-0 items-center justify-start gap-1 p-0 text-left font-normal truncate hover:bg-transparent"
          >
            <span className="text-primary shrink-0">&lt;{node.tag}</span>
            {node.domId && <span className="text-amber-700 dark:text-amber-400 shrink-0">#{node.domId}</span>}
            {node.classes.length > 0 && (
              <span className="text-emerald-700 dark:text-emerald-400 truncate">
                .{node.classes.slice(0, 2).join('.')}
              </span>
            )}
            <span className="text-primary shrink-0">&gt;</span>

            {node.layout.isFlex && (
              <Badge variant="secondary" className="ml-1 px-1 py-0 h-4 text-[9px] font-mono bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800/70 shrink-0">
                flex
              </Badge>
            )}
            {node.layout.isGrid && (
              <Badge variant="secondary" className="ml-1 px-1 py-0 h-4 text-[9px] font-mono bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200 dark:bg-fuchsia-950/60 dark:text-fuchsia-300 dark:border-fuchsia-800/70 shrink-0">
                grid
              </Badge>
            )}
            {node.inShadowRoot && (
              <Badge variant="secondary" className="ml-1 px-1 py-0 h-4 text-[9px] font-mono bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800/70 shrink-0">
                shadow
              </Badge>
            )}
            {node.inIframe && (
              <Badge variant="warning" className="ml-1 px-1 py-0 h-4 text-[9px] font-mono shrink-0">
                iframe
              </Badge>
            )}
          </Button>
        </div>

        {hasChildren && isExpanded && !matchingIds && (
          <div>{node.childIds.map((cid) => renderBranch(cid, depth + 1))}</div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full gap-2">
      <div className="relative shrink-0">
        <Search className="size-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <Input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter nodes by tag, #id, .class, or text..."
          aria-label="Filter DOM tree"
          className="h-8 pl-8 text-xs"
        />
      </div>

      <div className="flex-1 min-h-0 overflow-auto rounded-md border border-border bg-muted/25 py-1.5 px-1">
        {matchingIds && matchingIds.size === 0 ? (
          <div className="px-3 py-6 text-center text-xs text-muted-foreground">
            No DOM nodes match &ldquo;{query}&rdquo;.
          </div>
        ) : (
          renderBranch(rootNodeId, 0)
        )}
      </div>
    </div>
  );
}

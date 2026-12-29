'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Crosshair,
  FileBarChart2,
  FileCode2,
  History,
  Home,
  Moon,
  Plus,
  Radio,
  ScanSearch,
  Search,
  Settings,
  Sun,
  Workflow,
  XCircle,
} from 'lucide-react';
import { Button } from '@/src/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/src/components/ui/dialog';
import { Input } from '@/src/components/ui/input';
import { cn } from '@/src/lib/utils';
import { createStarterFlowTemplates } from '../engine/flowHelpers';
import { searchStudioItems } from '../utils/studioSearch';
import type { ActiveTab } from './Sidebar';
import type { RegressionRun, RegressionStatus } from '../types/diff';

interface SearchCommandModalProps {
  open: boolean;
  onClose: () => void;
  runs: RegressionRun[];
  onOpenRun: (runId: string, destination: 'compare' | 'report' | 'scripts') => void;
  onSelectTab: (tab: ActiveTab) => void;
  onOpenNewComparison: () => void;
  onToggleTheme: () => void;
  resolvedTheme: 'light' | 'dark';
}

const NAV_ICONS: Partial<Record<ActiveTab, typeof ScanSearch>> = {
  compare: ScanSearch,
  xray: Crosshair,
  flows: Workflow,
  history: History,
  settings: Settings,
};

function runStatusInfo(status: RegressionStatus, isLive?: boolean) {
  if (isLive) return { label: 'Live', cls: 'text-sky-700 dark:text-sky-400', icon: Radio };
  if (status === 'passed') return { label: 'Passed', cls: 'text-emerald-700 dark:text-emerald-400', icon: CheckCircle2 };
  if (status === 'warning') return { label: 'Review', cls: 'text-amber-700 dark:text-amber-400', icon: AlertTriangle };
  return { label: 'Failed', cls: 'text-rose-700 dark:text-rose-400', icon: XCircle };
}

type FlatAction = {
  id: string;
  run: () => void;
};

export function SearchCommandModal({
  open,
  onClose,
  runs,
  onOpenRun,
  onSelectTab,
  onOpenNewComparison,
  onToggleTheme,
  resolvedTheme,
}: SearchCommandModalProps) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const flowItems = useMemo(() => {
    return createStarterFlowTemplates().map((tpl) => ({
      id: tpl.id,
      name: tpl.name,
      description: tpl.description,
      stepCount: tpl.steps.length,
    }));
  }, []);

  const results = useMemo(
    () => searchStudioItems({ query, runs, flows: flowItems, maxRuns: 8 }),
    [query, runs, flowItems],
  );

  const quickActions = useMemo(() => {
    const q = query.trim().toLowerCase();
    const actions = [
      {
        id: 'action-new',
        label: 'New Comparison',
        hint: 'Compare websites, Figma frames, or image pairs',
        keywords: 'new create comparison diff upload figma url',
        icon: Plus,
        onSelect: () => {
          onClose();
          onOpenNewComparison();
        },
      },
      {
        id: 'action-theme',
        label: resolvedTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        hint: 'Toggle workspace appearance',
        keywords: 'theme dark light appearance mode',
        icon: resolvedTheme === 'dark' ? Sun : Moon,
        onSelect: () => {
          onToggleTheme();
          onClose();
        },
      },
      {
        id: 'action-home',
        label: 'Go to Overview',
        hint: 'Return to the SpecDiff landing page',
        keywords: 'home landing overview marketing page',
        icon: Home,
        onSelect: () => {
          onClose();
          router.push('/');
        },
      },
    ];
    if (!q) return actions;
    const tokens = q.split(/\s+/).filter(Boolean);
    return actions.filter((a) => {
      const hay = `${a.label} ${a.hint} ${a.keywords}`.toLowerCase();
      return tokens.every((t) => hay.includes(t));
    });
  }, [query, resolvedTheme, onClose, onOpenNewComparison, onToggleTheme, router]);

  // Flat list of selectable items for arrow-key navigation
  const flatItems = useMemo<FlatAction[]>(() => {
    const list: FlatAction[] = [];
    for (const entry of results.runs) {
      list.push({
        id: `run-${entry.run.id}`,
        run: () => {
          onOpenRun(entry.run.id, 'compare');
          onClose();
        },
      });
    }
    for (const item of results.navItems) {
      list.push({
        id: `nav-${item.id}`,
        run: () => {
          onSelectTab(item.id);
          onClose();
        },
      });
    }
    for (const flow of results.flows) {
      list.push({
        id: `flow-${flow.id}`,
        run: () => {
          onSelectTab('flows');
          onClose();
        },
      });
    }
    for (const action of quickActions) {
      list.push({
        id: action.id,
        run: action.onSelect,
      });
    }
    return list;
  }, [results, quickActions, onOpenRun, onSelectTab, onClose]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      const id = window.requestAnimationFrame(() => inputRef.current?.focus());
      return () => window.cancelAnimationFrame(id);
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (flatItems.length > 0) {
        setActiveIndex((prev) => (prev + 1) % flatItems.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (flatItems.length > 0) {
        setActiveIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = flatItems[activeIndex];
      if (target) target.run();
    }
  };

  let runningIndex = -1;
  const nextIndex = () => {
    runningIndex += 1;
    return runningIndex;
  };

  const hasAnyResults = flatItems.length > 0;

  return (
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) onClose(); }}>
      <DialogContent
        showCloseButton={false}
        className="max-w-[600px] p-0 gap-0 top-[14%] translate-y-0"
      >
        <DialogTitle className="sr-only">Search tests, reports, and navigation</DialogTitle>
        <DialogDescription className="sr-only">
          Filter saved regression runs, HTML reports, flows, and studio destinations.
        </DialogDescription>

        {/* Search input header */}
        <div className="flex items-center gap-3 border-b border-border px-4 py-3">
          <Search className="size-4 text-muted-foreground shrink-0" aria-hidden="true" />
          <Input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search tests, reports, URLs, or jump to a section..."
            aria-label="Search tests, reports, URLs, or jump to a section"
            data-testid="command-search-input"
            className="h-auto flex-1 border-0 bg-transparent px-0 py-0 text-sm shadow-none focus-visible:border-0 focus-visible:ring-0"
          />
          {query && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setQuery('')}
              className="h-6 px-2 text-xs text-muted-foreground hover:text-foreground"
            >
              Clear
            </Button>
          )}
          <kbd className="hidden sm:inline-flex items-center rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground shrink-0">
            ESC
          </kbd>
        </div>

        {/* Results list */}
        <div className="max-h-[460px] overflow-y-auto py-2">
          {!hasAnyResults ? (
            <div className="px-6 py-10 text-center space-y-1.5">
              <p className="text-sm font-medium text-foreground">No matches for “{query}”</p>
              <p className="text-xs text-muted-foreground">
                Try searching by test title, suite, status (passed, review, failed), or section name.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Saved runs & reports */}
              {results.runs.length > 0 && (
                <div>
                  <div className="px-4 pb-1 text-[11px] font-medium text-muted-foreground">
                    Tests & Reports
                  </div>
                  <div className="px-2 space-y-0.5">
                    {results.runs.map(({ run }) => {
                      const idx = nextIndex();
                      const selected = idx === activeIndex;
                      const st = runStatusInfo(run.status, run.isLiveFrame);
                      const StatusIcon = st.icon;
                      return (
                        <div
                          key={run.id}
                          onMouseEnter={() => setActiveIndex(idx)}
                          className={cn(
                            'group flex items-center gap-2 rounded-md px-2.5 py-2 transition-colors',
                            selected ? 'bg-accent text-accent-foreground' : 'hover:bg-muted/70',
                          )}
                        >
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => {
                              onOpenRun(run.id, 'compare');
                              onClose();
                            }}
                            className="h-auto flex min-w-0 flex-1 items-center justify-start gap-2.5 px-0 py-0 text-left font-normal whitespace-normal hover:bg-transparent"
                          >
                            <StatusIcon className={cn('size-4 shrink-0', st.cls)} aria-hidden="true" />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[13px] font-medium text-foreground">
                                {run.title}
                              </div>
                              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground tabular-nums truncate">
                                <span className="truncate">{run.suite}</span>
                                <span aria-hidden="true">·</span>
                                <span className={st.cls}>{st.label}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">
                                  {run.isLiveFrame ? 'Live' : `${run.mismatchPercent.toFixed(2)}%`}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{run.width}×{run.height}</span>
                              </div>
                            </div>
                          </Button>

                          {/* Direct shortcuts to Report and Test Script */}
                          <div className="flex items-center gap-1 shrink-0">
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenRun(run.id, 'report');
                                onClose();
                              }}
                              title={`Open report for ${run.title}`}
                              aria-label={`Open report for ${run.title}`}
                              className="h-6 px-2 text-[11px] text-muted-foreground hover:bg-card hover:text-foreground gap-1"
                            >
                              <FileBarChart2 className="size-3.5" aria-hidden="true" />
                              <span className="hidden sm:inline">Report</span>
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenRun(run.id, 'scripts');
                                onClose();
                              }}
                              title={`Open test script for ${run.title}`}
                              aria-label={`Open test script for ${run.title}`}
                              className="h-6 px-2 text-[11px] text-muted-foreground hover:bg-card hover:text-foreground gap-1"
                            >
                              <FileCode2 className="size-3.5" aria-hidden="true" />
                              <span className="hidden sm:inline">Script</span>
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Navigation */}
              {results.navItems.length > 0 && (
                <div>
                  <div className="px-4 pb-1 text-[11px] font-medium text-muted-foreground">
                    Go to
                  </div>
                  <div className="px-2 space-y-0.5">
                    {results.navItems.map((item) => {
                      const idx = nextIndex();
                      const selected = idx === activeIndex;
                      const Icon = NAV_ICONS[item.id] ?? ScanSearch;
                      return (
                        <Button
                          key={item.id}
                          type="button"
                          variant="ghost"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => {
                            onSelectTab(item.id);
                            onClose();
                          }}
                          className={cn(
                            'flex h-auto w-full items-center justify-start gap-2.5 rounded-md px-2.5 py-2 text-left font-normal whitespace-normal',
                            selected ? 'bg-accent text-accent-foreground hover:bg-accent' : 'hover:bg-muted/70',
                          )}
                        >
                          <Icon className="size-4 text-muted-foreground shrink-0" aria-hidden="true" />
                          <div className="min-w-0 flex-1">
                            <div className="text-[13px] font-medium text-foreground truncate">
                              {item.label}
                            </div>
                            <div className="text-[11px] text-muted-foreground truncate">
                              {item.description}
                            </div>
                          </div>
                          <ArrowRight className="size-3.5 text-muted-foreground shrink-0" aria-hidden="true" />
                        </Button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Flow templates */}
              {results.flows.length > 0 && (
                <div>
                  <div className="px-4 pb-1 text-[11px] font-medium text-muted-foreground">
                    Flow Templates
                  </div>
                  <div className="px-2 space-y-0.5">
                    {results.flows.map((flow) => {
                      const idx = nextIndex();
                      const selected = idx === activeIndex;
                      return (
                        <Button
                          key={flow.id}
                          type="button"
                          variant="ghost"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => {
                            onSelectTab('flows');
                            onClose();
                          }}
                          className={cn(
                            'flex h-auto w-full items-center justify-start gap-2.5 rounded-md px-2.5 py-2 text-left font-normal whitespace-normal',
                            selected ? 'bg-accent text-accent-foreground hover:bg-accent' : 'hover:bg-muted/70',
                          )}
                        >
                          <Workflow className="size-4 text-muted-foreground shrink-0" aria-hidden="true" />
                          <div className="min-w-0 flex-1">
                            <div className="text-[13px] font-medium text-foreground truncate">
                              {flow.name}
                            </div>
                            <div className="text-[11px] text-muted-foreground truncate tabular-nums">
                              {flow.stepCount} steps · {flow.description}
                            </div>
                          </div>
                        </Button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quick actions */}
              {quickActions.length > 0 && (
                <div>
                  <div className="px-4 pb-1 text-[11px] font-medium text-muted-foreground">
                    Quick Actions
                  </div>
                  <div className="px-2 space-y-0.5">
                    {quickActions.map((action) => {
                      const idx = nextIndex();
                      const selected = idx === activeIndex;
                      const Icon = action.icon;
                      return (
                        <Button
                          key={action.id}
                          type="button"
                          variant="ghost"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={action.onSelect}
                          className={cn(
                            'flex h-auto w-full items-center justify-start gap-2.5 rounded-md px-2.5 py-2 text-left font-normal whitespace-normal',
                            selected ? 'bg-accent text-accent-foreground hover:bg-accent' : 'hover:bg-muted/70',
                          )}
                        >
                          <Icon className="size-4 text-muted-foreground shrink-0" aria-hidden="true" />
                          <div className="min-w-0 flex-1">
                            <div className="text-[13px] font-medium text-foreground truncate">
                              {action.label}
                            </div>
                            <div className="text-[11px] text-muted-foreground truncate">
                              {action.hint}
                            </div>
                          </div>
                        </Button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer hints */}
        <div className="flex items-center justify-between border-t border-border bg-muted/40 px-4 py-2 text-[11px] text-muted-foreground">
          <div className="flex items-center gap-3">
            <span>↑↓ Navigate</span>
            <span>↵ Open</span>
            <span>Esc Close</span>
          </div>
          <span className="tabular-nums">
            {runs.length} {runs.length === 1 ? 'saved run' : 'saved runs'}
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}

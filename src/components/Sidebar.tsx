import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  History,
  Loader2,
  Plus,
  Radio,
  ScanEye,
  ScanSearch,
  Search,
  Settings,
  Workflow,
  X,
  XCircle,
} from 'lucide-react';
import { Button } from '@/src/components/ui/button';
import { Separator } from '@/src/components/ui/separator';
import { cn } from '@/src/lib/utils';
import { STUDIO_NAV_GROUPS, resolveSidebarActiveTab } from '../utils/studioSearch';
import type { CaptureJob, RegressionRun, RegressionStatus } from '../types/diff';

const MobileNavDrawer = dynamic(
  () => import('./MobileNavDrawer').then((m) => m.MobileNavDrawer),
  { ssr: false },
);

export type ActiveTab = 'compare' | 'flows' | 'xray' | 'history' | 'report' | 'scripts' | 'settings';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  runs: RegressionRun[];
  activeRunId: string;
  activeJobsByRunId?: Record<string, CaptureJob>;
  onSelectRun: (runId: string) => void;
  onOpenNewModal: () => void;
  onOpenSearch: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

function statusMeta(status: RegressionStatus, isLive?: boolean): {
  label: string;
  cls: string;
  icon: typeof CheckCircle2;
} {
  if (isLive) return { label: 'Live', cls: 'text-sky-700 dark:text-sky-400', icon: Radio };
  if (status === 'passed') return { label: 'Passed', cls: 'text-emerald-700 dark:text-emerald-400', icon: CheckCircle2 };
  if (status === 'warning') return { label: 'Review', cls: 'text-amber-700 dark:text-amber-400', icon: AlertTriangle };
  return { label: 'Failed', cls: 'text-rose-700 dark:text-rose-400', icon: XCircle };
}

const NAV_ICONS: Partial<Record<ActiveTab, typeof ScanSearch>> = {
  compare: ScanSearch,
  xray: Crosshair,
  flows: Workflow,
  history: History,
  settings: Settings,
};

const MAX_RECENT_RUNS = 6;

export function Sidebar({
  activeTab,
  onSelectTab,
  runs,
  activeRunId,
  activeJobsByRunId = {},
  onSelectRun,
  onOpenNewModal,
  onOpenSearch,
  mobileOpen,
  onCloseMobile,
  collapsed = false,
  onToggleCollapse,
}: SidebarProps) {
  const sidebarActiveTab = resolveSidebarActiveTab(activeTab);

  const renderSidebarBody = (isCollapsed: boolean) => (
    <div className="flex h-full flex-col bg-card border-r border-border">
      {/* Brand header */}
      <div
        className={cn(
          'flex h-14 items-center border-b border-border shrink-0',
          isCollapsed ? 'justify-center px-2' : 'justify-between px-4',
        )}
      >
        <div className={cn('flex items-center gap-2 min-w-0', isCollapsed && 'justify-center')}>
          {isCollapsed && onToggleCollapse ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="SpecDiff — click to expand menu"
              aria-label="Expand navigation menu"
              className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-xs hover:opacity-90 transition-opacity cursor-pointer shrink-0"
            >
              <ScanEye className="size-4" aria-hidden="true" />
            </button>
          ) : (
            <Link
              href="/"
              title="Back to SpecDiff overview"
              className="flex items-center gap-2 min-w-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring hover:opacity-90 transition-opacity"
            >
              <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-xs shrink-0">
                <ScanEye className="size-4" aria-hidden="true" />
              </div>
              <span className="font-display text-[16px] font-bold tracking-tight text-foreground whitespace-nowrap">
                SpecDiff
              </span>
            </Link>
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden"
        >
          <X className="size-4" />
        </Button>
      </div>

      {/* Quick search trigger */}
      <div className={cn('pt-3 pb-1 shrink-0', isCollapsed ? 'px-2' : 'px-3')}>
        {isCollapsed ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => {
              onOpenSearch();
              onCloseMobile();
            }}
            title="Search tests and reports (Ctrl+K)"
            aria-label="Search tests and reports"
            data-testid="sidebar-search-button"
            className="w-full h-9 text-muted-foreground hover:text-foreground hover:bg-muted"
          >
            <Search className="size-4" aria-hidden="true" />
          </Button>
        ) : (
          <button
            type="button"
            onClick={() => {
              onOpenSearch();
              onCloseMobile();
            }}
            data-testid="sidebar-search-button"
            className="flex w-full h-9 items-center gap-2 rounded-md border border-border bg-background/70 px-2.5 text-[13px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          >
            <Search className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="flex-1 truncate text-left">Search tests...</span>
            <kbd className="font-mono text-[10px] text-muted-foreground shrink-0">⌘K</kbd>
          </button>
        )}
      </div>

      {/* Grouped primary navigation */}
      <nav
        aria-label="Primary"
        className={cn(
          'pt-2 pb-3 shrink-0',
          isCollapsed ? 'px-2 space-y-2' : 'px-3 space-y-4',
        )}
      >
        {STUDIO_NAV_GROUPS.map((group, groupIndex) => (
          <div key={group.id} className="space-y-1">
            {!isCollapsed ? (
              <div className="px-3 pb-0.5 text-[11px] font-medium text-muted-foreground">
                {group.label}
              </div>
            ) : (
              groupIndex > 0 && <Separator className="mx-1 my-1.5 w-auto" />
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = NAV_ICONS[item.id] ?? ScanSearch;
                const active = sidebarActiveTab === item.id;
                return (
                  <Button
                    key={item.id}
                    type="button"
                    variant="ghost"
                    title={isCollapsed ? item.label : undefined}
                    aria-label={isCollapsed ? item.label : undefined}
                    onClick={() => {
                      onSelectTab(item.id);
                      onCloseMobile();
                    }}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'relative w-full h-9 text-[13px] font-medium whitespace-nowrap',
                      isCollapsed ? 'justify-center px-0' : 'justify-start gap-2.5 px-3',
                      active
                        ? 'bg-accent text-accent-foreground hover:bg-accent hover:text-accent-foreground'
                        : 'text-muted-foreground hover:text-foreground hover:bg-muted',
                    )}
                  >
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    {!isCollapsed && <span className="truncate">{item.label}</span>}
                    {item.id === 'history' && !isCollapsed && runs.length > 0 && (
                      <span className="ml-auto font-mono text-[11px] tabular-nums text-muted-foreground">
                        {runs.length}
                      </span>
                    )}
                    {item.id === 'history' && isCollapsed && runs.length > 0 && (
                      <span
                        aria-hidden="true"
                        className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-primary"
                      />
                    )}
                  </Button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <Separator className={cn('w-auto', isCollapsed ? 'mx-2' : 'mx-3')} />

      {isCollapsed ? (
        <div className="flex flex-col items-center pt-3 px-2 shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => {
              onOpenNewModal();
              onCloseMobile();
            }}
            title="New comparison"
            aria-label="Create new comparison"
            className="size-9 text-primary hover:text-primary hover:bg-accent"
          >
            <Plus className="size-4" aria-hidden="true" />
          </Button>
        </div>
      ) : (
        <>
          {/* Compact recent runs quick switcher */}
          <div className="flex items-center justify-between px-4 pt-3.5 pb-2 shrink-0">
            <span className="text-[11px] font-medium text-muted-foreground">Recent</span>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => {
                onOpenNewModal();
                onCloseMobile();
              }}
              aria-label="Create new comparison"
              className="text-primary hover:text-primary hover:bg-accent h-6 px-1.5"
            >
              <Plus className="size-3.5" aria-hidden="true" />
              New
            </Button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto px-3 pb-4">
            <div className="space-y-1 pr-1">
              {runs.length === 0 ? (
                <p className="px-2 py-3 text-xs text-muted-foreground">
                  No runs yet. Start a comparison to populate quick access.
                </p>
              ) : (
                <>
                  {runs.slice(0, MAX_RECENT_RUNS).map((run) => {
                    const active = run.id === activeRunId;
                    const job = activeJobsByRunId[run.id];
                    const isCapturing =
                      job &&
                      (job.status === 'queued' ||
                        job.status === 'capturing' ||
                        job.status === 'diffing');
                    const st = statusMeta(run.status, run.isLiveFrame);
                    const StatusIcon = isCapturing ? Loader2 : st.icon;
                    return (
                      <Button
                        key={run.id}
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          onSelectRun(run.id);
                          onSelectTab('compare');
                          onCloseMobile();
                        }}
                        className={cn(
                          'w-full h-auto flex-col items-start gap-0.5 px-2.5 py-2 text-left whitespace-normal',
                          active
                            ? 'bg-muted text-foreground hover:bg-muted'
                            : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                        )}
                      >
                        <div className="w-full text-[13px] font-medium leading-snug truncate text-foreground">
                          {run.title}
                        </div>
                        <div className="flex w-full items-center gap-1.5 text-[11px] text-muted-foreground tabular-nums whitespace-nowrap overflow-hidden">
                          <StatusIcon
                            className={cn(
                              'size-3 shrink-0',
                              isCapturing ? 'animate-spin text-primary' : st.cls,
                            )}
                            aria-hidden="true"
                          />
                          <span className={cn('font-medium', isCapturing ? 'text-primary' : st.cls)}>
                            {isCapturing ? `${Math.round(job.progress)}%` : st.label}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono truncate">
                            {isCapturing
                              ? 'Capturing'
                              : run.isLiveFrame
                                ? 'Live frame'
                                : `${run.mismatchPercent.toFixed(2)}%`}
                          </span>
                        </div>
                      </Button>
                    );
                  })}
                  {runs.length > MAX_RECENT_RUNS && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectTab('history');
                        onCloseMobile();
                      }}
                      className="w-full px-2.5 pt-2 pb-1 text-left text-xs font-medium text-primary hover:underline cursor-pointer"
                    >
                      View all {runs.length} runs →
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );

  return (
    <>
      <aside
        className={cn(
          'hidden lg:block shrink-0 h-screen sticky top-0 no-print transition-[width] duration-200 ease-out overflow-hidden',
          collapsed ? 'w-[64px]' : 'w-[256px]',
        )}
      >
        {renderSidebarBody(collapsed)}
      </aside>

      {mobileOpen && (
        <MobileNavDrawer open={mobileOpen} onClose={onCloseMobile}>
          {renderSidebarBody(false)}
        </MobileNavDrawer>
      )}
    </>
  );
}

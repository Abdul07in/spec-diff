import dynamic from 'next/dynamic';
import {
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  FileBarChart2,
  FileCode2,
  History,
  Loader2,
  Plus,
  Radio,
  ScanEye,
  ScanSearch,
  Settings,
  Workflow,
  X,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/src/components/ui/badge';
import { Button } from '@/src/components/ui/button';
import { Separator } from '@/src/components/ui/separator';
import { cn } from '@/src/lib/utils';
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

const NAV_ITEMS: { id: ActiveTab; label: string; icon: typeof ScanSearch }[] = [
  { id: 'compare', label: 'Compare', icon: ScanSearch },
  { id: 'flows', label: 'Automated Flows', icon: Workflow },
  { id: 'xray', label: 'Browser X-Ray', icon: Crosshair },
  { id: 'history', label: 'Regression History', icon: History },
  { id: 'report', label: 'Reports', icon: FileBarChart2 },
  { id: 'scripts', label: 'Test Scripts', icon: FileCode2 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  runs,
  activeRunId,
  activeJobsByRunId = {},
  onSelectRun,
  onOpenNewModal,
  mobileOpen,
  onCloseMobile,
  collapsed = false,
  onToggleCollapse,
}: SidebarProps) {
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
            <a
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
            </a>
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

      {/* Primary navigation */}
      <nav aria-label="Primary" className={cn('pt-3 pb-3 space-y-1 shrink-0', isCollapsed ? 'px-2' : 'px-3')}>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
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
                'relative w-full h-9 text-[13px] font-medium',
                isCollapsed ? 'justify-center px-0' : 'justify-start gap-2.5 px-3',
                active
                  ? 'bg-accent text-accent-foreground hover:bg-accent hover:text-accent-foreground'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted',
              )}
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              {!isCollapsed && <span className="truncate">{item.label}</span>}
              {item.id === 'history' && !isCollapsed && (
                <Badge
                  variant="secondary"
                  className="ml-auto font-mono text-[10px] tabular-nums px-1.5 py-0 h-5"
                >
                  {runs.length}
                </Badge>
              )}
              {item.id === 'history' && isCollapsed && runs.length > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 right-1.5 size-2 rounded-full bg-primary"
                />
              )}
            </Button>
          );
        })}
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
          {/* Recent runs header */}
          <div className="flex items-center justify-between px-4 pt-3.5 pb-2 shrink-0">
            <span className="text-xs font-medium text-muted-foreground">Recent Runs</span>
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
                <p className="px-2 py-4 text-xs text-muted-foreground">
                  No regression runs yet. Start a comparison to populate history.
                </p>
              ) : (
                runs.slice(0, 14).map((run) => {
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
                        'w-full h-auto flex-col items-start gap-1 px-2.5 py-2.5 text-left whitespace-normal',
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
                        {!isCapturing && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">
                              {run.width}×{run.height}
                            </span>
                          </>
                        )}
                      </div>
                    </Button>
                  );
                })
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

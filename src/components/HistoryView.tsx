import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  FileBarChart2,
  FileCode2,
  Frame,
  GitCompareArrows,
  Globe,
  ImageUp,
  Loader2,
  Play,
  Radio,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/src/components/ui/badge';
import { Button } from '@/src/components/ui/button';
import { Card } from '@/src/components/ui/card';
import { Input } from '@/src/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/src/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/src/components/ui/tabs';
import { cn } from '@/src/lib/utils';
import type { CaptureJob, RegressionRun, RegressionStatus } from '../types/diff';

interface HistoryViewProps {
  runs: RegressionRun[];
  activeRunId: string;
  activeJobsByRunId?: Record<string, CaptureJob>;
  onOpenRun: (runId: string) => void;
  onOpenRunReport?: (runId: string) => void;
  onOpenRunScript?: (runId: string) => void;
  onDeleteRun: (runId: string) => void;
  onRecaptureAll: () => void;
  onOpenNewModal: () => void;
  batchRunning: boolean;
  siteCaptureAvailable: boolean;
}

function statusBadge(status: RegressionStatus, isLive?: boolean): {
  label: string;
  variant: 'success' | 'warning' | 'destructive' | 'info';
  icon: typeof CheckCircle2;
} {
  if (isLive) return { label: 'Live frame', variant: 'info', icon: Radio };
  if (status === 'passed') return { label: 'Passed', variant: 'success', icon: CheckCircle2 };
  if (status === 'warning') return { label: 'Review', variant: 'warning', icon: AlertTriangle };
  return { label: 'Failed', variant: 'destructive', icon: XCircle };
}

function sourceMeta(kind: RegressionRun['sourceKind']): {
  label: string;
  icon: typeof Frame;
} {
  if (kind === 'figma-design') return { label: 'Figma Frame', icon: Frame };
  if (kind === 'figma-make') return { label: 'Figma vs Live', icon: Globe };
  if (kind === 'screenshot-vs-url') return { label: 'Shot vs Live', icon: ImageUp };
  if (kind === 'hosted-vs-hosted') return { label: 'URL vs URL', icon: GitCompareArrows };
  return { label: 'Image Pair', icon: ImageUp };
}

export function HistoryView({
  runs,
  activeRunId,
  activeJobsByRunId = {},
  onOpenRun,
  onOpenRunReport,
  onOpenRunScript,
  onDeleteRun,
  onRecaptureAll,
  onOpenNewModal,
  batchRunning,
  siteCaptureAvailable,
}: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | RegressionStatus>('all');
  const hasUrlRuns = useMemo(
    () => runs.some((r) => Boolean(r.actualMeta.url)),
    [runs],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return runs.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.suite.toLowerCase().includes(q) ||
        r.actualMeta.name.toLowerCase().includes(q)
      );
    });
  }, [runs, query, statusFilter]);

  const counts = useMemo(() => {
    const passed = runs.filter((r) => r.status === 'passed').length;
    const warning = runs.filter((r) => r.status === 'warning').length;
    const failed = runs.filter((r) => r.status === 'failed').length;
    const avgMatch =
      runs.length > 0
        ? runs.reduce((acc, r) => acc + r.matchPercent, 0) / runs.length
        : 100;
    return { passed, warning, failed, avgMatch };
  }, [runs]);

  const chartRuns = useMemo(() => runs.slice(0, 12).reverse(), [runs]);
  const maxMismatch = Math.max(4, ...chartRuns.map((r) => r.mismatchPercent));

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[1280px] mx-auto w-full space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[22px] font-bold tracking-tight text-foreground">
            Runs & Reports
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Browse saved tests, mismatch trends, HTML reports, and generated CI scripts in one place.
          </p>
        </div>
        {hasUrlRuns && siteCaptureAvailable ? (
          <Button type="button" onClick={onRecaptureAll} disabled={batchRunning} className="w-full sm:w-auto">
            <Play className="size-3.5" aria-hidden="true" />
            {batchRunning ? 'Re-capturing...' : 'Re-capture Live URLs'}
          </Button>
        ) : (
          <Button type="button" onClick={onOpenNewModal} className="w-full sm:w-auto">
            <Play className="size-3.5" aria-hidden="true" />
            New Comparison
          </Button>
        )}
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4 gap-1.5 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Total Runs</span>
            <BarChart3 className="size-3.5" aria-hidden="true" />
          </div>
          <div className="font-mono text-[22px] font-semibold tabular-nums text-foreground">
            {runs.length}
          </div>
        </Card>
        <Card className="p-4 gap-1.5 shadow-xs">
          <div className="flex items-center justify-between gap-1 text-xs text-muted-foreground">
            <span className="sm:hidden">Pass / Rev / Fail</span>
            <span className="hidden sm:inline">Passed / Review / Failed</span>
            <Activity className="size-3.5 shrink-0" aria-hidden="true" />
          </div>
          <div className="font-mono text-base sm:text-[19px] font-semibold tabular-nums whitespace-nowrap">
            <span className="text-emerald-700 dark:text-emerald-400">{counts.passed}</span>
            <span className="text-muted-foreground mx-1">/</span>
            <span className="text-amber-700 dark:text-amber-400">{counts.warning}</span>
            <span className="text-muted-foreground mx-1">/</span>
            <span className="text-rose-700 dark:text-rose-400">{counts.failed}</span>
          </div>
        </Card>
        <Card className="p-4 gap-1.5 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Average Visual Match</span>
            <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          </div>
          <div className="font-mono text-[22px] font-semibold tabular-nums text-foreground">
            {counts.avgMatch.toFixed(2)}%
          </div>
        </Card>
        <Card className="p-4 gap-1.5 shadow-xs">
          <div className="text-xs text-muted-foreground">Mismatch Trend (Recent)</div>
          <div className="mt-1 h-8 flex items-end gap-1.5" aria-label="Mismatch trend bars">
            {chartRuns.length === 0 ? (
              <span className="text-xs text-muted-foreground">No data</span>
            ) : (
              chartRuns.map((r) => {
                const hPct = Math.max(10, Math.round((r.mismatchPercent / maxMismatch) * 100));
                const color =
                  r.status === 'passed'
                    ? 'bg-emerald-600'
                    : r.status === 'warning'
                      ? 'bg-amber-600'
                      : 'bg-rose-600';
                return (
                  <div
                    key={r.id}
                    title={`${r.title}: ${r.mismatchPercent.toFixed(2)}% mismatch`}
                    className={cn('flex-1 rounded-xs', color)}
                    style={{ height: `${hPct}%` }}
                  />
                );
              })
            )}
          </div>
        </Card>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search
            className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by test title, suite, or URL..."
            aria-label="Filter regression runs"
            className="pl-9"
          />
        </div>

        <Tabs
          value={statusFilter}
          onValueChange={(v) => setStatusFilter(v as 'all' | RegressionStatus)}
          className="w-full sm:w-auto"
        >
          <TabsList className="grid w-full grid-cols-4 sm:inline-flex sm:w-auto">
            {(['all', 'failed', 'warning', 'passed'] as const).map((s) => (
              <TabsTrigger key={s} value={s} className="capitalize px-2 sm:px-3">
                {s === 'warning' ? 'Review' : s}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      {/* Data Table */}
      <Card className="gap-0 overflow-hidden shadow-xs">
        <Table className="min-w-[760px]">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="px-4">Test Case</TableHead>
              <TableHead>Source</TableHead>
              <TableHead>Viewport</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Mismatch</TableHead>
              <TableHead className="text-right">Defects</TableHead>
              <TableHead className="text-right">Recorded</TableHead>
              <TableHead className="px-4 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="py-12 text-center text-muted-foreground">
                  No regression runs match your filter.
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((run) => {
                const st = statusBadge(run.status, run.isLiveFrame);
                const job = activeJobsByRunId[run.id];
                const isCapturing =
                  job &&
                  (job.status === 'queued' ||
                    job.status === 'capturing' ||
                    job.status === 'diffing');
                const StatusIcon = isCapturing ? Loader2 : st.icon;
                const src = sourceMeta(run.sourceKind);
                const SrcIcon = src.icon;
                const isActive = run.id === activeRunId;
                return (
                  <TableRow
                    key={run.id}
                    data-state={isActive ? 'selected' : undefined}
                  >
                    <TableCell className="px-4">
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => onOpenRun(run.id)}
                        className="h-auto p-0 text-left font-medium text-foreground hover:bg-transparent hover:text-primary justify-start"
                      >
                        {run.title}
                      </Button>
                      <div className="text-[11px] text-muted-foreground mt-0.5">
                        {run.suite} · {run.actualMeta.name}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 text-xs">
                        <SrcIcon className="size-3.5 shrink-0" aria-hidden="true" />
                        {src.label}
                      </span>
                    </TableCell>
                    <TableCell className="font-mono text-xs tabular-nums text-muted-foreground whitespace-nowrap">
                      {run.width}×{run.height}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <Badge variant={isCapturing ? 'info' : st.variant}>
                        <StatusIcon
                          className={cn('size-3', isCapturing && 'animate-spin')}
                          aria-hidden="true"
                        />
                        {isCapturing ? `Capturing ${Math.round(job.progress)}%` : st.label}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums text-foreground whitespace-nowrap">
                      {run.isLiveFrame ? '—' : `${run.mismatchPercent.toFixed(2)}%`}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground whitespace-nowrap">
                      {run.isLiveFrame ? '—' : run.regions.length}
                    </TableCell>
                    <TableCell className="text-right font-mono text-[11px] tabular-nums text-muted-foreground whitespace-nowrap">
                      {new Date(run.createdAt).toLocaleDateString()}
                    </TableCell>
                    <TableCell className="px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => onOpenRun(run.id)}
                          aria-label={`Open ${run.title}`}
                          className="text-primary hover:bg-accent hover:text-primary"
                        >
                          Inspect
                          <ArrowUpRight className="size-3.5" aria-hidden="true" />
                        </Button>
                        {onOpenRunReport && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => onOpenRunReport(run.id)}
                            title={`Open report for ${run.title}`}
                            aria-label={`Open report for ${run.title}`}
                            className="text-muted-foreground hover:text-foreground hover:bg-muted"
                          >
                            <FileBarChart2 className="size-3.5" aria-hidden="true" />
                          </Button>
                        )}
                        {onOpenRunScript && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => onOpenRunScript(run.id)}
                            title={`Open test script for ${run.title}`}
                            aria-label={`Open test script for ${run.title}`}
                            className="text-muted-foreground hover:text-foreground hover:bg-muted"
                          >
                            <FileCode2 className="size-3.5" aria-hidden="true" />
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => onDeleteRun(run.id)}
                          aria-label={`Delete ${run.title}`}
                          className="text-muted-foreground hover:text-rose-700 hover:bg-rose-50 dark:hover:text-rose-300 dark:hover:bg-rose-950/50"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}

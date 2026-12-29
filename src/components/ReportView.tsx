import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CheckCircle2,
  Download,
  FileJson,
  Info,
  Printer,
  Radio,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/src/components/ui/badge';
import { Button } from '@/src/components/ui/button';
import { Card } from '@/src/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/src/components/ui/table';
import { buildHtmlReport, buildJsonReport } from '../engine/reportGenerator';
import { downloadTextFile } from '../utils/canvasHelpers';
import { useUnit } from './UnitProvider';
import type { RegressionRun } from '../types/diff';

interface ReportViewProps {
  run: RegressionRun;
  diffDataUrl: string;
  generatedScript: string;
}

function verdictMeta(status: RegressionRun['status'], isLive?: boolean): {
  label: string;
  variant: 'success' | 'warning' | 'destructive' | 'info';
  icon: typeof CheckCircle2;
} {
  if (isLive) return { label: 'Live preview', variant: 'info', icon: Radio };
  if (status === 'passed') return { label: 'Passed Budget', variant: 'success', icon: CheckCircle2 };
  if (status === 'warning') return { label: 'Needs Manual Review', variant: 'warning', icon: AlertTriangle };
  return { label: 'Failed Regression Check', variant: 'destructive', icon: XCircle };
}

export function ReportView({ run, diffDataUrl, generatedScript }: ReportViewProps) {
  const verdict = verdictMeta(run.status, run.isLiveFrame);
  const VerdictIcon = verdict.icon;
  const slug =
    run.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'specdiff-report';

  const handleDownloadHtml = () => {
    const html = buildHtmlReport(run, diffDataUrl, generatedScript);
    downloadTextFile(html, `${slug}-report.html`, 'text/html;charset=utf-8');
    toast.success('HTML report downloaded');
  };

  const { fmt, fmtPair } = useUnit();
  const handleDownloadJson = () => {
    const json = buildJsonReport(run, generatedScript);
    downloadTextFile(json, `${slug}-report.json`, 'application/json;charset=utf-8');
    toast.success('JSON report exported');
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[1200px] mx-auto w-full space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
        <div className="min-w-0">
          <div className="text-xs text-muted-foreground tabular-nums">
            {run.suite} · {fmtPair(run.width, run.height)} · {new Date(run.createdAt).toLocaleString()}
          </div>
          <h1 className="mt-1 font-display text-[22px] sm:text-[24px] font-bold tracking-tight text-foreground break-words">
            {run.title}
          </h1>
          <p className="mt-1 text-[13px] text-muted-foreground break-words">
            {run.baselineMeta.name} compared against {run.actualMeta.name}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto no-print">
          <Button type="button" variant="outline" size="sm" onClick={handleDownloadJson} className="w-full sm:w-auto">
            <FileJson className="size-4 text-muted-foreground" aria-hidden="true" />
            Export JSON
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => window.print()} className="w-full sm:w-auto">
            <Printer className="size-4 text-muted-foreground" aria-hidden="true" />
            Print
          </Button>
          <Button type="button" size="sm" onClick={handleDownloadHtml} className="col-span-2 sm:col-span-1 w-full sm:w-auto">
            <Download className="size-4" aria-hidden="true" />
            Download HTML Report
          </Button>
        </div>
      </div>

      {/* Verdict & KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4 gap-2 col-span-2 lg:col-span-1 shadow-xs">
          <div className="text-xs text-muted-foreground">Regression Verdict</div>
          <Badge variant={verdict.variant} className="w-fit whitespace-normal leading-tight py-1">
            <VerdictIcon className="size-3.5 shrink-0" aria-hidden="true" />
            {verdict.label}
          </Badge>
          <div className="font-mono text-[11px] text-muted-foreground tabular-nums">
            Fail budget ≥ {run.failThresholdPercent}%
          </div>
        </Card>
        <Card className="p-4 gap-1 shadow-xs min-w-0">
          <div className="text-xs text-muted-foreground">Visual Match</div>
          <div className="font-mono text-[18px] sm:text-[22px] font-semibold tabular-nums text-foreground truncate">
            {run.isLiveFrame ? '—' : `${run.matchPercent.toFixed(2)}%`}
          </div>
        </Card>
        <Card className="p-4 gap-1 shadow-xs min-w-0">
          <div className="text-xs text-muted-foreground">Pixel Mismatch</div>
          <div className="font-mono text-[18px] sm:text-[22px] font-semibold tabular-nums text-foreground truncate">
            {run.isLiveFrame ? '—' : `${run.mismatchPercent.toFixed(3)}%`}
          </div>
        </Card>
        <Card className="p-4 gap-1 shadow-xs min-w-0">
          <div className="text-xs text-muted-foreground">Changed Pixels</div>
          <div className="font-mono text-[18px] sm:text-[22px] font-semibold tabular-nums text-foreground truncate">
            {run.isLiveFrame ? '—' : run.mismatchedPixels.toLocaleString()}
          </div>
        </Card>
        <Card className="p-4 gap-1 shadow-xs min-w-0">
          <div className="text-xs text-muted-foreground">Defect Regions</div>
          <div className="font-mono text-[18px] sm:text-[22px] font-semibold tabular-nums text-foreground truncate">
            {run.isLiveFrame ? '—' : run.regions.length}
          </div>
        </Card>
      </div>

      {/* Snapshot Evidence */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Camera className="size-4 text-muted-foreground" aria-hidden="true" />
          <h2 className="text-base font-semibold text-foreground">Visual Snapshot Evidence</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card className="gap-0 overflow-hidden shadow-xs">
            <figure>
              <figcaption className="px-3.5 py-2 border-b border-border text-xs font-medium text-foreground truncate">
                Baseline · {run.baselineMeta.name}
              </figcaption>
              <div className="checkerboard-bg p-2">
                {run.baselineSrc ? (
                  <img
                    src={run.baselineSrc}
                    alt="Baseline design snapshot"
                    className="w-full h-auto block border border-border bg-white"
                  />
                ) : (
                  <div className="h-44 flex items-center justify-center text-xs text-muted-foreground">
                    No baseline snapshot attached
                  </div>
                )}
              </div>
            </figure>
          </Card>

          <Card className="gap-0 overflow-hidden shadow-xs">
            <figure>
              <figcaption className="px-3.5 py-2 border-b border-border text-xs font-medium text-foreground truncate">
                Actual · {run.actualMeta.name}
              </figcaption>
              <div className="checkerboard-bg p-2">
                {run.actualSrc ? (
                  <img
                    src={run.actualSrc}
                    alt="Actual build snapshot"
                    className="w-full h-auto block border border-border bg-white"
                  />
                ) : (
                  <div className="h-44 flex items-center justify-center text-xs text-muted-foreground">
                    Live website session
                  </div>
                )}
              </div>
            </figure>
          </Card>

          <Card className="gap-0 overflow-hidden shadow-xs">
            <figure>
              <figcaption className="px-3.5 py-2 border-b border-border text-xs font-medium text-foreground">
                Pixel Diff Heatmap
              </figcaption>
              <div className="checkerboard-bg p-2">
                {diffDataUrl && !run.isLiveFrame ? (
                  <img
                    src={diffDataUrl}
                    alt="Pixel diff heatmap"
                    className="w-full h-auto block border border-border bg-white"
                  />
                ) : (
                  <div className="h-44 flex items-center justify-center text-xs text-muted-foreground">
                    Capture screenshot to generate diff
                  </div>
                )}
              </div>
            </figure>
          </Card>
        </div>
      </section>

      {/* Defect Table */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-foreground">Defect Breakdown</h2>
          <Badge variant="outline" className="font-mono tabular-nums">
            Threshold {run.threshold.toFixed(2)} YIQ
          </Badge>
        </div>

        <Card className="gap-0 overflow-hidden shadow-xs">
          <Table className="min-w-[680px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="px-4">ID</TableHead>
                <TableHead>Region &amp; Observation</TableHead>
                <TableHead>Severity</TableHead>
                <TableHead>Origin (x, y)</TableHead>
                <TableHead>Dimensions</TableHead>
                <TableHead className="px-4 text-right">Pixels / Area</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {run.regions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                    No visual differences detected exceeding the active threshold.
                  </TableCell>
                </TableRow>
              ) : (
                run.regions.map((r) => {
                  const SevIcon =
                    r.severity === 'critical'
                      ? AlertCircle
                      : r.severity === 'major'
                        ? AlertTriangle
                        : Info;
                  const variant =
                    r.severity === 'critical'
                      ? 'destructive'
                      : r.severity === 'major'
                        ? 'warning'
                        : 'info';
                  return (
                    <TableRow key={r.id}>
                      <TableCell className="px-4 font-mono text-xs text-muted-foreground tabular-nums">
                        #{r.index}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-foreground">{r.label}</div>
                        <div className="text-xs text-muted-foreground mt-0.5">{r.description}</div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <Badge variant={variant} className="capitalize">
                          <SevIcon className="size-3" aria-hidden="true" />
                          {r.severity}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs tabular-nums text-muted-foreground whitespace-nowrap">
                        {fmt(r.x, { includeUnit: false })}, {fmt(r.y)}
                      </TableCell>
                      <TableCell className="font-mono text-xs tabular-nums text-muted-foreground whitespace-nowrap">
                        {fmtPair(r.width, r.height, ' × ')}
                      </TableCell>
                      <TableCell className="px-4 text-right font-mono text-xs tabular-nums text-foreground whitespace-nowrap">
                        {r.pixelCount.toLocaleString()} ({r.areaPercent.toFixed(3)}%)
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </Card>
      </section>
    </div>
  );
}

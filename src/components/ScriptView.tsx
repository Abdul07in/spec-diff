import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileCode2,
  FlaskConical,
  Play,
  Terminal,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/src/components/ui/badge';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent } from '@/src/components/ui/card';
import { Checkbox } from '@/src/components/ui/checkbox';
import { Input } from '@/src/components/ui/input';
import { Label } from '@/src/components/ui/label';
import { Separator } from '@/src/components/ui/separator';
import { cn } from '@/src/lib/utils';
import { generateAutomationScript, getScriptFilename } from '../engine/scriptGenerator';
import { downloadTextFile } from '../utils/canvasHelpers';
import type { RegressionRun, ScriptFramework, ScriptOptions } from '../types/diff';

interface ScriptViewProps {
  run: RegressionRun;
  options: ScriptOptions;
  onChangeOptions: (next: ScriptOptions) => void;
}

const FRAMEWORKS: {
  id: ScriptFramework;
  label: string;
  note: string;
  icon: typeof Play;
}[] = [
  {
    id: 'playwright',
    label: 'Playwright',
    note: '@playwright/test toHaveScreenshot',
    icon: Play,
  },
  {
    id: 'cypress',
    label: 'Cypress',
    note: 'cypress-image-snapshot plugin',
    icon: FlaskConical,
  },
  {
    id: 'puppeteer',
    label: 'Puppeteer',
    note: 'pixelmatch + pngjs Node runner',
    icon: Terminal,
  },
];

export function ScriptView({ run, options, onChangeOptions }: ScriptViewProps) {
  const [copied, setCopied] = useState(false);

  const script = generateAutomationScript(run, options);
  const filename = getScriptFilename(run, options.framework);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(script);
      setCopied(true);
      toast.success('Test script copied to clipboard');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownload = () => {
    downloadTextFile(script, filename, 'text/plain;charset=utf-8');
    toast.success(`Downloaded ${filename}`);
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[1220px] mx-auto w-full space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-[22px] font-bold tracking-tight text-foreground">
            Automated Test Scripts
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Generate CI-ready visual regression specs calibrated to the active viewport, threshold, and ignore masks.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto shrink-0">
          <Button type="button" variant="outline" size="sm" onClick={handleCopy} className="w-full sm:w-auto">
            {copied ? (
              <Check className="size-4 text-emerald-700" aria-hidden="true" />
            ) : (
              <Copy className="size-4 text-muted-foreground" aria-hidden="true" />
            )}
            {copied ? 'Copied' : 'Copy Script'}
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleDownload}
            title={`Download ${filename}`}
            className="w-full sm:w-auto"
          >
            <Download className="size-4" aria-hidden="true" />
            Download Script
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] gap-6 items-start">
        <Card className="gap-0 shadow-xs min-w-0">
          <CardContent className="p-4 sm:p-5 space-y-5">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-foreground">Test Framework</div>
              <div className="space-y-1.5">
                {FRAMEWORKS.map((fw) => {
                  const Icon = fw.icon;
                  const active = options.framework === fw.id;
                  return (
                    <Button
                      key={fw.id}
                      type="button"
                      variant="outline"
                      onClick={() => onChangeOptions({ ...options, framework: fw.id })}
                      className={cn(
                        'w-full h-auto justify-start items-start gap-2.5 px-3 py-2.5 text-left whitespace-normal shadow-none',
                        active
                          ? 'border-primary bg-accent text-accent-foreground hover:bg-accent hover:text-accent-foreground'
                          : 'border-border bg-card text-foreground hover:bg-muted/50',
                      )}
                    >
                      <Icon className="size-4 mt-0.5 shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold leading-tight">{fw.label}</div>
                        <div className="text-[11px] text-muted-foreground mt-0.5">{fw.note}</div>
                      </div>
                    </Button>
                  );
                })}
              </div>
            </div>

            <Separator />

            <div className="space-y-1.5">
              <Label htmlFor="script-test-name">Test Name</Label>
              <Input
                id="script-test-name"
                type="text"
                value={options.testName}
                onChange={(e) => onChangeOptions({ ...options, testName: e.target.value })}
                placeholder={run.title}
              />
            </div>

            <Separator />

            <div className="space-y-3">
              <div className="text-xs font-semibold text-foreground">Script Options</div>
              {(
                [
                  ['fullPage', 'Capture full scrollable page'],
                  ['waitForFonts', 'Wait for document.fonts.ready'],
                  ['includeMasks', `Include ignore masks (${run.masks.length})`],
                  ['includeFigmaMetadata', 'Embed Figma node reference'],
                  ['generateDiffArtifact', 'Save diff PNG artifact (Puppeteer)'],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="flex items-center gap-2.5">
                  <Checkbox
                    id={`opt-${key}`}
                    checked={options[key]}
                    onCheckedChange={(checked) =>
                      onChangeOptions({ ...options, [key]: Boolean(checked) })
                    }
                  />
                  <Label
                    htmlFor={`opt-${key}`}
                    className="text-[13px] font-normal text-muted-foreground cursor-pointer"
                  >
                    {label}
                  </Label>
                </div>
              ))}
            </div>

            <Separator />

            <div className="flex flex-wrap gap-1.5 font-mono text-[11px] tabular-nums">
              <Badge variant="outline">{run.width}×{run.height}</Badge>
              <Badge variant="outline">Threshold {run.threshold.toFixed(2)}</Badge>
              <Badge variant="outline">Budget {run.failThresholdPercent}%</Badge>
            </div>
          </CardContent>
        </Card>

        <Card className="gap-0 overflow-hidden border-slate-800 bg-slate-950 shadow-sm min-w-0">
          <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2.5 border-b border-slate-800 bg-slate-900">
            <div className="flex items-center gap-2 min-w-0">
              <FileCode2 className="size-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <span className="font-mono text-xs text-slate-200 truncate">{filename}</span>
            </div>
            <Badge variant="outline" className="border-slate-700 bg-slate-800 text-slate-300 font-mono text-[10px] shrink-0">
              {script.split('\n').length} lines
            </Badge>
          </div>
          <pre
            data-testid="generated-script-code"
            className="p-3.5 sm:p-5 overflow-x-auto text-xs sm:text-[13px] leading-relaxed font-mono text-slate-100"
          >
            <code>{script}</code>
          </pre>
        </Card>
      </div>
    </div>
  );
}

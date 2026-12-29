'use client';

import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Camera,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  GitCompareArrows,
  Loader2,
  Monitor,
  Play,
  Plus,
  Smartphone,
  Tablet,
  Trash2,
  Workflow,
  XCircle,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { Badge } from '@/src/components/ui/badge';
import { Button } from '@/src/components/ui/button';
import { Card } from '@/src/components/ui/card';
import { Input } from '@/src/components/ui/input';
import { Label } from '@/src/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/src/components/ui/select';
import { Progress } from '@/src/components/ui/progress';
import { Separator } from '@/src/components/ui/separator';
import { Switch } from '@/src/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/src/components/ui/tabs';
import {
  ALLOWED_FLOW_ACTIONS,
  createStarterFlowTemplates,
  defaultStepLabel,
  generateFlowAutomationScript,
} from '../engine/flowHelpers';
import { parseComparisonUrl } from '../engine/figmaUrl';
import { downloadTextFile } from '../utils/canvasHelpers';
import { cn } from '@/src/lib/utils';
import {
  AuthConfigSection,
  buildAuthConfigFromState,
  createEmptyAuthState,
  type AuthFormState,
} from './AuthConfigSection';
import type {
  FlowCheckpoint,
  FlowDefinition,
  FlowRunResult,
  FlowStep,
  FlowStepAction,
  ScriptFramework,
} from '../types/diff';

interface FlowsViewProps {
  siteCaptureAvailable: boolean;
  onCompareCheckpointPair: (payload: {
    title: string;
    suite: string;
    baselineName: string;
    baselineUrl: string;
    baselineSrc: string;
    actualName: string;
    actualUrl: string;
    actualSrc: string;
    fullPage: boolean;
    authMode?: AuthFormState['mode'];
  }) => Promise<void>;
}

const ACTION_LABELS: Record<FlowStepAction, string> = {
  goto: 'Go to URL',
  fill: 'Fill Input',
  click: 'Click Element',
  press: 'Press Key',
  wait: 'Wait',
  scroll: 'Scroll Page',
  assertText: 'Assert Text',
  assertVisible: 'Assert Visible',
  checkpoint: 'Checkpoint',
};

const VIEWPORT_OPTIONS = [
  { id: 'desktop', label: 'Desktop', width: 1280, height: 760, icon: Monitor },
  { id: 'wide', label: 'Wide', width: 1440, height: 900, icon: Monitor },
  { id: 'tablet', label: 'Tablet', width: 768, height: 1024, icon: Tablet },
  { id: 'mobile', label: 'Mobile', width: 390, height: 844, icon: Smartphone },
] as const;

export function FlowsView({
  siteCaptureAvailable,
  onCompareCheckpointPair,
}: FlowsViewProps) {
  const templates = useMemo(() => createStarterFlowTemplates(), []);
  const [flow, setFlow] = useState<FlowDefinition>(() => templates[0]);
  const [authState, setAuthState] = useState<AuthFormState>(() => createEmptyAuthState('none'));
  const [revealSecrets, setRevealSecrets] = useState(false);

  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stageText, setStageText] = useState('');
  const [error, setError] = useState('');

  const [targetResult, setTargetResult] = useState<FlowRunResult | null>(null);
  const [baselineResult, setBaselineResult] = useState<FlowRunResult | null>(null);
  const [comparingCpId, setComparingCpId] = useState<string | null>(null);

  const [scriptFramework, setScriptFramework] = useState<ScriptFramework>('playwright');
  const [showScript, setShowScript] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);

  const generatedScript = useMemo(
    () => generateFlowAutomationScript(flow, scriptFramework),
    [flow, scriptFramework],
  );

  const addStep = (action: FlowStepAction) => {
    const step: FlowStep = {
      id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      action,
      label: defaultStepLabel({ action }),
      selector: action === 'fill' || action === 'click' || action === 'assertVisible' ? '' : undefined,
      value: action === 'wait' ? '600' : action === 'scroll' ? 'bottom' : action === 'press' ? 'Enter' : '',
      url: action === 'goto' ? '' : undefined,
      secret: false,
      fullPage: action === 'checkpoint' ? false : undefined,
    };
    setFlow((prev) => ({ ...prev, steps: [...prev.steps, step] }));
  };

  const updateStep = (id: string, patch: Partial<FlowStep>) => {
    setFlow((prev) => ({
      ...prev,
      steps: prev.steps.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const moveStep = (index: number, delta: -1 | 1) => {
    setFlow((prev) => {
      const nextIndex = index + delta;
      if (nextIndex < 0 || nextIndex >= prev.steps.length) return prev;
      const copy = [...prev.steps];
      const [moved] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, moved);
      return { ...prev, steps: copy };
    });
  };

  const duplicateStep = (index: number) => {
    setFlow((prev) => {
      const source = prev.steps[index];
      const clone: FlowStep = {
        ...source,
        id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        value: source.secret ? '' : source.value,
      };
      const copy = [...prev.steps];
      copy.splice(index + 1, 0, clone);
      return { ...prev, steps: copy };
    });
  };

  const removeStep = (id: string) => {
    setFlow((prev) => ({
      ...prev,
      steps: prev.steps.filter((s) => s.id !== id),
    }));
  };

  const loadTemplate = (templateId: string) => {
    const found = templates.find((t) => t.id === templateId);
    if (!found) return;
    setFlow(found);
    setTargetResult(null);
    setBaselineResult(null);
    setError('');
  };

  const executeSingleEnv = async (
    baseUrl: string,
    authConfig: ReturnType<typeof buildAuthConfigFromState>,
  ): Promise<FlowRunResult> => {
    const res = await fetch('/api/flow/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        baseUrl,
        width: flow.width,
        height: flow.height,
        steps: flow.steps,
        auth: authConfig,
      }),
    });
    const data = (await res.json()) as FlowRunResult;
    if (!Array.isArray(data.steps)) {
      throw new Error(data.error || 'Flow execution failed.');
    }
    return data;
  };

  const handleRunFlow = async () => {
    setError('');
    setTargetResult(null);
    setBaselineResult(null);

    const parsedTarget = parseComparisonUrl(flow.targetUrl);
    if (!parsedTarget.valid || !parsedTarget.normalizedUrl) {
      setError(parsedTarget.error || 'Enter a valid Target URL to run this flow.');
      return;
    }

    let parsedBaseUrl: string | undefined;
    if (flow.compareDual) {
      const parsedBase = parseComparisonUrl(flow.baselineUrl);
      if (!parsedBase.valid || !parsedBase.normalizedUrl) {
        setError(parsedBase.error || 'Enter a valid Baseline environment URL.');
        return;
      }
      parsedBaseUrl = parsedBase.normalizedUrl;
    }

    if (flow.steps.length === 0) {
      setError('Add at least one step before running the flow.');
      return;
    }

    const authConfig = buildAuthConfigFromState(authState);
    setRunning(true);
    setProgress(15);
    setStageText(
      flow.compareDual
        ? `Running flow on ${flow.baselineLabel} & ${flow.targetLabel} in parallel...`
        : `Running automated flow on ${flow.targetLabel}...`,
    );

    try {
      if (flow.compareDual && parsedBaseUrl) {
        let doneCount = 0;
        const basePromise = executeSingleEnv(parsedBaseUrl, authConfig).then((res) => {
          doneCount += 1;
          setBaselineResult(res);
          setProgress(doneCount === 1 ? 58 : 96);
          setStageText(
            doneCount === 1
              ? `${flow.baselineLabel} finished. Waiting for ${flow.targetLabel}...`
              : 'Both flows finished.',
          );
          return res;
        });
        const targetPromise = executeSingleEnv(parsedTarget.normalizedUrl, authConfig).then((res) => {
          doneCount += 1;
          setTargetResult(res);
          setProgress(doneCount === 1 ? 58 : 96);
          setStageText(
            doneCount === 1
              ? `${flow.targetLabel} finished. Waiting for ${flow.baselineLabel}...`
              : 'Both flows finished.',
          );
          return res;
        });
        await Promise.all([basePromise, targetPromise]);
      } else {
        const res = await executeSingleEnv(parsedTarget.normalizedUrl, authConfig);
        setTargetResult(res);
        setProgress(100);
        setStageText(res.ok ? 'Flow completed.' : 'Flow stopped on a failed step.');
        if (!res.ok && res.error) {
          setError(res.error);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to execute automated flow.');
    } finally {
      setRunning(false);
    }
  };

  const handleComparePair = async (
    baseCp: FlowCheckpoint,
    targetCp: FlowCheckpoint,
  ) => {
    setComparingCpId(targetCp.id);
    try {
      await onCompareCheckpointPair({
        title: `${flow.name} · ${targetCp.label}`,
        suite: flow.suite || 'Automated Flows',
        baselineName: `${flow.baselineLabel || 'Baseline'} (${baseCp.width}×${baseCp.height})`,
        baselineUrl: baseCp.url,
        baselineSrc: baseCp.dataUrl,
        actualName: `${flow.targetLabel || 'Target'} (${targetCp.width}×${targetCp.height})`,
        actualUrl: targetCp.url,
        actualSrc: targetCp.dataUrl,
        fullPage: targetCp.fullPage || baseCp.fullPage,
        authMode: authState.mode !== 'none' ? authState.mode : undefined,
      });
    } finally {
      setComparingCpId(null);
    }
  };

  const handleCopyScript = async () => {
    await navigator.clipboard.writeText(generatedScript);
    setCopiedScript(true);
    setTimeout(() => setCopiedScript(false), 1800);
  };

  const handleDownloadScript = () => {
    const slug =
      flow.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'automated-flow';
    const ext =
      scriptFramework === 'playwright'
        ? '.spec.ts'
        : scriptFramework === 'cypress'
          ? '.cy.ts'
          : '.visual.mjs';
    downloadTextFile(generatedScript, `${slug}${ext}`, 'text/plain;charset=utf-8');
  };

  const matchedCheckpoints = useMemo(() => {
    if (!baselineResult || !targetResult) return [];
    return targetResult.checkpoints
      .map((tcp, idx) => ({
        target: tcp,
        baseline:
          baselineResult.checkpoints.find((b) => b.stepId === tcp.stepId) ??
          baselineResult.checkpoints[idx],
      }))
      .filter((pair): pair is { target: FlowCheckpoint; baseline: FlowCheckpoint } =>
        Boolean(pair.baseline),
      );
  }, [baselineResult, targetResult]);

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6 space-y-5">
      {/* Header & templates */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Workflow className="size-5 text-primary" aria-hidden="true" />
            <h1 className="font-display text-xl font-bold tracking-tight text-foreground">
              Automated Visual Flows
            </h1>
          </div>
          <p className="text-sm text-muted-foreground max-w-2xl">
            Build multi-step login, navigation, and scrolling flows. Capture checkpoints at any step and compare QA against Production pixel-by-pixel.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
          {templates.map((tpl) => (
            <Button
              key={tpl.id}
              type="button"
              variant={flow.id === tpl.id ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => loadTemplate(tpl.id)}
              className="w-full sm:w-auto text-xs truncate"
            >
              {tpl.name}
            </Button>
          ))}
        </div>
      </div>

      {!siteCaptureAvailable && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertDescription>
            Server-side headless browser automation is unavailable in this environment. You can still build flows and export Playwright, Cypress, or Puppeteer scripts.
          </AlertDescription>
        </Alert>
      )}

      {/* Flow config card */}
      <Card className="p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="flow-name">Flow Name</Label>
            <Input
              id="flow-name"
              value={flow.name}
              onChange={(e) => setFlow((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="Checkout Login Flow"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="flow-suite">Suite</Label>
            <Input
              id="flow-suite"
              value={flow.suite}
              onChange={(e) => setFlow((prev) => ({ ...prev, suite: e.target.value }))}
              placeholder="Auth Flows"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Viewport</Label>
            <Tabs
              value={
                VIEWPORT_OPTIONS.find((v) => v.width === flow.width && v.height === flow.height)
                  ?.id ?? 'desktop'
              }
              onValueChange={(id) => {
                const vp = VIEWPORT_OPTIONS.find((v) => v.id === id);
                if (vp) setFlow((prev) => ({ ...prev, width: vp.width, height: vp.height }));
              }}
            >
              <TabsList className="grid w-full grid-cols-4 h-9 p-0.5" aria-label="Flow viewport">
                {VIEWPORT_OPTIONS.map((vp) => {
                  const Icon = vp.icon;
                  return (
                  <TabsTrigger
                      key={vp.id}
                      value={vp.id}
                      aria-label={`${vp.label} (${vp.width}px)`}
                      className="text-[11px] px-1 gap-1"
                    >
                      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                      <span className="hidden sm:inline">{vp.label}</span>
                      <span className="sm:hidden font-mono text-[10px]">{vp.width}</span>
                    </TabsTrigger>
                  );
                })}
              </TabsList>
            </Tabs>
          </div>
        </div>

        <Separator />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Switch
              id="flow-dual-toggle"
              checked={flow.compareDual}
              onCheckedChange={(checked) =>
                setFlow((prev) => ({ ...prev, compareDual: checked }))
              }
            />
            <Label htmlFor="flow-dual-toggle" className="text-xs font-medium cursor-pointer">
              Compare two environments (QA vs Production)
            </Label>
          </div>
          <span className="text-[11px] text-muted-foreground">
            Runs identical steps against both URLs and pairs checkpoints automatically.
          </span>
        </div>

        <div className={cn('grid gap-3 min-w-0', flow.compareDual ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1')}>
          {flow.compareDual && (
            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="flow-baseline-url" className="text-xs">
                Baseline URL ({flow.baselineLabel})
              </Label>
              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  value={flow.baselineLabel}
                  onChange={(e) => setFlow((prev) => ({ ...prev, baselineLabel: e.target.value }))}
                  aria-label="Baseline label"
                  placeholder="Production"
                  className="w-full sm:w-28 shrink-0"
                />
                <Input
                  id="flow-baseline-url"
                  type="url"
                  value={flow.baselineUrl}
                  onChange={(e) => setFlow((prev) => ({ ...prev, baselineUrl: e.target.value }))}
                  placeholder="https://app.example.com"
                  className="flex-1 min-w-0"
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5 min-w-0">
            <Label htmlFor="flow-target-url" className="text-xs">
              {flow.compareDual ? `Target URL (${flow.targetLabel})` : 'Starting Website URL'}
            </Label>
            <div className="flex flex-col sm:flex-row gap-2">
              {flow.compareDual && (
                <Input
                  value={flow.targetLabel}
                  onChange={(e) => setFlow((prev) => ({ ...prev, targetLabel: e.target.value }))}
                  aria-label="Target label"
                  placeholder="QA"
                  className="w-full sm:w-28 shrink-0"
                />
              )}
              <Input
                id="flow-target-url"
                type="url"
                value={flow.targetUrl}
                onChange={(e) => setFlow((prev) => ({ ...prev, targetUrl: e.target.value }))}
                placeholder="https://qa.example.com"
                className="flex-1 min-w-0"
              />
            </div>
          </div>
        </div>

        <AuthConfigSection
          value={authState}
          onChange={setAuthState}
          label="Pre-Flow Auth"
        />
      </Card>

      {/* Step Builder */}
      <Card className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Flow Steps ({flow.steps.length}/25)
            </h2>
            <p className="text-xs text-muted-foreground">
              Use Secret on password/token fields so values are masked in logs and replaced with env vars in scripts.
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => setRevealSecrets((r) => !r)}
            className="text-xs text-muted-foreground"
          >
            {revealSecrets ? (
              <EyeOff className="size-3.5" aria-hidden="true" />
            ) : (
              <Eye className="size-3.5" aria-hidden="true" />
            )}
            {revealSecrets ? 'Hide secrets' : 'Show secrets'}
          </Button>
        </div>

        <div className="space-y-2.5">
          {flow.steps.map((step, index) => (
            <div
              key={step.id}
              className="rounded-lg border border-border bg-muted/20 p-3 space-y-2.5 overflow-hidden min-w-0"
              data-testid={`flow-step-${index + 1}`}
            >
              {/* Responsive step header: 2 rows on mobile (no overlap), 1 compact row on sm+ */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
                <div className="flex items-center justify-between gap-2 sm:contents">
                  <div className="flex items-center gap-2 min-w-0 flex-1 sm:flex-none">
                    <Badge variant="secondary" className="font-mono text-[10px] h-5 px-1.5 shrink-0">
                      {index + 1}
                    </Badge>
                    <Select
                      value={step.action}
                      onValueChange={(val) =>
                        updateStep(step.id, { action: val as FlowStepAction })
                      }
                    >
                      <SelectTrigger
                        size="sm"
                        aria-label={`Step ${index + 1} action`}
                        className="flex-1 sm:flex-none sm:w-[152px] min-w-0 font-medium"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ALLOWED_FLOW_ACTIONS.map((a) => (
                          <SelectItem key={a} value={a}>
                            {ACTION_LABELS[a]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0 sm:order-3">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      disabled={index === 0}
                      onClick={() => moveStep(index, -1)}
                      aria-label="Move step up"
                    >
                      <ArrowUp className="size-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      disabled={index === flow.steps.length - 1}
                      onClick={() => moveStep(index, 1)}
                      aria-label="Move step down"
                    >
                      <ArrowDown className="size-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => duplicateStep(index)}
                      aria-label="Duplicate step"
                    >
                      <Copy className="size-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => removeStep(step.id)}
                      aria-label="Remove step"
                      className="text-muted-foreground hover:text-rose-700 dark:hover:text-rose-400"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>

                <Input
                  aria-label={`Step ${index + 1} label`}
                  value={step.label ?? ''}
                  onChange={(e) => updateStep(step.id, { label: e.target.value })}
                  placeholder={defaultStepLabel(step)}
                  className="h-8 text-xs w-full sm:flex-1 min-w-0 sm:order-2"
                />
              </div>

              {/* Contextual step inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {step.action === 'goto' && (
                  <Input
                    aria-label={`Step ${index + 1} URL`}
                    type="url"
                    value={step.url ?? ''}
                    onChange={(e) => updateStep(step.id, { url: e.target.value })}
                    placeholder="Leave blank to use starting URL, or enter https://..."
                    className="h-8 text-xs sm:col-span-2"
                  />
                )}

                {(step.action === 'fill' ||
                  step.action === 'click' ||
                  step.action === 'assertVisible' ||
                  step.action === 'assertText' ||
                  step.action === 'wait') && (
                  <Input
                    aria-label={`Step ${index + 1} CSS selector`}
                    value={step.selector ?? ''}
                    onChange={(e) => updateStep(step.id, { selector: e.target.value })}
                    placeholder={
                      step.action === 'wait'
                        ? 'CSS selector (optional, else pause ms)'
                        : step.action === 'assertText'
                          ? 'CSS selector (optional, default body)'
                          : 'CSS selector e.g. #email or button[type="submit"]'
                    }
                    className="h-8 text-xs font-mono"
                  />
                )}

                {step.action === 'fill' && (
                  <div className="flex items-center gap-2">
                    <Input
                      aria-label={`Step ${index + 1} value`}
                      type={step.secret && !revealSecrets ? 'password' : 'text'}
                      value={step.value ?? ''}
                      onChange={(e) => updateStep(step.id, { value: e.target.value })}
                      placeholder={step.secret ? 'Secret value (masked)' : 'Value to type'}
                      className="h-8 text-xs flex-1 min-w-0"
                    />
                    <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground whitespace-nowrap cursor-pointer">
                      <Switch
                        checked={Boolean(step.secret)}
                        onCheckedChange={(checked) =>
                          updateStep(step.id, { secret: checked })
                        }
                      />
                      Secret
                    </label>
                  </div>
                )}

                {step.action === 'press' && (
                  <Input
                    aria-label={`Step ${index + 1} key`}
                    value={step.value ?? 'Enter'}
                    onChange={(e) => updateStep(step.id, { value: e.target.value })}
                    placeholder="Enter, Tab, Escape..."
                    className="h-8 text-xs font-mono"
                  />
                )}

                {step.action === 'wait' && (
                  <Input
                    aria-label={`Step ${index + 1} duration`}
                    value={step.value ?? '600'}
                    onChange={(e) => updateStep(step.id, { value: e.target.value })}
                    placeholder="Pause ms (0-5000)"
                    className="h-8 text-xs font-mono"
                  />
                )}

                {step.action === 'scroll' && (
                  <Input
                    aria-label={`Step ${index + 1} scroll target`}
                    value={step.value ?? 'bottom'}
                    onChange={(e) => updateStep(step.id, { value: e.target.value })}
                    placeholder="top, bottom, or pixel offset (e.g. 900)"
                    className="h-8 text-xs font-mono sm:col-span-2"
                  />
                )}

                {step.action === 'assertText' && (
                  <Input
                    aria-label={`Step ${index + 1} expected text`}
                    value={step.value ?? ''}
                    onChange={(e) => updateStep(step.id, { value: e.target.value })}
                    placeholder="Expected text substring"
                    className="h-8 text-xs"
                  />
                )}

                {step.action === 'checkpoint' && (
                  <div className="flex items-center gap-2 sm:col-span-2">
                    <Switch
                      id={`cp-full-${step.id}`}
                      checked={Boolean(step.fullPage)}
                      onCheckedChange={(checked) =>
                        updateStep(step.id, { fullPage: checked })
                      }
                    />
                    <Label htmlFor={`cp-full-${step.id}`} className="text-xs cursor-pointer">
                      Capture full scrollable page at this checkpoint
                    </Label>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Add step toolbar */}
        <div className="space-y-2 pt-1">
          <span className="block text-xs font-medium text-muted-foreground">Add step</span>
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5">
            {(['goto', 'fill', 'click', 'wait', 'scroll', 'assertVisible', 'assertText', 'checkpoint'] as const).map(
              (action) => (
                <Button
                  key={action}
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={flow.steps.length >= 25}
                  onClick={() => addStep(action)}
                  className="justify-start sm:justify-center h-8 sm:h-7 px-2.5 text-xs"
                >
                  <Plus className="size-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {action === 'checkpoint' ? 'Checkpoint' : ACTION_LABELS[action]}
                  </span>
                </Button>
              ),
            )}
          </div>
        </div>

        {error && (
          <Alert variant="destructive" className="py-2.5">
            <AlertCircle className="size-4" aria-hidden="true" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-3 border-t border-border">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowScript((s) => !s)}
            className="w-full sm:w-auto"
          >
            <FileCode2 className="size-3.5" aria-hidden="true" />
            {showScript ? 'Hide Flow Script' : 'Export Flow Script'}
          </Button>
          <Button
            type="button"
            onClick={() => void handleRunFlow()}
            disabled={running || !siteCaptureAvailable}
            data-testid="run-flow-button"
            className="w-full sm:w-auto"
          >
            {running ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="size-4" aria-hidden="true" />
            )}
            {running
              ? 'Running Flow...'
              : flow.compareDual
                ? 'Run Dual-Env Flow'
                : 'Run Automated Flow'}
          </Button>
        </div>

        {running && (
          <div className="space-y-1.5 pt-1" data-testid="flow-run-progress">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">{stageText}</span>
              <span className="font-mono tabular-nums text-foreground">{progress}%</span>
            </div>
            <Progress value={progress} aria-label="Flow execution progress" />
          </div>
        )}
      </Card>

      {/* Export script panel */}
      {showScript && (
        <Card className="p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Tabs
              value={scriptFramework}
              onValueChange={(v) => setScriptFramework(v as ScriptFramework)}
            >
              <TabsList className="h-8 p-0.5">
                <TabsTrigger value="playwright" className="text-xs px-2.5">
                  Playwright
                </TabsTrigger>
                <TabsTrigger value="cypress" className="text-xs px-2.5">
                  Cypress
                </TabsTrigger>
                <TabsTrigger value="puppeteer" className="text-xs px-2.5">
                  Puppeteer
                </TabsTrigger>
              </TabsList>
            </Tabs>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="xs" onClick={handleCopyScript}>
                <Copy className="size-3.5" aria-hidden="true" />
                {copiedScript ? 'Copied' : 'Copy'}
              </Button>
              <Button type="button" variant="secondary" size="xs" onClick={handleDownloadScript}>
                <Download className="size-3.5" aria-hidden="true" />
                Download
              </Button>
            </div>
          </div>
          <pre className="rounded-md border border-border bg-muted/40 p-3.5 text-xs font-mono overflow-x-auto max-h-80 leading-relaxed text-foreground">
            {generatedScript}
          </pre>
        </Card>
      )}

      {/* Paired Checkpoints for Dual-Env Diff */}
      {matchedCheckpoints.length > 0 && (
        <Card className="p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2">
            <GitCompareArrows className="size-4 text-primary" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-foreground">
              Paired Checkpoint Diffs ({matchedCheckpoints.length})
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {matchedCheckpoints.map(({ baseline, target }) => (
              <div
                key={target.id}
                className="rounded-lg border border-border bg-muted/20 p-3 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground truncate">
                    {target.label}
                  </span>
                  <Badge variant="outline" className="font-mono text-[10px] shrink-0">
                    {target.fullPage ? 'Full Page' : 'Viewport'}
                  </Badge>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <figure className="space-y-1">
                    <img
                      src={baseline.dataUrl}
                      alt={`${flow.baselineLabel} ${baseline.label}`}
                      className="w-full h-28 object-cover object-top rounded border border-border bg-white"
                    />
                    <figcaption className="text-[10px] text-muted-foreground truncate">
                      {flow.baselineLabel} · {baseline.width}×{baseline.height}
                    </figcaption>
                  </figure>
                  <figure className="space-y-1">
                    <img
                      src={target.dataUrl}
                      alt={`${flow.targetLabel} ${target.label}`}
                      className="w-full h-28 object-cover object-top rounded border border-border bg-white"
                    />
                    <figcaption className="text-[10px] text-muted-foreground truncate">
                      {flow.targetLabel} · {target.width}×{target.height}
                    </figcaption>
                  </figure>
                </div>
                <Button
                  type="button"
                  size="xs"
                  className="w-full"
                  disabled={comparingCpId === target.id}
                  onClick={() => void handleComparePair(baseline, target)}
                >
                  {comparingCpId === target.id ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  )}
                  Open Pixel Diff in Workspace
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Results Timeline */}
      {(targetResult || baselineResult) && (
        <div
          className={cn(
            'grid gap-4',
            baselineResult && targetResult ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1',
          )}
        >
          {[
            baselineResult ? { label: flow.baselineLabel || 'Baseline', result: baselineResult } : null,
            targetResult ? { label: flow.targetLabel || 'Target', result: targetResult } : null,
          ]
            .filter((x): x is { label: string; result: FlowRunResult } => Boolean(x))
            .map(({ label, result }) => (
              <Card key={label} className="p-4 space-y-3" data-testid="flow-result-card">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {result.ok ? (
                      <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                    ) : (
                      <XCircle className="size-4 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
                    )}
                    <span className="text-sm font-semibold text-foreground truncate">
                      {label}
                    </span>
                  </div>
                  <Badge variant={result.ok ? 'success' : 'destructive'} className="font-mono text-[10px]">
                    {result.ok ? 'Passed' : 'Failed'} · {result.durationMs}ms
                  </Badge>
                </div>

                <div className="divide-y divide-border rounded-md border border-border overflow-hidden">
                  {result.steps.map((s) => (
                    <div
                      key={`${label}-${s.stepId}-${s.index}`}
                      className="flex items-start justify-between gap-3 px-3 py-2 text-xs bg-card"
                    >
                      <div className="min-w-0 flex items-start gap-2">
                        {s.status === 'passed' ? (
                          <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                        ) : s.status === 'failed' ? (
                          <XCircle className="size-3.5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                        ) : (
                          <span className="size-3 rounded-full border border-border shrink-0 mt-0.5" aria-hidden="true" />
                        )}
                        <div className="min-w-0">
                          <div className="font-medium text-foreground truncate">
                            {s.index}. {s.label}
                          </div>
                          <div className="text-[11px] text-muted-foreground font-mono truncate">
                            {s.detail}
                          </div>
                          {s.error && (
                            <p className="text-[11px] text-rose-700 dark:text-rose-400 mt-0.5">{s.error}</p>
                          )}
                        </div>
                      </div>
                      <span className="font-mono text-[10px] text-muted-foreground tabular-nums shrink-0">
                        {s.status === 'skipped' ? 'skipped' : `${s.durationMs}ms`}
                      </span>
                    </div>
                  ))}
                </div>

                {!flow.compareDual && result.checkpoints.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    {result.checkpoints.map((cp) => (
                      <figure
                        key={cp.id}
                        className="rounded-md border border-border overflow-hidden bg-muted/20"
                      >
                        <img
                          src={cp.dataUrl}
                          alt={cp.label}
                          className="w-full h-40 object-cover object-top bg-white"
                        />
                        <figcaption className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-medium text-foreground truncate inline-flex items-center gap-1">
                            <Camera className="size-3 text-muted-foreground shrink-0" aria-hidden="true" />
                            {cp.label}
                          </span>
                          <span className="font-mono text-muted-foreground shrink-0">
                            {cp.width}×{cp.height}
                          </span>
                        </figcaption>
                      </figure>
                    ))}
                  </div>
                )}
              </Card>
            ))}
        </div>
      )}
    </div>
  );
}

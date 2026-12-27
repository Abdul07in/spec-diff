'use client';

import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Frame,
  GitCompareArrows,
  Globe,
  ImageUp,
  Loader2,
  Monitor,
  RefreshCw,
  Save,
  Smartphone,
  Tablet,
  Trash2,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { Badge } from '@/src/components/ui/badge';
import { Button } from '@/src/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog';
import { Input } from '@/src/components/ui/input';
import { Label } from '@/src/components/ui/label';
import { Separator } from '@/src/components/ui/separator';
import { Slider } from '@/src/components/ui/slider';
import { Tabs, TabsList, TabsTrigger } from '@/src/components/ui/tabs';
import { parseComparisonUrl } from '../engine/figmaUrl';
import { fileToDataUrl } from '../utils/canvasHelpers';
import {
  AuthConfigSection,
  buildAuthConfigFromState,
  createEmptyAuthState,
  type AuthFormState,
} from './AuthConfigSection';
import type {
  AuthConfig,
  CaptureMode,
  ComparisonSourceKind,
  RegressionRun,
  SiteCheckResult,
} from '../types/diff';

export interface EditRunPayload {
  runId: string;
  title: string;
  suite: string;
  sourceKind: ComparisonSourceKind;
  captureMode?: CaptureMode;
  authConfig?: AuthConfig;
  width: number;
  height: number;
  baselineName: string;
  baselineUrl?: string;
  baselineFileKey?: string;
  baselineNodeId?: string;
  baselineSrc: string;
  actualName: string;
  actualUrl?: string;
  actualSrc: string;
  threshold: number;
  failThresholdPercent: number;
  recaptureAfterSave: boolean;
}

interface EditRunModalProps {
  open: boolean;
  run: RegressionRun;
  siteCaptureAvailable: boolean;
  onClose: () => void;
  onSave: (payload: EditRunPayload) => Promise<void>;
}

const VIEWPORT_PRESETS = [
  { id: 'desktop', label: 'Desktop', width: 1280, height: 760, icon: Monitor },
  { id: 'wide', label: 'Wide', width: 1440, height: 900, icon: Monitor },
  { id: 'tablet', label: 'Tablet', width: 768, height: 1024, icon: Tablet },
  { id: 'mobile', label: 'Mobile', width: 390, height: 844, icon: Smartphone },
] as const;

type ViewportPresetId = (typeof VIEWPORT_PRESETS)[number]['id'];

function stripViewportSuffix(name: string): string {
  return name.replace(/\s*\(\d+×\d+\)$/, '').trim();
}

function matchViewportPreset(width: number, height: number): ViewportPresetId {
  const found = VIEWPORT_PRESETS.find((v) => v.width === width && v.height === height);
  return found ? found.id : 'desktop';
}

export function EditRunModal({
  open,
  run,
  siteCaptureAvailable,
  onClose,
  onSave,
}: EditRunModalProps) {
  const [sourceKind, setSourceKind] = useState<ComparisonSourceKind>(run.sourceKind);
  const [title, setTitle] = useState(run.title);
  const [suite, setSuite] = useState(run.suite);
  const [viewportId, setViewportId] = useState<ViewportPresetId>(
    matchViewportPreset(run.width, run.height),
  );
  const [captureMode, setCaptureMode] = useState<CaptureMode>(
    run.captureMode ?? 'viewport',
  );
  const [authState, setAuthState] = useState<AuthFormState>(() =>
    createEmptyAuthState(run.authMode ?? 'none'),
  );

  const [figmaUrl, setFigmaUrl] = useState(
    run.sourceKind === 'figma-design' ? run.baselineMeta.url || '' : '',
  );
  const [hostedUrl, setHostedUrl] = useState(
    run.sourceKind === 'figma-make' || run.sourceKind === 'screenshot-vs-url'
      ? run.actualMeta.url || ''
      : '',
  );

  const [baselineEnvLabel, setBaselineEnvLabel] = useState(
    stripViewportSuffix(run.baselineMeta.name) || 'Production',
  );
  const [baselineEnvUrl, setBaselineEnvUrl] = useState(
    run.sourceKind === 'hosted-vs-hosted' ? run.baselineMeta.url || '' : '',
  );
  const [targetEnvLabel, setTargetEnvLabel] = useState(
    stripViewportSuffix(run.actualMeta.name) || 'QA',
  );
  const [targetEnvUrl, setTargetEnvUrl] = useState(
    run.sourceKind === 'hosted-vs-hosted' ? run.actualMeta.url || '' : '',
  );

  const [baselineSrc, setBaselineSrc] = useState(run.baselineSrc);
  const [baselineName, setBaselineName] = useState(stripViewportSuffix(run.baselineMeta.name));
  const [actualSrc, setActualSrc] = useState(run.actualSrc);
  const [actualName, setActualName] = useState(stripViewportSuffix(run.actualMeta.name));

  const [threshold, setThreshold] = useState(run.threshold);
  const [failBudget, setFailBudget] = useState(run.failThresholdPercent);

  const [checkingTarget, setCheckingTarget] = useState<'single' | 'baseline' | 'target' | null>(null);
  const [checkResult, setCheckResult] = useState<{
    target: 'single' | 'baseline' | 'target';
    data: SiteCheckResult;
  } | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSourceKind(run.sourceKind);
    setTitle(run.title);
    setSuite(run.suite);
    setViewportId(matchViewportPreset(run.width, run.height));
    setCaptureMode(run.captureMode ?? 'viewport');
    setAuthState(createEmptyAuthState(run.authMode ?? 'none'));
    setFigmaUrl(run.sourceKind === 'figma-design' ? run.baselineMeta.url || '' : '');
    setHostedUrl(
      run.sourceKind === 'figma-make' || run.sourceKind === 'screenshot-vs-url'
        ? run.actualMeta.url || ''
        : '',
    );
    setBaselineEnvLabel(stripViewportSuffix(run.baselineMeta.name) || 'Production');
    setBaselineEnvUrl(run.sourceKind === 'hosted-vs-hosted' ? run.baselineMeta.url || '' : '');
    setTargetEnvLabel(stripViewportSuffix(run.actualMeta.name) || 'QA');
    setTargetEnvUrl(run.sourceKind === 'hosted-vs-hosted' ? run.actualMeta.url || '' : '');
    setBaselineSrc(run.baselineSrc);
    setBaselineName(stripViewportSuffix(run.baselineMeta.name));
    setActualSrc(run.actualSrc);
    setActualName(stripViewportSuffix(run.actualMeta.name));
    setThreshold(run.threshold);
    setFailBudget(run.failThresholdPercent);
    setCheckResult(null);
    setError('');
  }, [open, run]);

  const activeViewport =
    VIEWPORT_PRESETS.find((v) => v.id === viewportId) ?? VIEWPORT_PRESETS[0];

  const handleCheckUrl = async (
    rawUrl: string,
    target: 'single' | 'baseline' | 'target',
  ) => {
    setError('');
    setCheckResult(null);
    const parsed = parseComparisonUrl(rawUrl);
    if (!parsed.valid || !parsed.normalizedUrl) {
      setError(parsed.error || 'Enter a valid https:// website URL.');
      return;
    }
    setCheckingTarget(target);
    try {
      const res = await fetch('/api/site/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: parsed.normalizedUrl }),
      });
      const data = (await res.json()) as SiteCheckResult;
      setCheckResult({ target, data });
      if (!data.ok && data.error) setError(data.error);
    } catch {
      setError('Unable to reach server to check URL.');
    } finally {
      setCheckingTarget(null);
    }
  };

  const handleFilePick = async (
    file: File | undefined,
    target: 'baseline' | 'actual',
  ) => {
    if (!file) return;
    setError('');
    try {
      const dataUrl = await fileToDataUrl(file);
      if (target === 'baseline') {
        setBaselineSrc(dataUrl);
        setBaselineName(file.name);
      } else {
        setActualSrc(dataUrl);
        setActualName(file.name);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read image file.');
    }
  };

  const canRecapture =
    siteCaptureAvailable &&
    (sourceKind === 'hosted-vs-hosted' ||
      sourceKind === 'figma-make' ||
      sourceKind === 'screenshot-vs-url');

  const submitWithOption = async (recaptureAfterSave: boolean) => {
    setError('');
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Enter a name for this comparison run.');
      return;
    }

    let nextBaselineName = baselineName || stripViewportSuffix(run.baselineMeta.name) || 'Baseline';
    let nextActualName = actualName || stripViewportSuffix(run.actualMeta.name) || 'Actual';
    let nextBaselineUrl: string | undefined;
    let nextActualUrl: string | undefined;
    let nextFileKey = run.baselineMeta.fileKey;
    let nextNodeId = run.baselineMeta.nodeId;

    if (sourceKind === 'hosted-vs-hosted') {
      const pBase = parseComparisonUrl(baselineEnvUrl);
      if (!pBase.valid || !pBase.normalizedUrl) {
        setError(pBase.error || 'Enter a valid Baseline environment URL.');
        return;
      }
      const pTarget = parseComparisonUrl(targetEnvUrl);
      if (!pTarget.valid || !pTarget.normalizedUrl) {
        setError(pTarget.error || 'Enter a valid Target environment URL.');
        return;
      }
      nextBaselineUrl = pBase.normalizedUrl;
      nextActualUrl = pTarget.normalizedUrl;
      nextBaselineName = baselineEnvLabel.trim() || new URL(pBase.normalizedUrl).hostname;
      nextActualName = targetEnvLabel.trim() || new URL(pTarget.normalizedUrl).hostname;
      if (!recaptureAfterSave && ((baselineSrc && !actualSrc) || (!baselineSrc && actualSrc))) {
        setError('Attach screenshots for both environments, or clear both and click Save & Re-capture.');
        return;
      }
    } else if (sourceKind === 'figma-make' || sourceKind === 'screenshot-vs-url') {
      const pHost = parseComparisonUrl(hostedUrl);
      if (!pHost.valid || !pHost.normalizedUrl) {
        setError(pHost.error || 'Enter a valid website URL.');
        return;
      }
      if (!baselineSrc) {
        setError(
          sourceKind === 'screenshot-vs-url'
            ? 'Baseline screenshot is required for Screenshot vs Live URL comparisons.'
            : 'Baseline Figma image is required for Figma vs Live URL comparisons.',
        );
        return;
      }
      nextActualUrl = pHost.normalizedUrl;
      nextActualName = new URL(pHost.normalizedUrl).hostname;
    } else if (sourceKind === 'figma-design') {
      if (figmaUrl.trim()) {
        const pFigma = parseComparisonUrl(figmaUrl);
        if (!pFigma.valid) {
          setError(pFigma.error || 'Invalid Figma reference URL.');
          return;
        }
        nextBaselineUrl = pFigma.normalizedUrl;
        nextFileKey = pFigma.fileKey;
        nextNodeId = pFigma.nodeId;
      }
      if (!baselineSrc || !actualSrc) {
        setError('Both Baseline and Actual images are required.');
        return;
      }
    } else if (!baselineSrc || !actualSrc) {
      setError('Both Baseline and Actual images are required.');
      return;
    }

    setSaving(true);
    try {
      const authConfig = buildAuthConfigFromState(authState);
      await onSave({
        runId: run.id,
        title: cleanTitle,
        suite: suite.trim() || 'Visual QA',
        sourceKind,
        captureMode,
        authConfig,
        width: activeViewport.width,
        height: activeViewport.height,
        baselineName: nextBaselineName,
        baselineUrl: nextBaselineUrl,
        baselineFileKey: nextFileKey,
        baselineNodeId: nextNodeId,
        baselineSrc,
        actualName: nextActualName,
        actualUrl: nextActualUrl,
        actualSrc,
        threshold,
        failThresholdPercent: failBudget,
        recaptureAfterSave,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save run settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit Comparison Settings</DialogTitle>
          <DialogDescription>
            Update URLs, viewport size, labels, thresholds, or screenshots for this run.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitWithOption(false);
          }}
          className="p-4 sm:p-6 overflow-y-auto space-y-5"
        >
          {/* Source mode */}
          <Tabs
            value={sourceKind}
            onValueChange={(v) => {
              setSourceKind(v as ComparisonSourceKind);
              setError('');
              setCheckResult(null);
            }}
          >
            <TabsList className="grid w-full grid-cols-5 h-10 p-1" aria-label="Comparison source">
              {(
                [
                  { id: 'hosted-vs-hosted', label: 'URL vs URL', shortLabel: 'URLs', icon: GitCompareArrows },
                  { id: 'figma-make', label: 'Figma vs Live', shortLabel: 'Figma', icon: Globe },
                  { id: 'screenshot-vs-url', label: 'Shot vs Live', shortLabel: 'Shot', icon: Camera },
                  { id: 'figma-design', label: 'Figma Frame', shortLabel: 'Frame', icon: Frame },
                  { id: 'upload', label: 'Image Pair', shortLabel: 'Pair', icon: ImageUp },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <TabsTrigger key={item.id} value={item.id} className="min-w-0 px-1 sm:px-1.5 py-1.5 text-[10px] sm:text-[11px] gap-1">
                    <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="md:hidden truncate">{item.shortLabel}</span>
                    <span className="hidden md:inline truncate">{item.label}</span>
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </Tabs>

          {/* Title & Suite */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="edit-cmp-title">Test Title</Label>
              <Input
                id="edit-cmp-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Homepage Desktop Diff"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-cmp-suite">Suite Name</Label>
              <Input
                id="edit-cmp-suite"
                type="text"
                value={suite}
                onChange={(e) => setSuite(e.target.value)}
                placeholder="Visual QA"
              />
            </div>
          </div>

          {/* Viewport, Capture Scope & Authentication */}
          {(sourceKind === 'figma-make' ||
            sourceKind === 'screenshot-vs-url' ||
            sourceKind === 'hosted-vs-hosted') && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Capture Viewport</Label>
                <Tabs
                  value={viewportId}
                  onValueChange={(v) => setViewportId(v as ViewportPresetId)}
                >
                  <TabsList className="grid w-full grid-cols-4 h-9 p-0.5" aria-label="Capture viewport">
                    {VIEWPORT_PRESETS.map((vp) => {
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
                          <span className="font-mono text-[10px] sm:opacity-70">{vp.width}</span>
                        </TabsTrigger>
                      );
                    })}
                  </TabsList>
                </Tabs>
              </div>

              <div className="space-y-1.5">
                <Label>Capture Scope</Label>
                <Tabs
                  value={captureMode}
                  onValueChange={(v) => setCaptureMode(v as CaptureMode)}
                >
                  <TabsList className="grid w-full grid-cols-2 h-9 p-0.5" aria-label="Capture mode">
                    <TabsTrigger value="viewport" className="text-xs px-2">
                      <span className="sm:hidden">Viewport</span>
                      <span className="hidden sm:inline">Viewport (Above the Fold)</span>
                    </TabsTrigger>
                    <TabsTrigger value="full-page" className="text-xs px-2">
                      <span className="sm:hidden">Full Page</span>
                      <span className="hidden sm:inline">Full Scrollable Page</span>
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>

              <AuthConfigSection value={authState} onChange={setAuthState} />
            </div>
          )}

          {/* URL fields */}
          {sourceKind === 'figma-design' && (
            <div className="space-y-1.5">
              <Label htmlFor="edit-figma-url">Figma Frame URL (Optional)</Label>
              <Input
                id="edit-figma-url"
                type="url"
                value={figmaUrl}
                onChange={(e) => setFigmaUrl(e.target.value)}
                placeholder="https://www.figma.com/design/..."
              />
            </div>
          )}

          {(sourceKind === 'figma-make' || sourceKind === 'screenshot-vs-url') && (
            <div className="space-y-2">
              <Label htmlFor="edit-hosted-url">Website URL</Label>
              <div className="flex gap-2">
                <Input
                  id="edit-hosted-url"
                  type="url"
                  value={hostedUrl}
                  onChange={(e) => setHostedUrl(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 min-w-0"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleCheckUrl(hostedUrl, 'single')}
                  disabled={checkingTarget === 'single'}
                >
                  {checkingTarget === 'single' && (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  )}
                  Check
                </Button>
              </div>
              {checkResult?.target === 'single' && checkResult.data.ok && (
                <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span>
                    HTTP {checkResult.data.statusCode} · {checkResult.data.responseTimeMs} ms
                    {checkResult.data.title ? ` · ${checkResult.data.title}` : ''}
                  </span>
                </div>
              )}
            </div>
          )}

          {sourceKind === 'hosted-vs-hosted' && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="edit-baseline-url" className="text-xs">
                  Baseline Environment
                </Label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    type="text"
                    aria-label="Baseline environment label"
                    value={baselineEnvLabel}
                    onChange={(e) => setBaselineEnvLabel(e.target.value)}
                    placeholder="Production"
                    className="w-full sm:w-28 font-medium shrink-0"
                  />
                  <div className="flex gap-2 flex-1 min-w-0">
                    <Input
                      id="edit-baseline-url"
                      type="url"
                      value={baselineEnvUrl}
                      onChange={(e) => setBaselineEnvUrl(e.target.value)}
                      placeholder="https://..."
                      className="flex-1 min-w-0"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleCheckUrl(baselineEnvUrl, 'baseline')}
                      disabled={checkingTarget === 'baseline'}
                      className="shrink-0"
                    >
                      {checkingTarget === 'baseline' && (
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                      )}
                      Check
                    </Button>
                  </div>
                </div>
                {checkResult?.target === 'baseline' && checkResult.data.ok && (
                  <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <Badge variant="outline" className="font-mono text-[10px] py-0 h-4 px-1.5">
                      HTTP {checkResult.data.statusCode}
                    </Badge>
                    <span>
                      {checkResult.data.responseTimeMs} ms
                      {checkResult.data.title ? ` · ${checkResult.data.title}` : ''}
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-target-url" className="text-xs">
                  Target Environment
                </Label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    type="text"
                    aria-label="Target environment label"
                    value={targetEnvLabel}
                    onChange={(e) => setTargetEnvLabel(e.target.value)}
                    placeholder="QA"
                    className="w-full sm:w-28 font-medium shrink-0"
                  />
                  <div className="flex gap-2 flex-1 min-w-0">
                    <Input
                      id="edit-target-url"
                      type="url"
                      value={targetEnvUrl}
                      onChange={(e) => setTargetEnvUrl(e.target.value)}
                      placeholder="https://..."
                      className="flex-1 min-w-0"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleCheckUrl(targetEnvUrl, 'target')}
                      disabled={checkingTarget === 'target'}
                      className="shrink-0"
                    >
                      {checkingTarget === 'target' && (
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                      )}
                      Check
                    </Button>
                  </div>
                </div>
                {checkResult?.target === 'target' && checkResult.data.ok && (
                  <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <Badge variant="outline" className="font-mono text-[10px] py-0 h-4 px-1.5">
                      HTTP {checkResult.data.statusCode}
                    </Badge>
                    <span>
                      {checkResult.data.responseTimeMs} ms
                      {checkResult.data.title ? ` · ${checkResult.data.title}` : ''}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Thresholds */}
          <Separator />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="edit-threshold" className="text-xs">
                  YIQ Threshold
                </Label>
                <Badge variant="outline" className="font-mono text-[10px] tabular-nums">
                  {threshold.toFixed(2)}
                </Badge>
              </div>
              <Slider
                id="edit-threshold"
                min={0}
                max={0.4}
                step={0.01}
                value={[threshold]}
                onValueChange={([v]) => setThreshold(v)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-fail-budget" className="text-xs">
                Fail Mismatch Budget (%)
              </Label>
              <Input
                id="edit-fail-budget"
                type="number"
                min={0.1}
                max={50}
                step={0.1}
                value={failBudget}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v) && v >= 0.1 && v <= 50) setFailBudget(v);
                }}
                className="font-mono tabular-nums"
              />
            </div>
          </div>

          {/* Screenshots */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground">Baseline Image</span>
                {baselineSrc && sourceKind === 'hosted-vs-hosted' && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Clear baseline screenshot"
                    onClick={() => {
                      setBaselineSrc('');
                      setBaselineName('');
                    }}
                    className="size-5 text-muted-foreground hover:text-rose-700 dark:hover:text-rose-400"
                  >
                    <Trash2 className="size-3" aria-hidden="true" />
                  </Button>
                )}
              </div>
              <label className="block cursor-pointer">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="sr-only"
                  onChange={(e) => handleFilePick(e.target.files?.[0], 'baseline')}
                />
                <div className="h-28 rounded-lg border border-dashed border-input bg-muted/35 hover:bg-muted/70 transition-colors flex flex-col items-center justify-center p-2.5 text-center overflow-hidden">
                  {baselineSrc ? (
                    <>
                      <img
                        src={baselineSrc}
                        alt="Baseline preview"
                        className="max-h-16 w-auto object-contain rounded-xs border border-border bg-white"
                      />
                      <span className="mt-1 text-[11px] text-muted-foreground truncate max-w-full">
                        {baselineName || 'Click to replace'}
                      </span>
                    </>
                  ) : (
                    <>
                      <ImageUp className="size-4 text-muted-foreground mb-1" aria-hidden="true" />
                      <span className="text-xs text-muted-foreground">Upload or auto-capture</span>
                    </>
                  )}
                </div>
              </label>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground">Actual Image</span>
                {actualSrc &&
                  (sourceKind === 'hosted-vs-hosted' ||
                    sourceKind === 'figma-make' ||
                    sourceKind === 'screenshot-vs-url') && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Clear actual screenshot"
                    onClick={() => {
                      setActualSrc('');
                      setActualName('');
                    }}
                    className="size-5 text-muted-foreground hover:text-rose-700 dark:hover:text-rose-400"
                  >
                    <Trash2 className="size-3" aria-hidden="true" />
                  </Button>
                )}
              </div>
              <label className="block cursor-pointer">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="sr-only"
                  onChange={(e) => handleFilePick(e.target.files?.[0], 'actual')}
                />
                <div className="h-28 rounded-lg border border-dashed border-input bg-muted/35 hover:bg-muted/70 transition-colors flex flex-col items-center justify-center p-2.5 text-center overflow-hidden">
                  {actualSrc ? (
                    <>
                      <img
                        src={actualSrc}
                        alt="Actual preview"
                        className="max-h-16 w-auto object-contain rounded-xs border border-border bg-white"
                      />
                      <span className="mt-1 text-[11px] text-muted-foreground truncate max-w-full">
                        {actualName || 'Click to replace'}
                      </span>
                    </>
                  ) : (
                    <>
                      <ImageUp className="size-4 text-muted-foreground mb-1" aria-hidden="true" />
                      <span className="text-xs text-muted-foreground">Upload or auto-capture</span>
                    </>
                  )}
                </div>
              </label>
            </div>
          </div>

          {error && (
            <Alert variant="destructive" className="py-2.5">
              <AlertCircle className="size-4" aria-hidden="true" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <DialogFooter className="flex-wrap">
            <Button type="button" variant="outline" onClick={onClose} className="w-full sm:w-auto">
              Cancel
            </Button>
            <Button type="submit" variant={canRecapture ? 'secondary' : 'default'} disabled={saving} className="w-full sm:w-auto">
              {saving ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="size-3.5" aria-hidden="true" />
              )}
              Save Changes
            </Button>
            {canRecapture && (
              <Button
                type="button"
                disabled={saving}
                onClick={() => void submitWithOption(true)}
                className="w-full sm:w-auto"
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
                Save & Re-capture
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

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
  Play,
  ScanLine,
  Smartphone,
  Tablet,
  Workflow,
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
  AuthMode,
  CaptureMode,
  ComparisonSourceKind,
  SiteCheckResult,
} from '../types/diff';

export interface NewComparisonPayload {
  title: string;
  suite: string;
  sourceKind: ComparisonSourceKind;
  captureMode?: CaptureMode;
  targetSelector?: string;
  authMode?: AuthMode;
  baselineName: string;
  baselineSrc: string;
  baselineUrl?: string;
  baselineFileKey?: string;
  baselineNodeId?: string;
  actualName: string;
  actualSrc: string;
  actualUrl?: string;
  isLiveFrame?: boolean;
}

export interface EnqueueCapturePayload {
  title: string;
  suite: string;
  sourceKind: ComparisonSourceKind;
  captureMode?: CaptureMode;
  targetSelector?: string;
  authConfig?: AuthConfig;
  width: number;
  height: number;
  baselineName: string;
  baselineSrc?: string;
  baselineUrl?: string;
  actualName: string;
  actualUrl: string;
}

interface NewComparisonModalProps {
  open: boolean;
  initialMode?: ComparisonSourceKind;
  onClose: () => void;
  onSubmit: (payload: NewComparisonPayload) => Promise<void>;
  onEnqueueCapture?: (payload: EnqueueCapturePayload) => void;
  figmaConnected?: boolean;
  siteCaptureAvailable?: boolean;
  onOpenSettings?: () => void;
  onOpenFlows?: () => void;
}

const VIEWPORT_PRESETS = [
  { id: 'desktop', label: 'Desktop', width: 1280, height: 760, icon: Monitor },
  { id: 'wide', label: 'Wide', width: 1440, height: 900, icon: Monitor },
  { id: 'tablet', label: 'Tablet', width: 768, height: 1024, icon: Tablet },
  { id: 'mobile', label: 'Mobile', width: 390, height: 844, icon: Smartphone },
] as const;

type ViewportPresetId = (typeof VIEWPORT_PRESETS)[number]['id'];

async function requestSiteCapture(
  url: string,
  width: number,
  height: number,
  fullPage = false,
  auth?: AuthConfig,
  selector?: string,
): Promise<{ dataUrl: string; width: number; height: number }> {
  const cleanSelector = selector?.trim() || undefined;
  const res = await fetch('/api/site/capture', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, width, height, fullPage, auth, selector: cleanSelector }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    dataUrl?: string;
    width?: number;
    height?: number;
    error?: string;
  };
  if (!res.ok || !data.ok || !data.dataUrl) {
    throw new Error(data.error || 'Failed to capture website screenshot.');
  }
  return {
    dataUrl: data.dataUrl,
    width: data.width ?? width,
    height: data.height ?? height,
  };
}

export function NewComparisonModal({
  open,
  initialMode = 'figma-design',
  onClose,
  onSubmit,
  onEnqueueCapture,
  figmaConnected = false,
  siteCaptureAvailable = false,
  onOpenSettings,
  onOpenFlows,
}: NewComparisonModalProps) {
  const [tab, setTab] = useState<ComparisonSourceKind>(initialMode);
  const [title, setTitle] = useState('');
  const [suite, setSuite] = useState('Visual QA');
  const [viewportId, setViewportId] = useState<ViewportPresetId>('desktop');
  const [captureMode, setCaptureMode] = useState<CaptureMode>('viewport');
  const [targetSelector, setTargetSelector] = useState('');
  const [authState, setAuthState] = useState<AuthFormState>(() => createEmptyAuthState('none'));

  const [figmaUrl, setFigmaUrl] = useState('');
  const [figmaTokenAvailable, setFigmaTokenAvailable] = useState(false);
  const [captureAvailable, setCaptureAvailable] = useState(siteCaptureAvailable);
  const [exportingFigma, setExportingFigma] = useState(false);

  const [hostedUrl, setHostedUrl] = useState('');
  const [checkingSite, setCheckingSite] = useState(false);
  const [capturingSite, setCapturingSite] = useState(false);
  const [siteResult, setSiteResult] = useState<SiteCheckResult | null>(null);

  const [baselineEnvLabel, setBaselineEnvLabel] = useState('Production');
  const [baselineEnvUrl, setBaselineEnvUrl] = useState('');
  const [checkingBaselineEnv, setCheckingBaselineEnv] = useState(false);
  const [capturingBaselineEnv, setCapturingBaselineEnv] = useState(false);
  const [baselineEnvResult, setBaselineEnvResult] = useState<SiteCheckResult | null>(null);

  const [targetEnvLabel, setTargetEnvLabel] = useState('QA');
  const [targetEnvUrl, setTargetEnvUrl] = useState('');
  const [checkingTargetEnv, setCheckingTargetEnv] = useState(false);
  const [capturingTargetEnv, setCapturingTargetEnv] = useState(false);
  const [targetEnvResult, setTargetEnvResult] = useState<SiteCheckResult | null>(null);

  const [baselineSrc, setBaselineSrc] = useState('');
  const [baselineName, setBaselineName] = useState('');
  const [actualSrc, setActualSrc] = useState('');
  const [actualName, setActualName] = useState('');

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState('');

  const activeViewport =
    VIEWPORT_PRESETS.find((v) => v.id === viewportId) ?? VIEWPORT_PRESETS[0];

  useEffect(() => {
    if (!open) return;
    setTab(initialMode);
    setError('');
    setSubmitStatus('');
    fetch('/api/config')
      .then((r) => r.json())
      .then((d) => {
        setFigmaTokenAvailable(Boolean(d.figmaServerTokenConfigured));
        setCaptureAvailable(Boolean(d.siteCaptureAvailable));
      })
      .catch(() => {
        setFigmaTokenAvailable(false);
      });
  }, [open, initialMode]);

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

  const handleFetchFigmaFrame = async () => {
    setError('');
    const parsed = parseComparisonUrl(figmaUrl);
    if (!parsed.valid || !parsed.fileKey) {
      setError(parsed.error || 'Enter a valid Figma design URL.');
      return;
    }
    setExportingFigma(true);
    try {
      const res = await fetch('/api/figma/export', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: figmaUrl }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'Unable to export frame from Figma.');
        return;
      }
      setBaselineSrc(data.dataUrl);
      setBaselineName(`Figma ${data.fileKey} (${data.nodeId})`);
    } catch {
      setError('Failed to reach the server Figma export endpoint.');
    } finally {
      setExportingFigma(false);
    }
  };

  const handleCheckHostedSite = async (
    urlToCheck = hostedUrl,
    target: 'single' | 'baselineEnv' | 'targetEnv' = 'single',
  ) => {
    setError('');
    if (target === 'single') setSiteResult(null);
    if (target === 'baselineEnv') setBaselineEnvResult(null);
    if (target === 'targetEnv') setTargetEnvResult(null);

    const parsed = parseComparisonUrl(urlToCheck);
    if (!parsed.valid || !parsed.normalizedUrl) {
      setError(parsed.error || 'Enter a valid https:// website URL.');
      return;
    }

    if (target === 'single') setCheckingSite(true);
    if (target === 'baselineEnv') setCheckingBaselineEnv(true);
    if (target === 'targetEnv') setCheckingTargetEnv(true);

    try {
      const res = await fetch('/api/site/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: parsed.normalizedUrl }),
      });
      const data = (await res.json()) as SiteCheckResult;
      if (target === 'single') setSiteResult(data);
      if (target === 'baselineEnv') setBaselineEnvResult(data);
      if (target === 'targetEnv') setTargetEnvResult(data);
      if (!data.ok && data.error) {
        setError(data.error);
      }
    } catch {
      setError('Unable to check hosted URL right now.');
    } finally {
      if (target === 'single') setCheckingSite(false);
      if (target === 'baselineEnv') setCheckingBaselineEnv(false);
      if (target === 'targetEnv') setCheckingTargetEnv(false);
    }
  };

  const handleCaptureUrl = async (
    urlToCapture: string,
    target: 'single' | 'baselineEnv' | 'targetEnv',
  ) => {
    setError('');
    const parsed = parseComparisonUrl(urlToCapture);
    if (!parsed.valid || !parsed.normalizedUrl) {
      setError(parsed.error || 'Enter a valid https:// website URL.');
      return;
    }

    if (target === 'single') setCapturingSite(true);
    if (target === 'baselineEnv') setCapturingBaselineEnv(true);
    if (target === 'targetEnv') setCapturingTargetEnv(true);

    try {
      const authConfig = buildAuthConfigFromState(authState);
      const captured = await requestSiteCapture(
        parsed.normalizedUrl,
        activeViewport.width,
        activeViewport.height,
        captureMode === 'full-page',
        authConfig,
        targetSelector,
      );
      const host = new URL(parsed.normalizedUrl).hostname;
      if (target === 'baselineEnv') {
        setBaselineSrc(captured.dataUrl);
        setBaselineName(`${baselineEnvLabel.trim() || host} (${captured.width}×${captured.height})`);
      } else {
        setActualSrc(captured.dataUrl);
        setActualName(
          target === 'targetEnv'
            ? `${targetEnvLabel.trim() || host} (${captured.width}×${captured.height})`
            : `${host} (${captured.width}×${captured.height})`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to capture screenshot right now.');
    } finally {
      if (target === 'single') setCapturingSite(false);
      if (target === 'baselineEnv') setCapturingBaselineEnv(false);
      if (target === 'targetEnv') setCapturingTargetEnv(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitStatus('');

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Enter a name for this comparison run.');
      return;
    }

    if (tab === 'hosted-vs-hosted') {
      const parsedBase = parseComparisonUrl(baselineEnvUrl);
      if (!parsedBase.valid || !parsedBase.normalizedUrl) {
        setError(parsedBase.error || 'Enter a valid Baseline environment URL.');
        return;
      }
      const parsedTarget = parseComparisonUrl(targetEnvUrl);
      if (!parsedTarget.valid || !parsedTarget.normalizedUrl) {
        setError(parsedTarget.error || 'Enter a valid Target environment URL.');
        return;
      }

      if ((baselineSrc && !actualSrc) || (!baselineSrc && actualSrc)) {
        setError(
          'Provide screenshots for both environments, or leave both empty to capture them automatically.',
        );
        return;
      }

      const cleanSelector = targetSelector.trim() || undefined;
      if (!baselineSrc && !actualSrc && captureAvailable && onEnqueueCapture) {
        const baseLabel = baselineEnvLabel.trim() || new URL(parsedBase.normalizedUrl).hostname;
        const targetLabel = targetEnvLabel.trim() || new URL(parsedTarget.normalizedUrl).hostname;
        const authConfig = buildAuthConfigFromState(authState);
        onEnqueueCapture({
          title: cleanTitle,
          suite: suite.trim() || 'Environment Diff',
          sourceKind: 'hosted-vs-hosted',
          captureMode,
          targetSelector: cleanSelector,
          authConfig,
          width: activeViewport.width,
          height: activeViewport.height,
          baselineName: baseLabel,
          baselineUrl: parsedBase.normalizedUrl,
          actualName: targetLabel,
          actualUrl: parsedTarget.normalizedUrl,
        });
        setTitle('');
        setBaselineSrc('');
        setBaselineName('');
        setActualSrc('');
        setActualName('');
        onClose();
        return;
      }

      setSubmitting(true);
      try {
        let finalBaseSrc = baselineSrc;
        let finalActualSrc = actualSrc;
        let baseLabel = baselineEnvLabel.trim() || new URL(parsedBase.normalizedUrl).hostname;
        let targetLabel = targetEnvLabel.trim() || new URL(parsedTarget.normalizedUrl).hostname;

        if (!finalBaseSrc && !finalActualSrc && captureAvailable) {
          const authConfig = buildAuthConfigFromState(authState);
          const isFull = captureMode === 'full-page';
          setSubmitStatus(`Capturing ${baseLabel}...`);
          const baseCap = await requestSiteCapture(
            parsedBase.normalizedUrl,
            activeViewport.width,
            activeViewport.height,
            isFull,
            authConfig,
            cleanSelector,
          );
          setSubmitStatus(`Capturing ${targetLabel}...`);
          const targetCap = await requestSiteCapture(
            parsedTarget.normalizedUrl,
            activeViewport.width,
            activeViewport.height,
            isFull,
            authConfig,
            cleanSelector,
          );
          finalBaseSrc = baseCap.dataUrl;
          finalActualSrc = targetCap.dataUrl;
          baseLabel = `${baseLabel} (${baseCap.width}×${baseCap.height})`;
          targetLabel = `${targetLabel} (${targetCap.width}×${targetCap.height})`;
        }

        const useLive = !finalBaseSrc || !finalActualSrc;
        setSubmitStatus(useLive ? 'Launching live compare...' : 'Computing pixel diff...');
        await onSubmit({
          title: cleanTitle,
          suite: suite.trim() || 'Environment Diff',
          sourceKind: 'hosted-vs-hosted',
          captureMode,
          targetSelector: cleanSelector,
          baselineName: baseLabel,
          baselineSrc: useLive ? '' : finalBaseSrc,
          baselineUrl: parsedBase.normalizedUrl,
          actualName: targetLabel,
          actualSrc: useLive ? '' : finalActualSrc,
          actualUrl: parsedTarget.normalizedUrl,
          isLiveFrame: useLive,
        });
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to start environment comparison.');
      } finally {
        setSubmitting(false);
        setSubmitStatus('');
      }
      return;
    }

    if (tab === 'figma-make' || tab === 'screenshot-vs-url') {
      const isShotVsUrl = tab === 'screenshot-vs-url';
      const parsed = parseComparisonUrl(hostedUrl);
      if (!parsed.valid || !parsed.normalizedUrl) {
        setError(parsed.error || 'Enter a valid website URL.');
        return;
      }
      if (!baselineSrc) {
        setError(
          isShotVsUrl
            ? 'Upload a baseline screenshot to compare against the live website.'
            : 'Upload or import a baseline Figma design image to compare against the website.',
        );
        return;
      }

      const cleanSelector = targetSelector.trim() || undefined;
      const defaultBaselineName = isShotVsUrl ? 'Baseline Screenshot' : 'Figma Baseline';

      if (!actualSrc && captureAvailable && onEnqueueCapture) {
        const host = new URL(parsed.normalizedUrl).hostname;
        const authConfig = buildAuthConfigFromState(authState);
        onEnqueueCapture({
          title: cleanTitle,
          suite: suite.trim() || 'Visual QA',
          sourceKind: tab,
          captureMode,
          targetSelector: cleanSelector,
          authConfig,
          width: activeViewport.width,
          height: activeViewport.height,
          baselineName: baselineName || defaultBaselineName,
          baselineSrc,
          actualName: host,
          actualUrl: parsed.normalizedUrl,
        });
        setTitle('');
        setBaselineSrc('');
        setBaselineName('');
        setActualSrc('');
        setActualName('');
        onClose();
        return;
      }

      setSubmitting(true);
      try {
        let finalActualSrc = actualSrc;
        let finalActualName = actualName;

        if (!finalActualSrc && captureAvailable) {
          const host = new URL(parsed.normalizedUrl).hostname;
          const authConfig = buildAuthConfigFromState(authState);
          setSubmitStatus(`Capturing ${host}...`);
          const cap = await requestSiteCapture(
            parsed.normalizedUrl,
            activeViewport.width,
            activeViewport.height,
            captureMode === 'full-page',
            authConfig,
            cleanSelector,
          );
          finalActualSrc = cap.dataUrl;
          finalActualName = `${host} (${cap.width}×${cap.height})`;
        }

        const useLive = !finalActualSrc;
        setSubmitStatus(useLive ? 'Launching live preview...' : 'Computing pixel diff...');
        await onSubmit({
          title: cleanTitle,
          suite: suite.trim() || 'Visual QA',
          sourceKind: tab,
          captureMode,
          targetSelector: cleanSelector,
          baselineName: baselineName || defaultBaselineName,
          baselineSrc,
          actualName: useLive
            ? new URL(parsed.normalizedUrl).hostname
            : finalActualName || new URL(parsed.normalizedUrl).hostname,
          actualSrc: useLive ? '' : finalActualSrc,
          actualUrl: parsed.normalizedUrl,
          isLiveFrame: useLive,
        });
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to start comparison.');
      } finally {
        setSubmitting(false);
        setSubmitStatus('');
      }
      return;
    }

    if (!baselineSrc) {
      setError('Please upload or import a Baseline image.');
      return;
    }
    if (!actualSrc) {
      setError('Please upload an Actual implementation screenshot.');
      return;
    }

    const parsedFigma = tab === 'figma-design' && figmaUrl.trim() ? parseComparisonUrl(figmaUrl) : null;
    if (parsedFigma && !parsedFigma.valid) {
      setError(parsedFigma.error || 'Invalid Figma reference URL.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        title: cleanTitle,
        suite: suite.trim() || 'Visual QA',
        sourceKind: tab,
        baselineName: baselineName || 'Baseline Design',
        baselineSrc,
        baselineUrl: parsedFigma?.normalizedUrl,
        baselineFileKey: parsedFigma?.fileKey,
        baselineNodeId: parsedFigma?.nodeId,
        actualName: actualName || 'Actual Build',
        actualSrc,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run pixel diff.');
    } finally {
      setSubmitting(false);
    }
  };

  const isSingleUrlTab = tab === 'figma-make' || tab === 'screenshot-vs-url';
  const isUrlCaptureTab = isSingleUrlTab || tab === 'hosted-vs-hosted';

  const willAutoCapture =
    captureAvailable &&
    ((isSingleUrlTab && !actualSrc) ||
      (tab === 'hosted-vs-hosted' && !baselineSrc && !actualSrc));

  const isLiveAction =
    !captureAvailable &&
    ((isSingleUrlTab && !actualSrc) ||
      (tab === 'hosted-vs-hosted' && (!baselineSrc || !actualSrc)));

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[94dvh] max-w-[880px]">
        <DialogHeader>
          <DialogTitle className="text-lg sm:text-xl">New Visual Comparison</DialogTitle>
          <DialogDescription>
            Compare live URL vs live URL, Figma vs live URL, screenshot vs live URL, or any uploaded image pair.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8 sm:py-7 space-y-6 [&_input]:h-11">
          {/* Source mode selector */}
          <Tabs
            value={tab}
            onValueChange={(v) => {
              setTab(v as ComparisonSourceKind);
              setError('');
            }}
          >
            <TabsList className="grid w-full grid-cols-5 h-12 p-1.5" aria-label="Comparison source">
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
                  <TabsTrigger
                    key={item.id}
                    value={item.id}
                    className="min-w-0 px-1.5 sm:px-2 py-2 text-[10px] sm:text-xs gap-1.5"
                  >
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
              <Label htmlFor="cmp-title">Test Title</Label>
              <Input
                id="cmp-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Homepage Desktop Diff"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cmp-suite">Suite Name</Label>
              <Input
                id="cmp-suite"
                type="text"
                value={suite}
                onChange={(e) => setSuite(e.target.value)}
                placeholder="Visual QA"
              />
            </div>
          </div>

          {/* Viewport & Capture Mode selector for real website captures */}
          {isUrlCaptureTab && captureAvailable && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Capture Viewport</Label>
                <Tabs
                  value={viewportId}
                  onValueChange={(v) => setViewportId(v as ViewportPresetId)}
                >
                  <TabsList className="grid w-full grid-cols-4 h-11 p-1" aria-label="Capture viewport">
                    {VIEWPORT_PRESETS.map((vp) => {
                      const Icon = vp.icon;
                      return (
                        <TabsTrigger
                          key={vp.id}
                          value={vp.id}
                          aria-label={`${vp.label} (${vp.width}px)`}
                          className="text-xs px-1.5 gap-1.5"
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
                  <TabsList className="grid w-full grid-cols-2 h-11 p-1" aria-label="Capture mode">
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

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="cmp-selector">Element / Area Selector (Optional)</Label>
                  {targetSelector && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => setTargetSelector('')}
                      className="h-5 px-1.5 text-[11px] text-muted-foreground hover:text-foreground"
                    >
                      Clear
                    </Button>
                  )}
                </div>
                <Input
                  id="cmp-selector"
                  type="text"
                  value={targetSelector}
                  onChange={(e) => setTargetSelector(e.target.value)}
                  placeholder="e.g. header, .pricing-card, #checkout-modal"
                  className="font-mono text-xs"
                  maxLength={300}
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-muted-foreground">Quick target:</span>
                  {(['header', 'nav', 'main', 'footer'] as const).map((preset) => (
                    <Button
                      key={preset}
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => setTargetSelector(preset)}
                      className={`h-6 px-2 py-0.5 text-[11px] font-mono ${
                        targetSelector.trim() === preset
                          ? 'border-primary/40 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary'
                          : 'bg-background text-muted-foreground hover:text-foreground hover:bg-muted/60'
                      }`}
                    >
                      {preset}
                    </Button>
                  ))}
                </div>
              </div>

              <AuthConfigSection value={authState} onChange={setAuthState} />
            </div>
          )}

          {/* Figma Frame URL */}
          {tab === 'figma-design' && (
            <div className="space-y-1.5">
              <Label htmlFor="figma-url">Figma Frame URL</Label>
              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  id="figma-url"
                  type="url"
                  value={figmaUrl}
                  onChange={(e) => setFigmaUrl(e.target.value)}
                  placeholder="https://www.figma.com/design/..."
                  className="flex-1 min-w-0"
                />
                {(figmaConnected || figmaTokenAvailable) && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={handleFetchFigmaFrame}
                    disabled={exportingFigma}
                    className="w-full sm:w-auto shrink-0"
                  >
                    {exportingFigma && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
                    {exportingFigma ? 'Importing...' : 'Fetch Frame'}
                  </Button>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground">
                {figmaConnected
                  ? 'Figma account connected. Paste a frame URL to import it directly, or upload a PNG below.'
                  : figmaTokenAvailable
                    ? 'Server-side Figma access is active. Fetch a frame directly or upload a PNG below.'
                    : (
                      <>
                        Upload your Figma PNG/JPG/SVG export below, or{' '}
                        {onOpenSettings ? (
                          <Button
                            type="button"
                            variant="link"
                            onClick={() => {
                              onClose();
                              onOpenSettings();
                            }}
                            className="h-auto p-0 text-xs font-medium align-baseline"
                          >
                            connect Figma in Settings
                          </Button>
                        ) : (
                          'connect Figma in Settings'
                        )}{' '}
                        to fetch frames directly.
                      </>
                    )}
              </p>
            </div>
          )}

          {/* Single Live website URL (Figma vs Live / Screenshot vs Live) */}
          {isSingleUrlTab && (
            <div className="space-y-2">
              <Label htmlFor="hosted-url">
                {tab === 'screenshot-vs-url' ? 'Live Website URL to Compare Against' : 'Website URL'}
              </Label>
              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  id="hosted-url"
                  type="url"
                  value={hostedUrl}
                  onChange={(e) => setHostedUrl(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 min-w-0"
                />
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleCheckHostedSite(hostedUrl, 'single')}
                    disabled={checkingSite}
                    className="flex-1 sm:flex-none"
                  >
                    {checkingSite && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
                    Check
                  </Button>
                  {captureAvailable && (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => handleCaptureUrl(hostedUrl, 'single')}
                      disabled={capturingSite}
                      className="flex-1 sm:flex-none"
                    >
                      {capturingSite ? (
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Camera className="size-3.5" aria-hidden="true" />
                      )}
                      Capture
                    </Button>
                  )}
                </div>
              </div>
              {siteResult && siteResult.ok && (
                <Alert className="py-2.5 px-3 bg-muted/40">
                  <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <AlertDescription className="text-xs">
                    <span className="font-medium text-foreground">
                      HTTP {siteResult.statusCode} · {siteResult.responseTimeMs} ms
                      {siteResult.title ? ` · ${siteResult.title}` : ''}
                    </span>
                    <span>
                      {captureAvailable
                        ? 'Ready to capture real pixels and compare against your baseline.'
                        : siteResult.frameable
                          ? 'Live iframe preview is available.'
                          : siteResult.frameBlockReason}
                    </span>
                  </AlertDescription>
                </Alert>
              )}
            </div>
          )}

          {/* Dual hosted environments (QA vs Prod) */}
          {tab === 'hosted-vs-hosted' && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <Input
                    type="text"
                    aria-label="Baseline environment label"
                    value={baselineEnvLabel}
                    onChange={(e) => setBaselineEnvLabel(e.target.value)}
                    placeholder="Production"
                    className="w-full sm:w-28 font-medium shrink-0"
                  />
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <Input
                      id="baseline-env-url"
                      type="url"
                      aria-label="Baseline environment URL"
                      value={baselineEnvUrl}
                      onChange={(e) => setBaselineEnvUrl(e.target.value)}
                      placeholder="https://..."
                      className="flex-1 min-w-0"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleCheckHostedSite(baselineEnvUrl, 'baselineEnv')}
                      disabled={checkingBaselineEnv}
                      className="px-2.5 shrink-0"
                    >
                      {checkingBaselineEnv && (
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                      )}
                      Check
                    </Button>
                    {captureAvailable && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="icon"
                        onClick={() => handleCaptureUrl(baselineEnvUrl, 'baselineEnv')}
                        disabled={capturingBaselineEnv}
                        aria-label="Capture baseline environment screenshot"
                        title="Capture screenshot"
                        className="shrink-0"
                      >
                        {capturingBaselineEnv ? (
                          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Camera className="size-3.5" aria-hidden="true" />
                        )}
                      </Button>
                    )}
                  </div>
                </div>
                {baselineEnvResult?.ok && (
                  <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <Badge variant="outline" className="font-mono text-[10px] py-0 h-4 px-1.5">
                      HTTP {baselineEnvResult.statusCode}
                    </Badge>
                    <span>
                      {baselineEnvResult.responseTimeMs} ms
                      {baselineEnvResult.title ? ` · ${baselineEnvResult.title}` : ''}
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <Input
                    type="text"
                    aria-label="Target environment label"
                    value={targetEnvLabel}
                    onChange={(e) => setTargetEnvLabel(e.target.value)}
                    placeholder="QA"
                    className="w-full sm:w-28 font-medium shrink-0"
                  />
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <Input
                      id="target-env-url"
                      type="url"
                      aria-label="Target environment URL"
                      value={targetEnvUrl}
                      onChange={(e) => setTargetEnvUrl(e.target.value)}
                      placeholder="https://..."
                      className="flex-1 min-w-0"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleCheckHostedSite(targetEnvUrl, 'targetEnv')}
                      disabled={checkingTargetEnv}
                      className="px-2.5 shrink-0"
                    >
                      {checkingTargetEnv && (
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                      )}
                      Check
                    </Button>
                    {captureAvailable && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="icon"
                        onClick={() => handleCaptureUrl(targetEnvUrl, 'targetEnv')}
                        disabled={capturingTargetEnv}
                        aria-label="Capture target environment screenshot"
                        title="Capture screenshot"
                        className="shrink-0"
                      >
                        {capturingTargetEnv ? (
                          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Camera className="size-3.5" aria-hidden="true" />
                        )}
                      </Button>
                    )}
                  </div>
                </div>
                {targetEnvResult?.ok && (
                  <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <Badge variant="outline" className="font-mono text-[10px] py-0 h-4 px-1.5">
                      HTTP {targetEnvResult.statusCode}
                    </Badge>
                    <span>
                      {targetEnvResult.responseTimeMs} ms
                      {targetEnvResult.title ? ` · ${targetEnvResult.title}` : ''}
                    </span>
                  </div>
                )}
              </div>

              <p className="text-[11px] text-muted-foreground">
                {captureAvailable
                  ? 'Leave screenshots empty to capture both live websites automatically and compute exact pixel diffs, or upload your own PNGs.'
                  : 'Leave screenshots blank for live side-by-side preview, or upload captures for both environments to run pixel-to-pixel diffing.'}
              </p>
            </div>
          )}

          {/* Upload slots */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <label className="block cursor-pointer space-y-2">
              <span className="block text-xs font-medium text-foreground">
                {tab === 'hosted-vs-hosted'
                  ? `${baselineEnvLabel || 'Baseline'} Screenshot (Optional)`
                  : tab === 'screenshot-vs-url'
                    ? 'Baseline Screenshot (PNG/JPG/WebP)'
                    : 'Baseline Design Image'}
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="sr-only"
                onChange={(e) => handleFilePick(e.target.files?.[0], 'baseline')}
              />
              <div className="h-40 rounded-xl border border-dashed border-input bg-muted/35 hover:bg-muted/70 transition-colors flex flex-col items-center justify-center p-4 text-center overflow-hidden">
                {baselineSrc ? (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-1">
                    <img
                      src={baselineSrc}
                      alt="Baseline preview"
                      className="max-h-20 w-auto object-contain rounded-xs border border-border bg-white"
                    />
                    <span className="text-[11px] text-muted-foreground truncate max-w-full">
                      {baselineName}
                    </span>
                  </div>
                ) : (
                  <>
                    <ImageUp className="size-5 text-muted-foreground mb-1.5" aria-hidden="true" />
                    <span className="text-xs font-medium text-foreground">
                      {tab === 'hosted-vs-hosted' && captureAvailable
                        ? 'Auto-captured on submit'
                        : 'Upload baseline'}
                    </span>
                    <span className="text-[11px] text-muted-foreground">PNG, JPG, WebP, SVG</span>
                  </>
                )}
              </div>
            </label>

            <label className="block cursor-pointer space-y-2">
              <span className="block text-xs font-medium text-foreground">
                {isSingleUrlTab
                  ? 'Live Site Capture (Optional)'
                  : tab === 'hosted-vs-hosted'
                    ? `${targetEnvLabel || 'Target'} Screenshot (Optional)`
                    : 'Actual Build Image'}
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="sr-only"
                onChange={(e) => handleFilePick(e.target.files?.[0], 'actual')}
              />
              <div className="h-40 rounded-xl border border-dashed border-input bg-muted/35 hover:bg-muted/70 transition-colors flex flex-col items-center justify-center p-4 text-center overflow-hidden">
                {actualSrc ? (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-1">
                    <img
                      src={actualSrc}
                      alt="Actual preview"
                      className="max-h-20 w-auto object-contain rounded-xs border border-border bg-white"
                    />
                    <span className="text-[11px] text-muted-foreground truncate max-w-full">
                      {actualName}
                    </span>
                  </div>
                ) : (
                  <>
                    <ImageUp className="size-5 text-muted-foreground mb-1.5" aria-hidden="true" />
                    <span className="text-xs font-medium text-foreground">
                      {isUrlCaptureTab
                        ? captureAvailable
                          ? 'Auto-captured on submit'
                          : 'Upload capture for pixel diff'
                        : 'Upload actual'}
                    </span>
                    <span className="text-[11px] text-muted-foreground">PNG, JPG, WebP, SVG</span>
                  </>
                )}
              </div>
            </label>
          </div>

          {error && (
            <Alert variant="destructive" className="py-2.5">
              <AlertCircle className="size-4" aria-hidden="true" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {onOpenFlows && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/35 px-3 py-2 text-xs">
              <div className="flex items-center gap-2 min-w-0 text-muted-foreground">
                <Workflow className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                <span className="truncate">
                  Need to check after a click, login, modal, or filter?
                </span>
              </div>
              <Button
                type="button"
                variant="link"
                size="xs"
                onClick={() => {
                  onClose();
                  onOpenFlows();
                }}
                className="h-auto p-0 shrink-0 font-medium"
              >
                Use Automated Flows
              </Button>
            </div>
          )}

          </div>

          <DialogFooter className="shrink-0 bg-card px-5 pb-5 pt-4 sm:px-8 sm:pb-7">
            <Button type="button" variant="outline" onClick={onClose} className="w-full sm:w-auto">
              Cancel
            </Button>
            <Button type="submit" disabled={submitting} className="w-full sm:w-auto">
              {submitting ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : isLiveAction ? (
                <Play className="size-3.5" aria-hidden="true" />
              ) : willAutoCapture ? (
                <Camera className="size-3.5" aria-hidden="true" />
              ) : (
                <ScanLine className="size-3.5" aria-hidden="true" />
              )}
              {submitting
                ? submitStatus || 'Working...'
                : isLiveAction
                  ? 'Launch Live Compare'
                  : willAutoCapture
                    ? 'Queue Async Capture'
                    : 'Run Pixel Diff'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

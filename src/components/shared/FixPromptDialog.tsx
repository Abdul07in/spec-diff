'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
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
import { Label } from '@/src/components/ui/label';
import { Switch } from '@/src/components/ui/switch';
import { Textarea } from '@/src/components/ui/textarea';
import { useUnit } from '../UnitProvider';
import { UnitToggle } from './UnitToggle';
import {
  buildComponentFixPrompt,
  buildCropFilename,
  computeComponentCropRect,
  type FixPromptDomChange,
} from '@/src/utils/fixPromptBuilder';
import {
  copyFixPromptWithImage,
  copyImageBlobToClipboard,
  downloadImageBlob,
  renderComponentComparisonCrop,
  type RenderedComponentCrop,
} from '@/src/utils/componentCrop';
import type { DiffRegion } from '@/src/types/diff';

export interface FixPromptDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  suite?: string;
  baselineLabel: string;
  baselineUrl?: string;
  actualLabel: string;
  actualUrl?: string;
  baselineSrc: string;
  actualSrc: string;
  diffSrc?: string;
  imageWidth: number;
  imageHeight: number;
  region: DiffRegion | null;
  targetSelector?: string;
  domChanges?: FixPromptDomChange[];
}

export function FixPromptDialog({
  open,
  onOpenChange,
  title,
  suite,
  baselineLabel,
  baselineUrl,
  actualLabel,
  actualUrl,
  baselineSrc,
  actualSrc,
  diffSrc,
  imageWidth,
  imageHeight,
  region,
  targetSelector,
  domChanges,
}: FixPromptDialogProps) {
  const { unit, remBase, fmt, fmtPair, fmtCoords } = useUnit();
  const [includeContext, setIncludeContext] = useState(true);
  const [cropResult, setCropResult] = useState<RenderedComponentCrop | null>(null);
  const [cropLoading, setCropLoading] = useState(false);
  const [cropError, setCropError] = useState('');
  const [customPrompt, setCustomPrompt] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'prompt' | 'image' | 'error'; text: string } | null>(null);

  const padding = includeContext ? 24 : 0;

  const computedCropRect = useMemo(() => {
    if (!region) return null;
    return computeComponentCropRect(region, imageWidth, imageHeight, padding);
  }, [region, imageWidth, imageHeight, padding]);

  const generatedPrompt = useMemo(() => {
    if (!region) return '';
    return buildComponentFixPrompt({
      title,
      suite,
      baselineLabel,
      baselineUrl,
      actualLabel,
      actualUrl,
      imageWidth,
      imageHeight,
      region,
      targetSelector,
      cropRect: cropResult?.cropRect ?? computedCropRect ?? undefined,
      hasDiffPane: Boolean(diffSrc),
      domChanges,
      unit,
      remBase,
    });
  }, [
    region,
    title,
    suite,
    baselineLabel,
    baselineUrl,
    actualLabel,
    actualUrl,
    imageWidth,
    imageHeight,
    targetSelector,
    cropResult?.cropRect,
    computedCropRect,
    diffSrc,
    domChanges,
    unit,
    remBase,
  ]);

  const activePrompt = customPrompt ?? generatedPrompt;

  // Reset per-region state when opening for a new region
  useEffect(() => {
    if (open) {
      setCustomPrompt(null);
      setFeedback(null);
    }
  }, [open, region?.id]);

  // Render cropped A -> B (-> Diff) composite PNG whenever modal opens or padding changes
  useEffect(() => {
    if (!open || !region) return;
    let cancelled = false;
    setCropLoading(true);
    setCropError('');

    renderComponentComparisonCrop({
      baselineSrc,
      actualSrc,
      diffSrc,
      region,
      imageWidth,
      imageHeight,
      padding,
    })
      .then((res) => {
        if (!cancelled) {
          setCropResult(res);
          setCropLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setCropResult(null);
          setCropError(err instanceof Error ? err.message : 'Unable to generate component screenshot.');
          setCropLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, region, baselineSrc, actualSrc, diffSrc, imageWidth, imageHeight, padding]);

  // Clear transient status badge after a short interval
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 4000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const handleCopyPrompt = async () => {
    if (!activePrompt) return;
    const result = await copyFixPromptWithImage({
      prompt: activePrompt,
      imageBlob: cropResult?.blob ?? null,
    });
    if (result.copiedText && result.copiedImage) {
      setFeedback({
        kind: 'prompt',
        text: 'Copied prompt & screenshot — paste directly into your AI model.',
      });
    } else if (result.copiedText) {
      setFeedback({
        kind: 'prompt',
        text: 'Copied prompt text. Attach the screenshot using Copy Image or Download PNG.',
      });
    } else {
      setFeedback({
        kind: 'error',
        text: 'Clipboard access was blocked. Select the prompt text and copy manually.',
      });
    }
  };

  const handleCopyImage = async () => {
    if (!cropResult?.blob) return;
    const ok = await copyImageBlobToClipboard(cropResult.blob);
    setFeedback(
      ok
        ? { kind: 'image', text: 'Component screenshot copied to clipboard.' }
        : { kind: 'error', text: 'Could not copy image here — use Download PNG instead.' },
    );
  };

  const handleDownload = () => {
    if (!cropResult?.blob || !region) return;
    downloadImageBlob(cropResult.blob, buildCropFilename(title, region.index));
  };

  const severityVariant =
    region?.severity === 'critical'
      ? 'destructive'
      : region?.severity === 'major'
        ? 'warning'
        : 'info';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[780px] gap-0 p-0">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2 pr-6">
            <Sparkles className="size-4 text-primary shrink-0" aria-hidden="true" />
            <DialogTitle>
              {region ? `Fix Prompt · #${region.index} ${region.label}` : 'Fix Prompt'}
            </DialogTitle>
            {region && (
              <Badge variant={severityVariant} className="uppercase text-[10px] font-mono">
                {region.severity}
              </Badge>
            )}
          </div>
          <DialogDescription>
            Paste this prompt and component crop into any AI coding tool to fix B (Actual) to match A (Baseline).
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
          {/* Cropped A -> B (-> Diff) component screenshot preview */}
          <div className="rounded-lg border border-border bg-muted/40 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card/80 px-3 py-2">
              <div className="flex items-center gap-2 text-xs">
                <ImageIcon className="size-3.5 text-muted-foreground shrink-0" aria-hidden="true" />
                <span className="font-medium text-foreground">Component Screenshot</span>
                {computedCropRect && (
                  <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                    {fmtCoords(computedCropRect.x, computedCropRect.y)} · {fmtPair(computedCropRect.width, computedCropRect.height)}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3">
                <UnitToggle size="xs" testId="fix-prompt-unit-toggle" />
                <div className="flex items-center gap-2">
                  <Switch
                    id="fix-prompt-context-toggle"
                    checked={includeContext}
                    onCheckedChange={setIncludeContext}
                  />
                  <Label
                    htmlFor="fix-prompt-context-toggle"
                    className="text-[11px] text-muted-foreground cursor-pointer select-none"
                  >
                    Context (+{fmt(24)})
                  </Label>
                </div>
              </div>
            </div>

            <div className="checkerboard-bg flex min-h-[140px] max-h-[280px] items-center justify-center overflow-auto p-3">
              {cropLoading ? (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Rendering A → B component crop…
                </div>
              ) : cropError ? (
                <p className="text-xs text-rose-700 dark:text-rose-400 text-center max-w-sm">
                  {cropError}
                </p>
              ) : cropResult ? (
                <img
                  src={cropResult.dataUrl}
                  alt={
                    region
                      ? `Cropped A versus B comparison for ${region.label}`
                      : 'Cropped component comparison'
                  }
                  className="max-h-[248px] w-auto max-w-full rounded border border-border/80 shadow-sm object-contain"
                  data-testid="fix-prompt-crop-image"
                />
              ) : null}
            </div>
          </div>

          {/* Editable AI-ready prompt */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="fix-prompt-textarea" className="text-xs font-medium text-foreground">
                Prompt (editable)
              </Label>
              {customPrompt !== null && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => setCustomPrompt(null)}
                  className="h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground gap-1"
                >
                  <RotateCcw className="size-3" aria-hidden="true" />
                  Reset prompt
                </Button>
              )}
            </div>
            <Textarea
              id="fix-prompt-textarea"
              data-testid="fix-prompt-textarea"
              value={activePrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              rows={10}
              spellCheck={false}
              className="field-sizing-fixed bg-background px-3 py-2.5 font-mono text-[11px] leading-relaxed resize-y min-h-[170px] max-h-[300px]"
            />
          </div>

          {feedback && (
            <div
              role="status"
              data-testid="fix-prompt-feedback"
              className={
                feedback.kind === 'error'
                  ? 'text-[11px] text-rose-700 dark:text-rose-400'
                  : 'flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400'
              }
            >
              {feedback.kind !== 'error' && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
              <span>{feedback.text}</span>
            </div>
          )}
        </div>

        <DialogFooter className="px-4 sm:px-6 py-3.5 bg-card/80 sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownload}
              disabled={!cropResult || cropLoading}
              data-testid="fix-prompt-download-btn"
              className="gap-1.5"
            >
              <Download className="size-3.5" aria-hidden="true" />
              Download PNG
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopyImage}
              disabled={!cropResult || cropLoading}
              data-testid="fix-prompt-copy-image-btn"
              className="gap-1.5"
            >
              <ImageIcon className="size-3.5" aria-hidden="true" />
              Copy Image
            </Button>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={handleCopyPrompt}
            disabled={!activePrompt}
            data-testid="fix-prompt-copy-prompt-btn"
            className="gap-1.5"
          >
            {feedback?.kind === 'prompt' ? (
              <Check className="size-3.5" aria-hidden="true" />
            ) : (
              <Copy className="size-3.5" aria-hidden="true" />
            )}
            {feedback?.kind === 'prompt' ? 'Copied' : 'Copy Prompt'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

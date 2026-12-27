'use client';

import { useState } from 'react';
import { Check, Copy, Download, Laptop, MonitorDown, Share, Terminal } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/src/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog';
import { usePWAInstall } from '@/src/hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card';
  localTargetsEnabled?: boolean;
}

const LOCAL_CMD = 'npm run local';

export function PWAInstallButton({
  variant = 'header',
  localTargetsEnabled = false,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isInstalling, platform, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const handleAction = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'accepted') {
        toast.success('SpecDiff installed as a desktop app');
      }
      return;
    }
    setGuideOpen(true);
  };

  const handleCopyLocal = async () => {
    try {
      await navigator.clipboard.writeText(LOCAL_CMD);
      setCopiedCmd(true);
      toast.success('Command copied');
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      setCopiedCmd(false);
    }
  };

  if (variant === 'header' && isInstalled) {
    return null;
  }

  return (
    <>
      {variant === 'card' ? (
        isInstalled ? (
          <Button type="button" variant="outline" size="sm" disabled className="gap-1.5">
            <Check className="size-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            Installed as App
          </Button>
        ) : (
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={handleAction}
            disabled={isInstalling}
            data-testid="settings-install-pwa-button"
          >
            <MonitorDown className="size-3.5" aria-hidden="true" />
            {isInstallable ? 'Install SpecDiff' : 'Install Guide'}
          </Button>
        )
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleAction}
          disabled={isInstalling}
          aria-label="Install SpecDiff app"
          title="Install SpecDiff as a desktop app"
          data-testid="header-install-pwa-button"
          className="px-2 md:px-2.5 shrink-0"
        >
          <Download className="size-3.5" aria-hidden="true" />
          <span className="hidden lg:inline">Install App</span>
        </Button>
      )}

      <Dialog open={guideOpen} onOpenChange={setGuideOpen}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Laptop className="size-4 text-primary" aria-hidden="true" />
              Install SpecDiff on your device
            </DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              SpecDiff runs as a standalone desktop or mobile app on Linux, macOS, and Windows.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5 text-xs">
            <div className="rounded-lg border border-border bg-muted/40 p-3.5 space-y-1.5">
              <div className="font-semibold text-foreground">
                Windows, macOS &amp; Linux (Chrome, Edge, Brave)
              </div>
              <p className="text-muted-foreground leading-relaxed">
                Look for the install icon in the right side of your browser&rsquo;s address bar, or open the browser menu and select{' '}
                <strong className="text-foreground font-medium">
                  Save and share &rarr; Install SpecDiff
                </strong>{' '}
                (Edge:{' '}
                <strong className="text-foreground font-medium">
                  Apps &rarr; Install this site as an app
                </strong>
                ).
              </p>
            </div>

            <div className="rounded-lg border border-border bg-muted/40 p-3.5 space-y-1.5">
              <div className="font-semibold text-foreground flex items-center gap-1.5">
                <Share className="size-3.5 text-muted-foreground" aria-hidden="true" />
                macOS &amp; iOS (Safari)
              </div>
              <p className="text-muted-foreground leading-relaxed">
                {platform === 'ios' ? (
                  <>
                    Tap the <strong className="text-foreground font-medium">Share</strong> button at the bottom of Safari, then choose{' '}
                    <strong className="text-foreground font-medium">Add to Home Screen</strong>.
                  </>
                ) : (
                  <>
                    On macOS Sonoma or newer, open{' '}
                    <strong className="text-foreground font-medium">File &rarr; Add to Dock</strong>. On iPhone or iPad, tap{' '}
                    <strong className="text-foreground font-medium">Share &rarr; Add to Home Screen</strong>.
                  </>
                )}
              </p>
            </div>

            {!localTargetsEnabled && (
              <div className="rounded-lg border border-border bg-card p-3.5 space-y-2">
                <div className="font-semibold text-foreground flex items-center gap-1.5">
                  <Terminal className="size-3.5 text-primary" aria-hidden="true" />
                  Want to test localhost apps on your ports?
                </div>
                <p className="text-muted-foreground leading-relaxed">
                  A hosted cloud preview cannot reach apps running on your computer. Clone this project and launch it locally on Linux, macOS, or Windows:
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 min-w-0 rounded-md border border-border bg-muted/60 px-2.5 py-1.5 font-mono text-[11px] text-foreground">
                    {LOCAL_CMD}
                  </code>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleCopyLocal}
                    className="h-7 px-2 text-xs shrink-0"
                  >
                    {copiedCmd ? (
                      <Check className="size-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Copy className="size-3" aria-hidden="true" />
                    )}
                    {copiedCmd ? 'Copied' : 'Copy'}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

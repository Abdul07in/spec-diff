import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Frame,
  Laptop,
  Link2,
  Loader2,
  LogOut,
  Monitor,
  Moon,
  Ruler,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Terminal,
} from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription, AlertTitle } from '@/src/components/ui/alert';
import { Avatar, AvatarFallback, AvatarImage } from '@/src/components/ui/avatar';
import { Badge } from '@/src/components/ui/badge';
import { Button } from '@/src/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/src/components/ui/card';
import { Input } from '@/src/components/ui/input';
import { Label } from '@/src/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/src/components/ui/radio-group';
import { Separator } from '@/src/components/ui/separator';
import { Slider } from '@/src/components/ui/slider';
import { Switch } from '@/src/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/src/components/ui/tabs';
import { cn } from '@/src/lib/utils';
import { isTrustedOAuthOrigin } from '../lib/oauthOrigin';
import { useTheme, type ThemeMode } from './ThemeProvider';
import { useUnit } from './UnitProvider';
import { formatPair, type LengthUnit } from '../utils/units';
import { PWAInstallButton } from './PWAInstallButton';
import { LocalStorageCard } from './settings/LocalStorageCard';
import type { DiffOptions, FigmaAuthStatus } from '../types/diff';

interface SettingsViewProps {
  figmaStatus: FigmaAuthStatus;
  onRefreshFigmaStatus: () => Promise<void>;
  diffOptions: DiffOptions;
  onChangeDiffOptions: (updater: (prev: DiffOptions) => DiffOptions) => void;
  siteCaptureAvailable?: boolean;
  localTargetsEnabled?: boolean;
}

type LocalOsTab = 'recommended' | 'unix' | 'windows';

const LOCAL_COMMANDS: Record<LocalOsTab, { label: string; command: string; note: string }> = {
  recommended: {
    label: 'All OS',
    command: 'npm run local',
    note: 'Works identically on Linux, macOS, and Windows. Automatically enables localhost port testing.',
  },
  unix: {
    label: 'macOS & Linux',
    command: 'ALLOW_LOCAL_TARGETS=true npm run dev',
    note: 'Starts the dev server directly with loopback testing enabled for this terminal session.',
  },
  windows: {
    label: 'Windows',
    command: '$env:ALLOW_LOCAL_TARGETS="true"; npm run dev',
    note: 'Run in PowerShell to start SpecDiff with localhost port testing enabled.',
  },
};

export function SettingsView({
  figmaStatus,
  onRefreshFigmaStatus,
  diffOptions,
  onChangeDiffOptions,
  siteCaptureAvailable = false,
  localTargetsEnabled = false,
}: SettingsViewProps) {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const { unit, remBase, setUnit, setRemBase } = useUnit();
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [copiedCallback, setCopiedCallback] = useState(false);
  const [osTab, setOsTab] = useState<LocalOsTab>('recommended');
  const [copiedLocalCmd, setCopiedLocalCmd] = useState(false);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const callbackUrl =
    figmaStatus.redirectUri ||
    (typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '/auth/callback');

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setAuthError(null);
        toast.success('Figma account connected');
        void onRefreshFigmaStatus();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setAuthError(event.data.error || 'Figma sign-in was not completed.');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [onRefreshFigmaStatus]);

  const handleConnectFigma = async () => {
    setAuthError(null);
    setConnecting(true);
    try {
      const response = await fetch('/api/auth/figma/url', { credentials: 'include' });
      const data = (await response.json()) as { url?: string; error?: string };
      if (!response.ok || !data.url) {
        setConnecting(false);
        setAuthError(
          data.error ||
            'Unable to start Figma OAuth sign-in. Ensure FIGMA_CLIENT_ID and FIGMA_CLIENT_SECRET are configured.',
        );
        return;
      }

      const popup = window.open(data.url, 'figma_oauth_popup', 'width=600,height=720');
      if (!popup) {
        setConnecting(false);
        setAuthError('Popups were blocked by your browser. Please allow popups and try again.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(() => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        void onRefreshFigmaStatus();
      }, 500);
    } catch {
      setConnecting(false);
      setAuthError('Could not reach the server to initiate Figma connection.');
    }
  };

  const handleDisconnectFigma = async () => {
    setAuthError(null);
    setDisconnecting(true);
    try {
      const res = await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) {
        setAuthError('Failed to disconnect Figma account.');
      } else {
        toast.info('Figma account disconnected');
        await onRefreshFigmaStatus();
      }
    } catch {
      setAuthError('Network error while disconnecting Figma account.');
    } finally {
      setDisconnecting(false);
    }
  };

  const handleCopyCallback = async () => {
    try {
      await navigator.clipboard.writeText(callbackUrl);
      setCopiedCallback(true);
      toast.success('Redirect URI copied');
      setTimeout(() => setCopiedCallback(false), 1800);
    } catch {
      setCopiedCallback(false);
    }
  };

  const handleCopyLocalCmd = async () => {
    try {
      await navigator.clipboard.writeText(LOCAL_COMMANDS[osTab].command);
      setCopiedLocalCmd(true);
      toast.success('Command copied');
      setTimeout(() => setCopiedLocalCmd(false), 1800);
    } catch {
      setCopiedLocalCmd(false);
    }
  };

  const initials = figmaStatus.user?.handle
    ? figmaStatus.user.handle
        .split(/\s+/)
        .map((p) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : 'FG';

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[920px] mx-auto w-full space-y-6">
      <div>
        <h1 className="font-display text-[22px] font-bold tracking-tight text-foreground">
          Settings
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Connect your Figma account to import design frames directly and configure default regression thresholds.
        </p>
      </div>

      {/* Appearance / Theme Card */}
      <Card className="gap-0 overflow-hidden shadow-xs">
        <CardHeader className="border-b border-border pb-4">
          <div className="flex items-center gap-3">
            <div className="size-9 rounded-md bg-muted border border-border flex items-center justify-center shrink-0">
              {resolvedTheme === 'dark' ? (
                <Moon className="size-4 text-foreground" aria-hidden="true" />
              ) : (
                <Sun className="size-4 text-foreground" aria-hidden="true" />
              )}
            </div>
            <div>
              <CardTitle className="text-[15px]">Appearance</CardTitle>
              <CardDescription className="text-xs mt-1">
                Choose light mode, dark mode, or follow your operating system preference.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-5">
          <RadioGroup
            value={theme}
            onValueChange={(val) => setTheme(val as ThemeMode)}
            aria-label="Color theme"
            className="grid grid-cols-3 gap-2.5"
          >
            {(
              [
                { id: 'light', label: 'Light', desc: 'Crisp bright studio', icon: Sun },
                { id: 'dark', label: 'Dark', desc: 'Low-glare slate UI', icon: Moon },
                { id: 'system', label: 'System', desc: 'Match OS setting', icon: Monitor },
              ] as { id: ThemeMode; label: string; desc: string; icon: typeof Sun }[]
            ).map((opt) => {
              const Icon = opt.icon;
              const selected = theme === opt.id;
              return (
                <RadioGroupItem
                  key={opt.id}
                  value={opt.id}
                  data-testid={`theme-option-${opt.id}`}
                  className={cn(
                    'flex flex-col items-start gap-1.5 rounded-lg border p-3 text-left transition-colors',
                    selected
                      ? 'border-primary bg-accent text-accent-foreground'
                      : 'border-border bg-card text-foreground hover:bg-muted/60',
                  )}
                >
                  <span className="flex items-center gap-2 text-[13px] font-semibold">
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    {opt.label}
                  </span>
                  <span
                    className={cn(
                      'text-[11px] leading-snug',
                      selected ? 'text-accent-foreground/85' : 'text-muted-foreground',
                    )}
                  >
                    {opt.desc}
                  </span>
                </RadioGroupItem>
              );
            })}
          </RadioGroup>
        </CardContent>
      </Card>

      {/* Units & Measurements Card */}
      <Card className="gap-0 overflow-hidden shadow-xs">
        <CardHeader className="border-b border-border pb-4">
          <div className="flex items-center gap-3">
            <div className="size-9 rounded-md bg-muted border border-border flex items-center justify-center shrink-0">
              <Ruler className="size-4 text-foreground" aria-hidden="true" />
            </div>
            <div>
              <CardTitle className="text-[15px]">Units &amp; Measurements</CardTitle>
              <CardDescription className="text-xs mt-1">
                Display coordinates, dimensions, spacing, and exported prompts in pixels or rem.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-5 space-y-4">
          <RadioGroup
            value={unit}
            onValueChange={(val) => setUnit(val as LengthUnit)}
            aria-label="Measurement unit"
            className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
          >
            {(
              [
                {
                  id: 'px',
                  label: 'Pixels (px)',
                  desc: 'Exact raw screen pixels (e.g. 1280×760px)',
                },
                {
                  id: 'rem',
                  label: 'REM (rem)',
                  desc: `Relative to root font size (e.g. ${formatPair(1280, 760, 'rem', '×', remBase)})`,
                },
              ] as { id: LengthUnit; label: string; desc: string }[]
            ).map((opt) => {
              const selected = unit === opt.id;
              return (
                <RadioGroupItem
                  key={opt.id}
                  value={opt.id}
                  data-testid={`unit-option-${opt.id}`}
                  className={cn(
                    'flex flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors',
                    selected
                      ? 'border-primary bg-accent text-accent-foreground'
                      : 'border-border bg-card text-foreground hover:bg-muted/60',
                  )}
                >
                  <span className="font-mono text-[13px] font-semibold">{opt.label}</span>
                  <span
                    className={cn(
                      'text-[11px] leading-snug',
                      selected ? 'text-accent-foreground/85' : 'text-muted-foreground',
                    )}
                  >
                    {opt.desc}
                  </span>
                </RadioGroupItem>
              );
            })}
          </RadioGroup>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/35 px-3.5 py-2.5">
            <div className="min-w-0">
              <Label htmlFor="pref-rem-base" className="text-[13px] font-medium text-foreground">
                Root font size (1rem base)
              </Label>
              <p className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">
                Used for converting between px and rem · 16px = {(16 / remBase).toFixed(3).replace(/\.?0+$/, '')}rem
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Input
                id="pref-rem-base"
                data-testid="rem-base-input"
                type="number"
                min={8}
                max={32}
                step={1}
                value={remBase}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) setRemBase(val);
                }}
                className="w-20 h-8 font-mono text-xs tabular-nums text-right"
              />
              <span className="font-mono text-xs text-muted-foreground">px</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Figma Integration Card */}
      <Card className="gap-0 overflow-hidden shadow-xs">
        <CardHeader className="border-b border-border pb-4 gap-3">
          <div className="flex items-start gap-3 min-w-0 col-span-2 sm:col-span-1">
            <div className="size-9 rounded-md bg-muted border border-border flex items-center justify-center shrink-0">
              <Frame className="size-4 text-foreground" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-[15px]">Figma Account</CardTitle>
                <Badge
                  variant={
                    figmaStatus.connected
                      ? 'success'
                      : figmaStatus.serverTokenConfigured
                        ? 'info'
                        : 'secondary'
                  }
                  data-testid="figma-connection-status"
                  className="sm:hidden shrink-0"
                >
                  {figmaStatus.connected && <CheckCircle2 className="size-3" aria-hidden="true" />}
                  {figmaStatus.connected
                    ? 'Connected'
                    : figmaStatus.serverTokenConfigured
                      ? 'Server token'
                      : 'Not connected'}
                </Badge>
              </div>
              <CardDescription className="text-xs mt-1">
                OAuth 2.0 integration · read-only access to user profile and design frames
              </CardDescription>
            </div>
          </div>
          <CardAction className="hidden sm:block">
            <Badge
              variant={
                figmaStatus.connected
                  ? 'success'
                  : figmaStatus.serverTokenConfigured
                    ? 'info'
                    : 'secondary'
              }
            >
              {figmaStatus.connected && <CheckCircle2 className="size-3" aria-hidden="true" />}
              {figmaStatus.connected
                ? 'Connected'
                : figmaStatus.serverTokenConfigured
                  ? 'Server token active'
                  : 'Not connected'}
            </Badge>
          </CardAction>
        </CardHeader>

        <CardContent className="pt-5 space-y-5">
          {figmaStatus.connected && figmaStatus.user ? (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar className="size-10">
                  {figmaStatus.user.imgUrl && (
                    <AvatarImage
                      src={figmaStatus.user.imgUrl}
                      alt={`${figmaStatus.user.handle} avatar`}
                      referrerPolicy="no-referrer"
                    />
                  )}
                  <AvatarFallback>{initials}</AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-foreground truncate">
                    {figmaStatus.user.handle}
                  </div>
                  {figmaStatus.user.email && (
                    <div className="text-xs text-muted-foreground truncate">
                      {figmaStatus.user.email}
                    </div>
                  )}
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDisconnectFigma}
                disabled={disconnecting}
                className="w-full sm:w-auto hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 dark:hover:bg-rose-950/50 dark:hover:text-rose-300 dark:hover:border-rose-900"
              >
                {disconnecting ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <LogOut className="size-4" aria-hidden="true" />
                )}
                {disconnecting ? 'Disconnecting...' : 'Disconnect'}
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <p className="text-[13px] text-muted-foreground max-w-lg leading-relaxed">
                Authorize SpecDiff with your Figma account to fetch high-resolution design frames straight from any Figma file URL inside the New Comparison dialog.
              </p>

              <Button type="button" onClick={handleConnectFigma} disabled={connecting} className="w-full sm:w-auto">
                {connecting ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Link2 className="size-4" aria-hidden="true" />
                )}
                {connecting ? 'Waiting for Figma...' : 'Connect with Figma'}
              </Button>
            </div>
          )}

          {authError && (
            <Alert variant="destructive">
              <AlertCircle className="size-4" aria-hidden="true" />
              <AlertTitle>Connection Error</AlertTitle>
              <AlertDescription>{authError}</AlertDescription>
            </Alert>
          )}

          {!figmaStatus.connected && (
            <>
              <Separator />
              <div className="space-y-3 text-xs text-muted-foreground">
                <div className="flex items-center gap-1.5 font-semibold text-foreground">
                  <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
                  {figmaStatus.oauthConfigured ? 'Registered callback URL' : 'OAuth app setup details'}
                </div>
                <p className="leading-relaxed">
                  {figmaStatus.oauthConfigured ? (
                    <>
                      If Figma shows &ldquo;Invalid redirect uri&rdquo;, add this exact URL (no trailing slash) under{' '}
                      <strong className="text-foreground font-medium">Callback URLs</strong> in your{' '}
                      <a
                        href="https://www.figma.com/developers/apps"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary hover:underline inline-flex items-center gap-0.5 font-medium"
                      >
                        Figma Developer Dashboard
                        <ExternalLink className="size-3" aria-hidden="true" />
                      </a>
                      . Also ensure <code className="font-mono text-foreground">current_user:read</code> and{' '}
                      <code className="font-mono text-foreground">file_content:read</code> scopes are enabled.
                    </>
                  ) : (
                    <>
                      To enable one-click OAuth sign-in, register an app in the{' '}
                      <a
                        href="https://www.figma.com/developers/apps"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary hover:underline inline-flex items-center gap-0.5 font-medium"
                      >
                        Figma Developer Dashboard
                        <ExternalLink className="size-3" aria-hidden="true" />
                      </a>
                      , add this redirect URI, and save <code className="font-mono text-foreground">FIGMA_CLIENT_ID</code> and{' '}
                      <code className="font-mono text-foreground">FIGMA_CLIENT_SECRET</code> in your server environment secrets.
                    </>
                  )}
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 min-w-0 truncate rounded-md border border-border bg-muted/50 px-3 py-2 font-mono text-xs text-foreground">
                    {callbackUrl}
                  </code>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleCopyCallback}
                    className="shrink-0"
                  >
                    {copiedCallback ? (
                      <Check className="size-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Copy className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    )}
                    {copiedCallback ? 'Copied' : 'Copy'}
                  </Button>
                </div>
                {!figmaStatus.oauthConfigured && (
                  <p className="text-[11px] text-muted-foreground">
                    No OAuth app yet? You can continue uploading PNG/JPG/WebP/SVG exports directly from Figma at any time.
                  </p>
                )}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Default Regression Threshold Policy */}
      <Card className="gap-0 overflow-hidden shadow-xs">
        <CardHeader className="border-b border-border pb-4">
          <div className="flex items-center gap-3">
            <div className="size-9 rounded-md bg-muted border border-border flex items-center justify-center shrink-0">
              <SlidersHorizontal className="size-4 text-foreground" aria-hidden="true" />
            </div>
            <div>
              <CardTitle className="text-[15px]">Default Regression Policy</CardTitle>
              <CardDescription className="text-xs mt-1">
                Applied automatically across real-time comparisons and generated test scripts.
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-5 grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="pref-threshold">Perceptual YIQ Threshold</Label>
              <Badge variant="outline" className="font-mono text-[11px] tabular-nums">
                {diffOptions.threshold.toFixed(2)}
              </Badge>
            </div>
            <Slider
              id="pref-threshold"
              min={0}
              max={0.4}
              step={0.01}
              value={[diffOptions.threshold]}
              onValueChange={([val]) =>
                onChangeDiffOptions((prev) => ({ ...prev, threshold: val }))
              }
            />
            <p className="text-[11px] text-muted-foreground">
              Lower values catch subtle 1-step shade shifts; higher values tolerate minor rendering variance.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="pref-fail-budget">Fail Mismatch Budget (%)</Label>
            <Input
              id="pref-fail-budget"
              type="number"
              min={0.1}
              max={50}
              step={0.1}
              value={diffOptions.failThresholdPercent}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (!Number.isFinite(v) || v <= 0) return;
                onChangeDiffOptions((prev) => ({
                  ...prev,
                  failThresholdPercent: Math.min(50, Math.max(0.1, v)),
                  warnThresholdPercent: Math.min(prev.warnThresholdPercent, Math.max(0.05, v * 0.5)),
                }));
              }}
              className="font-mono tabular-nums"
            />
            <p className="text-[11px] text-muted-foreground">
              Runs exceeding this percentage of differing pixels are marked Failed.
            </p>
          </div>

          <div className="sm:col-span-2">
            <Separator className="mb-4" />
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <Label htmlFor="pref-aa-skip" className="text-[13px] font-medium text-foreground cursor-pointer">
                  Ignore sub-pixel anti-aliasing
                </Label>
                <div className="text-xs text-muted-foreground mt-0.5">
                  Skip font-smoothing edge pixels when computing mismatch totals.
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="hidden sm:inline text-xs text-muted-foreground">
                  {diffOptions.ignoreAntialiasing ? 'Enabled' : 'Disabled'}
                </span>
                <Switch
                  id="pref-aa-skip"
                  checked={diffOptions.ignoreAntialiasing}
                  onCheckedChange={(checked) =>
                    onChangeDiffOptions((prev) => ({
                      ...prev,
                      ignoreAntialiasing: checked,
                    }))
                  }
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Desktop App & Local Dev Card */}
      <Card className="gap-0 overflow-hidden shadow-xs" data-testid="desktop-local-dev-card">
        <CardHeader className="border-b border-border pb-4 gap-3">
          <div className="flex items-start gap-3 min-w-0 col-span-2 sm:col-span-1">
            <div className="size-9 rounded-md bg-muted border border-border flex items-center justify-center shrink-0">
              <Laptop className="size-4 text-foreground" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <CardTitle className="text-[15px]">Desktop App &amp; Local Dev</CardTitle>
              <CardDescription className="text-xs mt-1">
                Install SpecDiff as a standalone app and test local servers across Linux, macOS, and Windows.
              </CardDescription>
            </div>
          </div>
          <CardAction className="shrink-0">
            <PWAInstallButton variant="card" localTargetsEnabled={localTargetsEnabled} />
          </CardAction>
        </CardHeader>

        <CardContent className="pt-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-lg border border-border bg-muted/35 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">Local Port Testing</span>
                <Badge
                  variant={localTargetsEnabled ? 'success' : 'secondary'}
                  data-testid="local-targets-status"
                >
                  {localTargetsEnabled ? 'Enabled' : 'Hosted mode'}
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                {localTargetsEnabled
                  ? 'Loopback targets (localhost, 127.0.0.1, [::1]) are ready for capture and X-Ray inspection.'
                  : 'Disabled on hosted previews. Run SpecDiff locally to test apps running on your ports.'}
              </p>
            </div>

            <div className="rounded-lg border border-border bg-muted/35 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">Headless Browser</span>
                <Badge variant={siteCaptureAvailable ? 'success' : 'secondary'}>
                  {siteCaptureAvailable ? 'Detected' : 'Not found'}
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                {siteCaptureAvailable
                  ? 'Chrome/Chromium engine is ready for screenshots, automated flows, and Browser X-Ray.'
                  : 'Install Chrome, Edge, Brave, or Chromium — or set CHROME_PATH in your environment.'}
              </p>
            </div>
          </div>

          <Separator />

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Terminal className="size-3.5 text-primary" aria-hidden="true" />
                Launch locally to test your ports
              </div>
              <Tabs
                value={osTab}
                onValueChange={(val) => {
                  setOsTab(val as LocalOsTab);
                  setCopiedLocalCmd(false);
                }}
              >
                <TabsList
                  className="h-auto rounded-md border border-border bg-muted/50 p-0.5"
                  aria-label="Operating system command"
                >
                  {(Object.keys(LOCAL_COMMANDS) as LocalOsTab[]).map((key) => (
                    <TabsTrigger
                      key={key}
                      value={key}
                      className="px-2.5 py-1 text-[11px] data-[state=active]:bg-background"
                    >
                      {LOCAL_COMMANDS[key].label}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            </div>

            <div className="flex items-center gap-2">
              <code className="flex-1 min-w-0 overflow-x-auto whitespace-nowrap rounded-md border border-border bg-muted/50 px-3 py-2 font-mono text-xs text-foreground">
                {LOCAL_COMMANDS[osTab].command}
              </code>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopyLocalCmd}
                className="shrink-0"
              >
                {copiedLocalCmd ? (
                  <Check className="size-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                ) : (
                  <Copy className="size-3.5 text-muted-foreground" aria-hidden="true" />
                )}
                {copiedLocalCmd ? 'Copied' : 'Copy'}
              </Button>
            </div>

            <p className="text-[11px] text-muted-foreground leading-relaxed">
              {LOCAL_COMMANDS[osTab].note} Once running, compare or inspect URLs such as{' '}
              <code className="font-mono text-foreground">http://localhost:5173</code>,{' '}
              <code className="font-mono text-foreground">http://localhost:3001</code>, or{' '}
              <code className="font-mono text-foreground">http://127.0.0.1:8080</code>.
            </p>
          </div>
        </CardContent>
      </Card>

      <LocalStorageCard />
    </div>
  );
}

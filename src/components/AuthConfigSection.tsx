'use client';

import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { Badge } from '@/src/components/ui/badge';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';
import { Label } from '@/src/components/ui/label';
import { Tabs, TabsList, TabsTrigger } from '@/src/components/ui/tabs';
import {
  parseCookieLines,
  parseHeaderLines,
  parseStorageLines,
} from '../engine/flowHelpers';
import type { AuthConfig, AuthMode } from '../types/diff';

export interface AuthFormState {
  mode: AuthMode;
  cookiesText: string;
  headersText: string;
  storageText: string;
  loginUrl: string;
  usernameSelector: string;
  passwordSelector: string;
  submitSelector: string;
  username: string;
  password: string;
  waitForSelector: string;
  successUrlContains: string;
}

export function createEmptyAuthState(mode: AuthMode = 'none'): AuthFormState {
  return {
    mode,
    cookiesText: '',
    headersText: '',
    storageText: '',
    loginUrl: '',
    usernameSelector: 'input[type="email"]',
    passwordSelector: 'input[type="password"]',
    submitSelector: 'button[type="submit"]',
    username: '',
    password: '',
    waitForSelector: '',
    successUrlContains: '',
  };
}

export function buildAuthConfigFromState(state: AuthFormState): AuthConfig | undefined {
  if (state.mode === 'none') return undefined;
  if (state.mode === 'cookies') {
    const cookies = parseCookieLines(state.cookiesText);
    return cookies.length > 0 ? { mode: 'cookies', cookies } : undefined;
  }
  if (state.mode === 'headers') {
    const headers = parseHeaderLines(state.headersText);
    return headers.length > 0 ? { mode: 'headers', headers } : undefined;
  }
  if (state.mode === 'localStorage') {
    const storage = parseStorageLines(state.storageText);
    return storage.length > 0 ? { mode: 'localStorage', storage } : undefined;
  }
  if (state.mode === 'form-login') {
    if (!state.loginUrl.trim()) return undefined;
    return {
      mode: 'form-login',
      formLogin: {
        loginUrl: state.loginUrl.trim(),
        usernameSelector: state.usernameSelector.trim() || 'input[type="email"]',
        passwordSelector: state.passwordSelector.trim() || 'input[type="password"]',
        submitSelector: state.submitSelector.trim() || 'button[type="submit"]',
        username: state.username,
        password: state.password,
        waitForSelector: state.waitForSelector.trim() || undefined,
        successUrlContains: state.successUrlContains.trim() || undefined,
      },
    };
  }
  return undefined;
}

interface AuthConfigSectionProps {
  value: AuthFormState;
  onChange: (next: AuthFormState) => void;
  defaultOpen?: boolean;
  label?: string;
}

export function AuthConfigSection({
  value,
  onChange,
  defaultOpen = false,
  label = 'Authentication (Post-Login Pages)',
}: AuthConfigSectionProps) {
  const [open, setOpen] = useState(defaultOpen || value.mode !== 'none');
  const [showPassword, setShowPassword] = useState(false);

  const activeLabel =
    value.mode === 'none'
      ? 'Optional'
      : value.mode === 'form-login'
        ? 'Form Login'
        : value.mode === 'cookies'
          ? 'Cookies'
          : value.mode === 'headers'
            ? 'Headers'
            : 'LocalStorage';

  return (
    <div className="rounded-lg border border-border bg-muted/20 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-muted/40 transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-2 min-w-0">
          <Lock className="size-3.5 text-muted-foreground shrink-0" aria-hidden="true" />
          <span className="text-xs font-semibold text-foreground truncate">{label}</span>
          <Badge
            variant={value.mode === 'none' ? 'outline' : 'info'}
            className="text-[10px] py-0 h-4 px-1.5 shrink-0"
          >
            {activeLabel}
          </Badge>
        </span>
        {open ? (
          <ChevronUp className="size-4 text-muted-foreground shrink-0" aria-hidden="true" />
        ) : (
          <ChevronDown className="size-4 text-muted-foreground shrink-0" aria-hidden="true" />
        )}
      </button>

      {open && (
        <div className="border-t border-border p-3.5 space-y-3 bg-card">
          <Tabs
            value={value.mode}
            onValueChange={(m) => onChange({ ...value, mode: m as AuthMode })}
          >
            <TabsList
              className="grid w-full grid-cols-5 h-9 p-0.5"
              aria-label="Authentication mode"
            >
              <TabsTrigger value="none" className="text-[11px] px-1 min-w-0">
                <span>None</span>
              </TabsTrigger>
              <TabsTrigger value="form-login" className="text-[11px] px-1 min-w-0">
                <span className="sm:hidden">Login</span>
                <span className="hidden sm:inline">Form Login</span>
              </TabsTrigger>
              <TabsTrigger value="cookies" className="text-[11px] px-1 min-w-0">
                <span className="sm:hidden">Cookie</span>
                <span className="hidden sm:inline">Cookies</span>
              </TabsTrigger>
              <TabsTrigger value="headers" className="text-[11px] px-1 min-w-0">
                <span className="sm:hidden">Header</span>
                <span className="hidden sm:inline">Token / Header</span>
              </TabsTrigger>
              <TabsTrigger value="localStorage" className="text-[11px] px-1 min-w-0">
                <span className="sm:hidden">Store</span>
                <span className="hidden sm:inline">LocalStorage</span>
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {value.mode === 'form-login' && (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="auth-login-url" className="text-xs">
                  Login Page URL
                </Label>
                <Input
                  id="auth-login-url"
                  type="url"
                  value={value.loginUrl}
                  onChange={(e) => onChange({ ...value, loginUrl: e.target.value })}
                  placeholder="https://app.example.com/login"
                  className="h-8 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <Label htmlFor="auth-username" className="text-xs">
                    Email / Username
                  </Label>
                  <Input
                    id="auth-username"
                    type="text"
                    autoComplete="off"
                    value={value.username}
                    onChange={(e) => onChange({ ...value, username: e.target.value })}
                    placeholder="qa@example.com"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="auth-password" className="text-xs">
                    Password
                  </Label>
                  <div className="relative">
                    <Input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={value.password}
                      onChange={(e) => onChange({ ...value, password: e.target.value })}
                      placeholder="Enter password"
                      className="h-8 text-xs pr-8"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1 top-1 size-6 text-muted-foreground"
                    >
                      {showPassword ? (
                        <EyeOff className="size-3.5" aria-hidden="true" />
                      ) : (
                        <Eye className="size-3.5" aria-hidden="true" />
                      )}
                    </Button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <Label htmlFor="auth-user-sel" className="text-[11px] text-muted-foreground">
                    Username Selector
                  </Label>
                  <Input
                    id="auth-user-sel"
                    type="text"
                    value={value.usernameSelector}
                    onChange={(e) => onChange({ ...value, usernameSelector: e.target.value })}
                    className="h-8 text-[11px] font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="auth-pw-sel" className="text-[11px] text-muted-foreground">
                    Password Selector
                  </Label>
                  <Input
                    id="auth-pw-sel"
                    type="text"
                    value={value.passwordSelector}
                    onChange={(e) => onChange({ ...value, passwordSelector: e.target.value })}
                    className="h-8 text-[11px] font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="auth-submit-sel" className="text-[11px] text-muted-foreground">
                    Submit Selector
                  </Label>
                  <Input
                    id="auth-submit-sel"
                    type="text"
                    value={value.submitSelector}
                    onChange={(e) => onChange({ ...value, submitSelector: e.target.value })}
                    className="h-8 text-[11px] font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <Label htmlFor="auth-wait-sel" className="text-[11px] text-muted-foreground">
                    Wait For Selector (Optional)
                  </Label>
                  <Input
                    id="auth-wait-sel"
                    type="text"
                    value={value.waitForSelector}
                    onChange={(e) => onChange({ ...value, waitForSelector: e.target.value })}
                    placeholder="[data-testid='dashboard']"
                    className="h-8 text-[11px] font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="auth-url-contains" className="text-[11px] text-muted-foreground">
                    Success URL Contains (Optional)
                  </Label>
                  <Input
                    id="auth-url-contains"
                    type="text"
                    value={value.successUrlContains}
                    onChange={(e) => onChange({ ...value, successUrlContains: e.target.value })}
                    placeholder="/dashboard"
                    className="h-8 text-[11px] font-mono"
                  />
                </div>
              </div>
            </div>
          )}

          {value.mode === 'cookies' && (
            <div className="space-y-1.5">
              <Label htmlFor="auth-cookies" className="text-xs">
                Session Cookies (`name=value` per line or `;` separated)
              </Label>
              <textarea
                id="auth-cookies"
                rows={3}
                value={value.cookiesText}
                onChange={(e) => onChange({ ...value, cookiesText: e.target.value })}
                placeholder={'session_id=...\nauth_token=...'}
                className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-xs font-mono shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          )}

          {value.mode === 'headers' && (
            <div className="space-y-1.5">
              <Label htmlFor="auth-headers" className="text-xs">
                Request Headers (`Header-Name: value` per line)
              </Label>
              <textarea
                id="auth-headers"
                rows={3}
                value={value.headersText}
                onChange={(e) => onChange({ ...value, headersText: e.target.value })}
                placeholder={'Authorization: Bearer ...\nX-Preview-Key: ...'}
                className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-xs font-mono shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          )}

          {value.mode === 'localStorage' && (
            <div className="space-y-1.5">
              <Label htmlFor="auth-storage" className="text-xs">
                LocalStorage Entries (`key=value` per line)
              </Label>
              <textarea
                id="auth-storage"
                rows={3}
                value={value.storageText}
                onChange={(e) => onChange({ ...value, storageText: e.target.value })}
                placeholder={'access_token=...\napp_state=...'}
                className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-xs font-mono shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          )}

          {value.mode !== 'none' && (
            <div className="flex items-start gap-2 rounded-md bg-muted/50 px-2.5 py-2 text-[11px] text-muted-foreground">
              <ShieldCheck className="size-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Credentials, cookies, and tokens stay in memory for this run only and are never saved to browser history or exported scripts.
              </span>
            </div>
          )}

          {value.mode === 'none' && (
            <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
              <KeyRound className="size-3.5 shrink-0" aria-hidden="true" />
              <span>
                Choose Form Login, Cookies, Bearer Header, or LocalStorage to compare pages behind authentication.
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

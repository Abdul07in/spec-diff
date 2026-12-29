'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, Copy } from 'lucide-react';
import { Button } from '@/src/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/src/components/ui/tabs';
import localDeskImg from '@/src/assets/images/specdiff_local_dev_desk_1798361935151.webp';
import { cn } from '@/src/lib/utils';

type OsKey = 'all' | 'unix' | 'windows';

const COMMANDS: Record<OsKey, { label: string; cmd: string; note: string }> = {
  all: {
    label: 'All OS',
    cmd: 'npm run local',
    note: 'Cross-platform launcher for Linux, macOS, and Windows with local-port testing enabled.',
  },
  unix: {
    label: 'macOS & Linux',
    cmd: 'ALLOW_LOCAL_TARGETS=true npm run dev',
    note: 'Starts the studio directly from bash or zsh with loopback ports enabled.',
  },
  windows: {
    label: 'Windows',
    cmd: '$env:ALLOW_LOCAL_TARGETS="true"; npm run dev',
    note: 'Run in PowerShell to inspect Vite, Next.js, or Angular dev servers locally.',
  },
};

export function LocalDevSection() {
  const [osKey, setOsKey] = useState<OsKey>('all');
  const [copied, setCopied] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(COMMANDS[osKey].cmd);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section
      id="local-dev"
      data-parallax-anchor
      className="relative scroll-mt-16 overflow-hidden bg-[#0b1120] py-24 text-white lg:py-32"
    >
      {/* Parallax atmospheric background */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {!imgFailed && (
          <img
            src={localDeskImg.src}
            width={localDeskImg.width}
            height={localDeskImg.height}
            loading="lazy"
            decoding="async"
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            data-parallax-speed="48"
            data-parallax-scale="1.18"
            className="h-full w-full object-cover will-change-transform"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#070d1a]/92 via-[#070d1a]/82 to-[#070d1a]/62"
        />
      </div>

      <div className="relative z-10 mx-auto max-w-[1200px] px-5 sm:px-8">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-6 space-y-5" data-reveal="hidden">
            <p className="text-xs font-medium tracking-wide text-indigo-300">
              Installable PWA · Localhost Ready
            </p>
            <h2 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Install as a desktop app. Test every local port.
            </h2>
            <p className="text-base leading-relaxed text-slate-300">
              Compare apps running on localhost before you push a branch. Your development site can stay on your machine; there is no need to deploy it just to inspect the UI.
            </p>
            <p className="text-sm leading-relaxed text-slate-300/90">
              The local launcher is available for Linux, macOS, and Windows.
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 font-mono text-xs text-slate-300/90 tabular-nums">
              <span>localhost:5173</span>
              <span aria-hidden="true">·</span>
              <span>localhost:3001</span>
              <span aria-hidden="true">·</span>
              <span>127.0.0.1:8080</span>
            </div>
            <div className="pt-3">
              <Link
                href="/studio?tab=settings"
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
              >
                Open Local Dev Setup
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6" data-reveal="hidden">
            <div className="rounded-xl border border-white/15 bg-[#0e1729]/85 p-5 shadow-2xl backdrop-blur-md">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-medium text-slate-200">Quick start command</span>
                <Tabs
                  value={osKey}
                  onValueChange={(val) => {
                    setOsKey(val as OsKey);
                    setCopied(false);
                  }}
                >
                  <TabsList
                    aria-label="Operating system command"
                    className="h-auto rounded-md border border-white/15 bg-white/5 p-0.5"
                  >
                    {(Object.keys(COMMANDS) as OsKey[]).map((key) => (
                      <TabsTrigger
                        key={key}
                        value={key}
                        className={cn(
                          'rounded-sm px-2.5 py-1 text-[11px] font-medium whitespace-nowrap text-slate-300 hover:text-white data-[state=active]:bg-white data-[state=active]:text-slate-950',
                        )}
                      >
                        {COMMANDS[key].label}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
              </div>

              <div className="mt-4 flex items-center gap-2 rounded-lg border border-white/10 bg-black/35 px-3.5 py-3">
                <code className="flex-1 min-w-0 overflow-x-auto whitespace-nowrap font-mono text-xs text-indigo-200 sm:text-[13px]">
                  {COMMANDS[osKey].cmd}
                </code>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleCopy}
                  className="h-auto gap-1.5 rounded-md border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-medium text-white shrink-0 hover:bg-white/20 hover:text-white"
                >
                  {copied ? (
                    <Check className="size-3.5 text-emerald-300" aria-hidden="true" />
                  ) : (
                    <Copy className="size-3.5" aria-hidden="true" />
                  )}
                  {copied ? 'Copied' : 'Copy'}
                </Button>
              </div>

              <p className="mt-3 text-xs leading-relaxed text-slate-300/90">
                {COMMANDS[osKey].note}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

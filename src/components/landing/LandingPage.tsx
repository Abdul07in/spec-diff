'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Moon, Sun } from 'lucide-react';
import heroStudioImg from '@/src/assets/images/specdiff_hero_studio_1798361935369.jpg';
import { useLandingParallax, useRevealOnScroll } from '@/src/hooks/useParallax';
import { useTheme } from '@/src/components/ThemeProvider';
import { LandingHeader } from './LandingHeader';
import { HeroDiffShowcase } from './HeroDiffShowcase';
import { ParallaxCapabilities } from './ParallaxCapabilities';
import { CompetitiveMatrix } from './CompetitiveMatrix';
import { LocalDevSection } from './LocalDevSection';

export function LandingPage() {
  const router = useRouter();
  const rootRef = useLandingParallax();
  useRevealOnScroll(rootRef);
  const { resolvedTheme, toggleTheme } = useTheme();
  const [heroBgFailed, setHeroBgFailed] = useState(false);

  // Support ?autostart=1 shortcut straight into the studio workspace
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      router.replace('/studio');
    }
  }, [router]);

  return (
    <div ref={rootRef} className="min-h-screen w-full overflow-x-clip bg-background text-foreground">
      <LandingHeader />

      <main>
        {/* Hero Section with Multi-Layer Parallax */}
        <section className="relative overflow-hidden border-b border-border/70 pb-14 pt-10 sm:pb-20 sm:pt-12 lg:pb-24 lg:pt-14">
          {/* Parallax ambient studio backdrop */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <div
              data-hero-layer="bg"
              className="absolute inset-0 will-change-transform"
            >
              {!heroBgFailed && (
                <img
                  src={heroStudioImg.src}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroBgFailed(true)}
                  className="h-full w-full object-cover opacity-[0.16] dark:opacity-[0.14]"
                />
              )}
            </div>
            <div
              aria-hidden="true"
              className="absolute inset-0 drafting-grid opacity-55"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-b from-background/75 via-background/85 to-background"
            />
          </div>

          <div className="relative z-10 mx-auto max-w-[1280px] px-5 sm:px-8">
            <div className="mx-auto max-w-3xl text-center">
              <h1
                className="font-display font-bold tracking-tight text-foreground"
                style={{ fontSize: 'clamp(2.3rem, 4.6vw, 3.85rem)', lineHeight: 1.07 }}
              >
                Catch every visual shift before your users do.
              </h1>
              <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-[17px]">
                Compare Figma designs, live sites, and local dev servers side by side with perceptual pixel diffs, live DOM X-Ray inspection, and ready-to-run Playwright scripts.
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-5">
                <Link
                  href="/studio"
                  data-testid="hero-open-studio"
                  className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-6 text-sm font-medium text-primary-foreground shadow-sm transition-colors duration-150 hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Open SpecDiff Studio
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/studio?tab=xray"
                  className="inline-flex h-11 items-center gap-1.5 text-sm font-semibold text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                >
                  Explore Browser X-Ray
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                <span>No SDK required</span>
                <span aria-hidden="true">·</span>
                <span>Figma OAuth &amp; PNG pairs</span>
                <span aria-hidden="true">·</span>
                <span>Linux, macOS &amp; Windows</span>
              </div>
            </div>

            {/* Interactive parallax hero centerpiece */}
            <div className="mt-9 sm:mt-11">
              <HeroDiffShowcase />
            </div>
          </div>
        </section>

        {/* Quiet Workflow Value Bar */}
        <section className="border-b border-border/80 bg-card/50 py-10">
          <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-6 px-5 sm:grid-cols-3 sm:px-8">
            <div>
              <div className="font-mono text-2xl font-semibold text-foreground tabular-nums">
                0 SDKs
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Point at any URL, Figma frame, or local port without changing app code.
              </p>
            </div>
            <div>
              <div className="font-mono text-2xl font-semibold text-foreground tabular-nums">
                3 Modes
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Side-by-side comparison, perceptual diff heatmap, and live DOM X-Ray.
              </p>
            </div>
            <div>
              <div className="font-mono text-2xl font-semibold text-foreground tabular-nums">
                1 Command
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Launch locally with <code className="font-mono text-foreground">npm run local</code> across all desktop OSes.
              </p>
            </div>
          </div>
        </section>

        {/* Scroll-linked Parallax Capabilities */}
        <ParallaxCapabilities />

        {/* Competitive Matrix */}
        <CompetitiveMatrix />

        {/* Full-Bleed Atmospheric Parallax Local Dev & PWA Section */}
        <LocalDevSection />

        {/* Final Conversion CTA */}
        <section className="py-20 lg:py-28">
          <div className="mx-auto max-w-2xl px-5 text-center sm:px-8" data-reveal="hidden">
            <h2 className="font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              Ship pixels you actually verified.
            </h2>
            <p className="mt-4 text-base leading-relaxed text-muted-foreground">
              Open SpecDiff in your browser right now to run your first visual comparison, inspect live layouts, or export a Playwright regression check.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-5">
              <Link
                href="/studio"
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-6 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Launch SpecDiff Studio
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <Link
                href="/studio?tab=xray"
                className="text-sm font-semibold text-foreground transition-colors hover:text-primary"
              >
                Inspect a live URL in X-Ray
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-border bg-card/50 py-10">
        <div className="mx-auto flex max-w-[1280px] flex-col items-start justify-between gap-6 px-5 sm:flex-row sm:items-center sm:px-8">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            <Link href="/" className="font-display font-bold tracking-tight text-foreground">
              SpecDiff
            </Link>
            <span className="text-xs text-muted-foreground">
              Visual regression &amp; DOM inspection studio
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs text-muted-foreground">
            <a href="#features" className="hover:text-foreground transition-colors">
              Features
            </a>
            <a href="#compare" className="hover:text-foreground transition-colors">
              Compare
            </a>
            <a href="#local-dev" className="hover:text-foreground transition-colors">
              Local Dev
            </a>
            <Link href="/studio" className="hover:text-foreground transition-colors">
              Studio
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={resolvedTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              data-testid="landing-theme-toggle"
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted cursor-pointer"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="size-3.5" aria-hidden="true" />
              ) : (
                <Moon className="size-3.5" aria-hidden="true" />
              )}
              {resolvedTheme === 'dark' ? 'Light' : 'Dark'}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

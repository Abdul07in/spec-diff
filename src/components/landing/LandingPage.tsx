'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import heroStudioImg from '@/src/assets/images/specdiff_hero_studio_1798361935369.webp';
import { useLandingParallax, useRevealOnScroll } from '@/src/hooks/useParallax';
import { LandingHeader } from './LandingHeader';
import { HeroDiffShowcase } from './HeroDiffShowcase';
import { ParallaxCapabilities } from './ParallaxCapabilities';
import { CompetitiveMatrix } from './CompetitiveMatrix';
import { LocalDevSection } from './LocalDevSection';
import { LandingFooter } from './LandingFooter';

export function LandingPage() {
  const router = useRouter();
  const rootRef = useLandingParallax();
  useRevealOnScroll(rootRef);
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
        <section className="relative overflow-hidden border-b border-border/70 pb-12 pt-8 sm:pb-14 sm:pt-10 lg:pb-16 lg:pt-11">
          {/* Parallax ambient studio backdrop */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <div
              data-hero-layer="bg"
              className="absolute inset-0 will-change-transform"
            >
              {!heroBgFailed && (
                <img
                  src={heroStudioImg.src}
                  width={heroStudioImg.width}
                  height={heroStudioImg.height}
                  fetchPriority="high"
                  decoding="async"
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroBgFailed(true)}
                  className="h-full w-full object-cover opacity-[0.14] dark:opacity-[0.12]"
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
            <div className="mx-auto max-w-2xl text-center">
              <h1
                className="animate-hero-settle font-display font-bold tracking-tight text-foreground"
                style={{ fontSize: 'clamp(2.2rem, 4.2vw, 3.55rem)', lineHeight: 1.07 }}
              >
                Catch every visual shift before your users do.
              </h1>
              <p
                className="animate-hero-fade-rise mx-auto mt-3.5 max-w-xl text-balance text-base leading-relaxed text-muted-foreground sm:text-[17px]"
                style={{ animationDelay: '70ms' }}
              >
                Compare a design or webpage with your live UI, spot what changed, and inspect the DOM and CSS behind every shift.
              </p>

              <div
                className="animate-hero-fade-rise mt-5 flex flex-wrap items-center justify-center gap-5"
                style={{ animationDelay: '120ms' }}
              >
                <Link
                  href="/studio"
                  data-testid="hero-open-studio"
                  className="group inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-6 text-sm font-medium text-primary-foreground shadow-sm transition-all duration-150 hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Try a comparison
                  <ArrowRight className="size-4 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
                </Link>
                <Link
                  href="/studio?tab=xray"
                  className="group inline-flex h-11 items-center gap-1.5 rounded-sm text-sm font-semibold text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Explore Browser X-Ray
                  <ArrowRight className="size-4 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
                </Link>
              </div>

              <div
                className="animate-hero-fade-rise mt-4 flex flex-col items-center justify-center gap-y-1 text-xs text-muted-foreground sm:flex-row sm:gap-x-2.5"
                style={{ animationDelay: '160ms' }}
              >
                <span className="inline-flex items-center gap-x-2.5 whitespace-nowrap">
                  <span>No SDK required</span>
                  <span aria-hidden="true">·</span>
                  <span>Figma, screenshots, and URLs</span>
                </span>
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span className="whitespace-nowrap">Linux, macOS &amp; Windows</span>
              </div>
            </div>

            {/* Interactive parallax hero centerpiece */}
            <div className="mt-7 sm:mt-8">
              <HeroDiffShowcase />
            </div>
          </div>
        </section>

        {/* Three-step product workflow */}
        <section aria-labelledby="how-it-works" className="border-b border-border bg-card/50 py-16 sm:py-20">
          <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
            <div className="mx-auto max-w-2xl text-center" data-reveal="hidden">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">A simple review loop</p>
              <h2 id="how-it-works" className="mt-3 font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                From two screens to a clear answer.
              </h2>
            </div>
            <ol className="mt-10 grid gap-4 md:grid-cols-3">
              {[
                { n: '01', title: 'Choose what to compare', body: 'Use a Figma frame, screenshot, staging page, or local URL.' },
                { n: '02', title: 'See what changed', body: 'Review the pages side by side, with an overlay or a highlighted diff.' },
                { n: '03', title: 'Inspect and act', body: 'Trace a visual change to its DOM and CSS, then save a report or export a script.' },
              ].map((step) => (
                <li key={step.n} className="rounded-xl border border-border bg-background p-5 sm:p-6" data-reveal="hidden">
                  <span className="font-mono text-xs font-semibold text-primary">{step.n}</span>
                  <h3 className="mt-3 font-display text-lg font-semibold text-foreground">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
                </li>
              ))}
            </ol>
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

        {/* Product fit */}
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
                Try a comparison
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

      <LandingFooter />
    </div>
  );
}

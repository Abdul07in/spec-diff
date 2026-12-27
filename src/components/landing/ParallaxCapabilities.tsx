'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import baselineGridImg from '@/src/assets/images/specdiff_diff_baseline_1798361935647.jpg';
import xrayBlueprintImg from '@/src/assets/images/specdiff_diff_xray_1798361933126.jpg';
import flowsDeviceImg from '@/src/assets/images/specdiff_flows_device_1798361934172.jpg';
import { cn } from '@/src/lib/utils';

interface Chapter {
  num: string;
  title: string;
  description: string;
  details: string[];
  ctaLabel: string;
  ctaHref: string;
  imageSrc: string;
  imageAlt: string;
  caption: string;
  darkBackdrop?: boolean;
  reverse?: boolean;
}

const CHAPTERS: Chapter[] = [
  {
    num: '01.',
    title: 'Pixel-Accurate Comparison Engine',
    description:
      'Compare Figma frames, staging vs. production URLs, or dropped PNG pairs side by side. Perceptual YIQ diffing filters font-smoothing noise so you only review real visual regressions.',
    details: [
      'Direct Figma OAuth import without manual exports',
      'Side-by-side, overlay blend, and crimson diff masks',
      'Draw ignore regions over live timestamps and charts',
    ],
    ctaLabel: 'Open Compare Studio',
    ctaHref: '/studio?tab=compare',
    imageSrc: baselineGridImg.src,
    imageAlt: 'Minimalist Swiss grid geometry representing design-to-code visual alignment',
    caption: 'YIQ perceptual diff · Anti-aliasing filter · Mask regions',
  },
  {
    num: '02.',
    title: 'Live Browser X-Ray & Sync Scroll',
    description:
      'Inspect two real websites simultaneously inside a live Chromium viewport. Freeze loaders once pages settle, scroll both frames in lockstep, and read exact CSS properties and box dimensions.',
    details: [
      'Stop loaders before comparison runs so dynamic apps stay clean',
      'Synchronized scrolling across live captures and diff results',
      'Click any element to inspect padding, font metrics, and diffs',
    ],
    ctaLabel: 'Try Browser X-Ray',
    ctaHref: '/studio?tab=xray',
    imageSrc: xrayBlueprintImg.src,
    imageAlt: 'Translucent smoked-glass wireframe structure illustrating live DOM layer inspection',
    caption: 'Live Chromium · Sync scroll · Computed CSS inspector',
    darkBackdrop: true,
    reverse: true,
  },
  {
    num: '03.',
    title: 'Automated Flows & Owned Scripts',
    description:
      'Capture multi-step journeys through authenticated routes, tabs, and modals. Export clean Playwright test scripts directly into your repository — no vendor lock-in or snapshot quotas.',
    details: [
      'Replay login flows with custom cookies or headers',
      'Compare checkpoint screenshots across releases',
      'One-click export to clean TypeScript Playwright specs',
    ],
    ctaLabel: 'Explore Automated Flows',
    ctaHref: '/studio?tab=flows',
    imageSrc: flowsDeviceImg.src,
    imageAlt: 'Laptop edge, aluminum engineering ruler, and drafting vellum on concrete desk',
    caption: 'Multi-step journeys · Auth headers · Playwright export',
  },
];

function ParallaxChapterImage({ chapter }: { chapter: Chapter }) {
  const [failed, setFailed] = useState(false);

  return (
    <div
      data-parallax-anchor
      className={cn(
        'relative overflow-hidden rounded-xl border border-border',
        chapter.darkBackdrop ? 'bg-[#0b1120]' : 'bg-muted',
      )}
    >
      <div className="aspect-[16/10] w-full overflow-hidden">
        {!failed && (
          <img
            src={chapter.imageSrc}
            alt={chapter.imageAlt}
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            data-parallax-speed={chapter.reverse ? '-36' : '36'}
            data-parallax-scale="1.14"
            className="h-full w-full object-cover will-change-transform"
          />
        )}
      </div>
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent px-5 py-4"
      >
        <p className="font-mono text-[11px] text-white/90">{chapter.caption}</p>
      </div>
    </div>
  );
}

export function ParallaxCapabilities() {
  return (
    <section
      id="features"
      className="mx-auto max-w-[1200px] scroll-mt-16 px-5 py-20 sm:px-8 lg:py-28"
    >
      <div className="max-w-2xl" data-reveal="hidden">
        <h2 className="font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
          Built for teams who check the real rendered pixels.
        </h2>
        <p className="mt-4 text-base leading-relaxed text-muted-foreground">
          Most visual testing tools force you into Storybook wrappers or expensive snapshot plans. SpecDiff works straight against any URL, Figma frame, or local port.
        </p>
      </div>

      <div id="workflow" className="mt-16 scroll-mt-24 space-y-20 lg:mt-24 lg:space-y-32">
        {CHAPTERS.map((chapter) => (
          <article
            key={chapter.num}
            className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-14"
          >
            <div
              data-reveal="hidden"
              className={cn(
                'lg:col-span-5 space-y-5',
                chapter.reverse && 'lg:order-2',
              )}
            >
              <div className="font-mono text-xs font-medium text-primary tabular-nums">
                {chapter.num}
              </div>
              <h3 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-[28px]">
                {chapter.title}
              </h3>
              <p className="text-[15px] leading-relaxed text-muted-foreground">
                {chapter.description}
              </p>

              <ul className="space-y-2.5 border-t border-border pt-5 text-sm text-foreground/90">
                {chapter.details.map((item) => (
                  <li key={item} className="leading-snug">
                    {item}
                  </li>
                ))}
              </ul>

              <div className="pt-2">
                <Link
                  href={chapter.ctaHref}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                >
                  {chapter.ctaLabel}
                  <ArrowUpRight className="size-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className={cn('lg:col-span-7', chapter.reverse && 'lg:order-1')}>
              <ParallaxChapterImage chapter={chapter} />
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

const NAV_LINKS = [
  { href: '#features', label: 'Features' },
  { href: '#workflow', label: 'Workflow' },
  { href: '#compare', label: 'Compare' },
  { href: '#local-dev', label: 'Local Dev' },
];

export function LandingHeader() {
  return (
    <header className="sticky top-0 z-40 h-16 w-full border-b border-border/80 bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between gap-8 px-5 sm:px-8">
        {/* Zone 1: Single text element wordmark */}
        <Link
          href="/"
          className="font-display text-lg font-bold tracking-tight text-foreground whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
        >
          SpecDiff
        </Link>

        {/* Zone 2: 4 concise single-line text links */}
        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-muted-foreground"
        >
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="whitespace-nowrap shrink-0 transition-colors duration-150 hover:text-foreground hover:underline underline-offset-8 decoration-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
            >
              {link.label}
            </a>
          ))}
        </nav>

        {/* Zone 3: 1 primary action */}
        <Link
          href="/studio"
          data-testid="header-open-studio"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-[13px] font-medium text-primary-foreground shadow-xs whitespace-nowrap shrink-0 transition-colors duration-150 hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Try a comparison
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </div>

      {/* Compositor scroll progress hairline */}
      <div
        aria-hidden="true"
        data-hero-layer="progress"
        className="pointer-events-none absolute bottom-0 left-0 h-[2px] w-full origin-left scale-x-0 bg-primary/80 will-change-transform"
      />
    </header>
  );
}

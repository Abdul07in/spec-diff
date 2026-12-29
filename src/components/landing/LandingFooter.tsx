'use client';

import Link from 'next/link';
import { ArrowRight, ArrowUp, Moon, Sun } from 'lucide-react';
import { useTheme } from '@/src/components/ThemeProvider';

const PRODUCT_LINKS = [
  { href: '#features', label: 'Features' },
  { href: '#workflow', label: 'Workflow' },
  { href: '#compare', label: 'Compare' },
  { href: '#local-dev', label: 'Local Dev' },
];

const STUDIO_LINKS = [
  { href: '/studio?tab=compare', label: 'Compare' },
  { href: '/studio?tab=xray', label: 'Browser X-Ray' },
  { href: '/studio?tab=flows', label: 'Automated Flows' },
  { href: '/studio?tab=history', label: 'Run History' },
];

const LINK_CLASS =
  'inline-flex items-center text-sm text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm';

export function LandingFooter() {
  const { resolvedTheme, toggleTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const scrollToTop = () => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
  };

  return (
    <footer className="border-t border-border bg-card/60">
      <div className="mx-auto max-w-[1280px] px-5 pb-10 pt-14 sm:px-8 sm:pt-16">
        <div className="grid gap-12 lg:grid-cols-12 lg:gap-10">
          {/* Brand column */}
          <div className="lg:col-span-5">
            <Link
              href="/"
              className="inline-block font-display text-xl font-bold tracking-tight text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
            >
              SpecDiff
            </Link>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted-foreground">
              Local-first visual regression and DOM inspection studio for comparing designs, staging sites, and local dev servers.
            </p>
            <Link
              href="/studio"
              className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
            >
              Try a comparison
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>

          {/* Navigation columns */}
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-7">
            <nav aria-labelledby="footer-product-heading">
              <p
                id="footer-product-heading"
                className="text-xs font-semibold uppercase tracking-[0.14em] text-foreground"
              >
                Product
              </p>
              <ul className="mt-4 space-y-2.5">
                {PRODUCT_LINKS.map((link) => (
                  <li key={link.href}>
                    <a href={link.href} className={LINK_CLASS}>
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>

            <nav aria-labelledby="footer-studio-heading">
              <p
                id="footer-studio-heading"
                className="text-xs font-semibold uppercase tracking-[0.14em] text-foreground"
              >
                Studio
              </p>
              <ul className="mt-4 space-y-2.5">
                {STUDIO_LINKS.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className={LINK_CLASS}>
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>

            <div className="col-span-2 sm:col-span-1">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-foreground">
                Workspace
              </p>
              <ul className="mt-4 space-y-2.5">
                <li>
                  <Link href="/studio?tab=settings" className={LINK_CLASS}>
                    Settings &amp; Backups
                  </Link>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={toggleTheme}
                    aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                    data-testid="landing-theme-toggle"
                    className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors duration-150 hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                  >
                    {isDark ? (
                      <Sun className="size-3.5" aria-hidden="true" />
                    ) : (
                      <Moon className="size-3.5" aria-hidden="true" />
                    )}
                    {isDark ? 'Light mode' : 'Dark mode'}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={scrollToTop}
                    className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors duration-150 hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                  >
                    Back to top
                    <ArrowUp className="size-3.5" aria-hidden="true" />
                  </button>
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* Bottom hairline bar */}
        <div className="mt-12 flex flex-col gap-3 border-t border-border/80 pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p suppressHydrationWarning>
            &copy; {new Date().getFullYear()} SpecDiff. All rights reserved.
          </p>
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-x-2.5">
            <span className="inline-flex items-center gap-x-2.5 whitespace-nowrap">
              <span>Local-first</span>
              <span aria-hidden="true">&middot;</span>
              <span>No SDK required</span>
            </span>
            <span aria-hidden="true" className="hidden sm:inline">&middot;</span>
            <span className="whitespace-nowrap">Linux, macOS &amp; Windows</span>
          </div>
        </div>
      </div>
    </footer>
  );
}

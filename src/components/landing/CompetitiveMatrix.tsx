import Link from 'next/link';
import { ArrowRight, Braces, Image, MonitorPlay } from 'lucide-react';

const COMPARISON_OPTIONS = [
  {
    icon: Image,
    title: 'Design to live UI',
    description: 'Check a Figma frame or screenshot against the page your team built.',
    example: 'Figma frame → staging page',
  },
  {
    icon: MonitorPlay,
    title: 'Before and after',
    description: 'Compare two versions of a page to see what changed between releases.',
    example: 'Production → local build',
  },
  {
    icon: Braces,
    title: 'Visual to source',
    description: 'Open the DOM and computed styles to understand a selected element.',
    example: 'Difference → DOM and CSS',
  },
];

export function CompetitiveMatrix() {
  return (
    <section
      id="compare"
      className="scroll-mt-16 border-y border-border bg-card/60 py-20 lg:py-24"
    >
      <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
        <div className="max-w-2xl" data-reveal="hidden">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Choose your comparison</p>
          <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Start with the screens you already have.
          </h2>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">
            Bring a design, screenshot, or page. SpecDiff helps you compare the UI and inspect the details behind a change.
          </p>
        </div>

        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {COMPARISON_OPTIONS.map(({ icon: Icon, title, description, example }) => (
            <article key={title} className="rounded-xl border border-border bg-background p-5 sm:p-6" data-reveal="hidden">
              <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Icon className="size-5" aria-hidden="true" />
              </div>
              <h3 className="mt-5 font-display text-lg font-semibold text-foreground">{title}</h3>
              <p className="mt-2 min-h-12 text-sm leading-relaxed text-muted-foreground">{description}</p>
              <p className="mt-5 border-t border-border pt-4 font-mono text-xs text-foreground/80">{example}</p>
            </article>
          ))}
        </div>

        <div className="mt-8 flex justify-center" data-reveal="hidden">
          <Link href="/studio?tab=compare" className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-background px-4 text-sm font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Open comparison workspace <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}

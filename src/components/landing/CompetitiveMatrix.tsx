'use client';

import { Check, Minus } from 'lucide-react';

interface MatrixRow {
  criterion: string;
  specdiff: string;
  chromatic: string;
  percy: string;
  applitools: string;
}

const MATRIX_ROWS: MatrixRow[] = [
  {
    criterion: 'SDK or Storybook required',
    specdiff: 'No — any URL or upload',
    chromatic: 'Storybook required',
    percy: 'CI SDK integration',
    applitools: 'SDK + Eyes runner',
  },
  {
    criterion: 'Figma frame vs. live site',
    specdiff: 'Built in (OAuth & PNG)',
    chromatic: 'Design add-on only',
    percy: 'Limited',
    applitools: 'Separate workflow',
  },
  {
    criterion: 'Live DOM X-Ray & Sync Scroll',
    specdiff: 'Yes',
    chromatic: 'No',
    percy: 'No',
    applitools: 'No',
  },
  {
    criterion: 'Local ports & installable PWA',
    specdiff: 'Linux, macOS & Windows',
    chromatic: 'Cloud snapshots',
    percy: 'Cloud build agent',
    applitools: 'Cloud runner',
  },
  {
    criterion: 'Owned Playwright script export',
    specdiff: 'Yes',
    chromatic: 'No',
    percy: 'No',
    applitools: 'No',
  },
  {
    criterion: 'Pricing & snapshot limits',
    specdiff: 'Free to run locally',
    chromatic: 'Snapshot volume tiers',
    percy: 'Snapshot volume tiers',
    applitools: 'Enterprise contracts',
  },
];

function CellValue({ value, highlight = false }: { value: string; highlight?: boolean }) {
  if (value === 'Yes') {
    return (
      <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
        <Check className="size-4 text-primary shrink-0" aria-hidden="true" />
        Yes
      </span>
    );
  }
  if (value === 'No') {
    return (
      <span className="inline-flex items-center gap-1.5 text-muted-foreground">
        <Minus className="size-4 shrink-0" aria-hidden="true" />
        <span className="sr-only">No</span>
      </span>
    );
  }
  return (
    <span className={highlight ? 'font-medium text-foreground' : 'text-muted-foreground'}>
      {value}
    </span>
  );
}

export function CompetitiveMatrix() {
  return (
    <section
      id="compare"
      className="scroll-mt-16 overflow-x-clip border-y border-border bg-card/60 py-20 lg:py-24"
    >
      <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
        <div className="max-w-2xl" data-reveal="hidden">
          <h2 className="font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            How SpecDiff compares to snapshot SaaS tools.
          </h2>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">
            Chromatic excels at Storybook component libraries, Percy fits CI grids, and Applitools targets enterprise suites. SpecDiff fills the fast everyday gap between Figma, staging, and localhost.
          </p>
        </div>

        <div className="mt-12 w-full max-w-full overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[700px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="px-5 py-3.5 font-semibold text-foreground">Capability</th>
                <th className="px-5 py-3.5 font-display font-bold text-primary">SpecDiff</th>
                <th className="px-5 py-3.5 font-medium text-muted-foreground">Chromatic</th>
                <th className="px-5 py-3.5 font-medium text-muted-foreground">Percy</th>
                <th className="px-5 py-3.5 font-medium text-muted-foreground">Applitools</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {MATRIX_ROWS.map((row) => (
                <tr key={row.criterion} className="transition-colors hover:bg-muted/25">
                  <td className="px-5 py-4 font-medium text-foreground">{row.criterion}</td>
                  <td className="px-5 py-4 bg-primary/[0.03] dark:bg-primary/[0.06]">
                    <CellValue value={row.specdiff} highlight />
                  </td>
                  <td className="px-5 py-4">
                    <CellValue value={row.chromatic} />
                  </td>
                  <td className="px-5 py-4">
                    <CellValue value={row.percy} />
                  </td>
                  <td className="px-5 py-4">
                    <CellValue value={row.applitools} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

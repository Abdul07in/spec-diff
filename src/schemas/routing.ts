import { z } from 'zod';

export const activeTabSchema = z.enum([
  'compare',
  'flows',
  'xray',
  'history',
  'report',
  'scripts',
  'settings',
]);

export type StudioTab = z.infer<typeof activeTabSchema>;

export const STUDIO_TABS_WITH_RUN_PARAM = new Set<StudioTab>(['compare', 'report', 'scripts']);

export function parseStudioTab(raw: string | null | undefined): StudioTab {
  const result = activeTabSchema.safeParse(raw);
  return result.success ? result.data : 'compare';
}

export function sanitizeRunParam(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 160) return undefined;
  return trimmed;
}

export function buildStudioUrl(tab: StudioTab, runId?: string | null): string {
  const params = new URLSearchParams();
  if (tab !== 'compare') {
    params.set('tab', tab);
  }
  const cleanRunId = sanitizeRunParam(runId);
  if (cleanRunId && STUDIO_TABS_WITH_RUN_PARAM.has(tab)) {
    params.set('run', cleanRunId);
  }
  const qs = params.toString();
  return qs ? `/studio?${qs}` : '/studio';
}

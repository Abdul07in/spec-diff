import { DEFAULT_REM_BASE, formatCoords, formatPair, type LengthUnit } from './units';
import type { DiffRegion, IssueStatus, RegressionRun } from '../types/diff';

export function getIssueStatusLabel(status?: IssueStatus): string {
  if (status === 'accepted') return 'Accepted';
  if (status === 'fixed') return 'Fixed';
  return 'Open';
}

/**
 * Preserves saved annotations (note, expected, issueStatus, targetSelector)
 * across diff recomputations when region IDs match.
 */
export function mergeRegionAnnotations(
  prevRegions: DiffRegion[],
  nextRegions: DiffRegion[],
): DiffRegion[] {
  if (prevRegions.length === 0) return nextRegions;
  const byId = new Map(prevRegions.map((r) => [r.id, r]));
  return nextRegions.map((next) => {
    const prev = byId.get(next.id);
    if (!prev) return next;
    return {
      ...next,
      ...(prev.note !== undefined ? { note: prev.note } : {}),
      ...(prev.expected !== undefined ? { expected: prev.expected } : {}),
      ...(prev.issueStatus !== undefined ? { issueStatus: prev.issueStatus } : {}),
      ...(prev.targetSelector !== undefined ? { targetSelector: prev.targetSelector } : {}),
    };
  });
}

function sourceLine(label: string, meta: RegressionRun['baselineMeta']): string {
  return meta.url ? `${label}: ${meta.name} (${meta.url})` : `${label}: ${meta.name}`;
}

/**
 * Formats a single visual diff region as a concise Markdown issue ready to paste
 * into GitHub Issues, Linear, Jira, or Slack.
 */
export function formatRegionIssueMarkdown(
  run: RegressionRun,
  region: DiffRegion,
  options: { unit?: LengthUnit; remBase?: number } = {},
): string {
  const { unit = 'px', remBase = DEFAULT_REM_BASE } = options;
  const status = getIssueStatusLabel(region.issueStatus);
  const lines: string[] = [
    `### Visual Difference #${region.index}: ${region.category} — ${run.title}`,
    '',
    `- **Severity:** ${region.severity.toUpperCase()}`,
    `- **Status:** ${status}`,
    `- **Suite:** ${run.suite}`,
    `- **Viewport:** ${formatPair(run.width, run.height, unit, '×', remBase)}`,
  ];

  const selector = region.targetSelector || run.targetSelector;
  if (selector) {
    lines.push(`- **Target Element:** \`${selector}\``);
  }

  lines.push(
    `- **Bounds:** ${formatCoords(region.x, region.y, unit, remBase)} (${formatPair(region.width, region.height, unit, '×', remBase)} · ${region.areaPercent.toFixed(2)}% of frame)`,
    `- ${sourceLine('**Baseline**', run.baselineMeta)}`,
    `- ${sourceLine('**Actual**', run.actualMeta)}`,
    '',
    `**Observed:** ${region.description}`,
  );

  if (region.expected?.trim()) {
    lines.push(`**Expected:** ${region.expected.trim()}`);
  }
  if (region.note?.trim()) {
    lines.push(`**Notes:** ${region.note.trim()}`);
  }

  return lines.join('\n');
}

/**
 * Formats a concise shareable Markdown summary of all findings in a run.
 * When `onlyOpen` is true, excludes regions marked Accepted or Fixed.
 */
export function formatRunIssuesMarkdown(
  run: RegressionRun,
  options: { onlyOpen?: boolean; unit?: LengthUnit; remBase?: number } = {},
): string {
  const { onlyOpen = false, unit = 'px', remBase = DEFAULT_REM_BASE } = options;
  const regions = onlyOpen
    ? run.regions.filter((r) => (r.issueStatus ?? 'open') === 'open')
    : run.regions;

  const lines: string[] = [
    `## SpecDiff Visual Review — ${run.title}`,
    '',
    `- **Suite:** ${run.suite}`,
    `- **Result:** ${run.status.toUpperCase()} (${run.matchPercent.toFixed(2)}% match · ${run.mismatchPercent.toFixed(2)}% mismatch)`,
    `- **Viewport:** ${formatPair(run.width, run.height, unit, '×', remBase)}`,
  ];

  if (run.targetSelector) {
    lines.push(`- **Target Element:** \`${run.targetSelector}\``);
  }

  lines.push(
    `- ${sourceLine('**Baseline**', run.baselineMeta)}`,
    `- ${sourceLine('**Actual**', run.actualMeta)}`,
    `- **Findings Included:** ${regions.length} of ${run.regions.length}`,
    '',
  );

  if (regions.length === 0) {
    lines.push('No open visual issues to report.');
    return lines.join('\n');
  }

  for (const region of regions) {
    lines.push('---', '', formatRegionIssueMarkdown(run, region, { unit, remBase }), '');
  }

  return lines.join('\n').trim();
}

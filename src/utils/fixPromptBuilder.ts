import { getIssueStatusLabel } from './issueExport';
import {
  convertCssLengthValues,
  DEFAULT_REM_BASE,
  formatCoords,
  formatLength,
  formatPair,
  type LengthUnit,
} from './units';
import type { DiffRegion } from '../types/diff';

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
  imageWidth: number;
  imageHeight: number;
  padding: number;
}

export interface FixPromptDomChange {
  selector: string;
  property: string;
  baseline: string;
  target: string;
}

export interface FixPromptInput {
  title: string;
  suite?: string;
  baselineLabel: string;
  baselineUrl?: string;
  actualLabel: string;
  actualUrl?: string;
  imageWidth: number;
  imageHeight: number;
  region: DiffRegion;
  targetSelector?: string;
  cropRect?: CropRect;
  hasDiffPane?: boolean;
  domChanges?: FixPromptDomChange[];
  unit?: LengthUnit;
  remBase?: number;
}

/**
 * Computes a padded crop rectangle around a diff region, clamped safely inside
 * the source image dimensions.
 */
export function computeComponentCropRect(
  region: Pick<DiffRegion, 'x' | 'y' | 'width' | 'height'>,
  imageWidth: number,
  imageHeight: number,
  padding = 24,
): CropRect {
  const safeImgW = Math.max(1, Math.round(imageWidth));
  const safeImgH = Math.max(1, Math.round(imageHeight));
  const safePad = Math.max(0, Math.round(padding));

  const x1 = Math.max(0, Math.floor(region.x - safePad));
  const y1 = Math.max(0, Math.floor(region.y - safePad));
  const x2 = Math.min(safeImgW, Math.ceil(region.x + Math.max(1, region.width) + safePad));
  const y2 = Math.min(safeImgH, Math.ceil(region.y + Math.max(1, region.height) + safePad));

  return {
    x: x1,
    y: y1,
    width: Math.max(1, x2 - x1),
    height: Math.max(1, y2 - y1),
    imageWidth: safeImgW,
    imageHeight: safeImgH,
    padding: safePad,
  };
}

function formatSource(label: string, url?: string): string {
  const cleanLabel = label.trim() || 'Untitled';
  if (url && url.trim() && url.trim() !== cleanLabel) {
    return `${cleanLabel} (${url.trim()})`;
  }
  return cleanLabel;
}

/**
 * Builds a concise filename safe for downloading the component comparison PNG.
 */
export function buildCropFilename(title: string, regionIndex: number): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `specdiff-fix-${slug || 'component'}-r${Math.max(1, Math.round(regionIndex))}.png`;
}

/**
 * Generates an AI-ready Markdown prompt describing the exact visual difference
 * from A (Baseline) to B (Actual) and explicitly referencing the attached
 * component comparison screenshot.
 */
export function buildComponentFixPrompt(input: FixPromptInput): string {
  const {
    title,
    suite,
    baselineLabel,
    baselineUrl,
    actualLabel,
    actualUrl,
    imageWidth,
    imageHeight,
    region,
    targetSelector,
    cropRect,
    hasDiffPane = false,
    domChanges = [],
    unit = 'px',
    remBase = DEFAULT_REM_BASE,
  } = input;

  const selector = (region.targetSelector || targetSelector || '').trim();
  const deltaPercent = Math.round(region.avgDelta * 100);
  const status = getIssueStatusLabel(region.issueStatus);
  const panels = hasDiffPane
    ? '**A · Baseline** | **B · Actual** | **Diff Map**'
    : '**A · Baseline** | **B · Actual**';
  const unitNote = unit === 'rem' ? ` (1rem = ${remBase}px)` : '';

  const lines: string[] = [
    `# Fix Visual Difference (A → B): ${region.label}`,
    '',
    `You are fixing a visual regression in **${title}**${suite ? ` (${suite})` : ''}. Update the implementation so **B (Actual)** matches **A (Baseline)** for the highlighted component.`,
    '',
    `> **Attached screenshot:** Cropped side-by-side comparison (${panels}) focused on this component${
      cropRect
        ? ` at crop \`${formatCoords(cropRect.x, cropRect.y, unit, remBase)}, ${formatPair(cropRect.width, cropRect.height, unit, '×', remBase)}\`${
            cropRect.padding > 0
              ? ` (+${formatLength(cropRect.padding, unit, { remBase })} context)`
              : ' (tight crop)'
          }`
        : ''
    }. ${
      cropRect && cropRect.padding === 0
        ? 'The entire crop covers the exact changed region.'
        : 'The highlighted box marks the exact changed region.'
    }`,
    '',
    '## Change Details (A → B)',
    `- **Region:** #${region.index} — ${region.label}`,
    `- **Category:** ${region.category}`,
    `- **Severity:** ${region.severity.toUpperCase()} · **Status:** ${status}`,
    `- **Source A (Baseline / Expected):** ${formatSource(baselineLabel, baselineUrl)}`,
    `- **Source B (Actual / Current):** ${formatSource(actualLabel, actualUrl)}`,
  ];

  if (selector) {
    lines.push(`- **Target Selector:** \`${selector}\``);
  }

  lines.push(
    `- **Viewport:** ${formatPair(imageWidth, imageHeight, unit, '×', remBase)}${unitNote}`,
    `- **Component Bounds:** ${formatCoords(region.x, region.y, unit, remBase)} · ${formatPair(region.width, region.height, unit, '×', remBase)}`,
    `- **Changed Area:** ${region.areaPercent.toFixed(2)}% (${region.pixelCount.toLocaleString()} px) · **Avg Delta:** ${deltaPercent}%`,
    '',
    '## What Changed',
    region.description.trim() || `Visual mismatch detected inside region #${region.index}.`,
  );

  if (region.expected?.trim()) {
    lines.push('', `**Expected result:** ${region.expected.trim()}`);
  }
  if (region.note?.trim()) {
    lines.push('', `**QA notes:** ${region.note.trim()}`);
  }

  if (domChanges.length > 0) {
    lines.push(
      '',
      '## Detected DOM / CSS Differences (A → B)',
      '| Selector | Property | A (Baseline) | B (Actual) |',
      '| :--- | :--- | :--- | :--- |',
    );
    for (const change of domChanges.slice(0, 15)) {
      const sel = change.selector.replace(/\|/g, '\\|');
      const prop = change.property.replace(/\|/g, '\\|');
      const base = convertCssLengthValues(change.baseline, unit, remBase).replace(/\|/g, '\\|');
      const tgt = convertCssLengthValues(change.target, unit, remBase).replace(/\|/g, '\\|');
      lines.push(`| \`${sel}\` | \`${prop}\` | \`${base}\` | \`${tgt}\` |`);
    }
    if (domChanges.length > 15) {
      lines.push(`| … | _+${domChanges.length - 15} more property differences_ | | |`);
    }
  }

  lines.push(
    '',
    '## Instructions',
    '1. Inspect the attached **A · Baseline** vs **B · Actual** component screenshot to confirm the exact visual difference inside the highlighted box.',
    selector
      ? `2. Locate \`${selector}\` in the codebase and compare its layout, spacing, typography, color, and dimensions against A.`
      : '2. Locate the component at the coordinates above and compare its layout, spacing, typography, color, and dimensions against A.',
    '3. Make the minimal, targeted code change needed so **B** matches **A** (respecting any expected result or QA notes above) without altering unrelated elements.',
    '4. Verify responsive behavior and dark/light theme tokens if applicable.',
  );

  return lines.join('\n');
}

import type { RegressionRun } from '../types/diff';

/** Escape untrusted text strictly before inserting into generated HTML report strings. */
export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildJsonReport(run: RegressionRun, generatedScript?: string): string {
  const report = {
    schemaVersion: '1.0',
    tool: 'SpecDiff',
    generatedAt: new Date().toISOString(),
    run: {
      id: run.id,
      suite: run.suite,
      title: run.title,
      sourceKind: run.sourceKind,
      status: run.status,
      viewport: `${run.width}x${run.height}`,
      createdAt: run.createdAt,
      baseline: run.baselineMeta,
      actual: run.actualMeta,
    },
    metrics: {
      matchPercent: run.matchPercent,
      mismatchPercent: run.mismatchPercent,
      mismatchedPixels: run.mismatchedPixels,
      totalPixels: run.width * run.height,
      regionCount: run.regions.length,
      criticalCount: run.regions.filter((r) => r.severity === 'critical' && !r.ignored).length,
      threshold: run.threshold,
      failThresholdPercent: run.failThresholdPercent,
    },
    masks: run.masks,
    regions: run.regions,
    automatedScript: generatedScript ?? null,
  };
  return JSON.stringify(report, null, 2);
}

function safeDataImageUrl(src: string): string {
  if (/^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,/i.test(src)) {
    return src;
  }
  return '';
}

export function buildHtmlReport(
  run: RegressionRun,
  diffDataUrl: string,
  generatedScript?: string,
): string {
  const safeBaseline = safeDataImageUrl(run.baselineSrc);
  const safeActual = safeDataImageUrl(run.actualSrc);
  const safeDiff = safeDataImageUrl(diffDataUrl);

  const statusColor =
    run.status === 'passed' ? '#15803D' : run.status === 'warning' ? '#B45309' : '#B91C1C';
  const statusLabel =
    run.status === 'passed' ? 'Passed' : run.status === 'warning' ? 'Needs Review' : 'Failed';

  const rows = run.regions
    .map(
      (r) => `
      <tr>
        <td class="mono">#${r.index}</td>
        <td><strong>${escapeHtml(r.label)}</strong><div class="muted">${escapeHtml(r.description)}</div></td>
        <td>${escapeHtml(r.severity.charAt(0).toUpperCase() + r.severity.slice(1))}${r.ignored ? ' (Masked)' : ''}</td>
        <td class="mono">${r.x}, ${r.y}</td>
        <td class="mono">${r.width} × ${r.height}</td>
        <td class="mono right">${r.pixelCount.toLocaleString()}</td>
        <td class="mono right">${r.areaPercent.toFixed(3)}%</td>
      </tr>`,
    )
    .join('\n');

  const scriptSection = generatedScript
    ? `
    <section>
      <h2>Automated Regression Script</h2>
      <pre><code>${escapeHtml(generatedScript)}</code></pre>
    </section>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>SpecDiff Report — ${escapeHtml(run.title)}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0F172A; background: #F8F9FB; line-height: 1.5; }
    .container { max-width: 1120px; margin: 0 auto; padding: 36px 24px 64px; }
    header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1px solid #E2E6EE; padding-bottom: 20px; margin-bottom: 28px; }
    h1 { margin: 4px 0 6px; font-size: 26px; letter-spacing: -0.02em; }
    h2 { margin: 32px 0 14px; font-size: 17px; letter-spacing: -0.01em; }
    .eyebrow { font-size: 12px; color: #64748B; }
    .status { font-size: 14px; font-weight: 600; color: ${statusColor}; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 28px; }
    .kpi { background: #FFFFFF; border: 1px solid #E2E6EE; border-radius: 8px; padding: 16px; }
    .kpi-label { font-size: 12px; color: #64748B; }
    .kpi-value { font-size: 22px; font-weight: 600; margin-top: 4px; font-variant-numeric: tabular-nums; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }
    .frame { background: #FFFFFF; border: 1px solid #E2E6EE; border-radius: 8px; overflow: hidden; }
    .frame-cap { padding: 10px 12px; border-bottom: 1px solid #E2E6EE; font-size: 12px; font-weight: 600; color: #334155; }
    .frame img { width: 100%; height: auto; display: block; }
    table { width: 100%; border-collapse: collapse; background: #FFFFFF; border: 1px solid #E2E6EE; border-radius: 8px; overflow: hidden; font-size: 13px; }
    th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #E2E6EE; vertical-align: top; }
    th { font-size: 12px; color: #64748B; background: #F1F3F7; font-weight: 600; }
    tr:last-child td { border-bottom: none; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; font-variant-numeric: tabular-nums; }
    .right { text-align: right; }
    .muted { font-size: 12px; color: #64748B; margin-top: 2px; }
    pre { background: #0F172A; color: #E2E8F0; padding: 18px; border-radius: 8px; overflow-x: auto; font-size: 12px; line-height: 1.6; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div>
        <div class="eyebrow">${escapeHtml(run.suite)} · ${run.width}×${run.height}px · ${escapeHtml(new Date(run.createdAt).toLocaleString())}</div>
        <h1>${escapeHtml(run.title)}</h1>
        <div class="muted">${escapeHtml(run.baselineMeta.name)} vs. ${escapeHtml(run.actualMeta.name)}</div>
      </div>
      <div class="status">${statusLabel}</div>
    </header>

    <div class="kpis">
      <div class="kpi"><div class="kpi-label">Visual Match</div><div class="kpi-value">${run.matchPercent.toFixed(2)}%</div></div>
      <div class="kpi"><div class="kpi-label">Pixel Mismatch</div><div class="kpi-value">${run.mismatchPercent.toFixed(3)}%</div></div>
      <div class="kpi"><div class="kpi-label">Changed Pixels</div><div class="kpi-value">${run.mismatchedPixels.toLocaleString()}</div></div>
      <div class="kpi"><div class="kpi-label">Defect Regions</div><div class="kpi-value">${run.regions.length}</div></div>
    </div>

    <h2>Visual Comparison Snapshots</h2>
    <div class="grid">
      <div class="frame"><div class="frame-cap">Baseline (${escapeHtml(run.baselineMeta.name)})</div>${safeBaseline ? `<img src="${safeBaseline}" alt="Baseline snapshot" />` : '<div class="muted" style="padding:20px">No embedded baseline image.</div>'}</div>
      <div class="frame"><div class="frame-cap">Actual (${escapeHtml(run.actualMeta.name)})</div>${safeActual ? `<img src="${safeActual}" alt="Actual snapshot" />` : '<div class="muted" style="padding:20px">No embedded actual image.</div>'}</div>
      <div class="frame"><div class="frame-cap">Pixel Diff Heatmap</div>${safeDiff ? `<img src="${safeDiff}" alt="Diff heatmap" />` : '<div class="muted" style="padding:20px">No diff heatmap attached.</div>'}</div>
    </div>

    <h2>Detected Defect Regions</h2>
    ${
      run.regions.length > 0
        ? `<table>
      <thead>
        <tr><th>ID</th><th>Region &amp; Summary</th><th>Severity</th><th>Origin (x, y)</th><th>Size</th><th class="right">Pixels</th><th class="right">Area</th></tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`
        : '<div class="kpi"><div class="muted">No pixel differences exceeded the configured threshold.</div></div>'
    }
    ${scriptSection}
  </div>
</body>
</html>`;
}

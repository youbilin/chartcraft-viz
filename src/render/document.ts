/**
 * Document assembler: scene → self-contained single-file HTML.
 *
 * Zero external requests: inlined CSS tokens, inline SVG, inlined runtime,
 * embedded `#chart-data`, and a `#chart-layout` manifest that Gate 3 reads.
 * The headline/subtitle/provenance sit in semantic HTML around the SVG (not
 * baked into it), so screen readers and search engines see real text.
 */

import type { Theme } from '../core/themes.ts';
import { renderTokenCss } from '../core/themes.ts';
import { escapeXml } from '../core/html.ts';
import { RUNTIME_JS } from './runtime.ts';
import type { Scene } from './scene.ts';
import type { LayoutManifest, VerificationReport } from '../types.ts';
import type { Annotation } from './types.ts';
import type { DataTransform } from '../core/transforms.ts';

export interface ChartSpec {
  schema: 1 | 2;
  chart: string;
  theme: string;
  title: string;
  subtitle: string;
  source: string;
  category: string;
  series: string[];
  annotations: Annotation[];
  width: number;
  height: number;
  transforms?: DataTransform[];
}

export interface DocumentInput {
  scene: Scene;
  manifest: LayoutManifest;
  theme: Theme;
  title: string;
  subtitle: string;
  source: string;
  /** Data rows exactly as provided; serialized verbatim into #chart-data. */
  rows: Record<string, unknown>[];
  /** Original rows when the chart was rendered from a transformed table. */
  sourceRows?: Record<string, unknown>[];
  columns: string[];
  spec: ChartSpec;
  /** Optional editorial note shown under the chart. */
  note?: string;
  /** Download filename stem; defaults to the slugified title. */
  slug?: string;
  /** Kicker line above the headline (defaults to the theme name). */
  kicker?: string;
}

export function slugify(input: string): string {
  const slug = input
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return slug || 'chartcraft-chart';
}

const VERIFICATION_LABEL = '<span class="cc-verified">Pending verification</span>';

export function stampVerification(html: string, report: VerificationReport): string {
  if (!report.passed) {
    return html.replace(VERIFICATION_LABEL, `<span class="cc-verified" data-status="failed">Verification failed (${report.passedCount}/${report.totalGates})</span>`);
  }
  const compared = report.sourceComparison === 'matched';
  const label = compared ? `${report.passedCount}/${report.totalGates} checks · source compared` : 'Source not provided';
  return html.replace(VERIFICATION_LABEL, `<span class="cc-verified" data-status="${compared ? 'passed' : 'unchecked'}">${label}</span>`);
}

/** Escape JSON for safe embedding inside <script type="application/json">. */
function safeJson(value: unknown): string {
  return JSON.stringify(value, null, 2)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

const BASE_CSS = `
  *,
  *::before,
  *::after { box-sizing: border-box; }

  html { -webkit-text-size-adjust: 100%; }

  body {
    margin: 0;
    padding: clamp(32px, 6vw, 72px) clamp(20px, 5vw, 52px);
    background: var(--cc-paper);
    color: var(--cc-ink);
    font-family: var(--cc-body-font);
    font-size: 16px;
    line-height: 1.5;
    -webkit-font-smoothing: antialiased;
    text-rendering: optimizeLegibility;
  }

  .cc-shell {
    max-width: 960px;
    margin: 0 auto;
  }

  .cc-sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .chart-kicker {
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--cc-muted);
    margin: 0 0 14px;
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .chart-kicker::before {
    content: '';
    background: var(--cc-accent);
    width: 1.5rem;
    height: 2px;
  }

  .chart-title {
    font-family: var(--cc-display-font);
    font-size: clamp(1.875rem, 4.2vw, 3rem);
    line-height: 1.1;
    font-weight: 600;
    letter-spacing: -0.014em;
    margin: 0 0 10px;
    max-width: 34ch;
    overflow-wrap: anywhere;
  }

  .chart-subtitle {
    font-size: 0.94rem;
    color: var(--cc-muted);
    margin: 0 0 24px;
    max-width: 62ch;
  }

  .cc-stage {
    position: relative;
    margin: 0;
    border-block: 1px solid var(--cc-grid);
    padding-block: 18px;
  }

  .cc-plot { overflow-x: auto; }
  .cc-scroll-hint { display: none; }

  :where(button, summary, .cc-plot, .cc-table-scroll):focus-visible {
    outline: 2px solid var(--cc-ink);
    outline-offset: 3px;
  }

  .cc-chart {
    display: block;
    width: 100%;
    height: auto;
  }

  .cc-chart text {
    font-variant-numeric: tabular-nums;
  }

  .cc-chart [data-tip] {
    cursor: crosshair;
    outline: none;
  }

  .cc-chart [data-tip]:hover,
  .cc-chart [data-tip]:focus-visible {
    opacity: 0.78;
  }

  .cc-chart [data-tip]:focus-visible {
    stroke: var(--cc-ink);
    stroke-width: 1.5;
  }

  .cc-tooltip {
    position: absolute;
    top: 0;
    left: 0;
    pointer-events: none;
    opacity: 0;
    transition: opacity 0.12s ease;
    background: var(--cc-ink);
    color: var(--cc-paper);
    font-family: var(--cc-body-font);
    font-size: 0.8125rem;
    line-height: 1.5;
    padding: 7px 10px;
    border-radius: 3px;
    white-space: pre-line;
    max-width: 280px;
    z-index: 20;
  }

  .cc-actions {
    display: flex;
    gap: 8px;
    margin: 14px 0 0;
    justify-content: flex-end;
  }

  .cc-actions button {
    font: 600 0.8125rem var(--cc-body-font);
    color: var(--cc-ink);
    background: transparent;
    border: 1px solid var(--cc-grid);
    border-radius: 4px;
    min-height: 44px;
    padding: 7px 13px;
    cursor: pointer;
    transition: border-color 0.15s ease, background 0.15s ease;
  }

  .cc-actions button:hover,
  .cc-actions button:focus-visible {
    border-color: var(--cc-ink);
    background: var(--cc-surface);
  }

  .cc-note {
    font-size: 0.84rem;
    color: var(--cc-muted);
    margin: 18px 0 0;
    max-width: 66ch;
  }

  .chart-source {
    font-size: 0.76rem;
    color: var(--cc-muted);
    margin: 0;
    overflow-wrap: anywhere;
  }

  .cc-footer {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    align-items: baseline;
    flex-wrap: wrap;
    margin-top: 18px;
  }

  .cc-verified {
    font-size: 0.75rem;
    color: var(--cc-muted);
  }

  .cc-verified[data-status="failed"] { color: var(--cc-accent); }

  .cc-data {
    margin-top: 20px;
    border-top: 1px solid var(--cc-grid);
    font-size: 0.875rem;
  }
  .cc-data summary { cursor: pointer; padding: 12px 0; width: fit-content; }
  .cc-table-scroll { overflow-x: auto; }
  .cc-data table {
    border-collapse: collapse;
    width: 100%;
    font-variant-numeric: tabular-nums;
    text-align: start;
  }
  .cc-data caption { padding: 0 0 8px; color: var(--cc-muted); text-align: start; }
  .cc-data :is(th, td) { padding: 8px 14px; border-bottom: 1px solid var(--cc-grid); }
  .cc-data th { background: var(--cc-surface); }

  body[data-cc-preview] { padding: 24px clamp(16px, 4vw, 32px); }
  body[data-cc-preview] .chart-title { font-size: clamp(1.5rem, 4vw, 2.1rem); }

  @media screen and (max-width: 700px) {
    .cc-chart { min-width: min(var(--cc-chart-width), 760px); }
    .cc-scroll-hint { display: block; color: var(--cc-muted); font-size: 0.75rem; margin: 0 0 8px; }
    .cc-footer { gap: 6px 16px; }
  }

  @media screen and (min-width: 540px) {
    body[data-cc-preview] .cc-chart { min-width: 0; }
    body[data-cc-preview] .cc-scroll-hint { display: none; }
  }

  @media print {
    body { padding: 0; }
    .cc-actions, .cc-data { display: none; }
    .cc-stage { break-inside: avoid; }
  }

  @media (prefers-reduced-motion: reduce) {
    * { transition: none !important; animation: none !important; }
  }
`;

export function renderDocument(input: DocumentInput): string {
  const { theme, manifest, scene } = input;
  const [vx, vy, vw, vh] = manifest.viewBox;
  const slug = input.slug ?? slugify(input.title);
  const ariaLabel = [input.title, input.subtitle].filter(Boolean).join('. ');
  const dataDescription = `${input.title}. ${input.subtitle}. This ${input.spec.chart} chart contains ${input.rows.length} data rows across ${input.columns.length} columns: ${input.columns.join(', ')}. Open the View chart data table for the complete values.`;
  const tableHeaders = input.columns.map((column) => `<th scope="col">${escapeXml(column)}</th>`).join('');
  const tableRows = input.rows.map((row) => `<tr>${input.columns.map((column) =>
    `<td>${row[column] === null || row[column] === undefined ? '—' : escapeXml(String(row[column]))}</td>`,
  ).join('')}</tr>`).join('\n');

  const fontVars = `  :root {
    --cc-display-font: ${theme.typography.display};
    --cc-body-font: ${theme.typography.body};
    --cc-mono-font: ${theme.typography.mono};
    --cc-chart-width: ${vw}px;
  }`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeXml(input.title)}</title>
<meta name="description" content="${escapeXml(input.subtitle || input.title)}" />
<meta name="generator" content="chartcraft-viz" />
<meta name="chartcraft-spec" content="${input.spec.schema}" />
<meta name="color-scheme" content="${theme.mode}" />
<meta name="chartcraft-slug" content="${escapeXml(slug)}" />
<style>
${renderTokenCss(theme)}
${fontVars}
${BASE_CSS}
</style>
</head>
<body>
<main class="cc-shell">
  <p class="chart-kicker">${escapeXml(input.kicker ?? theme.name)}</p>
  <h1 class="chart-title">${escapeXml(input.title)}</h1>
  <p class="chart-subtitle">${escapeXml(input.subtitle)}</p>

  <figure class="cc-stage">
    <p class="cc-scroll-hint" aria-hidden="true">Scroll to see the full chart</p>
    <div class="cc-plot" role="region" aria-label="Chart plot" tabindex="0">
      <svg class="cc-chart" viewBox="${vx} ${vy} ${vw} ${vh}" role="img" aria-label="${escapeXml(ariaLabel)}" aria-describedby="chart-description" xmlns="http://www.w3.org/2000/svg">
${scene.toString()}
      </svg>
    </div>
    <p id="chart-description" class="cc-sr-only">${escapeXml(dataDescription)}</p>
    <div class="cc-tooltip" aria-hidden="true"></div>
  </figure>

  <div class="cc-actions">
    <button type="button" data-cc-action="svg" aria-label="Download chart as SVG">SVG</button>
    <button type="button" data-cc-action="png" aria-label="Download chart as PNG">PNG</button>
    <button type="button" data-cc-action="csv" aria-label="Download the embedded dataset as CSV">CSV</button>
  </div>

${input.note ? `  <p class="cc-note">${escapeXml(input.note)}</p>\n` : ''}  <div class="cc-footer">
    <p class="chart-source">${escapeXml(input.source)}</p>
    ${VERIFICATION_LABEL}
  </div>
  <details class="cc-data">
    <summary>View chart data</summary>
    <div class="cc-table-scroll" role="region" aria-label="Scrollable data table" tabindex="0">
      <table>
        <caption>${escapeXml(input.title)}</caption>
        <thead><tr>${tableHeaders}</tr></thead>
        <tbody>
${tableRows}
        </tbody>
      </table>
    </div>
  </details>
</main>

<script type="application/json" id="chart-data">
${safeJson(input.rows)}
</script>

${input.sourceRows ? `<script type="application/json" id="chart-source-data">
${safeJson(input.sourceRows)}
</script>
` : ''}

<script type="application/json" id="chart-layout">
${safeJson(manifest)}
</script>

<script type="application/json" id="chart-spec">
${safeJson(input.spec)}
</script>

<script>
${RUNTIME_JS}
</script>
</body>
</html>
`;
}

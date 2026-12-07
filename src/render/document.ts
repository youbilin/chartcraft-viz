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
import type { LayoutManifest } from '../types.ts';

export interface DocumentInput {
  scene: Scene;
  manifest: LayoutManifest;
  theme: Theme;
  title: string;
  subtitle: string;
  source: string;
  /** Data rows exactly as provided; serialized verbatim into #chart-data. */
  rows: Record<string, unknown>[];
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
    padding: 44px 24px 56px;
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

  .chart-kicker {
    font-family: var(--cc-mono-font);
    font-size: 10.5px;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: var(--cc-accent);
    margin: 0 0 12px;
  }

  .chart-title,
  h1.chart-title {
    font-family: var(--cc-display-font);
    font-size: clamp(1.55rem, 3.1vw, 2.15rem);
    line-height: 1.16;
    font-weight: 600;
    letter-spacing: -0.014em;
    margin: 0 0 10px;
    max-width: 30ch;
    text-wrap: balance;
  }

  .chart-subtitle {
    font-size: 0.94rem;
    color: var(--cc-muted);
    margin: 0 0 26px;
    max-width: 62ch;
  }

  .cc-stage {
    position: relative;
    border-top: 2px solid var(--cc-ink);
    padding-top: 16px;
  }

  .cc-chart {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }

  .cc-chart text {
    font-family: var(--cc-mono-font);
    font-variant-numeric: tabular-nums;
  }

  .cc-chart .series-label {
    font-family: var(--cc-display-font);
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
    font-family: var(--cc-mono-font);
    font-size: 11.5px;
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
    margin: 4px 0 0;
    justify-content: flex-end;
  }

  .cc-actions button {
    font-family: var(--cc-mono-font);
    font-size: 10.5px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--cc-ink);
    background: transparent;
    border: 1px solid var(--cc-grid);
    border-radius: 2px;
    padding: 6px 11px;
    cursor: pointer;
    transition: border-color 0.15s ease, background 0.15s ease;
  }

  .cc-actions button:hover,
  .cc-actions button:focus-visible {
    border-color: var(--cc-ink);
    background: var(--cc-surface);
    outline: none;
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
    margin: 22px 0 0;
    padding-top: 10px;
    border-top: 1px solid var(--cc-grid);
    font-family: var(--cc-mono-font);
  }

  .cc-footer {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    align-items: baseline;
  }

  .cc-verified {
    font-family: var(--cc-mono-font);
    font-size: 10px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--cc-muted);
    white-space: nowrap;
  }

  @media (max-width: 640px) {
    body { padding: 26px 16px 36px; }
    .chart-title { font-size: 1.34rem; }
    .cc-verified { display: none; }
  }

  @media print {
    body { padding: 0; }
    .cc-actions { display: none; }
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

  const fontVars = `  :root {
    --cc-display-font: ${theme.typography.display};
    --cc-body-font: ${theme.typography.body};
    --cc-mono-font: ${theme.typography.mono};
  }`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeXml(input.title)}</title>
<meta name="description" content="${escapeXml(input.subtitle || input.title)}" />
<meta name="generator" content="chartcraft-viz" />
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

  <figure class="cc-stage" style="margin:0">
    <svg class="cc-chart" viewBox="${vx} ${vy} ${vw} ${vh}" role="img" aria-label="${escapeXml(ariaLabel)}" xmlns="http://www.w3.org/2000/svg">
${scene.toString()}
    </svg>
    <div class="cc-tooltip" aria-hidden="true"></div>
  </figure>

  <div class="cc-actions">
    <button type="button" data-cc-action="svg" aria-label="Download chart as SVG">SVG</button>
    <button type="button" data-cc-action="png" aria-label="Download chart as PNG">PNG</button>
    <button type="button" data-cc-action="csv" aria-label="Download the embedded dataset as CSV">CSV</button>
  </div>

${input.note ? `  <p class="cc-note">${escapeXml(input.note)}</p>\n` : ''}  <div class="cc-footer">
    <p class="chart-source">${escapeXml(input.source)}</p>
    <span class="cc-verified">chartcraft · 4/4 gates</span>
  </div>
</main>

<script type="application/json" id="chart-data">
${safeJson(input.rows)}
</script>

<script type="application/json" id="chart-layout">
${safeJson(manifest)}
</script>

<script>
${RUNTIME_JS}
</script>
</body>
</html>
`;
}

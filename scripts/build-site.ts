/**
 * Gallery page generator.
 *
 * Reads gallery/manifest.json (written by build-gallery.ts) and emits a static
 * index.html: each case renders live in an iframe, so the visitor sees the real
 * artifact — interactive tooltips and all — not a screenshot.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

interface Gate {
  gate: string;
  status: string;
  summary: string;
}

interface Entry {
  id: string;
  variant: string;
  chart: string;
  chartName: string;
  family: string;
  intent: string;
  theme: string;
  themeName: string;
  title: string;
  subtitle: string;
  file: string;
  dataFile: string;
  passed: boolean;
  passedCount: number;
  totalGates: number;
  durationMs: number;
  gates: Gate[];
}

interface Manifest {
  generatedAt: string;
  total: number;
  passed: number;
  themes: { id: string; name: string; mode: string }[];
  charts: Entry[];
}

const manifest = JSON.parse(readFileSync(resolve('gallery/manifest.json'), 'utf8')) as Manifest;

interface CompareSummary {
  dataset: string;
  before: { passed: boolean; passedCount: number; totalGates: number; codes: string[] };
  after: { passed: boolean; passedCount: number; totalGates: number };
}

let compare: CompareSummary | null = null;
try {
  compare = JSON.parse(readFileSync(resolve('gallery/compare/summary.json'), 'utf8')) as CompareSummary;
} catch {
  compare = null;
}

const THEME_SWATCHES: Record<string, string[]> = {
  economist: ['#F6F3EC', '#1A1917', '#C41E22', '#1C4E80', '#2E7D6B'],
  'financial-times': ['#FFF1E5', '#0F2A38', '#0D7680', '#990F3D', '#B06A10'],
  nyt: ['#FFFFFF', '#121212', '#326891', '#A8181F', '#6E8798'],
  noir: ['#111315', '#F2EFE9', '#F0A72B', '#58A6D6', '#E9DCC4'],
};

const FAMILY_LABEL: Record<string, string> = {
  trend: 'Trend',
  comparison: 'Comparison',
  composition: 'Composition',
  deviation: 'Deviation',
  distribution: 'Distribution',
};

const escape = (input: string): string =>
  input.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const families = [...new Set(manifest.charts.map((entry) => entry.family))];
const modes = [...new Set(manifest.themes.map((theme) => theme.mode))];

const filterButtons = [
  `<button type="button" class="filter" data-filter="all" data-axis="family" aria-pressed="true">All ${manifest.total}</button>`,
  ...families.map(
    (family) =>
      `<button type="button" class="filter" data-filter="${family}" data-axis="family" aria-pressed="false">${FAMILY_LABEL[family] ?? family} ${manifest.charts.filter((entry) => entry.family === family).length}</button>`,
  ),
  `<span class="filter-sep" aria-hidden="true"></span>`,
  ...modes.map(
    (mode) =>
      `<button type="button" class="filter" data-filter="${mode}" data-axis="mode" aria-pressed="false">${mode === 'dark' ? 'Dark' : 'Light'} ${manifest.charts.filter((entry) => entry.mode === mode).length}</button>`,
  ),
].join('\n        ');

const cards = manifest.charts
  .map(
    (entry) => `      <article class="card" data-family="${entry.family}" data-mode="${entry.mode}" id="case-${entry.id}">
        <div class="card__frame">
          <iframe src="${escape(entry.file)}" title="${escape(entry.chartName)} — ${escape(entry.title)}" loading="lazy" scrolling="no"></iframe>
        </div>
        <div class="card__body">
          <div class="card__meta">
            <span class="card__family">${FAMILY_LABEL[entry.family] ?? entry.family}</span>
            <span aria-hidden="true">·</span>
            <span>${escape(entry.chartName)}</span>
            <span aria-hidden="true">·</span>
            <span>${escape(entry.themeName)}</span>${entry.variant ? `<span aria-hidden="true">·</span><span>${escape(entry.variant)} pass</span>` : ''}
          </div>
          <h3>${escape(entry.title)}</h3>
          <p class="card__intent">${escape(entry.intent)}</p>
          <div class="card__foot">
            <span class="pass">${entry.passedCount}/${entry.totalGates} gates · ${entry.durationMs.toFixed(1)}ms</span>
            <span class="card__links">
              <a href="${escape(entry.file)}" target="_blank" rel="noopener">Open chart ↗</a>
              <a href="${escape(entry.dataFile)}" target="_blank" rel="noopener">Data</a>
            </span>
          </div>
        </div>
      </article>`,
  )
  .join('\n');

const themeCards = manifest.themes
  .map((theme) => {
    const swatches = THEME_SWATCHES[theme.id] ?? ['#FFFFFF', '#111111', '#C41E22'];
    return `        <div class="theme">
          <div class="theme__swatches" aria-hidden="true">${swatches.map((hex) => `<span style="background:${hex}"></span>`).join('')}</div>
          <h3>${escape(theme.name)}</h3>
          <p><code>${escape(theme.id)}</code> · ${theme.mode} · CVD-audited</p>
        </div>`;
  })
  .join('\n');

const html = `<!DOCTYPE html>
<html lang="en" data-type="software">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>ChartCraft — editorial charts your agent can prove</title>
<meta name="description" content="ChartCraft turns a CSV into a publication-grade single-file HTML chart, then proves it with four deterministic gates: data fidelity, WCAG AA plus colour-blind separation, geometry, and anti-slop." />
<meta name="page-type" content="software" />
<meta name="site-kind" content="software" />
<meta name="generator" content="chartcraft-viz" />
<meta name="color-scheme" content="light" />
<meta property="og:title" content="ChartCraft — the 4/4 gate receipt for AI-made charts" />
<meta property="og:description" content="12 publication chart types, 4 themes, zero build step, zero fabricated numbers." />
<meta property="og:type" content="website" />
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' fill='%23F6F3EC'/%3E%3Crect x='6' y='7' width='20' height='3' fill='%23C41E22'/%3E%3Crect x='6' y='14' width='14' height='3' fill='%231A1917'/%3E%3Crect x='6' y='21' width='8' height='3' fill='%231A1917'/%3E%3C/svg%3E" />
<link rel="stylesheet" href="gallery.css" />
</head>
<body>
<header class="masthead">
  <div class="wrap masthead__inner">
    <a class="brand" href="#top">
      <span class="brand__mark" aria-hidden="true"></span>
      ChartCraft
      <span class="brand__tag">4 gates</span>
    </a>
    <nav aria-label="Sections">
      <a href="#gates">Gates</a>
      <a href="#compare">Before / After</a>
      <a href="#gallery">Gallery</a>
      <a href="#themes">Themes</a>
      <a href="#run">Run it</a>
    </nav>
  </div>
</header>

<main id="top">
  <section class="hero">
    <div class="wrap">
      <p class="hero__kicker">Editorial data-viz · deterministic verification</p>
      <h1>Stop shipping charts with numbers nobody checked.</h1>
      <p class="hero__lede">
        ChartCraft converts a CSV into a <strong>single-file, offline, interactive HTML chart</strong> drawn to
        Economist-grade typography — then runs <strong>four deterministic gates</strong> that prove the numbers are
        untouched, the text is legible, the labels do not collide, and the design is not AI slop.
      </p>
      <div class="hero__actions">
        <a class="btn" href="#gallery">See the 24 live charts</a>
        <a class="btn btn--ghost" href="https://github.com/youbilin/chartcraft-viz" target="_blank" rel="noopener">Source on GitHub ↗</a>
      </div>
      <div class="hero__stats">
        <div class="stat"><span class="stat__value">12</span><span class="stat__label">Chart types</span></div>
        <div class="stat"><span class="stat__value">${manifest.themes.length}</span><span class="stat__label">Audited themes</span></div>
        <div class="stat"><span class="stat__value">4</span><span class="stat__label">Deterministic gates</span></div>
        <div class="stat"><span class="stat__value">&lt;200<span style="font-size:0.7em">ms</span></span><span class="stat__label">Verify budget</span></div>
      </div>
    </div>
  </section>

  <section class="section" id="receipt">
    <div class="wrap">
      <div class="section__head">
        <div>
          <span class="section__eyebrow">The receipt</span>
          <h2>A green receipt instead of a prompt that hopes.</h2>
        </div>
        <p class="section__note">
          Every chart this project produces ends with the same line. It is printed by code, not by the model —
          which is exactly why it can be trusted in a research note or a fundraising deck.
        </p>
      </div>
      <pre class="receipt"><span class="dim">$</span> chartcraft verify out/adoption.html --source data/agent-adoption.csv

<span class="ok">[PASS]</span> data-fidelity    <span class="dim">1.4ms</span>
       Verified 6 embedded record(s) against 12 source cell(s) and 14 rendered number(s).
<span class="ok">[PASS]</span> color-contrast   <span class="dim">1.0ms</span>
       WCAG AA contrast passed (ink 15.85:1) and 6 series stay ≥ ΔE 12 under CVD.
<span class="ok">[PASS]</span> layout-overflow  <span class="dim">0.5ms</span>
       Geometry verified: 15 label box(es), 0 collision(s), nothing outside the 860×430 canvas.
<span class="ok">[PASS]</span> editorial-lint   <span class="dim">2.8ms</span>
       All 23 editorial rules passed (title, provenance, palette discipline, zero slop).

<span class="ok">4/4 editorial checks passed</span> <span class="dim">(6.5ms, chartcraft v0.2.0)</span></pre>
    </div>
  </section>

${compare ? `  <section class="section" id="compare">
    <div class="wrap">
      <div class="section__head">
        <div>
          <span class="section__eyebrow">Before / after</span>
          <h2>The same rows. Both charts are honestly drawn from them.</h2>
        </div>
        <p class="section__note">
          The left chart is what a bare prompt produces: a placeholder headline, a rainbow ramp on
          bars, a truncated axis, hand-rounded percentages and no source. The right one is the same
          dataset through ChartCraft. Run both through the verifier and only one survives.
        </p>
      </div>
      <div class="compare">
        <figure class="compare__panel">
          <div class="compare__frame compare__frame--bad">
            <iframe src="compare/before.html" title="Default AI chart, failing verification" loading="lazy" scrolling="no"></iframe>
          </div>
          <figcaption class="compare__cap">
            <span class="compare__verdict compare__verdict--bad">${compare.before.passedCount}/${compare.before.totalGates} gates</span>
            <span class="compare__codes">${escape(compare.before.codes.slice(0, 5).join(' · '))}${compare.before.codes.length > 5 ? ' · …' : ''}</span>
          </figcaption>
        </figure>
        <figure class="compare__panel">
          <div class="compare__frame compare__frame--good">
            <iframe src="compare/after.html" title="ChartCraft chart, passing all four gates" loading="lazy" scrolling="no"></iframe>
          </div>
          <figcaption class="compare__cap">
            <span class="compare__verdict compare__verdict--good">${compare.after.passedCount}/${compare.after.totalGates} gates</span>
            <span class="compare__codes">every number traceable to the source</span>
          </figcaption>
        </figure>
      </div>
    </div>
  </section>

` : ''}  <section class="section" id="gates">
    <div class="wrap">
      <div class="section__head">
        <div>
          <span class="section__eyebrow">Why it holds</span>
          <h2>Four gates, each killing a specific failure.</h2>
        </div>
        <p class="section__note">
          The model is allowed to make editorial judgements. It is not allowed to silently round a number, pick a
          red-green pair, or let two labels sit on top of each other. Each gate is a pure function with no browser,
          no network, and no randomness.
        </p>
      </div>
      <div class="gates">
        <div class="gate-card">
          <span class="gate-card__n">Gate 01</span>
          <h3>Data fidelity</h3>
          <p>Compares <code>#chart-data</code> cell by cell against the source file, then audits every number printed inside the SVG against the values, aggregates, shares and deltas the data can actually produce.</p>
          <span class="gate-card__code">VALUE_MISMATCH · UNVERIFIED_RENDERED_NUMBER</span>
        </div>
        <div class="gate-card">
          <span class="gate-card__n">Gate 02</span>
          <h3>Colour &amp; CVD</h3>
          <p>WCAG AA contrast for ink, muted and accent roles, plus CIEDE2000 separation of every categorical series under deuteranopia, protanopia and tritanopia simulation.</p>
          <span class="gate-card__code">WCAG_AA_CONTRAST_FAIL · CVD_SERIES_COLLISION</span>
        </div>
        <div class="gate-card">
          <span class="gate-card__n">Gate 03</span>
          <h3>Geometry</h3>
          <p>Reads the layout manifest the renderer emits and checks real label boxes: no collisions, nothing outside the viewBox, no truncated bar baseline, no mark escaping the canvas.</p>
          <span class="gate-card__code">LABEL_COLLISION · LABEL_OUT_OF_CANVAS</span>
        </div>
        <div class="gate-card">
          <span class="gate-card__n">Gate 04</span>
          <h3>Anti-slop</h3>
          <p>23 editorial rules: no takeaway title, no provenance year, 3D, drop shadows, gradients on marks, rainbow palettes, dual Y axes, pies with too many slices, CDN dependencies.</p>
          <span class="gate-card__code">GENERIC_TITLE · DUAL_Y_AXIS · EXTERNAL_SCRIPT</span>
        </div>
      </div>
    </div>
  </section>

  <section class="section" id="gallery">
    <div class="wrap">
      <div class="section__head">
        <div>
          <span class="section__eyebrow">Live gallery</span>
          <h2>Twenty-four charts, all verified, all interactive.</h2>
        </div>
        <p class="section__note">
          Each frame is a real generated file — twelve chart types, each shown twice on a different theme. Hover any mark for its tooltip; every chart carries working SVG / PNG / CSV export. Nothing here is a screenshot.
        </p>
      </div>
      <div class="filters" role="group" aria-label="Filter charts by relationship">
        ${filterButtons}
      </div>
      <div class="grid" id="grid">
${cards}
      </div>
    </div>
  </section>

  <section class="section" id="themes">
    <div class="wrap">
      <div class="section__head">
        <div>
          <span class="section__eyebrow">Themes</span>
          <h2>Four houses, one token contract.</h2>
        </div>
        <p class="section__note">
          Templates never touch a literal colour. Every mark reads <code>var(--cc-*)</code>, so switching a theme
          re-skins the chart without changing geometry — and the palette itself is machine-audited before it ships.
        </p>
      </div>
      <div class="themes">
${themeCards}
      </div>
    </div>
  </section>

  <section class="section" id="run">
    <div class="wrap">
      <div class="section__head">
        <div>
          <span class="section__eyebrow">Workflow</span>
          <h2>From CSV to a verified artifact in four commands.</h2>
        </div>
        <p class="section__note">
          Node 22.18+ runs the TypeScript directly. No install step, no bundler, no chromium required for the
          verification path.
        </p>
      </div>
      <div class="steps">
        <div class="step">
          <span class="step__n">01</span>
          <h3>Point it at the data</h3>
          <p><code>chartcraft render data/adoption.csv --chart annotated-line</code> — the category and value columns are inferred, and can be pinned with <code>--category</code> / <code>--series</code>.</p>
        </div>
        <div class="step">
          <span class="step__n">02</span>
          <h3>State the finding</h3>
          <p>Pass <code>--title</code>, <code>--subtitle</code> and a <code>--source</code> line with a year. A generic headline fails Gate 4, which is the point.</p>
        </div>
        <div class="step">
          <span class="step__n">03</span>
          <h3>Verify, do not eyeball</h3>
          <p><code>chartcraft verify out/chart.html --source data/adoption.csv</code> prints the per-gate report. Exit code 1 on any failure, so CI can gate a PR.</p>
        </div>
        <div class="step">
          <span class="step__n">04</span>
          <h3>Ship the file</h3>
          <p>The output is one self-contained HTML file: double-click to open, works offline, exports vector SVG, 2× PNG and the embedded CSV.</p>
        </div>
      </div>
    </div>
  </section>
</main>

<footer>
  <div class="wrap footer__inner">
    <span>ChartCraft v0.2.0 · ${manifest.total} charts · ${manifest.passed}/${manifest.total} verified · built ${escape(manifest.generatedAt.slice(0, 10))}</span>
    <span><a href="https://github.com/youbilin/chartcraft-viz" target="_blank" rel="noopener">GitHub</a> · MIT licensed · zero telemetry</span>
  </div>
</footer>

<script>
(function () {
  'use strict';
  var buttons = Array.prototype.slice.call(document.querySelectorAll('.filter'));
  var cards = Array.prototype.slice.call(document.querySelectorAll('#grid .card'));
  // Two independent axes so "Comparison + Dark" is expressible.
  var active = { family: 'all', mode: 'all' };

  function apply() {
    cards.forEach(function (card) {
      var familyOk = active.family === 'all' || card.getAttribute('data-family') === active.family;
      var modeOk = active.mode === 'all' || card.getAttribute('data-mode') === active.mode;
      card.hidden = !(familyOk && modeOk);
    });
  }

  buttons.forEach(function (button) {
    button.addEventListener('click', function () {
      var axis = button.getAttribute('data-axis');
      var value = button.getAttribute('data-filter');
      active[axis] = active[axis] === value ? 'all' : value;
      buttons.forEach(function (other) {
        if (other.getAttribute('data-axis') !== axis) return;
        var isAll = other.getAttribute('data-filter') === 'all';
        var on = isAll ? active[axis] === 'all' : other.getAttribute('data-filter') === active[axis];
        other.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      apply();
    });
  });

  // Same-origin iframes are previewed as "chart only": the generated document's
  // own headline, kicker and export buttons are hidden, and the iframe is scaled
  // to the card width so the visitor reads the real SVG, not a screenshot.
  function fitCompare() {
    Array.prototype.forEach.call(document.querySelectorAll('.compare__frame'), function (frame) {
      var iframe = frame.querySelector('iframe');
      if (!iframe) return;
      var scale = (frame.clientWidth || 480) / 860;
      iframe.style.transform = 'scale(' + scale + ')';
      var doc = null;
      try { doc = iframe.contentDocument; } catch (err) { doc = null; }
      var natural = doc && doc.body ? doc.body.scrollHeight : 560;
      iframe.style.height = natural + 'px';
      frame.style.height = Math.round(natural * scale) + 'px';
    });
  }

  function fit() {
    fitCompare();
    Array.prototype.forEach.call(document.querySelectorAll('.card__frame'), function (frame) {
      var iframe = frame.querySelector('iframe');
      if (!iframe) return;

      var frameWidth = frame.clientWidth || 500;
      var doc = null;
      try { doc = iframe.contentDocument; } catch (err) { doc = null; }

      var svg = doc && doc.querySelector('.cc-chart');
      if (!doc || !svg) {
        // file:// preview: fall back to a plain proportional scale.
        iframe.style.width = '860px';
        iframe.style.transform = 'scale(' + (frameWidth / 860) + ')';
        iframe.style.height = Math.round((frameWidth / 860) * 470) + 'px';
        return;
      }

      ['chart-kicker', 'chart-title', 'chart-subtitle', 'cc-actions', 'cc-note'].forEach(function (name) {
        var nodes = doc.querySelectorAll('.' + name);
        Array.prototype.forEach.call(nodes, function (node) { node.style.display = 'none'; });
      });

      var verified = doc.querySelector('.cc-verified');
      if (verified) verified.style.display = 'none';

      var body = doc.body;
      body.style.padding = '16px 20px 4px';
      var shell = doc.querySelector('.cc-shell');
      if (shell) shell.style.maxWidth = 'none';

      iframe.style.width = '860px';
      var natural = body.scrollHeight;
      var scale = frameWidth / 860;
      iframe.style.transform = 'scale(' + scale + ')';
      iframe.style.height = natural + 'px';
      frame.style.height = Math.round(natural * scale) + 'px';
    });
  }

  window.addEventListener('resize', fit);
  window.addEventListener('load', fit);
  Array.prototype.forEach.call(document.querySelectorAll('iframe'), function (iframe) {
    iframe.addEventListener('load', fit);
  });
  fit();
})();
</script>
</body>
</html>
`;

writeFileSync(resolve('gallery/index.html'), html, 'utf8');
process.stdout.write(`wrote gallery/index.html (${manifest.charts.length} cases, ${manifest.passed} passing)\n`);

/**
 * Before/After comparison figure.
 *
 * Renders the *same dataset* twice at the same size:
 *   left  — the default "AI slop" chart a model produces from a bare prompt
 *   right — the ChartCraft chart that passes all four gates
 *
 * Both panels are verified, so the README claim ("the right one survives the
 * gates, the left one does not") is itself checked by the build.
 */

import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { renderChart } from '../src/render/engine.ts';
import { stampVerification } from '../src/render/document.ts';
import { verifyChart } from '../src/verifier.ts';
import type { VerificationReport } from '../src/types.ts';

const CSV_PATH = 'data/agent-adoption.csv';
const CSV = readFileSync(resolve(CSV_PATH), 'utf8');

/* ------------------------------------------------------------------------- */
/* The deliberately bad chart                                                  */
/* ------------------------------------------------------------------------- */

/**
 * This is written the way a model writes a chart from a bare prompt: no
 * takeaway title, a legend instead of direct labels, a rainbow palette, a
 * gradient on the marks, a drop shadow, a truncated axis, and numbers typed by
 * hand that do not exist in the source.
 */
const BAD_HTML = (() => {
  const rows = [
    { year: 2021, share: 4.2 },
    { year: 2022, share: 6.8 },
    { year: 2023, share: 12.4 },
    { year: 2024, share: 18.9 },
    { year: 2025, share: 27.1 },
    { year: 2026, share: 39.5 },
  ];
  // The "after rounding by hand" values a model tends to produce.
  const tampered = [4, 7, 13, 19, 28, 41];
  const min = 4;
  const max = 41;
  const W = 860;
  const H = 470;
  const left = 60;
  const right = 800;
  const top = 60;
  const bottom = 400;
  const x = (i: number): number => left + (i / (rows.length - 1)) * (right - left);
  // Truncated axis: starts at 4, so a 4.2% value floats mid-canvas.
  const y = (v: number): number => bottom - ((v - min) / (max - min)) * (bottom - top);

  const bars = rows
    .map((row, i) => {
      const h = y(min) - y(tampered[i]);
      const hues = ['#FF0000', '#FF7F00', '#FFFF00', '#00FF00', '#0000FF', '#8B00FF'];
      return `<rect x="${x(i) - 22}" y="${y(tampered[i])}" width="44" height="${h}" fill="url(#g${i})" style="filter: drop-shadow(0 6px 8px rgba(0,0,0,.45))" class="bar"/>
        <defs><linearGradient id="g${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${hues[i]}"/><stop offset="1" stop-color="#000000"/></linearGradient></defs>`;
    })
    .join('\n      ');

  const labels = rows
    .map((row, i) => {
      const value = tampered[i];
      return `<text x="${x(i)}" y="${y(value) - 8}" font-size="9" fill="#999999" text-anchor="middle">${value}%</text>`;
    })
    .join('\n      ');

  const axis = [4, 13, 22, 31, 41]
    .map((tick) => `<text x="${left - 10}" y="${y(tick) + 4}" font-size="11" fill="#BBBBBB" text-anchor="end">${tick}%</text>`)
    .join('\n      ');

  const legend = rows
    .map(
      (row, i) =>
        `<rect x="${left + i * 90}" y="${H - 34}" width="10" height="10" fill="#FF00${(i * 40).toString(16).padStart(2, '0')}"/><text x="${left + i * 90 + 16}" y="${H - 25}" font-size="10" fill="#888888">${row.year}</text>`,
    )
    .join('\n      ');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Agent adoption chart</title>
<style>
  body { margin:0; background:#F4F5F7; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
  .wrap { max-width: 900px; margin: 24px auto; background: #FFFFFF; border-radius: 14px; padding: 22px; box-shadow: 0 18px 40px -24px rgba(15,23,42,.5); }
  h1 { font-size: 20px; margin: 0 0 4px; color: #111827; }
  .sub { color: #6B7280; font-size: 13px; margin: 0 0 12px; }
  svg { display:block; width: 100%; height: auto; }
  .chart-3d { transform: perspective(800px) rotateY(-6deg); }
</style>
</head>
<body>
<div class="wrap">
  <h1 class="chart-title">Chart</h1>
  <p class="sub">Agent adoption by year</p>
  <svg viewBox="0 0 ${W} ${H}" class="chart-3d" role="img" aria-label="chart">
      ${axis}
      ${bars}
      ${labels}
      ${legend}
  </svg>
</div>
<script type="application/json" id="chart-data">
${JSON.stringify(rows, null, 2)}
</script>
</body>
</html>
`;
})();

/* ------------------------------------------------------------------------- */
/* The good chart                                                             */
/* ------------------------------------------------------------------------- */

const GOOD = renderChart(CSV, CSV_PATH, {
  chart: 'annotated-line',
  theme: 'economist',
  title: 'Agent-written pull requests more than tripled since 2023',
  subtitle: 'Share of sampled pull requests drafted with coding agents (%), 2021–2026',
  source: 'Source: ChartCraft Sample Benchmark (2026)',
  annotations: [
    { category: '2023', text: 'First year above 10%' },
    { category: '2026', text: '39.5% and climbing' },
  ],
});

/* ------------------------------------------------------------------------- */

const badReport: VerificationReport = verifyChart({
  file: 'before.html',
  html: BAD_HTML,
  source: CSV_PATH,
  sourceData: CSV,
});

const goodReport: VerificationReport = verifyChart({
  file: 'after.html',
  html: GOOD.html,
  source: CSV_PATH,
  sourceData: CSV,
});

mkdirSync(resolve('gallery/compare'), { recursive: true });
writeFileSync(resolve('gallery/compare/before.html'), BAD_HTML, 'utf8');
writeFileSync(resolve('gallery/compare/after.html'), stampVerification(GOOD.html, goodReport), 'utf8');

const badCodes = [...new Set(badReport.gates.flatMap((gate) => gate.issues.map((issue) => issue.code)))];
const goodPassed = goodReport.passed;

const summary = {
  generatedAt: new Date().toISOString(),
  dataset: CSV_PATH,
  before: {
    passed: badReport.passed,
    passedCount: badReport.passedCount,
    totalGates: badReport.totalGates,
    codes: badCodes,
    gates: badReport.gates.map((gate) => ({ gate: gate.gate, status: gate.status, summary: gate.summary })),
  },
  after: {
    passed: goodReport.passed,
    passedCount: goodReport.passedCount,
    totalGates: goodReport.totalGates,
    gates: goodReport.gates.map((gate) => ({ gate: gate.gate, status: gate.status, summary: gate.summary })),
  },
};

writeFileSync(resolve('gallery/compare/summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8');

process.stdout.write(`before: ${badReport.passedCount}/${badReport.totalGates}  ${badCodes.join(', ')}\n`);
process.stdout.write(`after:  ${goodReport.passedCount}/${goodReport.totalGates}\n`);

// The comparison is only meaningful if the bad chart really fails and the good
// one really passes; assert both, so a regression in either direction is loud.
if (badReport.passed) {
  process.stderr.write('ERROR: the "before" chart unexpectedly passed. The demo no longer demonstrates anything.\n');
  process.exitCode = 1;
}
if (!goodPassed) {
  process.stderr.write('ERROR: the "after" chart failed its own gates.\n');
  process.exitCode = 1;
}
// The demo only means something if the bad chart trips the headline defects:
// a placeholder title, numbers that the source cannot explain, and the classic
// 3D/gradient/shadow slop.
// The placeholder headline trips WEAK_TAKEAWAY_TITLE (it is too short) before
// GENERIC_TITLE can; either is a correct rejection of "Chart".
const requiredCodes = ['UNVERIFIED_RENDERED_NUMBER', 'FORBIDDEN_3D', 'MISSING_SOURCE_FOOTNOTE'];
const titleRejected =
  badCodes.includes('GENERIC_TITLE') || badCodes.includes('WEAK_TAKEAWAY_TITLE');
const missingCodes = requiredCodes.filter((code) => !badCodes.includes(code));
if (!titleRejected) missingCodes.push('title rejection');
if (missingCodes.length > 0) {
  process.stderr.write(`ERROR: the "before" chart no longer trips: ${missingCodes.join(', ')}\n`);
  process.exitCode = 1;
}

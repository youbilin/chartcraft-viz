import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { verifyChart } from '../src/verifier.ts';
import { renderChart } from '../src/render/engine.ts';
import { gate, codes, read } from './helpers.ts';

const CSV = read('data/agent-adoption.csv');

function render(overrides: Partial<Parameters<typeof renderChart>[2]> = {}): string {
  return renderChart(CSV, 'data/agent-adoption.csv', {
    chart: 'annotated-line',
    title: 'Agent-written pull requests more than tripled since 2023',
    subtitle: 'Share of sampled pull requests drafted with coding agents (%), 2021-2026',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
    ...overrides,
  }).html;
}

function tamper(html: string, from: string, to: string): string {
  assert.ok(html.includes(from), `fixture must contain ${from}`);
  return html.replace(from, to);
}

test('clean chart passes all four gates', () => {
  const report = verifyChart({ file: 'clean.html', html: render(), sourceData: CSV });
  assert.equal(report.passed, true, JSON.stringify(codes(report)));
  assert.equal(report.passedCount, 4);
  assert.equal(report.sourceComparison, 'matched');
});

test('a chart cannot borrow a number from another source row', () => {
  const ranked = render({ chart: 'ranked-bar' });
  const html = tamper(ranked, '>39.5 · 36.2%</text>', '>27.1 · 36.2%</text>');
  const report = verifyChart({ file: 'ranked.html', html, sourceData: CSV });
  const issue = gate(report, 'data-fidelity').issues.find(({ code }) => code === 'UNVERIFIED_RENDERED_NUMBER');
  assert.match(issue?.message ?? '', /expected|should read "39\.5/);
  assert.equal(report.sourceComparison, 'failed');
});

test('checks the presence of each source cell even when the column remains elsewhere', () => {
  const html = tamper(render(), ',\n    "share": 39.5', '');
  const report = verifyChart({ file: 'missing.html', html, sourceData: CSV });
  assert.ok(codes(report).includes('MISSING_SOURCE_CELL'));
});

// ---------------------------------------------------------------------------
// The 10 deliberately broken samples from the ROADMAP acceptance criteria.
// ---------------------------------------------------------------------------

test('bad #1 tampered value in #chart-data is caught by data-fidelity', () => {
  const html = tamper(render(), '"share": 27.1', '"share": 31.4');
  const report = verifyChart({ file: 'bad1.html', html, sourceData: CSV });
  assert.equal(report.passed, false);
  assert.ok(codes(report).includes('VALUE_MISMATCH'));
  assert.equal(gate(report, 'data-fidelity').status, 'fail');
});

test('bad #2 dropped row is caught by data-fidelity', () => {
  const html = tamper(render(), ',\n  {\n    "year": 2026,\n    "share": 39.5\n  }', '');
  const report = verifyChart({ file: 'bad2.html', html, sourceData: CSV });
  assert.equal(report.passed, false);
  assert.ok(codes(report).includes('ROW_COUNT_MISMATCH'));
});

test('bad #3 missing #chart-data block is caught', () => {
  const html = render().replace(/<script type="application\/json" id="chart-data">[\s\S]*?<\/script>/, '');
  const report = verifyChart({ file: 'bad3.html', html, sourceData: CSV });
  assert.ok(codes(report).includes('MISSING_CHART_DATA'));
});

test('bad #4 hardcoded SVG number that the source cannot explain is caught', () => {
  const html = render().replace(
    '</svg>',
    '<text x="300" y="200" font-size="12">42.7</text></svg>',
  );
  const report = verifyChart({ file: 'bad4.html', html, sourceData: CSV });
  assert.equal(report.passed, false);
  assert.ok(codes(report).includes('UNVERIFIED_RENDERED_NUMBER'));
});

test('bad #5 failing WCAG contrast is caught', () => {
  const html = tamper(render(), '--cc-paper: #F6F3EC', '--cc-paper: #F7F1EC');
  const washed = tamper(html, '--cc-ink: #1A1917', '--cc-ink: #B9B4AC');
  const report = verifyChart({ file: 'bad5.html', html: washed, sourceData: CSV });
  assert.equal(report.passed, false);
  assert.ok(codes(report).some((code) => code.includes('CONTRAST')));
});

test('bad #6 colour-blind colliding series palette is caught', () => {
  const html = tamper(render(), '--cc-series-2: #1C4E80', '--cc-series-2: #C41E22');
  const report = verifyChart({ file: 'bad6.html', html, sourceData: CSV });
  assert.equal(report.passed, false);
  assert.ok(codes(report).includes('CVD_SERIES_COLLISION') || codes(report).includes('SERIES_NEAR_DUPLICATE'));
});

test('bad #7 overlapping labels are caught by layout-overflow', () => {
  // The layout manifest is what Gate 3 trusts, so overlap has to be injected there.
  const html = render().replace(
    /<script type="application\/json" id="chart-layout">[\s\S]*?<\/script>/,
    `<script type="application/json" id="chart-layout">${JSON.stringify({
      viewBox: [0, 0, 860, 430],
      blocks: [
        { role: 'label', text: 'Overlapping label alpha', x: 200, y: 200, w: 160, h: 16, fontSize: 13, anchor: 'start' },
        { role: 'label', text: 'Overlapping label beta', x: 205, y: 203, w: 150, h: 16, fontSize: 13, anchor: 'start' },
      ],
      rects: [],
      valueTicks: [],
      markCount: 0,
      seriesCount: 1,
      chartType: 'annotated-line',
      zeroBaseline: false,
      dualAxis: false,
    })}</script>`,
  );
  const report = verifyChart({ file: 'bad7.html', html, sourceData: CSV });
  assert.equal(gate(report, 'layout-overflow').status, 'fail');
  assert.ok(codes(report).includes('LABEL_COLLISION'));
});

test('bad #8 missing viewBox is caught by layout-overflow', () => {
  const html = render().replace(/viewBox="[^"]*"/, '');
  const report = verifyChart({ file: 'bad8.html', html, sourceData: CSV });
  assert.ok(codes(report).includes('MISSING_VIEWBOX'));
});

test('bad #9 missing source footnote and generic title are caught', () => {
  const html = render()
    .replace(/<h1 class="chart-title">[^<]*<\/h1>/, '<h1 class="chart-title">Chart</h1>')
    .replace(/<p class="chart-source">[^<]*<\/p>/, '');
  const report = verifyChart({ file: 'bad9.html', html, sourceData: CSV });
  const found = codes(report);
  assert.ok(found.includes('MISSING_SOURCE_FOOTNOTE'));
  assert.ok(found.includes('GENERIC_TITLE') || found.includes('WEAK_TAKEAWAY_TITLE'));
});

test('bad #10 decorative 3D/drop-shadow slop is caught', () => {
  const html = render().replace('</style>', '  .chart-3d { filter: drop-shadow(0 4px 6px rgba(0,0,0,.4)); }\n</style>');
  const report = verifyChart({ file: 'bad10.html', html, sourceData: CSV });
  assert.equal(report.passed, false);
  const found = codes(report);
  assert.ok(found.includes('FORBIDDEN_DROP_SHADOW'));
  assert.ok(found.includes('FORBIDDEN_3D'));
});

test('bad #11 external CDN dependency is caught', () => {
  const html = render().replace('</head>', '<script src="https://cdn.example.com/d3.js"><\/script></head>');
  const report = verifyChart({ file: 'bad11.html', html, sourceData: CSV });
  assert.ok(codes(report).includes('EXTERNAL_SCRIPT'));
});

test('bad #12 dual Y axis without justification is caught', () => {
  const html = render().replace('</svg>', '<g class="secondary-y-axis"></g></svg>');
  const report = verifyChart({ file: 'bad12.html', html, sourceData: CSV });
  assert.ok(codes(report).includes('DUAL_Y_AXIS'));
});

// ---------------------------------------------------------------------------
// CLI integration
// ---------------------------------------------------------------------------

test('CLI verify exits non-zero on a failing chart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'chartcraft-'));
  try {
    const badPath = join(dir, 'bad.html');
    writeFileSync(badPath, tamper(render(), '"share": 27.1', '"share": 99.9'), 'utf8');

    const { spawnSync } = await import('node:child_process');
    const result = spawnSync(
      process.execPath,
      [resolve('src/cli.ts'), 'verify', badPath, '--source', resolve('data/agent-adoption.csv')],
      { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } },
    );
    assert.equal(result.status, 1);
    assert.match(result.stdout, /VALUE_MISMATCH|editorial checks passed/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI verify emits a pure JSON report with the browser check enabled', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'chartcraft-'));
  try {
    const chartPath = join(dir, 'chart.html');
    writeFileSync(chartPath, render(), 'utf8');

    const { spawnSync } = await import('node:child_process');
    const result = spawnSync(
      process.execPath,
      [resolve('src/cli.ts'), 'verify', chartPath, '--source', resolve('data/agent-adoption.csv'), '--browser-check', '--json'],
      { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } },
    );
    const parsed = JSON.parse(result.stdout);
    assert.equal(result.status, 0);
    assert.equal(parsed.passed, true);
    assert.equal(parsed.totalGates, 4);
    assert.equal(parsed.gates.length, 4);
    assert.equal(parsed.sourceComparison, 'matched');
    assert.equal(typeof parsed.pixel.available, 'boolean');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI distinguishes a missing source from an omitted source', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'chartcraft-'));
  try {
    const chartPath = join(dir, 'chart.html');
    writeFileSync(chartPath, render(), 'utf8');
    const { spawnSync } = await import('node:child_process');
    const command = [resolve('src/cli.ts'), 'verify', chartPath, '--json'];
    const noSource = spawnSync(process.execPath, command, { encoding: 'utf8' });
    assert.equal(noSource.status, 0);
    assert.equal(JSON.parse(noSource.stdout).sourceComparison, 'not-provided');
    const missingSource = spawnSync(process.execPath, [...command, '--source', join(dir, 'absent.csv')], {
      encoding: 'utf8',
    });
    assert.equal(missingSource.status, 2);
    assert.match(missingSource.stderr, /cannot read source file/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

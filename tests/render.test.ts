import test from 'node:test';
import assert from 'node:assert/strict';
import { renderChart } from '../src/render/engine.ts';
import { listCharts, getChart, suggestChart } from '../src/render/registry.ts';
import { verifyChart } from '../src/verifier.ts';
import { toStandaloneSvg, freezeVariables } from '../src/export/exporter.ts';
import { extractCssTokenMap, extractSvgRoot, findChartDataScript } from '../src/core/html.ts';
import { read } from './helpers.ts';
import { resolve } from 'node:path';

const DATA: Record<string, string> = {
  'data/agent-adoption.csv': read('data/agent-adoption.csv'),
  'data/regional-adoption.csv': read('data/regional-adoption.csv'),
  'data/mrr-bridge.csv': read('data/mrr-bridge.csv'),
  'data/segment-net-change.csv': read('data/segment-net-change.csv'),
  'data/weekly-series.csv': read('data/weekly-series.csv'),
  'data/quota.csv': read('data/quota.csv'),
  'data/cohort-retention.csv': read('data/cohort-retention.csv'),
  'data/workflow-mix.csv': read('data/workflow-mix.csv'),
};

const CASES: [string, string, string][] = [
  ['annotated-line', 'data/agent-adoption.csv', 'economist'],
  ['ranked-bar', 'data/agent-adoption.csv', 'financial-times'],
  ['dumbbell', 'data/regional-adoption.csv', 'economist'],
  ['slope', 'data/regional-adoption.csv', 'nyt'],
  ['waterfall', 'data/mrr-bridge.csv', 'economist'],
  ['diverging-bar', 'data/segment-net-change.csv', 'financial-times'],
  ['beeswarm', 'data/agent-adoption.csv', 'noir'],
  ['small-multiples', 'data/weekly-series.csv', 'economist'],
  ['bullet', 'data/quota.csv', 'financial-times'],
  ['heatmap', 'data/cohort-retention.csv', 'economist'],
  ['kpi-card', 'data/weekly-series.csv', 'economist'],
  ['data-table', 'data/workflow-mix.csv', 'nyt'],
];

test('registry exposes exactly the 12 documented chart types', () => {
  assert.equal(listCharts().length, 12);
  assert.deepEqual(new Set(listCharts().map((def) => def.kind)).size, 12);
  assert.throws(() => getChart('pie-3d'), /Unknown chart type/);
});

test('every chart type renders and passes all four gates', () => {
  for (const [chart, dataFile, theme] of CASES) {
    const result = renderChart(DATA[dataFile], dataFile, {
      chart,
      theme,
      title: 'A takeaway headline that states the finding clearly',
      subtitle: 'Units and period spelled out (%)',
      source: 'Source: ChartCraft Sample Benchmark (2026)',
    });

    const report = verifyChart({
      file: `${chart}.html`,
      html: result.html,
      source: dataFile,
      sourceData: DATA[dataFile],
    });

    assert.equal(
      report.passed,
      true,
      `${chart} failed: ${report.gates
        .flatMap((gate) => gate.issues.map((issue) => `${gate.gate}/${issue.code}: ${issue.message}`))
        .join('\n')}`,
    );
  }
});

test('generated documents carry all four required structures', () => {
  const html = renderChart(DATA['data/agent-adoption.csv'], 'data/agent-adoption.csv', {
    chart: 'annotated-line',
    title: 'A takeaway headline that states the finding clearly',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
  }).html;

  assert.ok(findChartDataScript(html), 'must embed #chart-data');
  assert.match(html, /<script type="application\/json" id="chart-layout">/);
  assert.match(html, /class="chart-title"/);
  assert.match(html, /class="chart-source"/);
  assert.match(html, /class="chart-subtitle"/);
  assert.match(html, /aria-describedby="chart-description"/);
  assert.match(html, /id="chart-description" class="cc-sr-only"/);
  assert.ok(extractSvgRoot(html)?.viewBox, 'svg must declare viewBox');
  // Zero external requests.
  assert.doesNotMatch(html, /<script[^>]*\bsrc=/i);
  assert.doesNotMatch(html, /<link[^>]*stylesheet/i);
  assert.doesNotMatch(html, /https?:\/\/[^"' ]+\.(js|css)/i);
});

test('viewBox height adapts to row count for horizontal charts', () => {
  const small = renderChart('name,value\na,1\nb,2\n', 'rows.csv', {
    chart: 'ranked-bar',
    title: 'Row count drives the canvas height',
    source: 'Source: Fixture (2026)',
  });
  const large = renderChart(
    Array.from({ length: 14 }, (_, i) => `label${i},${i + 1}`).join('\n').replace(/^/, 'name,value\n'),
    'rows.csv',
    {
      chart: 'ranked-bar',
      title: 'Row count drives the canvas height',
      source: 'Source: Fixture (2026)',
    },
  );

  const a = extractSvgRoot(small.html)!.viewBox![3];
  const b = extractSvgRoot(large.html)!.viewBox![3];
  assert.ok(b > a, `14 rows (${b}) should be taller than 2 rows (${a})`);
});

test('SVG export freezes theme variables and adds a paper background', () => {
  const html = renderChart(DATA['data/agent-adoption.csv'], 'data/agent-adoption.csv', {
    chart: 'annotated-line',
    theme: 'nyt',
    title: 'A takeaway headline that states the finding clearly',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
  }).html;

  const svg = toStandaloneSvg(html);
  assert.match(svg, /^<\?xml version="1\.0"/);
  assert.doesNotMatch(svg, /var\(--cc-/);
  assert.ok(svg.includes('#FFFFFF'), 'paper colour must be frozen in');
  assert.match(svg, /xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.doesNotMatch(svg, /\son[a-z]+="/i, 'no inline handlers may survive');
});

test('freezeVariables resolves fallbacks when a token is absent', () => {
  const tokens = extractCssTokenMap(':root{--cc-accent:#C41E22}');
  assert.equal(freezeVariables('fill="var(--cc-accent)"', tokens), 'fill="#C41E22"');
  assert.equal(freezeVariables('fill="var(--cc-missing, #123456)"', tokens), 'fill="#123456"');
});

test('chart suggestion covers the documented decision boundaries', () => {
  assert.equal(suggestChart({ seriesCount: 1, categoryCount: 10, hasNegative: false, hasTimeSeries: false }).kind, 'ranked-bar');
  assert.equal(suggestChart({ seriesCount: 1, categoryCount: 5, hasNegative: true, hasTimeSeries: false }).kind, 'diverging-bar');
  assert.equal(suggestChart({ seriesCount: 2, categoryCount: 6, hasNegative: false, hasTimeSeries: false }).kind, 'dumbbell');
  assert.equal(suggestChart({ seriesCount: 6, categoryCount: 6, hasNegative: false, hasTimeSeries: true }).kind, 'small-multiples');
  assert.equal(suggestChart({ seriesCount: 1, categoryCount: 6, hasNegative: false, hasTimeSeries: true }).kind, 'annotated-line');
});

test('series bounds are enforced with an actionable error', () => {
  assert.throws(
    () =>
      renderChart(DATA['data/agent-adoption.csv'], 'data/agent-adoption.csv', {
        chart: 'dumbbell',
        title: 'Needs two series',
        source: 'Source: Fixture (2026)',
      }),
    /needs exactly two series|needs at least 2 series/,
  );
});

test('JSON input produces the same chart shape as CSV input', () => {
  const csv = renderChart('year,share\n2021,4.2\n2022,6.8\n', 'x.csv', {
    chart: 'annotated-line',
    title: 'CSV and JSON are interchangeable inputs',
    source: 'Source: Fixture (2026)',
  });
  const json = renderChart('[{"year":2021,"share":4.2},{"year":2022,"share":6.8}]', 'x.json', {
    chart: 'annotated-line',
    title: 'CSV and JSON are interchangeable inputs',
    source: 'Source: Fixture (2026)',
  });
  assert.equal(csv.dataset.categories.length, json.dataset.categories.length);
  assert.equal(csv.dataset.seriesColumns[0], json.dataset.seriesColumns[0]);
});

test('CLI export writes a frozen SVG next to the chart', async () => {
  const { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { spawnSync } = await import('node:child_process');

  const dir = mkdtempSync(join(tmpdir(), 'chartcraft-export-'));
  try {
    const chartPath = join(dir, 'chart.html');
    writeFileSync(
      chartPath,
      renderChart(DATA['data/agent-adoption.csv'], 'data/agent-adoption.csv', {
        chart: 'annotated-line',
        theme: 'economist',
        title: 'A takeaway headline that states the finding clearly',
        source: 'Source: ChartCraft Sample Benchmark (2026)',
      }).html,
      'utf8',
    );

    const result = spawnSync(
      process.execPath,
      [resolve('src/cli.ts'), 'export', chartPath, '--svg'],
      { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } },
    );

    assert.equal(result.status, 0, result.stderr);
    const svgPath = join(dir, 'chart.svg');
    assert.ok(existsSync(svgPath), 'export must write chart.svg beside the html');

    const svg = readFileSync(svgPath, 'utf8');
    assert.match(svg, /^<\?xml version="1\.0"/);
    assert.doesNotMatch(svg, /var\(--cc-/, 'theme variables must be frozen');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

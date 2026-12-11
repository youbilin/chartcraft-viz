import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { parseCsvTable } from '../src/core/data.ts';
import { applyTransforms } from '../src/core/transforms.ts';
import { renderChart } from '../src/render/engine.ts';
import { parseRenderSpec } from '../src/render/spec.ts';
import { verifyChart } from '../src/verifier.ts';

const CSV = [
  'region,year,value',
  'A,2024,2',
  'A,2025,3',
  'B,2024,4',
].join('\n');

test('data transforms filter, aggregate and sort deterministically', () => {
  const table = applyTransforms(parseCsvTable(CSV), [
    { type: 'filter', column: 'year', operator: 'gte', value: 2024 },
    { type: 'aggregate', groupBy: 'region', measures: { value: 'sum', rows: 'count' } },
    { type: 'sort', column: 'value', order: 'desc' },
  ]);

  assert.deepEqual(table.columns, ['region', 'value', 'rows']);
  assert.deepEqual(table.rows, [
    { region: 'A', value: 5, rows: 2 },
    { region: 'B', value: 4, rows: 1 },
  ]);
  assert.deepEqual(table.numericColumns, ['value', 'rows']);
});

test('rendered transform specs retain source rows and pass fidelity', () => {
  const html = renderChart(CSV, 'sample.csv', {
    chart: 'annotated-line',
    category: 'region',
    series: ['value'],
    title: 'Aggregated values by region',
    subtitle: 'Sum of values across observations',
    source: 'Source: ChartCraft test data (2026)',
    transforms: [
      { type: 'aggregate', groupBy: 'region', measures: { value: 'sum' } },
      { type: 'sort', column: 'value', order: 'desc' },
    ],
  }).html;

  assert.match(html, /id="chart-source-data"/);
  const report = verifyChart({ file: 'transformed.html', html, source: 'sample.csv', sourceData: CSV });
  assert.equal(report.passed, true, JSON.stringify(report));
});

test('render spec parser accepts BOM-prefixed JSON and inline values', () => {
  const spec = parseRenderSpec('\uFEFF' + JSON.stringify({
    schema: 1,
    data: { values: [{ category: 'A', value: 1 }] },
    chart: 'kpi-card',
    transforms: [],
  }));

  assert.equal(spec.chart, 'kpi-card');
  assert.deepEqual(spec.transforms, []);
  assert.deepEqual(spec.data, { values: [{ category: 'A', value: 1 }] });
});

test('invalid transforms fail with an actionable message', () => {
  assert.throws(
    () => applyTransforms(parseCsvTable(CSV), [{ type: 'filter', column: 'missing', value: 'x' }]),
    /unknown column "missing"/,
  );
});

test('render-spec CLI resolves relative data and emits a verified artifact', () => {
  const directory = mkdtempSync(join(tmpdir(), 'chartcraft-spec-'));
  try {
    const specPath = join(directory, 'chart.json');
    const outputPath = join(directory, 'chart.html');
    writeFileSync(specPath, JSON.stringify({
      schema: 1,
      data: relative(directory, resolve('tests/fixtures/sample-data.csv')),
      chart: 'annotated-line',
      category: 'year',
      series: ['value'],
      title: 'A verified spec render',
      subtitle: 'Fixture values',
      source: 'Source: ChartCraft test data (2026)',
      transforms: [{ type: 'filter', column: 'year', operator: 'gte', value: 2024 }],
    }), 'utf8');

    const result = spawnSync(process.execPath, [resolve('src/cli.ts'), 'render-spec', specPath, '--out', outputPath, '--json'], {
      encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).verification.passed, true);
    assert.match(readFileSync(outputPath, 'utf8'), /id="chart-source-data"/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

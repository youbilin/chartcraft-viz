import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { verifyChart } from '../src/verifier.ts';

const fixtureHtml = readFileSync(resolve('tests/fixtures/sample-chart.html'), 'utf8');
const fixtureCsv = readFileSync(resolve('tests/fixtures/sample-data.csv'), 'utf8');

test('sample-chart.html passes all 4 deterministic gates', () => {
  const report = verifyChart({
    file: 'tests/fixtures/sample-chart.html',
    html: fixtureHtml,
    source: 'tests/fixtures/sample-data.csv',
    sourceCsv: fixtureCsv,
  });

  assert.equal(report.passed, true);
  assert.equal(report.passedCount, 4);
  assert.equal(report.totalGates, 4);
});

test('missing #chart-data block fails data-fidelity gate', () => {
  const tamperedHtml = fixtureHtml.replace(
    /<script[^>]*id=["']chart-data["'][^>]*>[\s\S]*?<\/script>/i,
    '',
  );

  const report = verifyChart({
    file: 'tampered.html',
    html: tamperedHtml,
    source: 'tests/fixtures/sample-data.csv',
    sourceCsv: fixtureCsv,
  });

  assert.equal(report.passed, false);
  assert.equal(report.gates[0].gate, 'data-fidelity');
  assert.equal(report.gates[0].status, 'fail');
  assert.equal(report.gates[0].issues[0].code, 'MISSING_CHART_DATA');
});

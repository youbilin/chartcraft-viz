import test from 'node:test';
import assert from 'node:assert/strict';
import { renderChart } from '../src/render/engine.ts';
import { verifyChart } from '../src/verifier.ts';
import { read } from './helpers.ts';

const DATA = read('data/agent-adoption.csv');

function chart(): string {
  return renderChart(DATA, 'data/agent-adoption.csv', {
    chart: 'annotated-line',
    title: 'Agent-written pull requests more than tripled since 2023',
    subtitle: 'Share of sampled pull requests drafted with coding agents (%), 2021–2026',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
  }).html;
}

test('the whole 4-gate suite completes well under the 200ms budget', () => {
  const html = chart();
  // Warm the JIT once so the measurement is about the work, not the loader.
  verifyChart({ file: 'warm.html', html, sourceData: DATA });

  const runs = 20;
  const started = performance.now();
  for (let i = 0; i < runs; i += 1) {
    verifyChart({ file: 'bench.html', html, sourceData: DATA });
  }
  const perRun = (performance.now() - started) / runs;

  assert.ok(perRun < 200, `verification averaged ${perRun.toFixed(1)}ms, budget is 200ms`);
});

test('render plus verify of a 60-row dataset stays interactive', () => {
  const rows = ['name,value'];
  for (let i = 0; i < 60; i += 1) rows.push(`category-${i},${(i * 7.3).toFixed(2)}`);
  const csv = rows.join('\n');

  const started = performance.now();
  const result = renderChart(csv, 'big.csv', {
    chart: 'ranked-bar',
    title: 'Sixty categories still render and verify quickly',
    subtitle: 'Fixture values',
    source: 'Source: Fixture (2026)',
  });
  const report = verifyChart({ file: 'big.html', html: result.html, sourceData: csv });
  const elapsed = performance.now() - started;

  assert.ok(elapsed < 1000, `60-row render+verify took ${elapsed.toFixed(0)}ms`);
  assert.equal(report.totalGates, 4);
});

test('gate timings are measured and reported per gate', () => {
  const report = verifyChart({ file: 'x.html', html: chart(), sourceData: DATA });
  for (const gate of report.gates) {
    assert.equal(typeof gate.durationMs, 'number');
    assert.ok(gate.durationMs! >= 0);
  }
  assert.equal(typeof report.durationMs, 'number');
});

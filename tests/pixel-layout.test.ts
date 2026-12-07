import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { verifyChart, verifyChartAsync } from '../src/verifier.ts';
import { layoutGeometry } from '../src/gates/layout-overflow.ts';
import { renderChart } from '../src/render/engine.ts';
import { FONT_VARIANCE_FACTOR } from '../src/core/text-metrics.ts';

const DATA = readFileSync(resolve('data/agent-adoption.csv'), 'utf8');

function chartHtml(): string {
  return renderChart(DATA, 'data/agent-adoption.csv', {
    chart: 'annotated-line',
    title: 'Agent-written pull requests more than tripled since 2023',
    subtitle: 'Share of sampled pull requests drafted with coding agents (%)',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
  }).html;
}

/** Two labels that genuinely overlap once a real font is resolved. */
function overlappingHtml(): string {
  return chartHtml().replace(
    '</svg>',
    '<text x="400" y="200" font-size="14">Really overlapping label one</text>' +
      '<text x="402" y="203" font-size="14">Really overlapping label two</text></svg>',
  );
}

test('layoutGeometry exposes the boxes and viewBox Gate 3 used', () => {
  const geometry = layoutGeometry(chartHtml());
  assert.ok(geometry.boxes.size > 0, 'manifest boxes must be readable');
  assert.deepEqual(geometry.viewBox.slice(0, 2), [0, 0]);
  assert.ok(geometry.viewBox[2] > 0 && geometry.viewBox[3] > 0);
});

test('a missing browser degrades to the estimate instead of failing', async () => {
  const report = await verifyChartAsync({
    file: 'x.html',
    html: chartHtml(),
    sourceData: DATA,
    browserCheck: true,
  });

  // `pixel` is always present when the pass was requested.
  assert.ok(report.pixel, 'the report must say whether the pixel pass ran');
  assert.equal(report.totalGates, 4);

  if (!report.pixel!.available) {
    // No Chromium: the run must still be a valid, passing estimate.
    assert.ok(report.pixel!.reason, 'an unavailable pass must explain itself');
    assert.equal(report.passed, true);
  }
});

test('the pixel pass fails a chart whose labels really overlap', async (t) => {
  const probe = await verifyChartAsync({
    file: 'probe.html',
    html: chartHtml(),
    sourceData: DATA,
    browserCheck: true,
  });

  if (!probe.pixel?.available) {
    t.skip(`chromium unavailable: ${probe.pixel?.reason ?? 'unknown'}`);
    return;
  }

  const estimateOnly = verifyChart({ file: 'x.html', html: overlappingHtml(), sourceData: DATA });
  const withPixels = await verifyChartAsync({
    file: 'x.html',
    html: overlappingHtml(),
    sourceData: DATA,
    browserCheck: true,
  });

  // The whole point of the flag: the estimate cannot see this one.
  assert.equal(estimateOnly.passed, true, 'the text-metric estimate should miss a font-resolved overlap');

  assert.equal(withPixels.passed, false);
  const codes = withPixels.gates.flatMap((gate) => gate.issues.map((issue) => issue.code));
  assert.ok(codes.includes('PIXEL_LABEL_COLLISION'), `expected a measured collision, got ${codes.join(', ')}`);
  assert.ok((withPixels.pixel?.collisions ?? 0) > 0);
});

test('a clean chart survives the pixel pass', async (t) => {
  const report = await verifyChartAsync({
    file: 'x.html',
    html: chartHtml(),
    sourceData: DATA,
    browserCheck: true,
  });

  if (!report.pixel?.available) {
    t.skip(`chromium unavailable: ${report.pixel?.reason ?? 'unknown'}`);
    return;
  }

  assert.equal(report.passed, true, JSON.stringify(report.pixel));
  assert.equal(report.pixel.collisions, 0);
  assert.ok(report.pixel.boxes > 0, 'the pass must actually measure something');

  // The contract is *not* "the estimate is always wider than reality" — a
  // platform's fallback serif can render 118% of the estimate. The contract is
  // that layout reserves FONT_VARIANCE_FACTOR headroom around every competing
  // column, so real text must fit inside the reserved space.
  assert.ok(
    report.pixel.worstWidthRatio <= FONT_VARIANCE_FACTOR,
    `measured text is ${report.pixel.worstWidthRatio}× the estimate, exceeding the ` +
      `${FONT_VARIANCE_FACTOR}× reservation budget — raise FONT_VARIANCE_FACTOR`,
  );
});

test('without --browser-check the report carries no pixel section', () => {
  const report = verifyChart({ file: 'x.html', html: chartHtml(), sourceData: DATA });
  assert.equal(report.pixel, undefined);
  assert.equal(report.passed, true);
});

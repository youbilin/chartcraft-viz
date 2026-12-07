/**
 * Dumbbell — the honest way to show a change between two states.
 *
 * Two dots per category and a connecting rule. No bars, no shared baseline, so
 * small differences at high values are not visually inflated and the axis does
 * not have to start at zero.
 */

import { niceDomain, formatValue, band } from '../core/scale.ts';
import { buildManifest, createScene } from '../render/scene.ts';
import { computeHorizontalFrame, drawAxis } from '../render/layout.ts';
import type { ChartDefinition, ChartRenderInput, ChartRenderResult } from '../render/types.ts';
import { measureText, truncate, reserveWidth } from '../core/text-metrics.ts';
import { escapeXml } from '../core/html.ts';

function render(input: ChartRenderInput): ChartRenderResult {
  const { dataset, theme } = input;
  if (dataset.series.length < 2) {
    throw new Error('dumbbell needs exactly two series (before/after). Provide two value columns.');
  }

  const [left, right] = dataset.series;
  const labels = dataset.categories;
  const width = input.width;

  const labelWidth = Math.min(
    240,
    Math.max(...labels.map((label) => reserveWidth(label, { fontSize: theme.typography.labelSize }))) + 8,
  );

  const height = input.height;

  const frame = computeHorizontalFrame(
    { canvasWidth: width, canvasHeight: height, topPad: 30, bottomPad: 48 },
    labelWidth,
  );

  const values = [...left.points, ...right.points]
    .map((point) => point.value)
    .filter((value): value is number => value !== null);
  const { domain, ticks } = niceDomain(Math.min(...values), Math.max(...values), {
    count: 6,
    includeZero: false,
    padRatio: 0.1,
  });

  const xScale = (value: number): number =>
    frame.left + ((value - domain[0]) / (domain[1] - domain[0] || 1)) * frame.innerWidth;

  const yBand = band(labels, [frame.top, frame.bottom], 0.3, 0.08);
  const dotRadius = 5.5;

  const scene = createScene();
  drawAxis(scene, {
    theme,
    frame,
    ticks,
    scale: xScale,
    orientation: 'bottom',
    step: ticks.length > 1 ? ticks[1] - ticks[0] : 1,
  });

  for (const tick of ticks) {
    const x = xScale(tick);
    scene.line({
      x1: x,
      y1: frame.top,
      x2: x,
      y2: frame.bottom,
      stroke: 'var(--cc-grid)',
      strokeWidth: 1,
      className: 'grid',
    });
  }

  // Direct series labels instead of a legend, placed at the top rule.
  scene.circle({ cx: frame.left + 8, cy: frame.top - 18, r: 4.5, fill: 'var(--cc-series-2)', role: 'legend-dot' });
  scene.text({
    x: frame.left + 18,
    y: frame.top - 14,
    text: left.name,
    fontSize: theme.typography.axisSize,
    fontFamily: theme.typography.body,
    fill: 'var(--cc-muted)',
    role: 'series-label',
  });
  const leftLabelWidth = measureText(left.name, { fontSize: theme.typography.axisSize });
  scene.circle({
    cx: frame.left + 40 + leftLabelWidth,
    cy: frame.top - 18,
    r: 4.5,
    fill: 'var(--cc-accent)',
    role: 'legend-dot',
  });
  scene.text({
    x: frame.left + 50 + leftLabelWidth,
    y: frame.top - 14,
    text: right.name,
    fontSize: theme.typography.axisSize,
    fontFamily: theme.typography.body,
    fill: 'var(--cc-muted)',
    role: 'series-label',
  });

  labels.forEach((label) => {
    const before = left.points.find((point) => point.category === label)?.value ?? null;
    const after = right.points.find((point) => point.category === label)?.value ?? null;
    if (before === null || after === null) return;

    const y = yBand.center(label);
    const x0 = xScale(before);
    const x1 = xScale(after);
    const delta = after - before;
    const direction = delta === 0 ? 'unchanged' : delta > 0 ? `+${formatValue(delta)}` : formatValue(delta);
    const tip = `${label}\n${left.name}: ${formatValue(before)}\n${right.name}: ${formatValue(after)}\nchange: ${direction}`;

    scene.line({
      x1: Math.min(x0, x1),
      y1: y,
      x2: Math.max(x0, x1),
      y2: y,
      stroke: 'var(--cc-grid)',
      strokeWidth: 3,
      role: 'connector',
    });

    scene.circle({
      cx: x0,
      cy: y,
      r: dotRadius,
      fill: 'var(--cc-series-2)',
      stroke: 'var(--cc-paper)',
      strokeWidth: 1.5,
      role: 'dumbbell-dot',
    });
    scene.circle({
      cx: x1,
      cy: y,
      r: dotRadius,
      fill: 'var(--cc-accent)',
      stroke: 'var(--cc-paper)',
      strokeWidth: 1.5,
      role: 'dumbbell-dot',
    });
    scene.raw(
      `<rect class="hit" x="${(Math.min(x0, x1) - 14).toFixed(2)}" y="${(y - 14).toFixed(2)}" width="${(Math.abs(x1 - x0) + 28).toFixed(2)}" height="28" fill="transparent" data-tip="${escapeXml(tip)}"/>`,
    );

    scene.text({
      x: frame.left - 14,
      y: y + theme.typography.labelSize * 0.36,
      text: truncate(label, labelWidth, theme.typography.labelSize),
      fontSize: theme.typography.labelSize,
      fontFamily: theme.typography.body,
      fill: 'var(--cc-ink)',
      anchor: 'end',
      role: 'category-label',
    });

    // Change annotation sits outside the dots on whichever side has room.
    const labelX = x1 >= x0 ? Math.max(x0, x1) + 12 : Math.min(x0, x1) - 12;
    const anchor = x1 >= x0 ? 'start' : 'end';
    scene.text({
      x: labelX,
      y: y + theme.typography.axisSize * 0.36,
      text: direction,
      fontSize: theme.typography.axisSize,
      fontFamily: theme.typography.mono,
      fill: delta === 0 ? 'var(--cc-muted)' : delta > 0 ? 'var(--cc-positive)' : 'var(--cc-negative)',
      anchor,
      className: 'value-label',
      role: 'value-label',
    });
  });

  return {
    scene,
    viewBox: [0, 0, width, height],
    manifest: buildManifest({
      scene,
      viewBox: [0, 0, width, height],
      chartType: 'dumbbell',
      valueTicks: ticks,
      seriesCount: 2,
      zeroBaseline: false,
    }),
  };
}

export const dumbbell: ChartDefinition = {
  kind: 'dumbbell',
  name: 'Dumbbell',
  intent: 'Compare two states of the same categories without exaggerating small gaps.',
  family: 'comparison',
  minSeries: 2,
  maxSeries: 2,
  preferredHeight: (dataset) =>
    Math.max(300, 104 + dataset.categories.length * Math.max(32, Math.min(58, 330 / Math.max(1, dataset.categories.length)))),
  render,
};

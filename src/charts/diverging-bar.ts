/**
 * Diverging bar — one axis, two directions, an honest zero.
 *
 * Negative values grow left of the baseline, positives right. The category
 * labels sit on the zero rule so both sides share one reading direction.
 */

import { niceDomain, formatValue, band } from '../core/scale.ts';
import { buildManifest, createScene } from '../render/scene.ts';
import { computeHorizontalFrame, drawAxis } from '../render/layout.ts';
import type { ChartDefinition, ChartRenderInput, ChartRenderResult } from '../render/types.ts';
import { measureText, truncate, reserveWidth } from '../core/text-metrics.ts';
import { escapeXml } from '../core/html.ts';

function render(input: ChartRenderInput): ChartRenderResult {
  const { dataset, theme } = input;
  const series = dataset.series[0];
  const width = input.width;
  const height = input.height;

  const labels = dataset.categories;
  const labelWidth = Math.min(
    230,
    Math.max(...labels.map((label) => reserveWidth(label, { fontSize: theme.typography.labelSize }))) + 8,
  );

  const frame = computeHorizontalFrame({ canvasWidth: width, canvasHeight: height, topPad: 26, bottomPad: 48 }, labelWidth);

  const values = series.points.map((point) => point.value).filter((value): value is number => value !== null);
  // A diverging axis must hug its extremes: padding a -88 bar out onto a -200
  // axis wastes half the canvas and shrinks every real difference.
  const { domain, ticks } = niceDomain(Math.min(0, ...values), Math.max(0, ...values), {
    count: 6,
    includeZero: true,
    padRatio: 0.01,
  });

  const xScale = (value: number): number =>
    frame.left + ((value - domain[0]) / (domain[1] - domain[0] || 1)) * frame.innerWidth;

  const yBand = band(labels, [frame.top, frame.bottom], 0.24, 0.06);
  const barHeight = Math.min(24, yBand.bandwidth);
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : 1;

  const scene = createScene();
  drawAxis(scene, { theme, frame, ticks, scale: xScale, orientation: 'bottom', step });

  for (const tick of ticks) {
    if (tick === 0) continue;
    const x = xScale(tick);
    scene.line({ x1: x, y1: frame.top, x2: x, y2: frame.bottom, stroke: 'var(--cc-grid)', strokeWidth: 1, className: 'grid' });
  }

  const zeroX = xScale(0);

  labels.forEach((label) => {
    const value = series.points.find((point) => point.category === label)?.value ?? null;
    if (value === null) return;

    const y = yBand.center(label);
    const x1 = xScale(value);
    const positive = value >= 0;
    const barX = positive ? zeroX : x1;
    const barW = Math.abs(x1 - zeroX);
    const color = positive ? 'var(--cc-positive)' : 'var(--cc-negative)';
    const tip = `${label}\n${series.name}: ${value >= 0 ? '+' : ''}${formatValue(value)}`;

    scene.rect({
      x: barX,
      y: y - barHeight / 2,
      w: barW,
      h: barHeight,
      fill: color,
      rx: 1,
      role: `bar ${positive ? 'positive' : 'negative'}`,
      baseline: zeroX,
      className: 'bar',
    });
    scene.raw(
      `<rect class="hit" x="${barX.toFixed(2)}" y="${(y - barHeight / 2).toFixed(2)}" width="${Math.max(2, barW).toFixed(2)}" height="${barHeight.toFixed(2)}" fill="transparent" data-tip="${escapeXml(tip)}"/>`,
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

    // Outside the tip by default. When a negative bar ends too close to the
    // category gutter, the label moves inside the bar so it never butts against
    // the row's name.
    const labelText = `${value >= 0 ? '+' : ''}${formatValue(value)}`;
    const valueLabelWidth = measureText(labelText, {
      fontSize: theme.typography.axisSize,
      fontWeight: 600,
    });
    const outsideFits = !positive && x1 - 8 - valueLabelWidth >= frame.left + 10;
    const insideBar = !positive && !outsideFits && barW > valueLabelWidth + 18;

    scene.text({
      x: positive ? x1 + 8 : insideBar ? zeroX - 10 : x1 - 8,
      y: y + theme.typography.axisSize * 0.36,
      text: labelText,
      fontSize: theme.typography.axisSize,
      fontFamily: theme.typography.mono,
      fontWeight: 600,
      fill: insideBar ? 'var(--cc-paper)' : 'var(--cc-ink)',
      anchor: positive ? 'start' : 'end',
      className: 'value-label',
      role: 'value-label',
    });
  });

  // Zero rule drawn last so it sits on top of the bars.
  scene.line({
    x1: zeroX,
    y1: frame.top,
    x2: zeroX,
    y2: frame.bottom,
    stroke: 'var(--cc-ink)',
    strokeWidth: 1,
    opacity: 0.5,
    className: 'zero-line',
  });

  return {
    scene,
    viewBox: [0, 0, width, height],
    manifest: buildManifest({
      scene,
      viewBox: [0, 0, width, height],
      chartType: 'diverging-bar',
      valueTicks: ticks,
      seriesCount: 1,
      zeroBaseline: true,
    }),
  };
}

export const divergingBar: ChartDefinition = {
  kind: 'diverging-bar',
  name: 'Diverging Bar',
  intent: 'Show positive and negative contributions around a meaningful zero.',
  family: 'deviation',
  minSeries: 1,
  maxSeries: 1,
  preferredHeight: (dataset) =>
    Math.max(300, 92 + dataset.categories.length * Math.max(28, Math.min(46, 320 / Math.max(1, dataset.categories.length)))),
  render,
};

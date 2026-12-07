/**
 * Ranked bar — the safest comparison chart.
 *
 * Horizontal because category labels read left-to-right without rotation,
 * sorted descending because rank *is* the message, value labels at the bar tip
 * so the reader never estimates against the axis.
 */

import { niceDomain, formatValue, band } from '../core/scale.ts';
import { buildManifest, createScene } from '../render/scene.ts';
import { computeHorizontalFrame, drawAxis } from '../render/layout.ts';
import type { ChartDefinition, ChartRenderInput, ChartRenderResult } from '../render/types.ts';
import { measureText, truncate, reserveWidth } from '../core/text-metrics.ts';
import { escapeXml } from '../core/html.ts';
import { rankedPoints, toShares } from '../core/dataset.ts';

function render(input: ChartRenderInput): ChartRenderResult {
  const { dataset, theme } = input;
  const series = dataset.series[0];
  const ranked = rankedPoints(series).filter((point) => point.value !== null);
  const labels = ranked.map((point) => point.category);
  const values = ranked.map((point) => point.value as number);
  const total = values.reduce((acc, value) => acc + value, 0);
  const showShares = total > 0 && values.every((value) => value >= 0);

  const width = input.width;
  const labelWidth = Math.max(
    110,
    Math.min(
      width * 0.3,
      Math.max(
        ...labels.map((label) => reserveWidth(label, { fontSize: theme.typography.labelSize })),
      ) + 8,
    ),
  );

  const height = input.height;

  const frame = computeHorizontalFrame(
    { canvasWidth: width, canvasHeight: height, topPad: 18, bottomPad: 46 },
    labelWidth,
  );

  const maxValue = Math.max(...values, 0);
  const { domain, ticks } = niceDomain(Math.min(0, ...values), maxValue, {
    count: 5,
    includeZero: true,
    padRatio: 0.02,
  });

  const xScale = (value: number): number =>
    frame.left + ((value - domain[0]) / (domain[1] - domain[0] || 1)) * frame.innerWidth;

  const yBand = band(labels, [frame.top, frame.bottom], 0.26, 0.06);
  const barHeight = Math.min(26, yBand.bandwidth);

  const scene = createScene();
  drawAxis(scene, {
    theme,
    frame,
    ticks,
    scale: xScale,
    orientation: 'bottom',
    step: ticks.length > 1 ? ticks[1] - ticks[0] : 1,
    labelSuffix: '',
  });

  // Vertical gridlines behind the bars.
  for (const tick of ticks) {
    if (tick === 0) continue;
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

  const shares = showShares ? toShares(values) : [];

  ranked.forEach((point, idx) => {
    const value = point.value as number;
    const y = yBand.center(point.category);
    const x0 = xScale(0);
    const x1 = xScale(value);
    const isTop = idx === 0;
    const fill = isTop ? 'var(--cc-accent)' : 'var(--cc-series-2)';
    const share = shares[idx];
    const shareText = showShares ? ` · ${share}% of total` : '';
    const tip = `${point.category}\n${series.name}: ${formatValue(value)}${shareText}`;

    scene.rect({
      x: Math.min(x0, x1),
      y: y - barHeight / 2,
      w: Math.abs(x1 - x0),
      h: barHeight,
      fill,
      rx: 1,
      role: `bar bar-${idx + 1}`,
      baseline: x0,
      className: 'bar',
    });
    scene.raw(
      `<rect class="hit" x="${Math.min(x0, x1).toFixed(2)}" y="${(y - barHeight / 2).toFixed(2)}" width="${Math.abs(x1 - x0).toFixed(2)}" height="${barHeight.toFixed(2)}" fill="transparent" data-tip="${escapeXml(tip)}"/>`,
    );

    scene.text({
      x: frame.left - 14,
      y: y + theme.typography.labelSize * 0.36,
      text: truncate(point.category, labelWidth, theme.typography.labelSize),
      fontSize: theme.typography.labelSize,
      fontFamily: theme.typography.body,
      fontWeight: isTop ? 600 : 400,
      fill: isTop ? 'var(--cc-ink)' : 'var(--cc-muted)',
      anchor: 'end',
      role: 'category-label',
    });

    const labelText = showShares ? `${formatValue(value)} · ${share}%` : formatValue(value);
    scene.text({
      x: x1 + 8,
      y: y + theme.typography.labelSize * 0.36,
      text: labelText,
      fontSize: theme.typography.labelSize,
      fontFamily: theme.typography.mono,
      fontWeight: 600,
      fill: 'var(--cc-ink)',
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
      chartType: 'ranked-bar',
      valueTicks: ticks,
      seriesCount: 1,
      zeroBaseline: true,
    }),
  };
}

export const rankedBar: ChartDefinition = {
  kind: 'ranked-bar',
  name: 'Ranked Bar',
  intent: 'Rank categories by magnitude when the order itself is the story.',
  family: 'comparison',
  minSeries: 1,
  maxSeries: 1,
  preferredHeight: (dataset) =>
    Math.max(300, 92 + dataset.categories.length * Math.max(30, Math.min(50, 320 / Math.max(1, dataset.categories.length)))),
  render,
};

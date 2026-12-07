/**
 * Bullet — one row per KPI with a target marker and qualitative bands.
 *
 * Three series are read as: actual, target, and band ceiling. Bands are drawn as
 * a low-contrast track; the actual bar is the only saturated element.
 */

import { niceDomain, formatValue, band } from '../core/scale.ts';
import { buildManifest, createScene } from '../render/scene.ts';
import { computeHorizontalFrame } from '../render/layout.ts';
import type { ChartDefinition, ChartRenderInput, ChartRenderResult } from '../render/types.ts';
import { measureText, truncate, reserveWidth } from '../core/text-metrics.ts';
import { escapeXml } from '../core/html.ts';

function render(input: ChartRenderInput): ChartRenderResult {
  const { dataset, theme } = input;
  if (dataset.series.length < 2) {
    throw new Error('bullet needs at least two series: actual and target.');
  }

  const [actual, ...rest] = dataset.series;
  const target = rest[0];
  const ceiling = rest[1];

  const width = input.width;
  const height = input.height;
  const labels = dataset.categories;

  const labelWidth = Math.min(
    190,
    Math.max(...labels.map((label) => reserveWidth(label, { fontSize: theme.typography.labelSize }))) + 8,
  );

  const frame = computeHorizontalFrame({ canvasWidth: width, canvasHeight: height, topPad: 22, bottomPad: 40 }, labelWidth);
  const yBand = band(labels, [frame.top, frame.bottom], 0.34, 0.08);
  const rowHeight = Math.min(28, yBand.bandwidth);

  const allValues = [...actual.points, ...target.points, ...(ceiling?.points ?? [])]
    .map((point) => point.value)
    .filter((value): value is number => value !== null);
  const { domain } = niceDomain(0, Math.max(...allValues), { count: 4, includeZero: true, padRatio: 0.02 });

  const xScale = (value: number): number =>
    frame.left + ((value - domain[0]) / (domain[1] - domain[0] || 1)) * frame.innerWidth;

  const scene = createScene();

  labels.forEach((label) => {
    const actualValue = actual.points.find((point) => point.category === label)?.value ?? null;
    const targetValue = target.points.find((point) => point.category === label)?.value ?? null;
    const ceilingValue = ceiling?.points.find((point) => point.category === label)?.value ?? null;
    if (actualValue === null) return;

    const y = yBand.center(label);
    const trackWidth = xScale(ceilingValue ?? Math.max(targetValue ?? actualValue, domain[1] * 0.6)) - xScale(0);
    const hitTarget = targetValue === null ? null : actualValue >= targetValue;

    scene.rect({
      x: xScale(0),
      y: y - rowHeight / 2,
      w: trackWidth,
      h: rowHeight,
      fill: 'var(--cc-grid)',
      opacity: 0.5,
      rx: 1,
      role: 'bullet-track',
      baseline: xScale(0),
    });

    const barWidth = Math.max(2, xScale(actualValue) - xScale(0));
    scene.rect({
      x: xScale(0),
      y: y - rowHeight * 0.28,
      w: barWidth,
      h: rowHeight * 0.56,
      fill: hitTarget === false ? 'var(--cc-negative)' : 'var(--cc-accent)',
      rx: 1,
      role: 'bullet-bar actual',
      baseline: xScale(0),
      className: 'bar',
    });

    if (targetValue !== null) {
      const targetX = xScale(targetValue);
      scene.line({
        x1: targetX,
        y1: y - rowHeight / 2 - 3,
        x2: targetX,
        y2: y + rowHeight / 2 + 3,
        stroke: 'var(--cc-ink)',
        strokeWidth: 2,
        role: 'target-marker',
      });
    }

    const tip = [
      label,
      `${actual.name}: ${formatValue(actualValue)}`,
      targetValue === null ? null : `${target.name}: ${formatValue(targetValue)}`,
      ceilingValue === null ? null : `${ceiling!.name}: ${formatValue(ceilingValue)}`,
    ]
      .filter(Boolean)
      .join('\n');

    scene.raw(
      `<rect class="hit" x="${xScale(0).toFixed(2)}" y="${(y - rowHeight / 2).toFixed(2)}" width="${Math.max(2, trackWidth).toFixed(2)}" height="${rowHeight.toFixed(2)}" fill="transparent" data-tip="${escapeXml(tip)}"/>`,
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

    const attainment =
      targetValue !== null && targetValue !== 0 ? (actualValue / targetValue) * 100 : null;

    scene.text({
      x: frame.left + trackWidth + 10,
      y: y + theme.typography.axisSize * 0.36,
      text: targetValue === null
        ? formatValue(actualValue)
        : `${formatValue(actualValue)} / ${formatValue(targetValue)}${attainment === null ? '' : `  (${Math.round(attainment)}%)`}`,
      fontSize: theme.typography.axisSize,
      fontFamily: theme.typography.mono,
      fill: 'var(--cc-muted)',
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
      chartType: 'bullet',
      valueTicks: [],
      seriesCount: dataset.series.length,
      zeroBaseline: true,
    }),
  };
}

export const bullet: ChartDefinition = {
  kind: 'bullet',
  name: 'Bullet',
  intent: 'Track actual performance against a target on a compact horizontal track.',
  family: 'comparison',
  minSeries: 2,
  maxSeries: 3,
  preferredHeight: (dataset) =>
    Math.max(280, 82 + dataset.categories.length * 44),
  render,
};

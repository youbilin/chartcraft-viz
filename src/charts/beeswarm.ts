/**
 * Beeswarm — distribution without a histogram's binning bias.
 *
 * Points are placed on a jittered column per category, pushed sideways just far
 * enough to avoid overlap. The median rule keeps the central tendency explicit.
 */

import { buildManifest, createScene } from '../render/scene.ts';
import { computeFrame } from '../render/layout.ts';
import type { ChartDefinition, ChartRenderInput, ChartRenderResult } from '../render/types.ts';
import { formatValue, formatTick, niceDomain, band } from '../core/scale.ts';
import { escapeXml } from '../core/html.ts';
import { boxesOverlap, wrapLabel } from '../core/text-metrics.ts';

interface Placed {
  x: number;
  y: number;
  value: number;
  category: string;
  seriesName: string;
  radius: number;
}

function render(input: ChartRenderInput): ChartRenderResult {
  const { dataset, theme } = input;
  const width = input.width;
  const height = input.height;

  const frame = computeFrame({
    canvasWidth: width,
    canvasHeight: height,
    leftPad: 64,
    rightPad: 30,
    topPad: 22,
    bottomPad: 60,
  });

  const allValues = dataset.series.flatMap((series) =>
    series.points.map((point) => point.value).filter((value): value is number => value !== null),
  );

  const { domain, ticks } = niceDomain(Math.min(...allValues), Math.max(...allValues), {
    count: 5,
    includeZero: false,
    padRatio: 0.16,
  });

  const yScale = (value: number): number =>
    frame.bottom - ((value - domain[0]) / (domain[1] - domain[0] || 1)) * frame.innerHeight;

  const xBand = band(dataset.categories, [frame.left, frame.right], 0.3, 0.14);
  const radius = Math.max(3, Math.min(8, 260 / Math.max(6, allValues.length)));
  const spacing = radius * 1.8;

  const scene = createScene();
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : 1;

  for (const tick of ticks) {
    const y = yScale(tick);
    scene.line({
      x1: frame.left,
      y1: y,
      x2: frame.right,
      y2: y,
      stroke: 'var(--cc-grid)',
      strokeWidth: 1,
      className: 'grid',
    });
    scene.text({
      x: frame.left - 12,
      y: y + theme.typography.axisSize * 0.36,
      text: formatTick(tick, step),
      fontSize: theme.typography.axisSize,
      fontFamily: theme.typography.mono,
      fill: 'var(--cc-muted)',
      anchor: 'end',
      role: 'y-tick',
    });
  }

  const placed: Placed[] = [];

  dataset.series.forEach((series, seriesIdx) => {
    for (const point of series.points) {
      if (point.value === null) continue;
      const centerX = xBand.center(point.category);
      const y = yScale(point.value);

      // Find the nearest free offset on this row (zig-zag outward).
      let offset = 0;
      const maxSteps = 14;
      for (let stepIdx = 0; stepIdx < maxSteps; stepIdx += 1) {
        const candidate = stepIdx === 0 ? 0 : (stepIdx % 2 === 1 ? 1 : -1) * Math.ceil(stepIdx / 2) * spacing;
        const box = {
          x0: centerX + candidate - radius,
          y0: y - radius,
          x1: centerX + candidate + radius,
          y1: y + radius,
          label: point.category,
        };
        const clash = placed.some((other) =>
          boxesOverlap(box, {
            x0: other.x - other.radius,
            y0: other.y - other.radius,
            x1: other.x + other.radius,
            y1: other.y + other.radius,
            label: other.category,
          }),
        );
        if (!clash) {
          offset = candidate;
          break;
        }
        offset = candidate;
      }

      const x = centerX + offset;
      placed.push({ x, y, value: point.value, category: point.category, seriesName: series.name, radius });

      scene.circle({
        cx: x,
        cy: y,
        r: radius,
        fill: `var(--cc-series-${(seriesIdx % 6) + 1})`,
        opacity: 0.82,
        stroke: 'var(--cc-paper)',
        strokeWidth: 1,
        role: 'beeswarm-dot',
      });

      const tip = `${point.category} · ${series.name}\n${formatValue(point.value)}`;
      scene.raw(
        `<circle class="hit" cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${(radius + 4).toFixed(2)}" fill="transparent" data-tip="${escapeXml(tip)}"/>`,
      );
    }

    // Median rule per category, drawn only for the first series to stay quiet.
    if (seriesIdx === 0) {
      dataset.categories.forEach((category) => {
        const values = placed
          .filter((item) => item.category === category && item.seriesName === series.name)
          .map((item) => item.value)
          .sort((a, b) => a - b);
        if (values.length < 3) return;
        const median = values[Math.floor(values.length / 2)];
        const centerX = xBand.center(category);
        scene.line({
          x1: centerX - Math.min(18, xBand.bandwidth / 2),
          y1: yScale(median),
          x2: centerX + Math.min(18, xBand.bandwidth / 2),
          y2: yScale(median),
          stroke: 'var(--cc-ink)',
          strokeWidth: 1.6,
          opacity: 0.55,
          role: 'median-rule',
        });
      });
    }
  });

  const bandWidth = xBand.bandwidth;
  dataset.categories.forEach((category) => {
    const lines = wrapLabel(category, bandWidth, theme.typography.axisSize, 2);
    lines.forEach((line, lineIdx) => {
      scene.text({
        x: xBand.center(category),
        y: frame.bottom + theme.typography.axisSize + 14 + lineIdx * theme.typography.axisSize * 1.2,
        text: line,
        fontSize: theme.typography.axisSize,
        fontFamily: theme.typography.body,
        fill: 'var(--cc-muted)',
        anchor: 'middle',
        role: 'x-category',
      });
    });
  });

  return {
    scene,
    viewBox: [0, 0, width, height],
    manifest: buildManifest({
      scene,
      viewBox: [0, 0, width, height],
      chartType: 'beeswarm',
      valueTicks: ticks,
      seriesCount: dataset.series.length,
      zeroBaseline: false,
    }),
  };
}

export const beeswarm: ChartDefinition = {
  kind: 'beeswarm',
  name: 'Beeswarm',
  intent: 'Show a full distribution per category without losing individual observations.',
  family: 'distribution',
  minSeries: 1,
  maxSeries: 4,
  preferredHeight: () => 460,
  render,
};

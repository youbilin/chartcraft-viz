/**
 * Annotated line — the flagship trend template.
 *
 * Direct end-of-line labels instead of a legend, one restrained accent, and
 * optional editorial callouts pinned to specific categories.
 */

import { niceDomain, band, formatValue } from '../core/scale.ts';
import { buildManifest, createScene, straightPath } from '../render/scene.ts';
import { computeFrame, drawAxis, drawCategoryAxis } from '../render/layout.ts';
import type { ChartDefinition, ChartRenderInput, ChartRenderResult } from '../render/types.ts';
import { measureText } from '../core/text-metrics.ts';
import { escapeXml } from '../core/html.ts';

function render(input: ChartRenderInput): ChartRenderResult {
  const { dataset, theme, annotations } = input;
  const width = input.width;
  const height = input.height;

  const frame = computeFrame({
    canvasWidth: width,
    canvasHeight: height,
    leftPad: 60,
    rightPad: 132,
    topPad: 24,
    bottomPad: 54,
  });

  const values = dataset.series.flatMap((s) =>
    s.points.map((p) => p.value).filter((v): v is number => v !== null),
  );
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const includesZero = rawMin >= 0 && rawMin / rawMax < 0.35;
  const { domain, ticks } = niceDomain(rawMin, rawMax, {
    count: 5,
    includeZero: includesZero,
    padRatio: 0.1,
  });

  const yScale = (value: number): number =>
    frame.bottom - ((value - domain[0]) / (domain[1] - domain[0] || 1)) * frame.innerHeight;

  const xBand = band(dataset.categories, [frame.left, frame.right], 0, 0.02);
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : 1;

  const scene = createScene();
  drawAxis(scene, { theme, frame, ticks, scale: yScale, orientation: 'left', step });
  drawCategoryAxis(scene, theme, frame, dataset.categories, (label) => xBand.center(label), {
    maxLabelWidth: 76,
  });

  // ---------- series ----------
  dataset.series.forEach((series, seriesIndex) => {
    const color = `var(--cc-series-${(seriesIndex % 6) + 1})`;
    const points = series.points
      .filter((point) => point.value !== null)
      .map((point) => ({
        x: xBand.center(point.category),
        y: yScale(point.value as number),
        point,
      }));
    if (points.length === 0) return;

    scene.path({
      d: straightPath(points),
      stroke: color,
      strokeWidth: seriesIndex === 0 ? 2.6 : 1.9,
      opacity: seriesIndex === 0 ? 1 : 0.92,
      role: 'series-line',
    });

    for (const { x, y, point } of points) {
      scene.circle({
        cx: x,
        cy: y,
        r: seriesIndex === 0 ? 4.4 : 3.4,
        fill: 'var(--cc-paper)',
        stroke: color,
        strokeWidth: 2,
        role: 'series-dot',
      });
      const tip = `${point.category} · ${series.name}: ${formatValue(point.value as number)}`;
      scene.raw(
        `<circle class="hit" cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="14" fill="transparent" data-tip="${escapeXml(tip)}"/>`,
      );
    }

    // Direct label at the endpoint replaces a legend entirely.
    const last = points[points.length - 1];
    scene.text({
      x: last.x + 12,
      y: last.y - 1,
      text: series.name,
      fontSize: theme.typography.labelSize,
      fontWeight: 600,
      fontFamily: theme.typography.body,
      fill: color,
      role: 'series-label',
      className: 'series-label',
    });
    scene.text({
      x: last.x + 12,
      y: last.y + theme.typography.labelSize + 1,
      text: formatValue(last.point.value as number),
      fontSize: theme.typography.axisSize,
      fontFamily: theme.typography.mono,
      fill: 'var(--cc-muted)',
      role: 'series-value',
    });
  });

  // ---------- annotations ----------
  if (annotations.length > 0 && dataset.series[0]) {
    const primary = dataset.series[0];
    annotations.slice(0, 3).forEach((annotation, idx) => {
      const point = primary.points.find((p) => p.category === annotation.category);
      if (!point || point.value === null) return;

      const x = xBand.center(point.category);
      const y = yScale(point.value);
      const above = idx % 2 === 0;
      const labelY = above ? y - 22 : y + 38;

      scene.line({
        x1: x,
        y1: above ? y - 8 : y + 8,
        x2: x,
        y2: above ? labelY + 4 : labelY - 13,
        stroke: 'var(--cc-ink)',
        strokeWidth: 1,
        opacity: 0.4,
        dash: '2 3',
      });

      const labelWidth = measureText(annotation.text, {
        fontSize: theme.typography.labelSize,
        fontWeight: 600,
      });
      const anchor: 'start' | 'middle' | 'end' =
        x + labelWidth / 2 > frame.right ? 'end' : x - labelWidth / 2 < frame.left ? 'start' : 'middle';
      const textX = anchor === 'end' ? x + 4 : anchor === 'start' ? x - 4 : x;

      scene.text({
        x: textX,
        y: labelY,
        text: annotation.text,
        fontSize: theme.typography.labelSize,
        fontWeight: 600,
        fontFamily: theme.typography.body,
        fill: 'var(--cc-ink)',
        anchor,
        role: 'annotation',
      });
    });
  }

  return {
    scene,
    viewBox: [0, 0, width, height],
    manifest: buildManifest({
      scene,
      viewBox: [0, 0, width, height],
      chartType: 'annotated-line',
      valueTicks: ticks,
      seriesCount: dataset.series.length,
      zeroBaseline: includesZero,
    }),
  };
}

export const annotatedLine: ChartDefinition = {
  kind: 'annotated-line',
  name: 'Annotated Line',
  intent: 'Show a trajectory over time and call out the inflection points that matter.',
  family: 'trend',
  minSeries: 1,
  maxSeries: 3,
  preferredHeight: () => 430,
  render,
};

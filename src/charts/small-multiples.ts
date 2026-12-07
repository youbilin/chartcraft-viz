/**
 * Small multiples — one mini panel per category, shared scale.
 *
 * The only honest way to show many series: each panel is small, but the axes are
 * identical, so comparing panel to panel is valid and no legend is needed.
 */

import { buildManifest, createScene, straightPath } from '../render/scene.ts';
import { computeFrame } from '../render/layout.ts';
import type { ChartDefinition, ChartRenderInput, ChartRenderResult } from '../render/types.ts';
import { formatTick, niceDomain } from '../core/scale.ts';
import { textBox, truncate } from '../core/text-metrics.ts';
import { escapeXml } from '../core/html.ts';

function render(input: ChartRenderInput): ChartRenderResult {
  const { dataset, theme } = input;
  const width = input.width;
  const height = input.height;
  const count = dataset.series.length;

  // Never leave a hole in the grid: 1–3 panels sit in one row, 4 in a 2×2,
  // 5–6 in a 3×2, and anything larger keeps three columns.
  const cols = count <= 3 ? count : count <= 4 ? 2 : 3;
  const rowsCount = Math.ceil(count / cols);

  const outer = computeFrame({ canvasWidth: width, canvasHeight: height, leftPad: 54, rightPad: 18, topPad: 14, bottomPad: 34 });
  const gutterX = 22;
  const gutterY = 34;
  const panelW = (outer.innerWidth - gutterX * (cols - 1)) / cols;
  const panelH = (outer.innerHeight - gutterY * (rowsCount - 1)) / rowsCount;
  // A partially filled last row is centred, not left-aligned with a hole.
  const rowCount = (rowIdx: number): number => {
    const remaining = count - rowIdx * cols;
    return Math.min(cols, Math.max(0, remaining));
  };

  const values = dataset.series.flatMap((series) =>
    series.points.map((point) => point.value).filter((value): value is number => value !== null),
  );
  const { domain, ticks } = niceDomain(Math.min(...values), Math.max(...values), {
    count: 4,
    includeZero: Math.min(...values) >= 0,
    padRatio: 0.12,
  });

  const yScale = (value: number, top: number, bottom: number): number =>
    bottom - ((value - domain[0]) / (domain[1] - domain[0] || 1)) * (bottom - top);

  const scene = createScene();
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : 1;

  dataset.series.forEach((series, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const itemsInRow = rowCount(row);
    const rowWidth = itemsInRow * panelW + (itemsInRow - 1) * gutterX;
    const rowOffset = (outer.innerWidth - rowWidth) / 2;
    const x0 = outer.left + rowOffset + col * (panelW + gutterX);
    const y0 = outer.top + row * (panelH + gutterY);
    const innerTop = y0 + 24;
    const innerBottom = y0 + panelH;

    scene.text({
      x: x0,
      y: y0 + 12,
      text: truncate(series.name, panelW, theme.typography.labelSize),
      fontSize: theme.typography.labelSize,
      fontFamily: theme.typography.body,
      fontWeight: 600,
      fill: 'var(--cc-ink)',
      role: 'panel-title',
    });

    scene.line({
      x1: x0,
      y1: innerTop,
      x2: x0,
      y2: innerBottom,
      stroke: 'var(--cc-grid)',
      strokeWidth: 1,
    });
    scene.line({
      x1: x0,
      y1: innerBottom,
      x2: x0 + panelW,
      y2: innerBottom,
      stroke: 'var(--cc-grid)',
      strokeWidth: 1,
    });

    // Shared tick marks: only the leftmost column gets numbers, but all get lines.
    ticks.forEach((tick, tickIdx) => {
      const y = yScale(tick, innerTop, innerBottom);
      if (tick !== 0) {
        scene.line({
          x1: x0,
          y1: y,
          x2: x0 + panelW,
          y2: y,
          stroke: 'var(--cc-grid)',
          strokeWidth: 1,
          opacity: 0.7,
        });
      }
      if (col === 0 && tickIdx % 2 === 0) {
        scene.text({
          x: x0 - 6,
          y: y + theme.typography.axisSize * 0.34,
          text: formatTick(tick, step),
          fontSize: theme.typography.axisSize,
          fontFamily: theme.typography.mono,
          fill: 'var(--cc-muted)',
          anchor: 'end',
          role: 'y-tick',
        });
      }
    });

    const stepX = panelW / Math.max(1, series.points.length - 1 || 1);
    const points = series.points
      .filter((point) => point.value !== null)
      .map((point, pointIdx) => ({
        x: x0 + (series.points.length === 1 ? panelW / 2 : pointIdx * stepX),
        y: yScale(point.value as number, innerTop, innerBottom),
        point,
      }));

    if (points.length === 0) return;

    scene.path({
      d: straightPath(points),
      stroke: `var(--cc-series-${(idx % 6) + 1})`,
      strokeWidth: 2,
      role: 'series-line',
    });

    const last = points[points.length - 1];
    scene.circle({
      cx: last.x,
      cy: last.y,
      r: 3.4,
      fill: `var(--cc-series-${(idx % 6) + 1})`,
      role: 'series-dot',
    });

    points.forEach(({ x, y, point }) => {
      const tip = `${series.name}\n${point.category}: ${point.value}`;
      scene.raw(
        `<circle class="hit" cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="10" fill="transparent" data-tip="${escapeXml(tip)}"/>`,
      );
      void y;
    });

    // First and last category labels only, to avoid crowding.
    if (row === rowsCount - 1) {
      const firstCategory = series.points[0]?.category ?? '';
      const lastCategory = series.points[series.points.length - 1]?.category ?? '';
      const boxA = textBox(firstCategory, { fontSize: theme.typography.axisSize }, x0, innerBottom + 14, 'start');
      const boxB = textBox(lastCategory, { fontSize: theme.typography.axisSize }, x0 + panelW, innerBottom + 14, 'end');
      scene.text({
        x: x0,
        y: innerBottom + 14,
        text: firstCategory,
        fontSize: theme.typography.axisSize,
        fontFamily: theme.typography.mono,
        fill: 'var(--cc-muted)',
        role: 'x-tick',
      });
      if (boxB.x0 > boxA.x1 + 8) {
        scene.text({
          x: x0 + panelW,
          y: innerBottom + 14,
          text: lastCategory,
          fontSize: theme.typography.axisSize,
          fontFamily: theme.typography.mono,
          fill: 'var(--cc-muted)',
          anchor: 'end',
          role: 'x-tick',
        });
      }
    }
  });

  return {
    scene,
    viewBox: [0, 0, width, height],
    manifest: buildManifest({
      scene,
      viewBox: [0, 0, width, height],
      chartType: 'small-multiples',
      valueTicks: ticks,
      seriesCount: count,
      zeroBaseline: Math.min(...values) >= 0,
    }),
  };
}

export const smallMultiples: ChartDefinition = {
  kind: 'small-multiples',
  name: 'Small Multiples',
  intent: 'Compare the shape of many series side by side on one shared scale.',
  family: 'trend',
  minSeries: 2,
  maxSeries: 12,
  preferredHeight: (dataset) => {
    const panels = dataset.series.length;
    const cols = panels <= 3 ? panels : panels <= 4 ? 2 : 3;
    const rows = Math.ceil(panels / cols);
    // One row of panels reads best at ~230px tall; each extra row adds 190px.
    return Math.max(300, 84 + rows * 190 + (rows - 1) * 26);
  },
  render,
};

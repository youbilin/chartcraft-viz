/**
 * Heatmap matrix — two categorical dimensions plus intensity.
 *
 * Every cell carries its value as text: colour is the second read, never the
 * only one. That keeps the chart usable in grayscale print and by readers with
 * any form of colour-vision deficiency.
 */

import { buildManifest, createScene } from '../render/scene.ts';
import { computeFrame } from '../render/layout.ts';
import type { ChartDefinition, ChartRenderInput, ChartRenderResult } from '../render/types.ts';
import { measureText, truncate, textBox, reserveWidth } from '../core/text-metrics.ts';
import { escapeXml } from '../core/html.ts';
import { linear } from '../core/scale.ts';
import { mixHex, readableInk } from '../core/color.ts';

function render(input: ChartRenderInput): ChartRenderResult {
  const { dataset, theme } = input;
  const width = input.width;
  const height = input.height;

  const rows = dataset.categories;
  const columns = dataset.series;
  const rowLabelWidth = Math.min(
    190,
    Math.max(...rows.map((label) => reserveWidth(label, { fontSize: theme.typography.labelSize }))) + 10,
  );
  const columnLabelWidth = Math.max(
    ...columns.map((column) => measureText(column.name, { fontSize: theme.typography.axisSize })),
  );

  const frame = computeFrame({
    canvasWidth: width,
    canvasHeight: height,
    leftPad: Math.min(240, rowLabelWidth + 26),
    rightPad: 38,
    topPad: Math.min(120, columnLabelWidth + 48),
    bottomPad: 46,
  });

  const values = columns.flatMap((column) =>
    column.points.map((point) => point.value).filter((value): value is number => value !== null),
  );
  const min = Math.min(...values);
  const max = Math.max(...values);
  const intensity = linear([min, max], [0.06, 1]);

  const cellW = frame.innerWidth / Math.max(1, rows.length);
  const cellH = frame.innerHeight / Math.max(1, columns.length);
  const gap = 2;

  const scene = createScene();
  const paper = theme.colors.paper;
  const accent = theme.colors.accent;

  columns.forEach((column, colIdx) => {
    const y = frame.top + colIdx * cellH;

    scene.text({
      x: frame.left - 12,
      y: y + cellH / 2 + theme.typography.axisSize * 0.36,
      text: truncate(column.name, rowLabelWidth, theme.typography.axisSize),
      fontSize: theme.typography.axisSize,
      fontFamily: theme.typography.body,
      fill: 'var(--cc-ink)',
      anchor: 'end',
      role: 'row-label',
    });

    rows.forEach((row, rowIdx) => {
      const point = column.points.find((item) => item.category === row);
      const value = point?.value ?? null;
      const x = frame.left + rowIdx * cellW;
      const ratio = value === null ? 0 : intensity(value);
      const fill = value === null ? 'var(--cc-grid)' : mixHex(paper, accent, ratio);
      const ink = value === null ? theme.colors.muted : readableInk(fill, theme.colors.paper, theme.colors.ink);

      scene.rect({
        x: x + gap / 2,
        y: y + gap / 2,
        w: Math.max(2, cellW - gap),
        h: Math.max(2, cellH - gap),
        fill,
        role: 'heat-cell',
        className: 'heat-cell',
      });

      if (value !== null) {
        scene.text({
          x: x + cellW / 2,
          y: y + cellH / 2 + theme.typography.axisSize * 0.36,
          text: formatCell(value),
          fontSize: Math.min(theme.typography.axisSize, Math.max(9, cellW * 0.18)),
          fontFamily: theme.typography.mono,
          fill: ink,
          anchor: 'middle',
          role: 'value-label',
        });
      }

      const tip = `${row} · ${column.name}\n${value === null ? 'no data' : formatCell(value)}`;
      scene.raw(
        `<rect class="hit" x="${(x + gap / 2).toFixed(2)}" y="${(y + gap / 2).toFixed(2)}" width="${Math.max(2, cellW - gap).toFixed(2)}" height="${Math.max(2, cellH - gap).toFixed(2)}" fill="transparent" data-tip="${escapeXml(tip)}"/>`,
      );
    });
  });

  // Column headers sit above the grid, rotated 0 but shortened to the cell width.
  rows.forEach((row, rowIdx) => {
    const x = frame.left + rowIdx * cellW + cellW / 2;
    const label = truncate(row, Math.max(46, cellW * 0.94), theme.typography.axisSize);
    scene.text({
      x,
      y: frame.top - 12,
      text: label,
      fontSize: theme.typography.axisSize,
      fontFamily: theme.typography.body,
      fill: 'var(--cc-muted)',
      anchor: 'middle',
      role: 'column-label',
    });
  });

  return {
    scene,
    viewBox: [0, 0, width, height],
    manifest: buildManifest({
      scene,
      viewBox: [0, 0, width, height],
      chartType: 'heatmap',
      valueTicks: [],
      seriesCount: columns.length,
      zeroBaseline: false,
    }),
  };
}

function formatCell(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1000) return `${Math.round(value / 100) / 10}k`;
  if (abs >= 100) return String(Math.round(value));
  if (abs >= 10) return String(Number(value.toFixed(1)));
  return String(Number(value.toFixed(2)));
}

export const heatmap: ChartDefinition = {
  kind: 'heatmap',
  name: 'Heatmap Matrix',
  intent: 'Reveal intensity patterns across two categorical dimensions at once.',
  family: 'distribution',
  minSeries: 2,
  maxSeries: 12,
  preferredHeight: (dataset) => Math.max(320, 110 + dataset.categories.length * 26),
  render,
};

export { textBox };

/**
 * Publication data table — when the exact numbers matter more than the shape.
 *
 * Right-aligned tabular numerals, a subtle zebra that survives printing, an
 * inline magnitude bar so the eye can still rank rows, and a highlighted
 * best-in-column value.
 */

import { buildManifest, createScene } from '../render/scene.ts';
import { computeFrame } from '../render/layout.ts';
import type { ChartDefinition, ChartRenderInput, ChartRenderResult } from '../render/types.ts';
import { formatValue } from '../core/scale.ts';
import { measureText, truncate, reserveWidth } from '../core/text-metrics.ts';
import { escapeXml } from '../core/html.ts';

function render(input: ChartRenderInput): ChartRenderResult {
  const { dataset, theme } = input;
  const width = input.width;
  const height = input.height;

  // The label column takes the width the longest label actually needs, capped so
  // a single long category cannot starve the value columns.
  const widestLabel = Math.max(
    ...dataset.categories.map((label) => reserveWidth(label, { fontSize: theme.typography.labelSize })),
  );
  // Label column: enough for the widest label, capped so values keep room.
  const firstColumnWidth = Math.max(
    120,
    Math.min(width * 0.38, widestLabel + 24),
  );

  const outer = computeFrame({ canvasWidth: width, canvasHeight: height, leftPad: 20, rightPad: 20, topPad: 26, bottomPad: 24 });
  const valueColumns = dataset.series;
  const rowHeight = Math.min(34, Math.max(22, (outer.innerHeight - 34) / Math.max(1, dataset.categories.length)));
  const columnGap = 12;
  const valueAreaWidth = outer.innerWidth - firstColumnWidth - columnGap * valueColumns.length;
  const valueColWidth = Math.max(64, valueAreaWidth / Math.max(1, valueColumns.length));

  const scene = createScene();
  const headerY = outer.top + 14;

  scene.text({
    x: outer.left,
    y: headerY,
    text: dataset.categoryColumn,
    fontSize: theme.typography.axisSize,
    fontFamily: theme.typography.mono,
    fontWeight: 600,
    fill: 'var(--cc-muted)',
    role: 'table-header',
  });

  valueColumns.forEach((column, idx) => {
    const x = outer.left + firstColumnWidth + idx * (valueColWidth + columnGap) + valueColWidth;
    scene.text({
      x,
      y: headerY,
      text: truncate(column.name, valueColWidth, theme.typography.axisSize),
      fontSize: theme.typography.axisSize,
      fontFamily: theme.typography.mono,
      fontWeight: 600,
      fill: 'var(--cc-muted)',
      anchor: 'end',
      role: 'table-header',
    });
  });

  scene.line({
    x1: outer.left,
    y1: headerY + 10,
    x2: outer.left + outer.innerWidth,
    y2: headerY + 10,
    stroke: 'var(--cc-ink)',
    strokeWidth: 1.5,
    opacity: 0.7,
  });

  const maxPerColumn = valueColumns.map((column) =>
    Math.max(
      ...column.points
        .map((point) => point.value)
        .filter((value): value is number => value !== null),
      Number.NEGATIVE_INFINITY,
    ),
  );

  dataset.categories.forEach((category, rowIdx) => {
    const y = headerY + 22 + rowIdx * rowHeight;
    const baseline = y + rowHeight * 0.72;

    if (rowIdx % 2 === 1) {
      scene.rect({
        x: outer.left - 8,
        y: y + 2,
        w: outer.innerWidth + 16,
        h: rowHeight,
        fill: 'var(--cc-surface)',
        opacity: 0.7,
        role: 'table-zebra',
      });
    }

    scene.text({
      x: outer.left,
      y: baseline,
      text: truncate(category, firstColumnWidth - 6, theme.typography.labelSize),
      fontSize: theme.typography.labelSize,
      fontFamily: theme.typography.body,
      fill: 'var(--cc-ink)',
      role: 'table-cell',
    });

    valueColumns.forEach((column, colIdx) => {
      const cellX = outer.left + firstColumnWidth + colIdx * (valueColWidth + columnGap);
      const value = column.points.find((point) => point.category === category)?.value ?? null;

      if (value !== null && maxPerColumn[colIdx] > 0 && maxPerColumn[colIdx] !== Number.NEGATIVE_INFINITY) {
        const ratio = Math.max(0, Math.min(1, value / maxPerColumn[colIdx]));
        // Anchor the bar to the right edge so it terminates exactly under the
        // number it encodes instead of floating in the middle of the column.
        // Reserve the number's own width so the bar never runs under the digits.
        const numberWidth = measureText(formatValue(value), {
          fontSize: theme.typography.labelSize,
          fontWeight: 600,
        });
        const trackWidth = Math.max(0, valueColWidth - numberWidth - 8);
        scene.rect({
          x: cellX + valueColWidth - numberWidth - 8 - trackWidth * ratio,
          y: baseline - rowHeight * 0.30,
          w: Math.max(0, trackWidth * ratio),
          h: rowHeight * 0.26,
          fill: `var(--cc-series-${(colIdx % 6) + 1})`,
          opacity: 0.16,
          role: 'table-bar',
        });
      }

      scene.text({
        x: cellX + valueColWidth,
        y: baseline,
        text: value === null ? '—' : formatValue(value),
        fontSize: theme.typography.labelSize,
        fontFamily: theme.typography.mono,
        fontWeight: value !== null && value === maxPerColumn[colIdx] ? 600 : 400,
        fill: value !== null && value === maxPerColumn[colIdx] ? 'var(--cc-ink)' : 'var(--cc-muted)',
        anchor: 'end',
        role: 'table-cell',
      });

      const tip = `${category}\n${column.name}: ${value === null ? 'no data' : formatValue(value)}`;
      scene.raw(
        `<rect class="hit" x="${cellX.toFixed(2)}" y="${(y + 2).toFixed(2)}" width="${valueColWidth.toFixed(2)}" height="${rowHeight.toFixed(2)}" fill="transparent" data-tip="${escapeXml(tip)}"/>`,
      );
    });
  });

  const tableBottom = headerY + 22 + dataset.categories.length * rowHeight;
  scene.line({
    x1: outer.left,
    y1: tableBottom + 6,
    x2: outer.left + outer.innerWidth,
    y2: tableBottom + 6,
    stroke: 'var(--cc-grid)',
    strokeWidth: 1,
  });

  return {
    scene,
    viewBox: [0, 0, width, height],
    manifest: buildManifest({
      scene,
      viewBox: [0, 0, width, height],
      chartType: 'data-table',
      valueTicks: [],
      seriesCount: valueColumns.length,
      zeroBaseline: false,
    }),
  };
}

export const dataTable: ChartDefinition = {
  kind: 'data-table',
  name: 'Publication Table',
  intent: 'Deliver exact values with editorial formatting when precision beats shape.',
  family: 'comparison',
  minSeries: 1,
  maxSeries: 8,
  preferredHeight: (dataset) => Math.max(220, 110 + dataset.categories.length * Math.max(22, Math.min(34, 420 / Math.max(1, dataset.categories.length)))),
  render,
};

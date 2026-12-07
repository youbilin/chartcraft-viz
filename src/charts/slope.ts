/**
 * Slope — two periods, many categories, one story: who moved and by how much.
 *
 * The left column shows the category name only; the right column shows the name
 * and its new value. Labels are de-collided vertically before they are drawn, so
 * crossings can never produce unreadable stacks.
 */

import { niceDomain, formatValue } from '../core/scale.ts';
import { buildManifest, createScene } from '../render/scene.ts';
import { computeFrame, drawAxis } from '../render/layout.ts';
import type { ChartDefinition, ChartRenderInput, ChartRenderResult } from '../render/types.ts';
import { measureText, reserveWidth, truncate } from '../core/text-metrics.ts';
import { escapeXml } from '../core/html.ts';
import { rankedPoints } from '../core/dataset.ts';

interface Slot {
  y: number;
  labelY: number;
}

/**
 * Push label baselines apart so consecutive labels keep `minGap` px.
 * Preserves ordering, minimises total displacement (classic one-pass sweep).
 */
function decollide(items: Slot[], minGap: number, top: number, bottom: number): void {
  const sorted = [...items].sort((a, b) => a.y - b.y);
  for (const item of sorted) item.labelY = item.y;

  for (let i = 1; i < sorted.length; i += 1) {
    const gap = sorted[i].labelY - sorted[i - 1].labelY;
    if (gap < minGap) sorted[i].labelY = sorted[i - 1].labelY + minGap;
  }

  // If the stack overflowed the frame, push back up from the bottom.
  const overflow = sorted.length > 0 ? sorted[sorted.length - 1].labelY - bottom : 0;
  if (overflow > 0) {
    for (let i = sorted.length - 1; i >= 0; i -= 1) {
      sorted[i].labelY -= overflow;
      if (i > 0 && sorted[i].labelY - sorted[i - 1].labelY >= minGap) break;
    }
  }
  for (const item of sorted) item.labelY = Math.max(top, Math.min(bottom, item.labelY));
}

function render(input: ChartRenderInput): ChartRenderResult {
  const { dataset, theme } = input;
  if (dataset.series.length < 2) {
    throw new Error('slope needs exactly two series (two periods). Provide two value columns.');
  }

  const [startSeries, endSeries] = dataset.series;
  const width = input.width;
  const height = input.height;

  const ordered = rankedPoints(startSeries).filter((point) => point.value !== null);
  const names = ordered.map((point) => point.category);

  const labelSize = theme.typography.labelSize + 1;
  const leftLabelWidth = Math.max(
    ...names.map((name) => reserveWidth(name, { fontSize: labelSize })),
  );
  // These two columns sit directly beside each other, so their width must be
  // *reserved* (with the cross-platform font factor), not merely estimated —
  // otherwise a fallback serif on Linux widens the name into the value.
  const rightNameWidth = Math.max(
    ...names.map((name) => reserveWidth(name, { fontSize: labelSize })),
  );
  const rightValueWidth = Math.max(...names.map((name) =>
    reserveWidth(formatValue(endSeries.points.find((p) => p.category === name)?.value ?? 0), {
      fontSize: theme.typography.axisSize + 1,
      fontWeight: 600,
    }),
  ));
  const rightLabelWidth = rightNameWidth + rightValueWidth + 34;

  const frame = computeFrame({
    canvasWidth: width,
    canvasHeight: height,
    // Extra 48px gutter so category labels never share the axis-tick column.
    leftPad: Math.min(320, Math.max(186, leftLabelWidth + 78)),
    rightPad: Math.min(420, Math.max(170, rightNameWidth + rightValueWidth + 44)),
    topPad: 34,
    bottomPad: 62,
  });

  const values = [...startSeries.points, ...endSeries.points]
    .map((point) => point.value)
    .filter((value): value is number => value !== null);
  const { domain, ticks } = niceDomain(Math.min(...values), Math.max(...values), {
    count: 4,
    includeZero: false,
    padRatio: 0.16,
  });

  const yScale = (value: number): number =>
    frame.bottom - ((value - domain[0]) / (domain[1] - domain[0] || 1)) * frame.innerHeight;

  const xStart = frame.left;
  const xEnd = frame.right;

  const scene = createScene();
  drawAxis(scene, {
    theme,
    frame,
    ticks,
    scale: yScale,
    orientation: 'left',
    step: ticks.length > 1 ? ticks[1] - ticks[0] : 1,
    zeroLine: false,
  });

  // Slots for the two label columns, then de-collide each column independently.
  const minGap = labelSize * 1.9;
  const leftSlots: Slot[] = [];
  const rightSlots: Slot[] = [];
  const byName = new Map<string, { before: number; after: number }>();

  for (const name of names) {
    const before = startSeries.points.find((point) => point.category === name)?.value ?? null;
    const after = endSeries.points.find((point) => point.category === name)?.value ?? null;
    if (before === null || after === null) continue;
    byName.set(name, { before, after });
    leftSlots.push({ y: yScale(before), labelY: yScale(before) });
    rightSlots.push({ y: yScale(after), labelY: yScale(after) });
  }

  decollide(leftSlots, minGap, frame.top, frame.bottom);
  decollide(rightSlots, minGap, frame.top, frame.bottom);

  // Period headers.
  // Period headers are the two series names: for a slope the columns *are* the
  // periods ("2021" / "2026"), not the categories.
  for (const [x, label] of [
    [xStart, startSeries.name],
    [xEnd, endSeries.name],
  ] as [number, string][]) {
    scene.text({
      x,
      y: frame.bottom + 38,
      text: label,
      fontSize: theme.typography.labelSize,
      fontFamily: theme.typography.body,
      fontWeight: 600,
      fill: 'var(--cc-ink)',
      anchor: 'middle',
      role: 'period-label',
    });
  }

  let slotIdx = 0;
  for (const name of names) {
    const pair = byName.get(name);
    if (!pair) continue;
    const leftSlot = leftSlots[slotIdx];
    const rightSlot = rightSlots[slotIdx];
    slotIdx += 1;

    const y0 = yScale(pair.before);
    const y1 = yScale(pair.after);
    const rising = pair.after >= pair.before;
    const color = rising ? 'var(--cc-positive)' : 'var(--cc-negative)';
    const delta = pair.after - pair.before;
    const tip = `${name}\n${startSeries.name}: ${formatValue(pair.before)}\n${endSeries.name}: ${formatValue(pair.after)}\nchange: ${delta >= 0 ? '+' : ''}${formatValue(delta)}`;

    scene.line({
      x1: xStart,
      y1: y0,
      x2: xEnd,
      y2: y1,
      stroke: color,
      strokeWidth: 2,
      opacity: 0.72,
      role: 'slope-line',
    });
    scene.raw(
      `<line class="hit" x1="${xStart}" y1="${y0.toFixed(2)}" x2="${xEnd}" y2="${y1.toFixed(2)}" stroke="transparent" stroke-width="14" data-tip="${escapeXml(tip)}"/>`,
    );

    scene.circle({ cx: xStart, cy: y0, r: 3.6, fill: color, role: 'slope-dot' });
    scene.circle({ cx: xEnd, cy: y1, r: 3.6, fill: color, role: 'slope-dot' });

    scene.text({
      x: xStart - 58,
      y: leftSlot.labelY + labelSize * 0.36,
      text: name,
      fontSize: labelSize,
      fontFamily: theme.typography.body,
      fill: 'var(--cc-ink)',
      anchor: 'end',
      role: 'category-label',
    });

    scene.text({
      x: xEnd + 12,
      y: rightSlot.labelY + labelSize * 0.36,
      text: name,
      fontSize: labelSize,
      fontFamily: theme.typography.body,
      fill: 'var(--cc-ink)',
      role: 'category-label',
    });
    scene.text({
      x: xEnd + 12 + rightNameWidth + 12,
      y: rightSlot.labelY + labelSize * 0.36,
      text: formatValue(pair.after),
      fontSize: theme.typography.axisSize + 1,
      fontFamily: theme.typography.mono,
      fontWeight: 600,
      fill: rising ? 'var(--cc-positive)' : 'var(--cc-negative)',
      anchor: 'start',
      role: 'value-label',
    });
  }

  return {
    scene,
    viewBox: [0, 0, width, height],
    manifest: buildManifest({
      scene,
      viewBox: [0, 0, width, height],
      chartType: 'slope',
      valueTicks: ticks,
      seriesCount: 2,
      zeroBaseline: false,
    }),
  };
}

export const slope: ChartDefinition = {
  kind: 'slope',
  name: 'Slope',
  intent: 'Show which categories gained or lost between exactly two points in time.',
  family: 'comparison',
  minSeries: 2,
  maxSeries: 2,
  preferredHeight: (dataset) => Math.max(360, 120 + dataset.categories.length * 46),
  render,
};

export { truncate };

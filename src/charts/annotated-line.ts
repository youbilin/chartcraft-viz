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
import { measureText, reserveWidth } from '../core/text-metrics.ts';
import { escapeXml } from '../core/html.ts';


/** Does segment (x1,y1)-(x2,y2) cross the axis-aligned box? */
function segmentHitsBox(
  x1: number, y1: number, x2: number, y2: number,
  left: number, top: number, right: number, bottom: number,
): boolean {
  if (Math.max(x1, x2) < left || Math.min(x1, x2) > right) return false;
  if (Math.max(y1, y2) < top || Math.min(y1, y2) > bottom) return false;

  const inside = (px: number, py: number): boolean =>
    px >= left && px <= right && py >= top && py <= bottom;
  if (inside(x1, y1) || inside(x2, y2)) return true;

  // Liang–Barsky clip of the segment against the box.
  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const edges: [number, number][] = [
    [-dx, x1 - left],
    [dx, right - x1],
    [-dy, y1 - top],
    [dy, bottom - y1],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
  }
  return true;
}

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

    // Direct label at the endpoint replaces a legend entirely. A single-series
    // chart repeats the metric name in the subtitle, so only the value is drawn.
    const last = points[points.length - 1];
    const single = dataset.series.length === 1;
    if (!single) {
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
    }
    scene.text({
      x: last.x + 12,
      y: single ? last.y + 4 : last.y + theme.typography.labelSize + 1,
      text: formatValue(last.point.value as number),
      fontSize: single ? theme.typography.labelSize : theme.typography.axisSize,
      fontWeight: single ? 600 : 400,
      fontFamily: theme.typography.mono,
      fill: single ? 'var(--cc-ink)' : 'var(--cc-muted)',
      role: 'series-value',
    });
  });

  // ---------- annotations ----------
  if (annotations.length > 0 && dataset.series[0]) {
    const primary = dataset.series[0];

    // Every plotted segment, so a note can be proven not to sit on the line.
    const segments = primary.points
      .filter((p) => p.value !== null)
      .map((p) => ({ x: xBand.center(p.category), y: yScale(p.value as number) }));
    const placed: { left: number; top: number; right: number; bottom: number }[] = [];

    annotations.slice(0, 3).forEach((annotation) => {
      const point = primary.points.find((p) => p.category === annotation.category);
      if (!point || point.value === null) return;

      const x = xBand.center(point.category);
      const y = yScale(point.value);
      const fontSize = theme.typography.labelSize;
      const labelWidth = reserveWidth(annotation.text, { fontSize, fontWeight: 600 });
      const plateW = labelWidth + 8;
      const plateH = fontSize * 1.35;
      const gap = 16;

      type Candidate = { left: number; top: number; anchor: 'start' | 'end' };
      const candidates: Candidate[] = [
        // above-right, above-left, below-right, below-left, far above, far below
        { left: x + gap, top: y - plateH - gap, anchor: 'start' },
        { left: x - gap - plateW, top: y - plateH - gap, anchor: 'start' },
        { left: x + gap, top: y + gap, anchor: 'start' },
        { left: x - gap - plateW, top: y + gap, anchor: 'start' },
        { left: x - plateW / 2, top: y - plateH - gap * 2.2, anchor: 'start' },
        { left: x - plateW / 2, top: y + gap * 2.0, anchor: 'start' },
      ];

      const fits = (c: Candidate): boolean => {
        if (c.left < frame.left - 2) return false;
        if (c.left + plateW > frame.right + 2) return false;
        if (c.top < frame.top - 6) return false;
        if (c.top + plateH > frame.bottom + 4) return false;
        for (let i = 0; i < segments.length - 1; i += 1) {
          const a = segments[i];
          const b = segments[i + 1];
          if (segmentHitsBox(a.x, a.y, b.x, b.y, c.left, c.top, c.left + plateW, c.top + plateH)) {
            return false;
          }
        }
        for (const other of placed) {
          const overlaps = !(
            c.left + plateW + 6 <= other.left ||
            other.right + 6 <= c.left ||
            c.top + plateH + 4 <= other.top ||
            other.bottom + 4 <= c.top
          );
          if (overlaps) return false;
        }
        return true;
      };

      // Best free slot; if every slot is occupied, fall back to a small offset
      // above the vertex so the note still reads as attached.
      const chosen = candidates.find(fits) ?? { left: x + gap, top: y - plateH - gap, anchor: 'start' as const };
      placed.push({ left: chosen.left, top: chosen.top, right: chosen.left + plateW, bottom: chosen.top + plateH });

      const textX = chosen.left + 4;
      const textY = chosen.top + fontSize * 1.02;

      // Leader from the vertex to the nearest plate edge.
      const leaderX = Math.max(chosen.left + 4, Math.min(chosen.left + plateW - 4, x));
      const leaderY = textY < y ? chosen.top + plateH : chosen.top;
      scene.line({
        x1: x,
        y1: textY < y ? y - 6 : y + 6,
        x2: leaderX,
        y2: leaderY,
        stroke: 'var(--cc-ink)',
        strokeWidth: 1,
        opacity: 0.4,
        dash: '2 3',
      });

      scene.rect({
        x: chosen.left - 0,
        y: chosen.top,
        w: plateW,
        h: plateH,
        fill: 'var(--cc-paper)',
        rx: 2,
        role: 'annotation-plate',
      });

      scene.text({
        x: textX,
        y: textY,
        text: annotation.text,
        fontSize,
        fontWeight: 600,
        fontFamily: theme.typography.body,
        fill: 'var(--cc-ink)',
        anchor: chosen.anchor,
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

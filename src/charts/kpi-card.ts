/**
 * KPI cards — the numeric front page.
 *
 * Each card states a value, a delta, and a sparkline drawn from the same rows as
 * the headline number, so the trend and the figure can never disagree.
 */

import { buildManifest, createScene, straightPath } from '../render/scene.ts';
import { computeFrame } from '../render/layout.ts';
import type { ChartDefinition, ChartRenderInput, ChartRenderResult } from '../render/types.ts';
import { formatValue } from '../core/scale.ts';
import { escapeXml } from '../core/html.ts';

function render(input: ChartRenderInput): ChartRenderResult {
  const { dataset, theme } = input;
  const cards = dataset.series;
  const width = input.width;
  const height = input.height;

  const outer = computeFrame({ canvasWidth: width, canvasHeight: height, leftPad: 22, rightPad: 22, topPad: 16, bottomPad: 30 });
  const cols = Math.min(cards.length, cards.length <= 2 ? cards.length : cards.length === 3 ? 3 : 4);
  const rowsCount = Math.ceil(cards.length / cols);
  const gap = 16;
  const cardW = (outer.innerWidth - gap * (cols - 1)) / cols;
  const cardH = (outer.innerHeight - gap * (rowsCount - 1)) / rowsCount;

  const scene = createScene();

  cards.forEach((card, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = outer.left + col * (cardW + gap);
    const y = outer.top + row * (cardH + gap);

    const points = card.points.filter((point) => point.value !== null);
    const latest = points[points.length - 1]?.value ?? null;
    const first = points[0]?.value ?? null;
    const delta = latest !== null && first !== null ? latest - first : null;
    const pct = delta !== null && first !== null && first !== 0 ? (delta / Math.abs(first)) * 100 : null;
    const rising = (delta ?? 0) >= 0;

    scene.rect({
      x,
      y,
      w: cardW,
      h: cardH,
      fill: 'var(--cc-surface)',
      stroke: 'var(--cc-grid)',
      strokeWidth: 1,
      rx: 2,
      role: 'kpi-card',
    });

    scene.text({
      x: x + 16,
      y: y + 26,
      text: card.name,
      fontSize: theme.typography.axisSize,
      fontFamily: theme.typography.body,
      fill: 'var(--cc-muted)',
      role: 'kpi-label',
    });

    scene.text({
      x: x + 16,
      y: y + 26 + Math.min(48, cardH * 0.28),
      text: latest === null ? '—' : formatValue(latest),
      fontSize: Math.min(40, Math.max(22, cardH * 0.24)),
      fontWeight: 600,
      fontFamily: theme.typography.display,
      fill: 'var(--cc-ink)',
      role: 'kpi-value',
    });

    if (delta !== null) {
      scene.text({
        x: x + 16,
        y: y + 26 + Math.min(48, cardH * 0.28) + 22,
        text: `${rising ? '▲' : '▼'} ${formatValue(Math.abs(delta))}${pct === null ? '' : ` (${pct >= 0 ? '+' : ''}${formatValue(pct)}%)`}`,
        fontSize: theme.typography.labelSize,
        fontFamily: theme.typography.mono,
        fill: rising ? 'var(--cc-positive)' : 'var(--cc-negative)',
        role: 'kpi-delta',
      });
    }

    // Sparkline occupies the bottom third of the card.
    if (points.length >= 2) {
      const sparkTop = y + cardH * 0.62;
      const sparkBottom = y + cardH - 16;
      const sparkLeft = x + 16;
      const sparkRight = x + cardW - 16;
      const values = points.map((point) => point.value as number);
      const min = Math.min(...values);
      const max = Math.max(...values);
      const sx = (i: number): number =>
        sparkLeft + (i / Math.max(1, points.length - 1)) * (sparkRight - sparkLeft);
      const sy = (value: number): number =>
        max === min ? (sparkTop + sparkBottom) / 2 : sparkBottom - ((value - min) / (max - min)) * (sparkBottom - sparkTop);

      scene.path({
        d: straightPath(values.map((value, i) => ({ x: sx(i), y: sy(value) }))),
        stroke: `var(--cc-series-${(idx % 6) + 1})`,
        strokeWidth: 2,
        role: 'sparkline',
      });
      scene.circle({
        cx: sx(values.length - 1),
        cy: sy(values[values.length - 1]),
        r: 3,
        fill: `var(--cc-series-${(idx % 6) + 1})`,
        role: 'sparkline-dot',
      });

      points.forEach((point, i) => {
        scene.raw(
          `<circle class="hit" cx="${sx(i).toFixed(2)}" cy="${sy(point.value as number).toFixed(2)}" r="9" fill="transparent" data-tip="${escapeXml(`${card.name}\n${point.category}: ${formatValue(point.value as number)}`)}"/>`,
        );
      });
    }
  });

  return {
    scene,
    viewBox: [0, 0, width, height],
    manifest: buildManifest({
      scene,
      viewBox: [0, 0, width, height],
      chartType: 'kpi-card',
      valueTicks: [],
      seriesCount: cards.length,
      zeroBaseline: false,
    }),
  };
}

export const kpiCard: ChartDefinition = {
  kind: 'kpi-card',
  name: 'KPI Cards',
  intent: 'Lead a report with headline numbers, each carrying its own trend sparkline.',
  family: 'comparison',
  minSeries: 1,
  maxSeries: 8,
  preferredHeight: (dataset) => {
    const cols = Math.min(dataset.series.length, dataset.series.length <= 2 ? dataset.series.length : dataset.series.length === 3 ? 3 : 4);
    const rows = Math.ceil(dataset.series.length / Math.max(1, cols));
    return Math.max(190, 70 + rows * 172);
  },
  render,
};

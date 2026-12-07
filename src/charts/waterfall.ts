/**
 * Waterfall — cumulative bridge from an opening to a closing value.
 *
 * Gains and losses are floating bars anchored to the running total; only the
 * two totals touch the zero baseline. That is the whole point of the form.
 */

import { niceDomain, formatValue } from '../core/scale.ts';
import { buildManifest, createScene } from '../render/scene.ts';
import { computeFrame, drawAxis } from '../render/layout.ts';
import type { ChartDefinition, ChartRenderInput, ChartRenderResult } from '../render/types.ts';
import { escapeXml } from '../core/html.ts';
import { wrapLabel } from '../core/text-metrics.ts';

interface Step {
  label: string;
  start: number;
  end: number;
  delta: number;
  isTotal: boolean;
}

function render(input: ChartRenderInput): ChartRenderResult {
  const { dataset, theme } = input;
  const series = dataset.series[0];
  const width = input.width;
  const height = input.height;

  const frame = computeFrame({
    canvasWidth: width,
    canvasHeight: height,
    leftPad: 66,
    rightPad: 40,
    topPad: 30,
    bottomPad: 68,
  });

  const points = series.points.filter((point) => point.value !== null);
  const steps: Step[] = [];
  let running = 0;

  const TOTAL_RE = /^(total|合计|总计|小计|net|closing)/i;

  points.forEach((point, idx) => {
    const value = point.value as number;
    const isLast = idx === points.length - 1;
    const labelledTotal = TOTAL_RE.test(point.category);

    if (labelledTotal) {
      // An explicit total row: its value is the closing total, not a delta.
      steps.push({ label: point.category, start: 0, end: value, delta: value, isTotal: true });
      running = value;
      return;
    }

    steps.push({ label: point.category, start: running, end: running + value, delta: value, isTotal: false });
    running += value;

    if (isLast) {
      // No explicit total row: synthesise one so the bridge terminates.
      steps.push({ label: 'Total', start: 0, end: running, delta: running, isTotal: true });
    }
  });

  const extremes = steps.flatMap((step) => [step.start, step.end, 0]);
  const { domain, ticks } = niceDomain(Math.min(...extremes), Math.max(...extremes), {
    count: 5,
    includeZero: true,
    padRatio: 0.05,
  });

  const yScale = (value: number): number =>
    frame.bottom - ((value - domain[0]) / (domain[1] - domain[0] || 1)) * frame.innerHeight;

  const slot = frame.innerWidth / Math.max(1, steps.length);
  const barWidth = Math.min(64, slot * 0.58);
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : 1;

  const scene = createScene();
  drawAxis(scene, { theme, frame, ticks, scale: yScale, orientation: 'left', step });

  // Category labels wrap onto two lines and shrink slightly before truncating:
  // a waterfall is read left to right, so its labels must stay identifiable.
  const labelFont = Math.max(9, Math.min(theme.typography.axisSize, slot * 0.16));
  const labelMaxWidth = Math.max(58, slot * 0.96);
  const labelLines = steps.map((item) => wrapLabel(item.label, labelMaxWidth, labelFont, 2));
  const lineHeight = labelFont * 1.22;

  steps.forEach((item, idx) => {
    const centerX = frame.left + slot * (idx + 0.5);
    labelLines[idx].forEach((line, lineIdx) => {
      scene.text({
        x: centerX,
        y: frame.bottom + labelFont + 10 + lineIdx * lineHeight,
        text: line,
        fontSize: labelFont,
        fontFamily: theme.typography.body,
        fill: 'var(--cc-muted)',
        anchor: 'middle',
        role: 'x-category',
      });
    });
  });

  steps.forEach((item, idx) => {
    const centerX = frame.left + slot * (idx + 0.5);
    const yTop = yScale(Math.max(item.start, item.end));
    const yBottom = yScale(Math.min(item.start, item.end));
    const barHeight = Math.max(2, yBottom - yTop);
    const color = item.isTotal
      ? 'var(--cc-ink)'
      : item.delta >= 0
        ? 'var(--cc-positive)'
        : 'var(--cc-negative)';

    scene.rect({
      x: centerX - barWidth / 2,
      y: yTop,
      w: barWidth,
      h: barHeight,
      fill: color,
      rx: 1,
      role: `waterfall-bar ${item.isTotal ? 'total' : item.delta >= 0 ? 'gain' : 'loss'}`,
      baseline: yScale(0),
      className: 'bar',
    });

    const tip = item.isTotal
      ? `${item.label}\nTotal: ${formatValue(item.end)}`
      : `${item.label}\nChange: ${item.delta >= 0 ? '+' : ''}${formatValue(item.delta)}\nRunning total: ${formatValue(item.end)}`;
    scene.raw(
      `<rect class="hit" x="${(centerX - barWidth / 2).toFixed(2)}" y="${yTop.toFixed(2)}" width="${barWidth.toFixed(2)}" height="${barHeight.toFixed(2)}" fill="transparent" data-tip="${escapeXml(tip)}"/>`,
    );

    const labelY = item.delta >= 0 || item.isTotal ? yTop - 6 : yBottom + theme.typography.axisSize + 4;
    scene.text({
      x: centerX,
      y: labelY,
      text: item.isTotal ? formatValue(item.end) : `${item.delta >= 0 ? '+' : ''}${formatValue(item.delta)}`,
      fontSize: theme.typography.axisSize,
      fontFamily: theme.typography.mono,
      fontWeight: 600,
      fill: 'var(--cc-ink)',
      anchor: 'middle',
      className: 'value-label',
      role: 'value-label',
    });

    // Connector to the next step keeps the bridge legible.
    if (idx < steps.length - 1) {
      scene.line({
        x1: centerX + barWidth / 2,
        y1: yScale(item.end),
        x2: centerX + slot - barWidth / 2,
        y2: yScale(item.end),
        stroke: 'var(--cc-grid)',
        strokeWidth: 1,
        dash: '3 3',
      });
    }
  });

  return {
    scene,
    viewBox: [0, 0, width, height],
    manifest: buildManifest({
      scene,
      viewBox: [0, 0, width, height],
      chartType: 'waterfall',
      valueTicks: ticks,
      seriesCount: 1,
      zeroBaseline: true,
    }),
  };
}

export const waterfall: ChartDefinition = {
  kind: 'waterfall',
  name: 'Waterfall',
  intent: 'Decompose how individual gains and losses bridge an opening to a closing total.',
  family: 'composition',
  minSeries: 1,
  maxSeries: 1,
  preferredHeight: () => 450,
  render,
};

/**
 * Shared chart layout primitives: plot frame, axes, gridlines, ticks.
 *
 * The SVG contains only the plot. Headline, subtitle and provenance live in the
 * HTML around it (semantic, selectable, screen-reader friendly) and the SVG
 * exporter re-injects them for standalone vector/print use — so a generated
 * document never renders the same headline twice.
 */

import type { Theme } from '../core/themes.ts';
import { formatTickSeries } from '../core/scale.ts';
import { truncate } from '../core/text-metrics.ts';
import type { Scene } from './scene.ts';
import type { LayoutBlock, LayoutRect } from '../types.ts';

export interface Frame {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
  innerWidth: number;
  innerHeight: number;
}

export interface FrameInput {
  canvasWidth: number;
  canvasHeight: number;
  leftPad?: number;
  rightPad?: number;
  topPad?: number;
  bottomPad?: number;
}

export const DEFAULT_CANVAS = { width: 860, height: 420 };

export function computeFrame(input: FrameInput): Frame {
  const left = input.leftPad ?? 64;
  const right = input.rightPad ?? 92;
  const top = input.topPad ?? 22;
  const bottom = input.bottomPad ?? 52;

  return {
    left,
    top,
    right: input.canvasWidth - right,
    bottom: input.canvasHeight - bottom,
    width: input.canvasWidth,
    height: input.canvasHeight,
    innerWidth: Math.max(60, input.canvasWidth - left - right),
    innerHeight: Math.max(60, input.canvasHeight - top - bottom),
  };
}

/** Horizontal layout for ranked/diverging/bar charts: labels live on the left. */
export function computeHorizontalFrame(input: FrameInput, labelWidth: number): Frame {
  return computeFrame({
    ...input,
    leftPad: input.leftPad ?? Math.min(280, Math.max(96, labelWidth + 28)),
    rightPad: input.rightPad ?? 90,
  });
}

export interface AxisInput {
  theme: Theme;
  frame: Frame;
  ticks: number[];
  scale: (value: number) => number;
  orientation: 'left' | 'bottom';
  step?: number;
  labelSuffix?: string;
  grid?: boolean;
  zeroLine?: boolean;
}

export function drawAxis(scene: Scene, input: AxisInput): void {
  const { theme, frame, ticks, scale, orientation } = input;
  const fontSize = theme.typography.axisSize;
  const suffix = input.labelSuffix ?? '';
  // One formatting decision for the whole tick row, so the axis never mixes
  // "500" with "1k".
  const labels = new Map<number, string>();
  formatTickSeries(ticks).forEach((label, idx) => labels.set(ticks[idx], label));

  if (orientation === 'left') {
    for (const tick of ticks) {
      const y = scale(tick);
      if (y < frame.top - 1 || y > frame.bottom + 1) continue;

      if (input.grid !== false && tick !== 0) {
        scene.line({
          x1: frame.left,
          y1: y,
          x2: frame.right,
          y2: y,
          stroke: 'var(--cc-grid)',
          strokeWidth: 1,
          className: 'grid',
        });
      }
      scene.text({
        x: frame.left - 12,
        y: y + fontSize * 0.36,
        text: `${labels.get(tick) ?? String(tick)}${suffix}`,
        fontSize,
        fontFamily: theme.typography.mono,
        fill: 'var(--cc-muted)',
        anchor: 'end',
        className: 'tick',
        role: 'y-tick',
      });
    }

    if (input.zeroLine !== false) {
      const zeroY = scale(0);
      if (zeroY >= frame.top - 1 && zeroY <= frame.bottom + 1) {
        scene.line({
          x1: frame.left,
          y1: zeroY,
          x2: frame.right,
          y2: zeroY,
          stroke: 'var(--cc-ink)',
          strokeWidth: 1,
          opacity: 0.35,
          className: 'zero-line',
        });
      }
    }
    return;
  }

  for (const tick of ticks) {
    const x = scale(tick);
    if (x < frame.left - 1 || x > frame.right + 1) continue;
    scene.text({
      x,
      y: frame.bottom + fontSize + 8,
      text: `${labels.get(tick) ?? String(tick)}${suffix}`,
      fontSize,
      fontFamily: theme.typography.mono,
      fill: 'var(--cc-muted)',
      anchor: 'middle',
      className: 'tick',
      role: 'x-tick',
    });
  }
}

/** Category labels along the bottom axis, thinned so they never collide. */
export function drawCategoryAxis(
  scene: Scene,
  theme: Theme,
  frame: Frame,
  labels: string[],
  center: (label: string) => number,
  options: { maxLabelWidth?: number; every?: number } = {},
): void {
  const slot = labels.length > 0 ? frame.innerWidth / labels.length : frame.innerWidth;
  const maxWidth = options.maxLabelWidth ?? Math.max(56, slot * 1.6);
  const every = options.every ?? Math.max(1, Math.ceil(labels.length / Math.max(1, Math.floor(frame.innerWidth / Math.max(48, maxWidth * 0.62)))));
  const fontSize = theme.typography.axisSize;

  labels.forEach((label, idx) => {
    if (idx % every !== 0) return;
    scene.text({
      x: center(label),
      y: frame.bottom + fontSize + 12,
      text: truncate(label, maxWidth, fontSize),
      fontSize,
      fontFamily: theme.typography.body,
      fill: 'var(--cc-muted)',
      anchor: 'middle',
      className: 'tick',
      role: 'x-category',
    });
  });
}

export function manifestBlock(
  role: string,
  text: string,
  x: number,
  y: number,
  w: number,
  h: number,
  fontSize: number,
): LayoutBlock {
  return { role, text, x, y, w, h, fontSize, anchor: 'start' };
}

export function manifestRect(
  role: string,
  x: number,
  y: number,
  w: number,
  h: number,
  baseline?: number,
): LayoutRect {
  return { role, x, y, w, h, baseline };
}

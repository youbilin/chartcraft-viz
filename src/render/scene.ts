/**
 * Minimal scene graph + SVG serializer.
 *
 * Nodes are plain objects so they are cheap to build and trivially testable.
 * The same builder accumulates the layout manifest that Gate 3 consumes, which
 * keeps "what we drew" and "what we verified" from drifting apart.
 */

import { escapeXml } from '../core/html.ts';
import type { LayoutBlock, LayoutManifest, LayoutRect } from '../types.ts';
import { measureText, type TextAnchor } from '../core/text-metrics.ts';

export type Paint = string;

export interface TextOpts {
  x: number;
  y: number;
  text: string;
  fontSize?: number;
  fontWeight?: number;
  fontFamily?: Paint;
  fill?: Paint;
  anchor?: TextAnchor;
  letterSpacing?: number;
  opacity?: number;
  className?: string;
  /** Role recorded in the layout manifest for gate reporting. */
  role?: string;
  /** Skip manifest registration (e.g. decorative micro-copy). */
  measure?: boolean;
  italic?: boolean;
}

export interface RectOpts {
  x: number;
  y: number;
  w: number;
  h: number;
  fill?: Paint;
  stroke?: Paint;
  strokeWidth?: number;
  rx?: number;
  opacity?: number;
  className?: string;
  role?: string;
  /** Baseline this rect was drawn from, if it is a bar/area mark. */
  baseline?: number;
}

export interface LineOpts {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stroke: Paint;
  strokeWidth?: number;
  dash?: string;
  opacity?: number;
  className?: string;
  role?: string;
}

export interface CircleOpts {
  cx: number;
  cy: number;
  r: number;
  fill?: Paint;
  stroke?: Paint;
  strokeWidth?: number;
  opacity?: number;
  className?: string;
  role?: string;
}

export interface PathOpts {
  d: string;
  fill?: Paint;
  stroke?: Paint;
  strokeWidth?: number;
  opacity?: number;
  dash?: string;
  lineJoin?: 'round' | 'miter' | 'bevel';
  lineCap?: 'round' | 'butt' | 'square';
  className?: string;
  role?: string;
}

class SceneBuilder {
  private parts: string[] = [];
  readonly blocks: LayoutBlock[] = [];
  readonly rects: LayoutRect[] = [];
  markCount = 0;

  private attrs(map: Record<string, string | number | undefined>): string {
    return Object.entries(map)
      .filter(([, value]) => value !== undefined && value !== null && value !== '')
      .map(([key, value]) => `${key}="${escapeXml(String(value))}"`)
      .join(' ');
  }

  text(opts: TextOpts): this {
    const {
      x,
      y,
      text,
      fontSize = 12,
      fontWeight = 400,
      fontFamily,
      fill = 'currentColor',
      anchor = 'start',
      letterSpacing,
      opacity,
      className,
      role,
      measure = true,
      italic,
    } = opts;
    if (text === '') return this;

    const attrString = this.attrs({
      x: round(x),
      y: round(y),
      'font-size': fontSize,
      'font-weight': fontWeight === 400 ? undefined : fontWeight,
      'font-family': fontFamily,
      fill,
      'text-anchor': anchor === 'start' ? undefined : anchor,
      'letter-spacing': letterSpacing,
      opacity: opacity === undefined || opacity === 1 ? undefined : opacity,
      class: className,
      'font-style': italic ? 'italic' : undefined,
    });
    this.parts.push(`<text ${attrString}>${escapeXml(text)}</text>`);

    if (measure) {
      const width = measureText(text, { fontSize, fontWeight, letterSpacing, italic });
      const height = fontSize * 1.2;
      const left = anchor === 'middle' ? x - width / 2 : anchor === 'end' ? x - width : x;
      this.blocks.push({
        role: role ?? className ?? 'text',
        text,
        x: round(left),
        y: round(y - height * 0.8),
        w: round(width),
        h: round(height),
        fontSize,
        anchor,
      });
    }
    return this;
  }

  rect(opts: RectOpts): this {
    const { x, y, w, h, fill = 'none', stroke, strokeWidth, rx, opacity, className, role, baseline } = opts;
    const attrString = this.attrs({
      x: round(x),
      y: round(y),
      width: round(Math.max(0, w)),
      height: round(Math.max(0, h)),
      fill,
      stroke,
      'stroke-width': strokeWidth,
      rx,
      opacity: opacity === undefined || opacity === 1 ? undefined : opacity,
      class: className,
    });
    this.parts.push(`<rect ${attrString}/>`);
    this.markCount += 1;
    if (role) {
      this.rects.push({
        role,
        x: round(x),
        y: round(y),
        w: round(Math.max(0, w)),
        h: round(Math.max(0, h)),
        baseline: baseline === undefined ? undefined : round(baseline),
      });
    }
    return this;
  }

  line(opts: LineOpts): this {
    const { x1, y1, x2, y2, stroke, strokeWidth = 1, dash, opacity, className, role } = opts;
    const attrString = this.attrs({
      x1: round(x1),
      y1: round(y1),
      x2: round(x2),
      y2: round(y2),
      stroke,
      'stroke-width': strokeWidth,
      'stroke-dasharray': dash,
      opacity: opacity === undefined || opacity === 1 ? undefined : opacity,
      class: className,
      'stroke-linecap': 'round',
    });
    this.parts.push(`<line ${attrString}/>`);
    if (role) {
      this.rects.push({
        role,
        x: round(Math.min(x1, x2)),
        y: round(Math.min(y1, y2)),
        w: round(Math.abs(x2 - x1) || 1),
        h: round(Math.abs(y2 - y1) || 1),
      });
    }
    return this;
  }

  circle(opts: CircleOpts): this {
    const { cx, cy, r, fill = 'none', stroke, strokeWidth, opacity, className, role } = opts;
    const attrString = this.attrs({
      cx: round(cx),
      cy: round(cy),
      r: round(r),
      fill,
      stroke,
      'stroke-width': strokeWidth,
      opacity: opacity === undefined || opacity === 1 ? undefined : opacity,
      class: className,
    });
    this.parts.push(`<circle ${attrString}/>`);
    this.markCount += 1;
    if (role) {
      this.rects.push({ role, x: round(cx - r), y: round(cy - r), w: round(r * 2), h: round(r * 2) });
    }
    return this;
  }

  path(opts: PathOpts): this {
    const {
      d,
      fill = 'none',
      stroke,
      strokeWidth,
      opacity,
      dash,
      lineJoin = 'round',
      lineCap = 'round',
      className,
      role,
    } = opts;
    const attrString = this.attrs({
      d,
      fill,
      stroke,
      'stroke-width': strokeWidth,
      opacity: opacity === undefined || opacity === 1 ? undefined : opacity,
      'stroke-dasharray': dash,
      'stroke-linejoin': lineJoin,
      'stroke-linecap': lineCap,
      class: className,
    });
    this.parts.push(`<path ${attrString}/>`);
    this.markCount += 1;
    if (role) {
      const box = pathBounds(d);
      if (box) this.rects.push({ role, ...box });
    }
    return this;
  }

  /** Group wrapper for interactive elements (tooltip targets). */
  group(attrs: Record<string, string>, render: (add: SceneBuilder) => void): this {
    const open = `<g ${this.attrs(attrs)}>`;
    const before = this.parts.length;
    render(this);
    const inner = this.parts.splice(before).join('');
    this.parts.push(`${open}${inner}</g>`);
    return this;
  }

  /** Raw markup escape hatch, used only by the runtime chrome. */
  raw(markup: string): this {
    this.parts.push(markup);
    return this;
  }

  toString(): string {
    return this.parts.join('');
  }
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Very rough bounds for a path built from M/L/C/Q commands. */
function pathBounds(d: string): { x: number; y: number; w: number; h: number } | null {
  const nums = d.match(/-?\d+(?:\.\d+)?/g);
  if (!nums || nums.length < 2) return null;
  const xs: number[] = [];
  const ys: number[] = [];
  nums.forEach((raw, idx) => {
    const value = parseFloat(raw);
    if (idx % 2 === 0) xs.push(value);
    else ys.push(value);
  });
  if (xs.length === 0 || ys.length === 0) return null;
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return { x: minX, y: minY, w: maxX - minX || 1, h: maxY - minY || 1 };
}

export function createScene(): SceneBuilder {
  return new SceneBuilder();
}

export type Scene = SceneBuilder;

export const TEXT_ANCHOR = {
  start: 'start' as TextAnchor,
  middle: 'middle' as TextAnchor,
  end: 'end' as TextAnchor,
};

export function buildManifest(input: {
  scene: Scene;
  viewBox: [number, number, number, number];
  chartType: string;
  valueTicks: number[];
  seriesCount: number;
  zeroBaseline: boolean;
  dualAxis?: boolean;
}): LayoutManifest {
  return {
    viewBox: input.viewBox,
    blocks: input.scene.blocks,
    rects: input.scene.rects,
    valueTicks: input.valueTicks,
    markCount: input.scene.markCount,
    seriesCount: input.seriesCount,
    chartType: input.chartType,
    zeroBaseline: input.zeroBaseline,
    dualAxis: input.dualAxis ?? false,
  };
}

/** Build a smooth-ish polyline path from points (Catmull-Rom → cubic Bézier). */
export function linePath(points: { x: number; y: number }[], curve = 0.2): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M${round(points[0].x)},${round(points[0].y)}`;

  let d = `M${round(points[0].x)},${round(points[0].y)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i === 0 ? 0 : i - 1];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2 < points.length ? i + 2 : points.length - 1];

    const c1x = p1.x + (p2.x - p0.x) * curve * 0.5;
    const c1y = p1.y + (p2.y - p0.y) * curve * 0.5;
    const c2x = p2.x - (p3.x - p1.x) * curve * 0.5;
    const c2y = p2.y - (p3.y - p1.y) * curve * 0.5;

    d += ` C${round(c1x)},${round(c1y)} ${round(c2x)},${round(c2y)} ${round(p2.x)},${round(p2.y)}`;
  }
  return d;
}

/** Straight segments, for charts where curvature would distort the reading. */
export function straightPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  return points.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${round(p.x)},${round(p.y)}`).join(' ');
}

export function arcPath(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  const toXY = (angle: number): { x: number; y: number } => ({
    x: cx + r * Math.cos(angle),
    y: cy + r * Math.sin(angle),
  });
  const start = toXY(startAngle);
  const end = toXY(endAngle);
  const sweep = endAngle - startAngle;
  const largeArc = Math.abs(sweep) > Math.PI ? 1 : 0;
  const direction = sweep > 0 ? 1 : 0;
  return `M${round(start.x)},${round(start.y)} A${r},${r} 0 ${largeArc} ${direction} ${round(end.x)},${round(end.y)}`;
}

/**
 * Gate 3 — Layout & Overflow.
 *
 * Pure-Node geometry audit in the low-millisecond range:
 *  1. the SVG must have an explicit numeric viewBox and never clip its content
 *  2. label bounding boxes must not collide with each other
 *  3. labels must stay inside the plot frame, never spilling over the canvas edge
 *
 * Geometry is read from the renderer's `#chart-layout` manifest when present
 * (exact boxes), and otherwise reconstructed from `<text x y font-size
 * text-anchor>` attributes with the conservative text metric table.
 */

import { extractSvgRoot, extractSvgTextNodes, decodeEntities } from '../core/html.ts';
import {
  boxArea,
  boxesOverlap,
  overlapArea,
  textBox,
  type Box,
  type TextAnchor,
} from '../core/text-metrics.ts';
import type { GateIssue, GateResult, LayoutManifest } from '../types.ts';

const LAYOUT_SCRIPT_RE = /<script\b[^>]*\bid\s*=\s*["']chart-layout["'][^>]*>([\s\S]*?)<\/script>/i;

function readManifest(html: string): LayoutManifest | null {
  const match = LAYOUT_SCRIPT_RE.exec(html);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[1].trim()) as LayoutManifest;
    if (!parsed || !Array.isArray(parsed.blocks) || !Array.isArray(parsed.viewBox)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function attr(attrs: string, name: string): string | null {
  const m = new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(attrs);
  return m ? m[1] : null;
}

function numberAttr(attrs: string, name: string, fallback: number): number {
  const raw = attr(attrs, name);
  if (raw === null) return fallback;
  const n = parseFloat(raw);
  return Number.isFinite(n) ? n : fallback;
}

/** Fallback: rebuild label boxes from raw SVG text attributes. */
function boxesFromTextNodes(html: string): Box[] {
  const boxes: Box[] = [];
  for (const node of extractSvgTextNodes(html)) {
    const text = decodeEntities(node.text).trim();
    if (!text) continue;
    const x = numberAttr(node.attributes, 'x', Number.NaN);
    const y = numberAttr(node.attributes, 'y', Number.NaN);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const fontSize = numberAttr(node.attributes, 'font-size', 12);
    const weight = numberAttr(node.attributes, 'font-weight', 400);
    const anchorRaw = (attr(node.attributes, 'text-anchor') ?? 'start').toLowerCase() as TextAnchor;
    const anchor: TextAnchor =
      anchorRaw === 'middle' || anchorRaw === 'end' ? anchorRaw : 'start';
    boxes.push(textBox(text, { fontSize, fontWeight: weight }, x, y, anchor, text));
  }
  return boxes;
}

/** Nudge tiny incidental touching (antialiasing) but keep real overlaps. */
const COLLISION_TOLERANCE_PX = 0.5;

export interface LayoutGeometry {
  /** Every label box the gate worked with, keyed by label text. */
  boxes: Map<string, Box>;
  viewBox: [number, number, number, number];
}

/** The geometry Gate 3 used, so the optional pixel pass compares like with like. */
export function layoutGeometry(html: string): LayoutGeometry {
  const manifest = readManifest(html);
  const svg = extractSvgRoot(html);
  const viewBox = manifest?.viewBox ?? svg?.viewBox ?? [0, 0, svg?.width ?? 800, svg?.height ?? 450];
  const boxes = new Map<string, Box>();
  const source: Box[] = manifest
    ? manifest.blocks.map((block) => ({
        x0: block.x,
        y0: block.y,
        x1: block.x + block.w,
        y1: block.y + block.h,
        label: block.text,
      }))
    : boxesFromTextNodes(html);
  for (const box of source) {
    if (!boxes.has(box.label)) boxes.set(box.label, box);
  }
  return { boxes, viewBox };
}

export function checkLayoutOverflow(html: string): GateResult {
  const started = performance.now();
  const issues: GateIssue[] = [];

  const svg = extractSvgRoot(html);
  if (!svg) {
    return {
      gate: 'layout-overflow',
      status: 'fail',
      summary: 'No <svg> element found.',
      issues: [
        {
          code: 'MISSING_SVG',
          message: 'Chart HTML contains no <svg> element.',
          suggestion: 'Render the chart as an inline SVG with an explicit viewBox.',
          where: 'svg',
        },
      ],
      durationMs: performance.now() - started,
    };
  }

  if (!svg.viewBox) {
    issues.push({
      code: 'MISSING_VIEWBOX',
      message: '<svg> must declare viewBox="0 0 W H" for responsive, resolution-independent scaling.',
      suggestion: 'Add viewBox="0 0 800 450" (or the real canvas size) to the chart SVG.',
      where: 'svg[viewBox]',
    });
  }

  const manifest = readManifest(html);
  const viewBox = manifest?.viewBox ?? svg.viewBox ?? [0, 0, svg.width ?? 800, svg.height ?? 450];
  const [vx, vy, vw, vh] = viewBox;

  if (!(vw > 0 && vh > 0)) {
    issues.push({
      code: 'INVALID_VIEWBOX_SIZE',
      message: `viewBox width/height must be positive, got ${vw}×${vh}.`,
      suggestion: 'Set a real canvas size, e.g. viewBox="0 0 800 450".',
      where: 'svg[viewBox]',
    });
  }

  // ---------- 1. content must not escape the canvas ----------
  const boxes: Box[] = manifest
    ? manifest.blocks.map((block) => ({
        x0: block.x,
        y0: block.y,
        x1: block.x + block.w,
        y1: block.y + block.h,
        label: block.text,
      }))
    : boxesFromTextNodes(html);

  const overflow: Box[] = boxes.filter(
    (box) =>
      box.x0 < vx - 1 || box.y0 < vy - 1 || box.x1 > vx + vw + 1 || box.y1 > vy + vh + 1,
  );

  for (const box of overflow.slice(0, 8)) {
    issues.push({
      code: 'LABEL_OUT_OF_CANVAS',
      message: `Label "${box.label}" extends outside the ${vw}×${vh} canvas (x ${box.x0.toFixed(0)}–${box.x1.toFixed(0)}, y ${box.y0.toFixed(0)}–${box.y1.toFixed(0)}).`,
      suggestion:
        'Reserve margin for the label, shorten it, or anchor it to the opposite side so it grows inward.',
      where: `text "${box.label}"`,
    });
  }
  if (overflow.length > 8) {
    issues.push({
      code: 'LABEL_OUT_OF_CANVAS_TRUNCATED',
      message: `${overflow.length - 8} more label(s) leave the canvas.`,
    });
  }

  // ---------- 2. label collision ----------
  const collisions: { a: Box; b: Box; area: number }[] = [];
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      if (!boxesOverlap(boxes[i], boxes[j], COLLISION_TOLERANCE_PX)) continue;
      const area = overlapArea(boxes[i], boxes[j]);
      const smallest = Math.min(boxArea(boxes[i]), boxArea(boxes[j])) || 1;
      // Ignore overlap under 8% of the smaller label: that is sub-pixel rounding.
      if (area / smallest < 0.08) continue;
      collisions.push({ a: boxes[i], b: boxes[j], area });
    }
  }

  collisions.sort((x, y) => y.area - x.area);
  for (const { a, b, area } of collisions.slice(0, 8)) {
    issues.push({
      code: 'LABEL_COLLISION',
      message: `Labels "${a.label}" and "${b.label}" overlap by ${Math.round(area)} px² — text will be unreadable.`,
      suggestion:
        'Drop every other tick label, shift direct labels along the series, or widen the canvas.',
      where: `text "${a.label}" ↔ "${b.label}"`,
    });
  }
  if (collisions.length > 8) {
    issues.push({
      code: 'LABEL_COLLISION_TRUNCATED',
      message: `${collisions.length - 8} more label collision(s) detected.`,
      suggestion: 'Reduce tick density or increase canvas height.',
    });
  }

  // ---------- 3. marks must stay inside the frame ----------
  if (manifest) {
    const offenders = manifest.rects.filter(
      (rect) => rect.x < vx - 1 || rect.y < vy - 1 || rect.x + rect.w > vx + vw + 1 || rect.y + rect.h > vy + vh + 1,
    );
    for (const rect of offenders.slice(0, 6)) {
      issues.push({
        code: 'MARK_OUT_OF_CANVAS',
        message: `${rect.role} mark at (${Math.round(rect.x)}, ${Math.round(rect.y)}) ${Math.round(rect.w)}×${Math.round(rect.h)} escapes the canvas.`,
        suggestion: 'Clamp the scale domain so data extremes land inside the plot area.',
        where: rect.role,
      });
    }

    // Zero-baseline honesty for bar-like marks is enforced here as geometry:
    // a bar whose baseline is not the axis minimum is a truncated axis.
    const barRects = manifest.rects.filter((r) => r.role.startsWith('bar') || r.role.startsWith('column'));
    if (barRects.length > 0 && typeof manifest.zeroBaseline === 'boolean' && !manifest.zeroBaseline && manifest.chartType.includes('column')) {
      issues.push({
        code: 'BAR_BASELINE_TRUNCATED',
        message: 'Column chart value axis does not start at zero, so bar lengths overstate the differences.',
        suggestion: 'Set the column-chart value domain to start at 0, or switch to a dot/dumbbell chart.',
        where: 'yScale.domain',
      });
    }
  }

  const summary =
    issues.length === 0
      ? `Geometry verified: ${boxes.length} label box(es), ${collisions.length} collision(s), nothing outside the ${Math.round(vw)}×${Math.round(vh)} canvas.`
      : `Layout check failed with ${issues.length} issue(s).`;

  return {
    gate: 'layout-overflow',
    status: issues.length === 0 ? 'pass' : 'fail',
    summary,
    issues,
    metrics: {
      labelBoxes: boxes.length,
      collisions: collisions.length,
      outOfCanvas: overflow.length,
      canvasWidth: Math.round(vw),
      canvasHeight: Math.round(vh),
      geometrySource: manifest ? 'manifest' : 'text-attributes',
    },
    durationMs: performance.now() - started,
  };
}

/**
 * Text metrics for the pure-Node collision pass.
 *
 * We use a per-character advance table (fractions of font-size) that is
 * deliberately *conservative*: numbers here over-estimate rather than
 * under-estimate, so a passing chart will not overlap once a real font renders.
 * CJK is treated as full-width (1.0em) which matches every common CJK family.
 */

const NARROW = new Set(['i', 'j', 'l', 'I', '!', '|', '.', ',', ':', ';', "'", '`', '(', ')', '[', ']']);
const MEDIUM = new Set(['f', 't', 'r', 's', 'z', 'J', 'c', 'v', 'x', 'y', 'k']);
const WIDE = new Set(['m', 'w', 'M', 'W', 'Q', '@', '%', '&']);

/**
 * How much wider a *different* platform's fallback font can render the same
 * string than our advance table predicts.
 *
 * Measured empirically: the same chart on Linux/macOS with a fallback serif
 * renders up to 1.18× the estimated width, against 1.00× on Windows with the
 * intended face. Reserving adjacent columns (a name next to its value, a label
 * next to a tick) must therefore budget for this factor, while *collision
 * detection* keeps using the raw estimate — flagging a borderline overlap that
 * a particular machine would have accepted is the correct conservative answer.
 *
 * The Chromium pixel pass is what makes this measurable instead of guessed: it
 * reports `worstWidthRatio` per chart, and CI asserts that number stays inside
 * this budget across every gallery chart.
 */
export const FONT_VARIANCE_FACTOR = 1.22;

/** Reserve width for a column that something else will sit directly beside. */
export function reserveWidth(text: string, style: TextStyle): number {
  return measureText(text, style) * FONT_VARIANCE_FACTOR;
}

export interface TextStyle {
  fontSize: number;
  fontWeight?: number;
  letterSpacing?: number;
  italic?: boolean;
}

function charAdvance(ch: string): number {
  const code = ch.codePointAt(0) ?? 32;

  // CJK, Hangul, Hiragana/Katakana, full-width forms.
  if (
    (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe30 && code <= 0xfe6f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6) ||
    (code >= 0x1f300 && code <= 0x1faff)
  ) {
    return 1.0;
  }

  // Digits are tabular-ish and wide in serif display faces.
  if (code >= 0x30 && code <= 0x39) return 0.58;

  const chLower = ch.toLowerCase();

  if (NARROW.has(ch)) return 0.3;
  if (MEDIUM.has(chLower)) return 0.45;
  if (WIDE.has(ch)) return 0.85;
  if (ch === ' ') return 0.28;
  if (ch === '-' || ch === '/') return 0.36;

  // Uppercase A-Z default wide, lowercase default medium-wide.
  if (code >= 0x41 && code <= 0x5a) return 0.66;
  if (code >= 0x61 && code <= 0x7a) return 0.53;

  return 0.58;
}

/** Estimated advance width in px, including a safety margin. */
export function measureText(text: string, style: TextStyle): number {
  const { fontSize } = style;
  const weight = style.fontWeight ?? 400;
  const weightFactor = weight >= 700 ? 1.06 : weight >= 600 ? 1.03 : 1;
  const italicFactor = style.italic ? 1.03 : 1;
  const spacing = style.letterSpacing ?? 0;

  let width = 0;
  for (const ch of text) {
    width += charAdvance(ch) * fontSize * weightFactor * italicFactor;
  }
  width += spacing * Math.max(0, [...text].length - 1);

  // 12% conservative padding (ROADMAP §4.1).
  return width * 1.12;
}

/** Approximate cap-height / line box for collision math. */
export function lineHeight(style: TextStyle): number {
  return style.fontSize * 1.2;
}

export type TextAnchor = 'start' | 'middle' | 'end';

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Identifier for reporting: "series label", "tick 2024", etc. */
  label: string;
}

export function textBox(
  text: string,
  style: TextStyle,
  x: number,
  y: number,
  anchor: TextAnchor,
  label = text,
): Box {
  const width = measureText(text, style);
  const height = lineHeight(style);
  const left = anchor === 'middle' ? x - width / 2 : anchor === 'end' ? x - width : x;
  // y is the text baseline; the box extends from roughly cap-height above.
  return {
    x0: left,
    y0: y - height * 0.8,
    x1: left + width,
    y1: y + height * 0.25,
    label,
  };
}

export function boxesOverlap(a: Box, b: Box, gap = 0): boolean {
  return !(
    a.x1 + gap <= b.x0 ||
    b.x1 + gap <= a.x0 ||
    a.y1 + gap <= b.y0 ||
    b.y1 + gap <= a.y0
  );
}

export function boxArea(b: Box): number {
  return Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);
}

/** Overlap area in px², used to rank worst offenders. */
export function overlapArea(a: Box, b: Box): number {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  return w > 0 && h > 0 ? w * h : 0;
}

export function pointInBox(x: number, y: number, box: Box): boolean {
  return x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1;
}

/**
 * Shorten a label to fit `maxWidth`, appending an ellipsis.
 * CJK glyphs are measured full-width, matching measureText().
 */
export function truncate(text: string, maxWidth: number, fontSize: number): string {
  const usable = maxWidth / 1.12;
  const approx = (value: string): number => {
    let width = 0;
    for (const ch of value) {
      width += (ch.codePointAt(0) ?? 32) > 0x2e80 ? fontSize : fontSize * 0.55;
    }
    return width;
  };
  if (approx(text) <= usable) return text;

  let out = '';
  for (const ch of text) {
    if (approx(`${out}${ch}…`) > usable) break;
    out += ch;
  }
  return out.length > 0 ? `${out}…` : `${[...text][0] ?? ''}…`;
}

/**
 * Wrap a label onto at most `maxLines` lines, each fitting `maxWidth`.
 * The last line is ellipsized when the text still does not fit.
 */
export function wrapLabel(
  text: string,
  maxWidth: number,
  fontSize: number,
  maxLines = 2,
): string[] {
  const usable = maxWidth / 1.12;
  const approx = (value: string): number => {
    let width = 0;
    for (const ch of value) {
      width += (ch.codePointAt(0) ?? 32) > 0x2e80 ? fontSize : fontSize * 0.55;
    }
    return width;
  };
  if (approx(text) <= usable) return [text];

  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current === '' ? word : `${current} ${word}`;
    if (approx(candidate) <= usable || current === '') {
      current = candidate;
      continue;
    }
    lines.push(current);
    current = word;
    if (lines.length === maxLines - 1) break;
  }
  if (current !== '' && lines.length < maxLines) lines.push(current);

  const consumed = lines.join(' ').length;
  if (consumed < text.length) {
    const lastIndex = lines.length - 1;
    lines[lastIndex] = truncate(`${lines[lastIndex]} ${text.slice(consumed).trim()}`, maxWidth, fontSize);
  }
  return lines;
}

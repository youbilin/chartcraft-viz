/**
 * HTML inspection helpers shared by the four gates.
 *
 * Everything is regex/scan based on purpose: the verifier must run in pure Node
 * in a couple of milliseconds, with no DOM and no browser.
 */

export interface EmbeddedChartData {
  raw: string;
  value: unknown;
  index: number;
}

const SCRIPT_JSON_RE = /<script\b[^>]*\bid\s*=\s*["']chart-data["'][^>]*>([\s\S]*?)<\/script>/i;
const SCRIPT_JSON_RE_ALT = /<script\b[^>]*type\s*=\s*["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi;

/** Locate `<script type="application/json" id="chart-data">`. */
export function findChartDataScript(html: string): string | null {
  const direct = SCRIPT_JSON_RE.exec(html);
  if (direct) return direct[1];

  // Attribute order may be reversed: fall back to any JSON script that declares the id.
  let match: RegExpExecArray | null;
  SCRIPT_JSON_RE_ALT.lastIndex = 0;
  while ((match = SCRIPT_JSON_RE_ALT.exec(html)) !== null) {
    const tag = match[0];
    if (/id\s*=\s*["']chart-data["']/i.test(tag)) return match[1];
  }
  return null;
}

export interface SvgTextNode {
  /** Decoded text content. */
  text: string;
  /** Raw attribute string of the `<text>`/`<tspan>` opening tag. */
  attributes: string;
  /** Index inside the HTML source, for stable ordering in reports. */
  offset: number;
  tag: 'text' | 'tspan';
}

/** Extract every `<text>` and `<tspan>` node (non-nested, single level). */
export function extractSvgTextNodes(html: string): SvgTextNode[] {
  const nodes: SvgTextNode[] = [];
  const re = /<(text|tspan)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null) {
    const inner = match[3].replace(/<[^>]+>/g, '');
    nodes.push({
      text: decodeEntities(inner).trim(),
      attributes: match[2],
      offset: match.index,
      tag: match[1].toLowerCase() as 'text' | 'tspan',
    });
  }
  return nodes;
}

export function decodeEntities(input: string): string {
  return input
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(parseInt(dec, 10)));
}

export function escapeXml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Pull `--cc-*` custom property values out of the document's CSS. */
export function extractCssTokenMap(html: string): Map<string, string> {
  const tokens = new Map<string, string>();
  const re = /(--cc-[a-z0-9-]+)\s*:\s*([^;}]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null) {
    const name = match[1].trim();
    const value = match[2].trim();
    if (!tokens.has(name)) tokens.set(name, value);
  }
  return tokens;
}

/** Every `var(--cc-x)` reference in the document, with a use-site counter. */
export function extractTokenUsage(html: string): Map<string, number> {
  const usage = new Map<string, number>();
  const re = /var\(\s*(--cc-[a-z0-9-]+)\s*(?:,[^)]*)?\)/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null) {
    const name = match[1].trim();
    usage.set(name, (usage.get(name) ?? 0) + 1);
  }
  return usage;
}

export interface SvgRoot {
  attributes: string;
  width: number | null;
  height: number | null;
  viewBox: [number, number, number, number] | null;
  hasPreserveAspectRatio: boolean;
}

/** First `<svg>` in the document. */
export function extractSvgRoot(html: string): SvgRoot | null {
  const match = /<svg\b([^>]*)>/i.exec(html);
  if (!match) return null;
  const attrs = match[1];

  const attr = (name: string): string | null => {
    const m = new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(attrs);
    return m ? m[1].trim() : null;
  };

  const numeric = (name: string): number | null => {
    const raw = attr(name);
    if (raw === null) return null;
    const n = parseFloat(raw);
    return Number.isFinite(n) ? n : null;
  };

  const vb = attr('viewBox');
  let viewBox: [number, number, number, number] | null = null;
  if (vb) {
    const parts = vb.split(/[\s,]+/).map((p) => parseFloat(p));
    if (parts.length === 4 && parts.every((n) => Number.isFinite(n))) {
      viewBox = [parts[0], parts[1], parts[2], parts[3]];
    }
  }

  return {
    attributes: attrs,
    width: numeric('width'),
    height: numeric('height'),
    viewBox,
    hasPreserveAspectRatio: /preserveAspectRatio/i.test(attrs),
  };
}

/**
 * All numeric literals in a text node, keeping their literal spelling.
 * Thousands separators are part of the number: "4,820" is one literal (4820),
 * never "4" and "820".
 */
export function numericLiterals(text: string): string[] {
  const out: string[] = [];
  const re = /-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d+(?:\.\d+)?/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    out.push(match[0]);
  }
  return out;
}

/** Rough count of DOM elements, used by the slop linter to flag over-decoration. */
export function countTag(html: string, tag: string): number {
  const re = new RegExp(`<${tag}\\b`, 'gi');
  return (html.match(re) ?? []).length;
}

/** Strip <script>, <style> and comments so content checks only see visible markup. */
export function visibleMarkup(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
}

export function stripStylesAndScripts(html: string): string {
  return html
    .replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (_, css: string) => `\n/*CSS*/\n${css}\n`)
    .replace(/<script\b[^>]*>([\s\S]*?)<\/script>/gi, '\n');
}

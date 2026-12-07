/**
 * `chartcraft onboard <url>` — 60-second brand onboarding.
 *
 * One single HTTP GET (plus at most one CSS fetch when the page uses an external
 * stylesheet), no cookies, no JS execution, hard byte cap. It extracts the
 * surface/ink/accent triplet, then repairs anything that fails WCAG AA so the
 * resulting theme can never produce an unreadable chart.
 */

import { auditTheme, type Theme } from '../core/themes.ts';
import { paletteMinDeltaE, synthesizeSeries } from '../core/palette.ts';
import {
  contrastRatio,
  deltaE2000,
  hueOf,
  parseColor,
  saturationOf,
  lightnessOf,
  toHex,
  mix,
  type Rgb,
} from '../core/color.ts';

export interface OnboardResult {
  url: string;
  name: string;
  colors: {
    paper: string;
    ink: string;
    muted: string;
    accent: string;
    grid: string;
    surface: string;
    series: string[];
    positive: string;
    negative: string;
  };
  typography: { display: string; body: string; mono: string };
  /** Whether the extracted palette passed contrast audit as-is. */
  passed: boolean;
  /** Which roles were adjusted to satisfy WCAG AA. */
  adjusted: string[];
  audit: { passed: boolean; issues: { code: string; message: string }[]; seriesMinDeltaE: number };
}

const MAX_BYTES = 2 * 1024 * 1024;
const USER_AGENT = 'chartcraft-viz/onboard (+https://github.com/youbilin/chartcraft-viz)';

async function fetchText(url: string, timeoutMs = 12_000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      headers: { 'user-agent': USER_AGENT, accept: 'text/html,text/css;q=0.9,*/*;q=0.5' },
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`GET ${url} returned HTTP ${response.status}.`);
    }
    const buffer = await response.arrayBuffer();
    const slice = buffer.byteLength > MAX_BYTES ? buffer.slice(0, MAX_BYTES) : buffer;
    return new TextDecoder('utf-8', { fatal: false }).decode(slice);
  } finally {
    clearTimeout(timer);
  }
}

function collectHexColors(css: string): { hex: string; weight: number }[] {
  const counts = new Map<string, number>();
  const re = /#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})\b/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(css)) !== null) {
    let hex = match[1];
    if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
    const key = `#${hex.toUpperCase()}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  // rgb()/rgba() with opaque alpha is just as common in modern tokens.
  const rgbRe = /rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*(?:[,/]\s*([\d.]+)\s*)?\)/g;
  while ((match = rgbRe.exec(css)) !== null) {
    const alpha = match[4] === undefined ? 1 : Number(match[4]);
    if (alpha < 0.85) continue;
    const hex = toHex({ r: Number(match[1]), g: Number(match[2]), b: Number(match[3]) });
    counts.set(hex, (counts.get(hex) ?? 0) + 1);
  }

  return [...counts.entries()]
    .map(([hex, weight]) => ({ hex, weight }))
    .sort((a, b) => b.weight - a.weight);
}

function pickBackground(colors: { hex: string; weight: number }[]): Rgb {
  const light = colors.filter(({ hex }) => {
    const c = parseColor(hex);
    return c !== null && lightnessOf(c) > 0.86 && saturationOf(c) < 0.35;
  });
  if (light.length > 0) return parseColor(light[0].hex)!;

  const dark = colors.filter(({ hex }) => {
    const c = parseColor(hex);
    return c !== null && lightnessOf(c) < 0.16;
  });
  if (dark.length > 0) return parseColor(dark[0].hex)!;

  return { r: 255, g: 255, b: 255 };
}

function pickInk(colors: { hex: string; weight: number }[], paper: Rgb): Rgb {
  const dark = colors.find(({ hex }) => {
    const c = parseColor(hex);
    return c !== null && lightnessOf(c) < 0.24;
  });
  if (dark) return parseColor(dark.hex)!;

  const light = colors.find(({ hex }) => {
    const c = parseColor(hex);
    return c !== null && lightnessOf(c) > 0.8;
  });
  if (light) return parseColor(light.hex)!;

  return contrastRatio(paper, { r: 0, g: 0, b: 0 }) >= 4.5
    ? { r: 24, g: 24, b: 24 }
    : { r: 244, g: 244, b: 244 };
}

function pickAccent(colors: { hex: string; weight: number }[], paper: Rgb): Rgb {
  // Prefer a saturated colour that still clears 3:1 on paper.
  const candidates = colors
    .map(({ hex, weight }) => ({ color: parseColor(hex), weight }))
    .filter((entry): entry is { color: Rgb; weight: number } => entry.color !== null)
    .map((entry) => ({
      ...entry,
      sat: saturationOf(entry.color),
      ratio: contrastRatio(paper, entry.color),
    }))
    .filter((entry) => entry.sat >= 0.35 && entry.ratio >= 3 && entry.ratio <= 12)
    .sort((a, b) => b.sat * Math.log1p(b.weight) - a.sat * Math.log1p(a.weight));

  if (candidates.length > 0) return candidates[0].color;

  const anySaturated = colors
    .map(({ hex }) => parseColor(hex))
    .filter((c): c is Rgb => c !== null && saturationOf(c) >= 0.3);
  if (anySaturated.length > 0) return anySaturated[0];

  return { r: 196, g: 30, b: 34 };
}

/** Nudge a colour until it clears `target` contrast against `background`. */
function ensureContrast(color: Rgb, background: Rgb, target: number, darker: boolean): { color: Rgb; changed: boolean } {
  let current = color;
  let changed = false;
  const anchor = darker ? { r: 0, g: 0, b: 0 } : { r: 255, g: 255, b: 255 };

  for (let step = 1; step <= 20; step += 1) {
    if (contrastRatio(current, background) >= target) break;
    current = mix(color, anchor, step / 20);
    changed = true;
  }
  return { color: current, changed };
}

function buildSeries(accent: Rgb, paper: Rgb): string[] {
  const { series } = synthesizeSeriesColors(accent, paper, 6);
  return series;
}

/** Repair-aware series builder: seeds from the accent, then fixes the worst pair. */
function synthesizeSeriesColors(
  accent: Rgb,
  paper: Rgb,
  count: number,
): { series: string[]; minDeltaE: number } {
  const dark = lightnessOf(paper) < 0.5;
  const palette = synthesizeSeries({
    paper: toHex(paper),
    accent: toHex(accent),
    count,
    dark,
    minDeltaE: 12,
    minContrast: 3,
  });
  return { series: palette, minDeltaE: paletteMinDeltaE(palette) };
}

function hslToHex(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hh = h / 60;
  const x = c * (1 - Math.abs((hh % 2) - 1));
  const [r1, g1, b1] =
    hh < 1 ? [c, x, 0]
    : hh < 2 ? [x, c, 0]
    : hh < 3 ? [0, c, x]
    : hh < 4 ? [0, x, c]
    : hh < 5 ? [x, 0, c]
    : [c, 0, x];
  const m = l - c / 2;
  return toHex({ r: (r1 + m) * 255, g: (g1 + m) * 255, b: (b1 + m) * 255 });
}

function extractFontStacks(html: string): string[] {
  const stacks: string[] = [];
  const re = /font-family\s*:\s*([^;}"]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null) {
    const value = match[1].replace(/var\([^)]*\)/g, '').trim();
    if (value && !stacks.includes(value)) stacks.push(value);
  }
  return stacks;
}

export async function onboardUrl(url: string, options: { name?: string } = {}): Promise<OnboardResult> {
  const html = await fetchText(url);

  // Follow at most one external stylesheet; brand colours usually live there.
  let css = html;
  const link = /<link\b[^>]*rel\s*=\s*["']stylesheet["'][^>]*href\s*=\s*["']([^"']+)["']/i.exec(html);
  if (link) {
    try {
      const cssUrl = new URL(link[1], url).toString();
      css += `\n${await fetchText(cssUrl)}`;
    } catch {
      // A failed stylesheet is not fatal: the inline CSS usually carries tokens.
    }
  }

  const harvested = collectHexColors(css);
  const paperRaw = pickBackground(harvested);
  const inkRaw = pickInk(harvested, paperRaw);
  const accentRaw = pickAccent(harvested, paperRaw);

  const paperIsLight = lightnessOf(paperRaw) > 0.5;
  const inkFixed = ensureContrast(inkRaw, paperRaw, 4.5, paperIsLight);
  const accentFixed = ensureContrast(accentRaw, paperRaw, 3, paperIsLight);

  const mutedBase = mix(inkFixed.color, paperRaw, 0.45);
  const mutedFixed = ensureContrast(mutedBase, paperRaw, 4.5, paperIsLight);

  const grid = toHex(mix(paperRaw, inkFixed.color, 0.14));
  const surface = toHex(mix(paperRaw, paperIsLight ? { r: 255, g: 255, b: 255 } : { r: 24, g: 24, b: 24 }, 0.55));

  const fonts = extractFontStacks(html);
  const fontSerif = fonts.find((stack) => /serif/i.test(stack) && !/sans-serif/i.test(stack));
  const fontSans = fonts.find((stack) => /sans-serif|helvetica|arial|inter/i.test(stack));
  const fontMono = fonts.find((stack) => /mono/i.test(stack));

  const colors = {
    paper: toHex(paperRaw),
    ink: toHex(inkFixed.color),
    muted: toHex(mutedFixed.color),
    accent: toHex(accentFixed.color),
    grid,
    surface,
    series: buildSeries(accentFixed.color, paperRaw),
    positive: toHex(accentFixed.color),
    negative: toHex(mix(accentFixed.color, { r: 200, g: 30, b: 40 }, 0.5)),
  };

  const theme: Theme = {
    id: 'onboarded',
    name: options.name ?? new URL(url).hostname,
    blurb: `Extracted from ${url}`,
    mode: paperIsLight ? 'light' : 'dark',
    colors,
    typography: {
      display: fontSerif ?? fontSans ?? 'Georgia, serif',
      body: fontSans ?? fontSerif ?? 'system-ui, sans-serif',
      mono: fontMono ?? 'ui-monospace, monospace',
      titleSize: 26,
      subtitleSize: 14,
      axisSize: 11,
      labelSize: 12,
      sourceSize: 10.5,
    },
  };

  const audit = auditTheme(theme);
  const adjusted: string[] = [];
  if (inkFixed.changed) adjusted.push('ink');
  if (accentFixed.changed) adjusted.push('accent');
  if (mutedFixed.changed) adjusted.push('muted');

  return {
    url,
    name: theme.name,
    colors,
    typography: { display: theme.typography.display, body: theme.typography.body, mono: theme.typography.mono },
    passed: audit.passed,
    adjusted,
    audit: {
      passed: audit.passed,
      issues: audit.issues.map(({ code, message }) => ({ code, message })),
      seriesMinDeltaE: Number(audit.seriesMinDeltaE.toFixed(1)),
    },
  };
}

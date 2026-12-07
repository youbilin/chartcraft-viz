/**
 * Palette synthesis.
 *
 * Categorical palettes that survive colour-vision deficiency cannot be built by
 * picking six pretty hues. The recipe used here:
 *   1. one accent at full strength,
 *   2. the rest separated mostly by *lightness* (which no dichromacy removes),
 *   3. a secondary hue shift so normal-vision readers still see variety,
 *   4. one neutral so a "total"/"other" series is always available.
 *
 * A deterministic repair loop then walks lightness apart until every pair clears
 * the requested CIEDE2000 floor under deuteranopia, protanopia and tritanopia.
 */

import {
  contrastRatio,
  deltaE2000,
  hslToRgb,
  lightnessOf,
  mix,
  parseColor,
  satellite,
  simulateCvd,
  toHex,
  type CvdType,
  type Rgb,
} from './color.ts';

const CVD: CvdType[] = ['deuteranopia', 'protanopia', 'tritanopia'];

/** Designer presets: [hueShift, saturationScale, lightnessDelta] per series slot. */
const PRESETS: [number, number, number][] = [
  [0, 1.0, 0],
  [165, 0.85, -0.06],
  [0, 0.62, -0.2],
  [-72, 0.9, 0.14],
  [46, 0.78, -0.3],
  [0, 0.06, 0.22],
  [206, 0.8, 0.2],
  [-132, 0.75, -0.12],
];

export interface PaletteOptions {
  paper: string;
  accent: string;
  count?: number;
  /** Minimum perceived difference under any dichromacy. */
  minDeltaE?: number;
  /** Minimum contrast against paper (3:1 for graphical objects). */
  minContrast?: number;
  dark?: boolean;
}

function worstDelta(a: Rgb, b: Rgb): number {
  let worst = Number.POSITIVE_INFINITY;
  for (const cvd of CVD) {
    worst = Math.min(worst, deltaE2000(simulateCvd(a, cvd), simulateCvd(b, cvd)));
  }
  return worst;
}

function clampLightness(value: number, dark: boolean): number {
  return Math.min(dark ? 0.94 : 0.92, Math.max(dark ? 0.22 : 0.14, value));
}

/** Shift a color's lightness only — the safest axis for CVD separation. */
function withLightness(color: Rgb, paper: Rgb, lightness: number, minContrast: number): Rgb | null {
  const [h, s] = satellite(color);
  const target = hslToRgb(h, s, lightness);
  return contrastRatio(target, paper) >= minContrast ? target : retryContrast(target, paper, minContrast, lightnessOf(paper) > 0.5);
}

function retryContrast(color: Rgb, paper: Rgb, minContrast: number, darken: boolean): Rgb | null {
  const anchor: Rgb = darken ? { r: 0, g: 0, b: 0 } : { r: 255, g: 255, b: 255 };
  for (let step = 1; step <= 16; step += 1) {
    const candidate = mix(color, anchor, step / 16);
    if (contrastRatio(candidate, paper) >= minContrast) return candidate;
  }
  return null;
}

/** Build the initial palette from the preset ladder. */
function seedPalette(options: PaletteOptions): Rgb[] {
  const paper = parseColor(options.paper) ?? { r: 255, g: 255, b: 255 };
  const accent = parseColor(options.accent) ?? { r: 196, g: 30, b: 34 };
  const dark = options.dark ?? lightnessOf(paper) < 0.5;
  const minContrast = options.minContrast ?? 3;
  const [accentHue, accentSat, accentLight] = satellite(accent);

  const count = options.count ?? 6;
  const out: Rgb[] = [accent];

  for (let idx = 1; idx < count; idx += 1) {
    const preset = PRESETS[Math.min(idx, PRESETS.length - 1)];
    const [hueShift, satScale, lightDelta] = preset;
    // In dark mode, "lighter" means more legible; invert the delta direction.
    const delta = dark ? -lightDelta : lightDelta;
    const lightness = clampLightness(accentLight + delta, dark);
    const saturation = Math.min(0.95, Math.max(0.08, accentSat * satScale));
    const hue = (accentHue + hueShift + 360) % 360;

    let candidate = hslToRgb(hue, saturation, lightness);
    if (contrastRatio(candidate, paper) < minContrast) {
      candidate = retryContrast(candidate, paper, minContrast, lightnessOf(paper) > 0.5) ?? candidate;
    }
    out.push(candidate);
  }

  return out;
}

/**
 * Deterministic repair: repeatedly take the single worst pair and move the later
 * series to whatever hue/lightness in reach maximizes its distance to *every*
 * other series, subject to the contrast floor. No RNG, bounded passes.
 */
function repairPalette(colors: Rgb[], options: PaletteOptions): Rgb[] {
  const paper = parseColor(options.paper) ?? { r: 255, g: 255, b: 255 };
  const dark = options.dark ?? lightnessOf(paper) < 0.5;
  const minContrast = options.minContrast ?? 3;
  const minDeltaE = options.minDeltaE ?? 12;

  const working = colors.map((color) => ({ ...color }));
  const maxPasses = 80;

  const worstPair = (): { i: number; j: number; delta: number } => {
    let worst = { i: 0, j: 1, delta: Number.POSITIVE_INFINITY };
    for (let i = 0; i < working.length; i += 1) {
      for (let j = i + 1; j < working.length; j += 1) {
        const delta = worstDelta(working[i], working[j]);
        if (delta < worst.delta) worst = { i, j, delta };
      }
    }
    return worst;
  };

  const minimumScore = (candidate: Rgb, skipIndex: number): number => {
    let score = Number.POSITIVE_INFINITY;
    for (let k = 0; k < working.length; k += 1) {
      if (k === skipIndex) continue;
      score = Math.min(score, worstDelta(working[k], candidate));
    }
    return score;
  };

  for (let pass = 0; pass < maxPasses; pass += 1) {
    const { i, j, delta } = worstPair();
    if (delta >= minDeltaE) break;

    const current = working[j];
    const [baseHue, baseSat, baseLight] = satellite(current);
    let best: { color: Rgb; score: number } | null = null;

    for (const hueStep of [0, -18, 18, -36, 36, -60, 60, -90, 90]) {
      for (const lightStep of [0, -0.05, 0.05, -0.1, 0.1, -0.16, 0.16, -0.22, 0.22]) {
        const lightness = clampLightness(baseLight + lightStep, dark);
        const hue = (baseHue + hueStep + 360) % 360;
        let candidate = hslToRgb(hue, baseSat, lightness);
        if (contrastRatio(candidate, paper) < minContrast) {
          const fixed = retryContrast(candidate, paper, minContrast, lightnessOf(paper) > 0.5);
          if (!fixed) continue;
          candidate = fixed;
        }
        if (toHex(candidate) === toHex(current)) continue;

        const score = minimumScore(candidate, j);
        if (!best || score > best.score) best = { color: candidate, score };
      }
    }

    if (!best || best.score <= delta) break;
    working[j] = best.color;
    void i;
  }

  return working;
}

/** Final palette as hex strings. */
export function synthesizeSeries(options: PaletteOptions): string[] {
  const seeded = seedPalette(options);
  const repaired = repairPalette(seeded, options);
  return repaired.map((color) => toHex(color));
}

/** Minimum pairwise CVD ΔE of a palette, for reporting. */
export function paletteMinDeltaE(palette: string[]): number {
  let worst = Number.POSITIVE_INFINITY;
  for (let i = 0; i < palette.length; i += 1) {
    for (let j = i + 1; j < palette.length; j += 1) {
      const a = parseColor(palette[i]);
      const b = parseColor(palette[j]);
      if (!a || !b) continue;
      worst = Math.min(worst, worstDelta(a, b));
    }
  }
  return Number.isFinite(worst) ? worst : 0;
}

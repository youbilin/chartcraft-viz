/**
 * Color science utilities: parsing, WCAG contrast, color-vision-deficiency
 * simulation (Machado 2009) and CIEDE2000 perceptual difference.
 *
 * Everything here is pure and dependency-free so the gates stay deterministic.
 */

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface RgbFloat {
  r: number;
  g: number;
  b: number;
}

const HEX_SHORT = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i;
const HEX_LONG = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})?$/i;
const RGB_FN = /^rgba?\(\s*([\d.]+%?)\s*[, ]\s*([\d.]+%?)\s*[, ]\s*([\d.]+%?)/i;

/** Parse `#rgb`, `#rrggbb`, `#rrggbbaa` or `rgb()/rgba()` into 0-255 channels. */
export function parseColor(input: string): Rgb | null {
  const value = input.trim();
  const short = HEX_SHORT.exec(value);
  if (short) {
    return {
      r: parseInt(short[1] + short[1], 16),
      g: parseInt(short[2] + short[2], 16),
      b: parseInt(short[3] + short[3], 16),
    };
  }
  const long = HEX_LONG.exec(value);
  if (long) {
    return {
      r: parseInt(long[1], 16),
      g: parseInt(long[2], 16),
      b: parseInt(long[3], 16),
    };
  }
  const fn = RGB_FN.exec(value);
  if (fn) {
    const channel = (raw: string): number => {
      const n = parseFloat(raw);
      return raw.endsWith('%') ? Math.round((n / 100) * 255) : Math.round(n);
    };
    return { r: channel(fn[1]), g: channel(fn[2]), b: channel(fn[3]) };
  }
  return null;
}

export function toHex({ r, g, b }: Rgb): string {
  const clamp = (n: number): number => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[r, g, b].map((c) => clamp(c).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

function srgbToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(channel: number): number {
  const c = Math.max(0, Math.min(1, channel));
  return (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055) * 255;
}

/** WCAG 2.x relative luminance. */
export function relativeLuminance(color: Rgb): number {
  return (
    0.2126 * srgbToLinear(color.r) +
    0.7152 * srgbToLinear(color.g) +
    0.0722 * srgbToLinear(color.b)
  );
}

/** WCAG 2.x contrast ratio, always >= 1. */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

export function contrastRatioHex(a: string, b: string): number | null {
  const ca = parseColor(a);
  const cb = parseColor(b);
  if (!ca || !cb) return null;
  return contrastRatio(ca, cb);
}

/** WCAG AA: 4.5:1 for normal text, 3:1 for large text and UI/graphical objects. */
export const WCAG_AA_TEXT = 4.5;
export const WCAG_AA_LARGE = 3;

export type CvdType = 'deuteranopia' | 'protanopia' | 'tritanopia' | 'achromatopsia';

// Machado, Oliveira & Fernandes (2009), severity 1.0, applied in linear RGB.
const CVD_MATRIX: Record<CvdType, [number, number, number, number, number, number, number, number, number]> = {
  deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  protanopia: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  tritanopia: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
  achromatopsia: [0.299, 0.587, 0.114, 0.299, 0.587, 0.114, 0.299, 0.587, 0.114],
};

export const CVD_TYPES: CvdType[] = ['deuteranopia', 'protanopia', 'tritanopia'];

/**
 * Per-type separation floors (CIEDE2000).
 *
 * Deuteranopia (1 in 12 men) and protanopia (1 in 100) are the ones that
 * actually destroy categorical palettes, so they get the strict floor.
 * Tritanopia is ~1 in 10,000 and mostly collapses blue/green; a lower floor keeps
 * the promise honest without forcing every palette into four hues.
 */
export const CVD_MIN_DELTA_E: Record<CvdType, number> = {
  deuteranopia: 12,
  protanopia: 12,
  tritanopia: 8,
  achromatopsia: 8,
};

/** Simulate dichromatic vision on an sRGB color. */
export function simulateCvd(color: Rgb, type: CvdType): Rgb {
  const m = CVD_MATRIX[type];
  const lr = srgbToLinear(color.r);
  const lg = srgbToLinear(color.g);
  const lb = srgbToLinear(color.b);
  return {
    r: linearToSrgb(m[0] * lr + m[1] * lg + m[2] * lb),
    g: linearToSrgb(m[3] * lr + m[4] * lg + m[5] * lb),
    b: linearToSrgb(m[6] * lr + m[7] * lg + m[8] * lb),
  };
}

/** Convert to CIE L*a*b* (D65 reference white). */
export function rgbToLab(color: Rgb): [number, number, number] {
  const r = srgbToLinear(color.r);
  const g = srgbToLinear(color.g);
  const b = srgbToLinear(color.b);

  const x = (r * 0.4124564 + g * 0.3575761 + b * 0.1804375) / 0.95047;
  const y = (r * 0.2126729 + g * 0.7151522 + b * 0.072175) / 1.0;
  const z = (r * 0.0193339 + g * 0.119192 + b * 0.9503041) / 1.08883;

  const f = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);

  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/**
 * CIEDE2000 color difference (kL = kC = kH = 1).
 * Values below ~2 are imperceptible; above ~10 read as clearly different.
 */
export function deltaE2000(a: Rgb, b: Rgb): number {
  const [L1, a1, b1] = rgbToLab(a);
  const [L2, a2, b2] = rgbToLab(b);

  const rad = Math.PI / 180;
  const deg = 180 / Math.PI;

  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cbar = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cbar ** 7 / (Cbar ** 7 + 25 ** 7)));

  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);

  const hue = (bp: number, ap: number): number => {
    if (ap === 0 && bp === 0) return 0;
    const h = Math.atan2(bp, ap) * deg;
    return h >= 0 ? h : h + 360;
  };
  const h1p = hue(b1, a1p);
  const h2p = hue(b2, a2p);

  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360;
    else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * rad);

  const Lbarp = (L1 + L2) / 2;
  const Cbarp = (C1p + C2p) / 2;
  let hbarp = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) > 180) hbarp += h1p + h2p < 360 ? 360 : -360;
    hbarp /= 2;
  }

  const T =
    1 -
    0.17 * Math.cos((hbarp - 30) * rad) +
    0.24 * Math.cos(2 * hbarp * rad) +
    0.32 * Math.cos((3 * hbarp + 6) * rad) -
    0.2 * Math.cos((4 * hbarp - 63) * rad);

  const dTheta = 30 * Math.exp(-(((hbarp - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cbarp ** 7 / (Cbarp ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lbarp - 50) ** 2) / Math.sqrt(20 + (Lbarp - 50) ** 2);
  const Sc = 1 + 0.045 * Cbarp;
  const Sh = 1 + 0.015 * Cbarp * T;
  const Rt = -Math.sin(2 * dTheta * rad) * Rc;

  return Math.sqrt(
    (dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh),
  );
}

/** Hue angle in degrees, used by the rainbow-palette heuristic. */
export function hueOf(color: Rgb): number {
  const r = color.r / 255;
  const g = color.g / 255;
  const b = color.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  if (delta === 0) return 0;
  let h: number;
  if (max === r) h = ((g - b) / delta) % 6;
  else if (max === g) h = (b - r) / delta + 2;
  else h = (r - g) / delta + 4;
  h *= 60;
  return h < 0 ? h + 360 : h;
}

/** HSL saturation, 0-1. */
export function saturationOf(color: Rgb): number {
  const r = color.r / 255;
  const g = color.g / 255;
  const b = color.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return 0;
  return l > 0.5 ? (max - min) / (2 - max - min) : (max - min) / (max + min);
}

/** HSL lightness, 0-1. */
export function lightnessOf(color: Rgb): number {
  return (Math.max(color.r, color.g, color.b) + Math.min(color.r, color.g, color.b)) / 510;
}

/** HSL → RGB, h in degrees, s/l in 0-1. */
export function hslToRgb(h: number, s: number, l: number): Rgb {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hh = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hh % 2) - 1));
  const [r1, g1, b1] =
    hh < 1 ? [c, x, 0]
    : hh < 2 ? [x, c, 0]
    : hh < 3 ? [0, c, x]
    : hh < 4 ? [0, x, c]
    : hh < 5 ? [x, 0, c]
    : [c, 0, x];
  const m = l - c / 2;
  return { r: (r1 + m) * 255, g: (g1 + m) * 255, b: (b1 + m) * 255 };
}

/** Convenience: hue/saturation/lightness triplet of a color. */
export function satellite(color: Rgb): [number, number, number] {
  return [hueOf(color), saturationOf(color), lightnessOf(color)];
}

/** Mix two colors in linear space; t=0 returns a, t=1 returns b. */
export function mix(a: Rgb, b: Rgb, t: number): Rgb {
  const lerp = (x: number, y: number): number => {
    const lx = srgbToLinear(x);
    const ly = srgbToLinear(y);
    return linearToSrgb(lx + (ly - lx) * t);
  };
  return { r: lerp(a.r, b.r), g: lerp(a.g, b.g), b: lerp(a.b, b.b) };
}

/** Hex string helper around mix(). */
export function mixHex(a: string, b: string, t: number): string {
  const ca = parseColor(a);
  const cb = parseColor(b);
  if (!ca || !cb) return a;
  return toHex(mix(ca, cb, t));
}

/** Choose whichever of `light`/`dark` has the better contrast on `background`. */
export function readableInk(background: string, light = '#FFFFFF', dark = '#111111'): string {
  const bg = parseColor(background);
  const l = parseColor(light);
  const d = parseColor(dark);
  if (!bg || !l || !d) return dark;
  return contrastRatio(bg, l) >= contrastRatio(bg, d) ? light : dark;
}

/** Format `#abcdef` as `rgba(r,g,b,a)` for SVG fill-opacity-free styling. */
export function withAlpha(hex: string, alpha: number): string {
  const c = parseColor(hex);
  if (!c) return hex;
  return `rgba(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)},${alpha})`;
}

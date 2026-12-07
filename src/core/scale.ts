/**
 * Scales: linear (with nice ticks) and band. Pure functions, no D3.
 */

export interface LinearScale {
  domain: [number, number];
  range: [number, number];
  (value: number): number;
  invert(px: number): number;
}

export function linear(domain: [number, number], range: [number, number]): LinearScale {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const span = d1 - d0;
  const scale = ((value: number): number => {
    if (span === 0) return (r0 + r1) / 2;
    return r0 + ((value - d0) / span) * (r1 - r0);
  }) as LinearScale;
  scale.domain = domain;
  scale.range = range;
  scale.invert = (px: number): number => {
    const rSpan = r1 - r0;
    if (rSpan === 0) return d0;
    return d0 + ((px - r0) / rSpan) * span;
  };
  return scale;
}

export interface BandScale {
  domain: string[];
  step: number;
  bandwidth: number;
  (label: string): number;
  center(label: string): number;
}

export function band(domain: string[], range: [number, number], paddingInner = 0.22, paddingOuter = 0.1): BandScale {
  const [r0, r1] = range;
  const total = Math.max(1, r1 - r0);
  const n = Math.max(1, domain.length);
  const step = total / (n - paddingInner + 2 * paddingOuter);
  const bandwidth = step * (1 - paddingInner);
  const start = r0 + step * paddingOuter;

  const scale = ((label: string): number => {
    const idx = domain.indexOf(label);
    return start + (idx < 0 ? 0 : idx * step);
  }) as BandScale;

  scale.domain = domain;
  scale.step = step;
  scale.bandwidth = bandwidth;
  scale.center = (label: string): number => scale(label) + bandwidth / 2;
  return scale;
}

/** Round a raw step up to 1/2/2.5/5 × 10^k. */
function niceStep(rough: number): number {
  if (rough <= 0 || !Number.isFinite(rough)) return 1;
  const power = 10 ** Math.floor(Math.log10(rough));
  const fraction = rough / power;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
  return nice * power;
}

export interface NiceDomain {
  domain: [number, number];
  ticks: number[];
}

/**
 * Expand a domain to round numbers and pick 3–7 ticks.
 * `includeZero` is required for bar/area charts and forbidden for index charts.
 */
export function niceDomain(
  rawMin: number,
  rawMax: number,
  options: { count?: number; includeZero?: boolean; padRatio?: number; integer?: boolean } = {},
): NiceDomain {
  const { count = 5, includeZero = true, padRatio = 0.06, integer = false } = options;

  let min = Number.isFinite(rawMin) ? rawMin : 0;
  let max = Number.isFinite(rawMax) ? rawMax : 1;

  if (includeZero) {
    min = Math.min(0, min);
    max = Math.max(0, max);
  }
  if (min === max) {
    if (min === 0) {
      max = 1;
    } else {
      const pad = Math.abs(min) * 0.2 || 1;
      min -= pad;
      max += pad;
    }
  }

  const span = max - min;
  // Pad first, then re-apply the zero clamp: padding a positive domain must
  // never push the axis below zero when includeZero already anchored it there.
  const padded: [number, number] = [min - span * padRatio, max + span * padRatio];
  if (includeZero) {
    padded[0] = Math.min(padded[0], 0);
    padded[1] = Math.max(padded[1], 0);
    if (min >= 0) padded[0] = 0;
    if (max <= 0) padded[1] = 0;
  }

  const step = niceStep((padded[1] - padded[0]) / Math.max(2, count - 1));
  const niceMin = Math.floor(padded[0] / step) * step;
  const niceMax = Math.ceil(padded[1] / step) * step;

  const ticks: number[] = [];
  // Guard against floating-point runaway on tiny steps.
  const guard = 200;
  for (let value = niceMin, i = 0; value <= niceMax + step * 1e-9 && i < guard; value += step, i += 1) {
    ticks.push(Number(value.toFixed(10)));
  }

  const domain: [number, number] = [niceMin, niceMax];
  if (integer) {
    return {
      domain: [Math.floor(niceMin), Math.ceil(niceMax)],
      ticks: ticks.filter((tick) => Number.isInteger(tick)),
    };
  }
  return { domain, ticks };
}

/** Format an axis tick without fake precision. */
export function formatTick(value: number, step?: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${trimZero(value / 1_000_000_000)}B`;
  if (abs >= 1_000_000) return `${trimZero(value / 1_000_000)}M`;
  if (abs >= 10_000) return `${trimZero(value / 1000)}k`;

  const decimals = step !== undefined && step > 0
    ? Math.max(0, Math.min(4, -Math.floor(Math.log10(step)) + (step < 1 ? 0 : 0)))
    : abs < 1
      ? 2
      : abs < 10
        ? 1
        : 0;

  return trimZero(Number(value.toFixed(decimals)));
}

function trimZero(value: number): string {
  const rounded = Number(value.toFixed(6));
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

/** Percent formatting that keeps one decimal only when it matters. */
export function formatValue(value: number, decimals?: number): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const d = decimals ?? (abs >= 100 ? 0 : abs >= 10 ? 1 : 2);
  return Number(value.toFixed(d)).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: d,
  });
}

export function formatPercent(value: number, decimals = 1): string {
  return `${Number(value.toFixed(decimals))}%`;
}

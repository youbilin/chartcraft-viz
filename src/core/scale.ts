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

/**
 * Format an axis tick without fake precision.
 *
 * A tick row must be internally consistent: once any tick in the series is a
 * round thousand we compact *all* of them, so an axis never reads
 * "0 / 500 / 1k / 1500 / 2k".
 */
export function formatTick(value: number, step?: number, compact?: boolean): string {
  // Zero is zero on every axis: never "0k", "0.0" or "-0".
  if (value === 0) return '0';
  const abs = Math.abs(value);
  const useCompact = compact ?? (abs >= 1000 && Number.isInteger(value / 1000));

  if (abs >= 1_000_000_000) return `${trimZero(value / 1_000_000_000)}B`;
  if (abs >= 1_000_000) return `${trimZero(value / 1_000_000)}M`;
  if (useCompact) return `${trimZero(value / 1000)}k`;

  const decimals = step !== undefined && step > 0
    ? Math.max(0, Math.min(4, -Math.floor(Math.log10(step))))
    : abs < 1
      ? 2
      : abs < 10
        ? 1
        : 0;

  return trimZero(Number(value.toFixed(decimals)));
}

/**
 * True when the tick row should be printed in compact "k/M" units.
 *
 * Two conditions, both needed: the largest tick is at least 10k, and every
 * non-zero tick divides evenly into its unit. Otherwise an axis like
 * 0/500/1k/1500/2k mixes notations and reads worse than plain numbers.
 */
export function ticksAreCompact(ticks: number[]): boolean {
  const nonZero = ticks.filter((tick) => tick !== 0);
  if (nonZero.length === 0) return false;
  const largest = Math.max(...nonZero.map((tick) => Math.abs(tick)));
  if (largest < 10_000) return false;
  if (largest >= 1_000_000) {
    return nonZero.every((tick) => Number.isInteger(tick / 1_000_000) || Number.isInteger(tick / 100_000));
  }
  return nonZero.every((tick) => Number.isInteger(tick / 1000));
}

/** Format a whole tick series consistently. */
export function formatTickSeries(ticks: number[]): string[] {
  const step = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : undefined;
  const compact = ticksAreCompact(ticks);
  return ticks.map((tick) => formatTick(tick, step, compact));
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

/**
 * Chart type registry — the 12 templates that cover ~85% of reporting needs.
 */

import type { ChartKind } from '../core/dataset.ts';
import type { ChartDefinition } from './types.ts';
import { annotatedLine } from '../charts/annotated-line.ts';
import { dumbbell } from '../charts/dumbbell.ts';
import { slope } from '../charts/slope.ts';
import { smallMultiples } from '../charts/small-multiples.ts';
import { bullet } from '../charts/bullet.ts';
import { waterfall } from '../charts/waterfall.ts';
import { divergingBar } from '../charts/diverging-bar.ts';
import { heatmap } from '../charts/heatmap.ts';
import { rankedBar } from '../charts/ranked-bar.ts';
import { beeswarm } from '../charts/beeswarm.ts';
import { kpiCard } from '../charts/kpi-card.ts';
import { dataTable } from '../charts/data-table.ts';

const DEFINITIONS: ChartDefinition[] = [
  annotatedLine,
  rankedBar,
  dumbbell,
  slope,
  smallMultiples,
  bullet,
  waterfall,
  divergingBar,
  heatmap,
  beeswarm,
  kpiCard,
  dataTable,
];

export function listCharts(): ChartDefinition[] {
  return [...DEFINITIONS];
}

export function getChart(kind: string): ChartDefinition {
  const found = DEFINITIONS.find((def) => def.kind === kind);
  if (!found) {
    throw new Error(
      `Unknown chart type "${kind}". Available: ${DEFINITIONS.map((def) => def.kind).join(', ')}`,
    );
  }
  return found;
}

export function chartKinds(): ChartKind[] {
  return DEFINITIONS.map((def) => def.kind);
}

export function chartFamilies(): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const def of DEFINITIONS) {
    out[def.family] = [...(out[def.family] ?? []), def.kind];
  }
  return out;
}

/** Recommend a chart type from the shape of the data, for `chartcraft suggest`. */
export function suggestChart(input: {
  seriesCount: number;
  categoryCount: number;
  hasNegative: boolean;
  hasTimeSeries: boolean;
}): { kind: ChartKind; reason: string } {
  const { seriesCount, categoryCount, hasNegative, hasTimeSeries } = input;

  if (hasNegative && seriesCount === 1) {
    return { kind: 'diverging-bar', reason: 'one series with positive and negative values' };
  }
  if (seriesCount === 2 && categoryCount >= 4) {
    return { kind: 'dumbbell', reason: 'two states across many categories' };
  }
  if (seriesCount === 2 && categoryCount === 2) {
    return { kind: 'slope', reason: 'two periods, few categories' };
  }
  if (seriesCount === 1 && categoryCount >= 8) {
    return { kind: 'ranked-bar', reason: 'many categories, ranking matters' };
  }
  if (seriesCount > 4) {
    return { kind: 'small-multiples', reason: 'many series, compare shape not values' };
  }
  if (hasTimeSeries) {
    return { kind: 'annotated-line', reason: 'ordered time series with inflection points' };
  }
  return { kind: 'ranked-bar', reason: 'default comparison fallback' };
}

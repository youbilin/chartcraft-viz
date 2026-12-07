/**
 * Chart type registry.
 */

import type { ChartKind } from '../core/dataset.ts';
import type { ChartDefinition } from './types.ts';
import { annotatedLine } from '../charts/annotated-line.ts';

const DEFINITIONS: ChartDefinition[] = [annotatedLine];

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

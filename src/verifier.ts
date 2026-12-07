import { checkDataFidelity } from './gates/data-fidelity.ts';
import { checkColorContrast } from './gates/color-contrast.ts';
import { checkLayoutOverflow } from './gates/layout-overflow.ts';
import { checkEditorialLint } from './gates/editorial-lint.ts';
import type { VerificationReport } from './types.ts';

export const VERSION = '0.2.0';

export interface VerifyOptions {
  file: string;
  html: string;
  /** Human-readable label for the source dataset, used in errors. */
  source?: string;
  /** Raw source CSV/JSON text. */
  sourceData?: string;
}

/**
 * Runs all 4 deterministic ChartCraft gates in order.
 * Gates are pure functions of the HTML (+ optional source data): no network, no DOM.
 */
export function verifyChart(options: VerifyOptions): VerificationReport {
  const started = performance.now();
  const sourceName = options.source ?? 'data.csv';

  const gates = [
    checkDataFidelity(options.html, options.sourceData, sourceName),
    checkColorContrast(options.html),
    checkLayoutOverflow(options.html),
    checkEditorialLint(options.html),
  ];

  const passedCount = gates.filter((gate) => gate.status === 'pass').length;

  return {
    file: options.file,
    source: options.source,
    passedCount,
    totalGates: gates.length,
    passed: passedCount === gates.length,
    gates,
    durationMs: Number((performance.now() - started).toFixed(2)),
    chartcraft: {
      version: VERSION,
      generatedAt: new Date().toISOString(),
    },
  };
}

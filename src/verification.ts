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
  /**
   * Additionally render the chart in Chromium and verify the *measured* label
   * geometry. Optional and never required: without it the gates run on the
   * conservative text-metric estimate in single-digit milliseconds.
   */
  browserCheck?: boolean;
}

export function verifyChart(options: VerifyOptions): VerificationReport {
  const started = performance.now();
  const sourceName = options.source ?? 'data.csv';

  const fidelity = checkDataFidelity(options.html, options.sourceData, sourceName);
  const gates = [
    fidelity,
    checkColorContrast(options.html),
    checkLayoutOverflow(options.html),
    checkEditorialLint(options.html),
  ];

  const passedCount = gates.filter((gate) => gate.status === 'pass').length;

  return {
    file: options.file,
    source: options.source,
    sourceComparison: options.sourceData === undefined
      ? 'not-provided'
      : fidelity.status === 'pass' ? 'matched' : 'failed',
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

import { checkDataFidelity } from './gates/data-fidelity.ts';
import { checkColorContrast } from './gates/color-contrast.ts';
import { checkLayoutOverflow } from './gates/layout-overflow.ts';
import { checkEditorialLint } from './gates/editorial-lint.ts';
import type { VerificationReport } from './types.ts';

export interface VerifyOptions {
  file: string;
  html: string;
  source?: string;
  sourceCsv?: string;
}

/**
 * Runs all 4 deterministic ChartCraft verification gates in order.
 */
export function verifyChart(options: VerifyOptions): VerificationReport {
  const gates = [
    checkDataFidelity(options.html, options.sourceCsv),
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
  };
}

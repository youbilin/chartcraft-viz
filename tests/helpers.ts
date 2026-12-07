/**
 * Shared fixtures for the test suite.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderChart } from '../src/render/engine.ts';
import { verifyChart } from '../src/verifier.ts';
import type { VerificationReport } from '../src/types.ts';

export function read(file: string): string {
  return readFileSync(resolve(file), 'utf8');
}

export function renderFixture(
  chart = 'annotated-line',
  dataFile = 'data/agent-adoption.csv',
  overrides: Partial<Parameters<typeof renderChart>[2]> = {},
): { html: string; source: string } {
  const source = read(dataFile);
  const result = renderChart(source, dataFile, {
    chart,
    title: 'Agent-written pull requests more than tripled since 2023',
    subtitle: 'Share of sampled pull requests drafted with coding agents (%), 2021–2026',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
    ...overrides,
  });
  return { html: result.html, source };
}

export function verifyFixture(
  chart = 'annotated-line',
  dataFile = 'data/agent-adoption.csv',
  overrides: Partial<Parameters<typeof renderChart>[2]> = {},
): VerificationReport {
  const { html, source } = renderFixture(chart, dataFile, overrides);
  return verifyChart({ file: `${chart}.html`, html, source: dataFile, sourceData: source });
}

export function gate(report: VerificationReport, name: string) {
  const found = report.gates.find((item) => item.gate === name);
  if (!found) throw new Error(`gate ${name} missing from report`);
  return found;
}

export function codes(report: VerificationReport): string[] {
  return report.gates.flatMap((item) => item.issues.map((issue) => issue.code));
}

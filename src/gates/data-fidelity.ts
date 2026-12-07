import type { GateIssue, GateResult } from '../types.ts';

function countCsvRows(csvContent: string): number {
  const lines = csvContent
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length <= 1) {
    return 0;
  }
  return lines.length - 1;
}

/**
 * Gate 1: Data Fidelity Gate.
 * Verifies the chart embeds a deterministic JSON payload in `#chart-data`
 * and matches the source CSV row count when provided.
 */
export function checkDataFidelity(html: string, sourceCsv?: string): GateResult {
  const issues: GateIssue[] = [];
  const match = html.match(
    /<script[^>]*type=["']application\/json["'][^>]*id=["']chart-data["'][^>]*>([\s\S]*?)<\/script>/i,
  );

  if (!match) {
    issues.push({
      code: 'MISSING_CHART_DATA',
      message: 'Missing <script type="application/json" id="chart-data"> block.',
      suggestion: 'Embed raw source rows in #chart-data instead of hardcoding SVG values.',
    });
    return {
      gate: 'data-fidelity',
      status: 'fail',
      summary: 'Embedded JSON chart-data block not found.',
      issues,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(match[1].trim());
  } catch (err) {
    issues.push({
      code: 'INVALID_CHART_JSON',
      message: `Invalid JSON inside #chart-data: ${(err as Error).message}`,
    });
    return {
      gate: 'data-fidelity',
      status: 'fail',
      summary: 'Failed to parse #chart-data JSON.',
      issues,
    };
  }

  const rows = Array.isArray(parsed) ? parsed : [];
  if (rows.length === 0) {
    issues.push({
      code: 'EMPTY_CHART_DATA',
      message: '#chart-data must be a non-empty JSON array of records.',
    });
  }

  if (sourceCsv !== undefined) {
    const expectedRows = countCsvRows(sourceCsv);
    if (rows.length !== expectedRows) {
      issues.push({
        code: 'ROW_COUNT_MISMATCH',
        message: `Expected ${expectedRows} data rows from source CSV, found ${rows.length} in #chart-data.`,
        suggestion: 'Re-sync #chart-data directly from the source CSV without truncation.',
      });
    }
  }

  // TODO(P0): Compare every numeric field, aggregate total, and rendered SVG text label against source CSV/JSON.
  return {
    gate: 'data-fidelity',
    status: issues.length === 0 ? 'pass' : 'fail',
    summary:
      issues.length === 0
        ? `Verified ${rows.length} embedded data record(s) in #chart-data.`
        : `Data fidelity failed with ${issues.length} issue(s).`,
    issues,
  };
}

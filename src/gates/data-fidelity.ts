/**
 * Gate 1 — Data Fidelity.
 *
 * Two independent audits:
 *  A. `#chart-data` must reproduce the source dataset cell-for-cell (no rounding,
 *     no dropped rows, no invented columns).
 *  B. Every numeric literal rendered inside an SVG `<text>`/`<tspan>` must be
 *     explainable from the source data, its aggregates, or a declared axis tick.
 *     This is the anti-"hand-written pixel number" clause from ROADMAP §4.2.
 */

import { canonicalNumber, isNumericCell, loadTable, type DataTable } from '../core/data.ts';
import {
  extractSvgTextNodes,
  findChartDataScript,
  numericLiterals,
} from '../core/html.ts';
import type { GateIssue, GateResult } from '../types.ts';

/** Numbers a well-formed chart is allowed to print. */
function buildAllowedValues(table: DataTable): { exact: Set<string>; nearShares: number[] } {
  const allowed = new Set<string>();
  const nearShares: number[] = [];
  const add = (value: number): void => {
    if (!Number.isFinite(value)) return;
    allowed.add(canonicalNumber(value));
    // Rounded presentations of a real value are legitimate label choices.
    for (const decimals of [0, 1, 2, 3]) {
      allowed.add(canonicalNumber(Number(value.toFixed(decimals))));
    }
    // Largest-remainder share allocation truncates before redistributing the
    // remainder, so floor/ceil at 0-1 decimals are still derived numbers.
    for (const decimals of [0, 1]) {
      const factor = 10 ** decimals;
      allowed.add(canonicalNumber(Math.floor(value * factor) / factor));
      allowed.add(canonicalNumber(Math.ceil(value * factor) / factor));
    }
    // Percent shares of a total.
    for (const decimals of [0, 1, 2]) {
      allowed.add(canonicalNumber(Number((value * 100).toFixed(decimals))));
      const factor = 10 ** decimals;
      allowed.add(canonicalNumber(Math.floor(value * 100 * factor) / factor));
      allowed.add(canonicalNumber(Math.ceil(value * 100 * factor) / factor));
    }
  };

  for (const row of table.rows) {
    for (const column of table.columns) {
      const value = row[column];
      if (typeof value === 'number') add(value);
    }
  }

  // Row-wise pairs: dumbbell/slope deltas, and attainment ratios such as
  // "420 of a 500 target" printed as 84%.
  for (const row of table.rows) {
    const numbers = table.numericColumns
      .map((column) => row[column])
      .filter((value): value is number => typeof value === 'number');
    for (let i = 0; i < numbers.length; i += 1) {
      for (let j = 0; j < numbers.length; j += 1) {
        if (i === j) continue;
        const delta = numbers[i] - numbers[j];
        add(delta);
        add(Math.abs(delta));
        if (numbers[j] !== 0) {
          const ratio = (numbers[i] / numbers[j]) * 100;
          add(ratio);
          add(Math.abs(ratio));
          add(((numbers[i] - numbers[j]) / Math.abs(numbers[j])) * 100);
        }
      }
    }
  }

  for (const column of table.numericColumns) {
    const values = table.rows
      .map((row) => row[column])
      .filter((value): value is number => typeof value === 'number');
    if (values.length === 0) continue;

    const total = values.reduce((acc, value) => acc + value, 0);
    const mean = total / values.length;
    const min = Math.min(...values);
    const max = Math.max(...values);
    add(total);
    add(mean);
    add(min);
    add(max);
    add(max - min);

    if (total !== 0) {
      for (const value of values) {
        const share = (value / total) * 100;
        add(share);
        nearShares.push(share);
      }
    }

    // Consecutive deltas and their growth rates, common in slope/waterfall charts.
    for (let i = 1; i < values.length; i += 1) {
      const delta = values[i] - values[i - 1];
      add(delta);
      add(Math.abs(delta));
      if (values[i - 1] !== 0) add(((values[i] - values[i - 1]) / Math.abs(values[i - 1])) * 100);
    }

    // Cumulative sums for running totals / waterfall bridges.
    let running = 0;
    for (const value of values) {
      running += value;
      add(running);
    }

    // Period-over-period change across the whole span (KPI headline deltas).
    const firstValue = values[0];
    const lastValue = values[values.length - 1];
    const span = lastValue - firstValue;
    add(span);
    add(Math.abs(span));
    if (firstValue !== 0) {
      add((span / Math.abs(firstValue)) * 100);
      add(Math.abs((span / Math.abs(firstValue)) * 100));
    }
  }

  // Row and series counts are printed in subtitles constantly.
  for (let n = 0; n <= table.rows.length; n += 1) allowed.add(canonicalNumber(n));
  for (let n = 0; n <= table.columns.length; n += 1) allowed.add(canonicalNumber(n));

  // Column headers are legitimate on-canvas labels even when they look numeric
  // ("region,2021,2026" renders 2021/2026 as period labels).
  for (const column of table.columns) {
    if (isNumericCell(column)) allowed.add(canonicalNumber(Number(column)));
  }

  return { exact: allowed, nearShares };
}

/**
 * Largest-remainder allocation redistributes the rounding remainder to one
 * element, so a printed share can differ from its exact value by up to the
 * number of elements × 0.1. Accept that envelope explicitly instead of
 * loosening the exact-match rule for everything.
 */
function matchesShareEnvelope(literal: string, nearShares: number[]): boolean {
  const value = Number(literal.replace(/,/g, ''));
  if (!Number.isFinite(value)) return false;
  return nearShares.some((share) => Math.abs(share - value) <= Math.max(0.6, nearShares.length * 0.1 + 0.05));
}

/** Nice-number heuristic for axis ticks when a layout manifest is unavailable. */
function looksLikeAxisTick(literal: string, min: number, max: number): boolean {
  const value = Number(literal.replace(/,/g, ''));
  if (!Number.isFinite(value)) return false;
  const span = max - min;
  if (span <= 0) return false;
  if (value < min - span * 0.5 || value > max + span * 0.5) return false;

  const magnitude = 10 ** Math.floor(Math.log10(Math.abs(value) || 1));
  const mantissa = Math.abs(value) / magnitude;
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 8].some((n) => Math.abs(mantissa - n) < 1e-9);
}

function compareCell(
  expected: string,
  actual: unknown,
): { ok: true } | { ok: false; expected: string; actual: string } {
  const expectedTrimmed = expected.trim();
  const actualString =
    actual === null || actual === undefined ? '' : typeof actual === 'number' ? String(actual) : String(actual).trim();

  if (expectedTrimmed === '') {
    return actualString === '' ? { ok: true } : { ok: false, expected: '(empty)', actual: actualString };
  }

  const expectedNumber = Number(expectedTrimmed);
  const isNumericLiteral = /^-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/.test(expectedTrimmed);

  if (isNumericLiteral && Number.isFinite(expectedNumber)) {
    if (typeof actual !== 'number') {
      return { ok: false, expected: expectedTrimmed, actual: actualString || '(missing)' };
    }
    if (Math.abs(actual - expectedNumber) > 1e-9) {
      return { ok: false, expected: expectedTrimmed, actual: String(actual) };
    }
    return { ok: true };
  }

  return actualString.trim() === expectedTrimmed
    ? { ok: true }
    : { ok: false, expected: expectedTrimmed, actual: actualString };
}

export function checkDataFidelity(html: string, sourceText?: string, sourceName?: string): GateResult {
  const started = performance.now();
  const issues: GateIssue[] = [];

  // ---------- Audit A: embedded dataset ----------
  const scriptBody = findChartDataScript(html);
  if (scriptBody === null) {
    return {
      gate: 'data-fidelity',
      status: 'fail',
      summary: 'Embedded JSON chart-data block not found.',
      issues: [
        {
          code: 'MISSING_CHART_DATA',
          message: 'Missing <script type="application/json" id="chart-data"> block.',
          suggestion:
            'Embed the exact source rows in #chart-data; let inline JS derive every number from it.',
          where: '#chart-data',
        },
      ],
      durationMs: performance.now() - started,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(scriptBody.trim());
  } catch (err) {
    return {
      gate: 'data-fidelity',
      status: 'fail',
      summary: 'Failed to parse #chart-data JSON.',
      issues: [
        {
          code: 'INVALID_CHART_JSON',
          message: `Invalid JSON inside #chart-data: ${(err as Error).message}`,
          suggestion: 'Emit strict JSON: double quotes, no trailing commas, no comments.',
          where: '#chart-data',
        },
      ],
      durationMs: performance.now() - started,
    };
  }

  const rows = Array.isArray(parsed) ? (parsed as Record<string, unknown>[]) : [];
  if (!Array.isArray(parsed)) {
    issues.push({
      code: 'CHART_DATA_NOT_ARRAY',
      message: '#chart-data must be a JSON array of row objects.',
      suggestion: 'Wrap the records in a top-level array.',
      where: '#chart-data',
    });
  }
  if (rows.length === 0) {
    issues.push({
      code: 'EMPTY_CHART_DATA',
      message: '#chart-data must contain at least one record.',
      where: '#chart-data',
    });
  }

  let sourceTable: DataTable | null = null;
  let cellsChecked = 0;

  if (sourceText !== undefined) {
    try {
      sourceTable = loadTable(sourceText, sourceName ?? 'data.csv');
    } catch (err) {
      issues.push({
        code: 'UNREADABLE_SOURCE',
        message: `Source dataset could not be parsed: ${(err as Error).message}`,
      });
    }
  }

  if (sourceTable) {
    if (rows.length !== sourceTable.rows.length) {
      issues.push({
        code: 'ROW_COUNT_MISMATCH',
        message: `Source has ${sourceTable.rows.length} row(s); #chart-data has ${rows.length}.`,
        suggestion: 'Re-sync #chart-data from the source file verbatim — never truncate or summarise rows.',
        where: '#chart-data',
      });
    }

    const chartColumns = new Set<string>();
    for (const row of rows) {
      if (row && typeof row === 'object') Object.keys(row).forEach((k) => chartColumns.add(k));
    }
    const missing = sourceTable.columns.filter((column) => !chartColumns.has(column));
    if (missing.length > 0) {
      issues.push({
        code: 'MISSING_COLUMN',
        message: `#chart-data is missing source column(s): ${missing.join(', ')}.`,
        suggestion: 'Copy every column even if the chart only renders one of them.',
        where: '#chart-data',
      });
    }

    const pairCount = Math.min(rows.length, sourceTable.rows.length);
    let tampered = 0;
    for (let i = 0; i < pairCount; i += 1) {
      for (const column of sourceTable.columns) {
        if (!(column in rows[i])) continue;
        cellsChecked += 1;
        const result = compareCell(sourceTable.rawRows[i][sourceTable.columns.indexOf(column)] ?? '', rows[i][column]);
        if (!result.ok) {
          tampered += 1;
          if (tampered <= 12) {
            issues.push({
              code: 'VALUE_MISMATCH',
              message: `Row ${i + 1}, column "${column}": source says ${result.expected}, #chart-data says ${result.actual}.`,
              suggestion: 'Copy the source cell verbatim; never re-round or hand-edit a value.',
              where: `row ${i + 1} · ${column}`,
            });
          }
        }
      }
    }
    if (tampered > 12) {
      issues.push({
        code: 'VALUE_MISMATCH_TRUNCATED',
        message: `${tampered - 12} further cell mismatch(es) suppressed.`,
        suggestion: 'Regenerate #chart-data mechanically from the source file.',
      });
    }
  }

  // ---------- Audit B: rendered numeric literals ----------
  const textNodes = extractSvgTextNodes(html);
  let literalsChecked = 0;
  let unverifiable = 0;

  if (sourceTable) {
    const { exact: allowed, nearShares } = buildAllowedValues(sourceTable);
    const allNumeric = sourceTable.rows.flatMap((row) =>
      sourceTable!.columns
        .map((column) => row[column])
        .filter((value): value is number => typeof value === 'number'),
    );
    const min = allNumeric.length > 0 ? Math.min(...allNumeric) : 0;
    const max = allNumeric.length > 0 ? Math.max(...allNumeric) : 0;

    for (const node of textNodes) {
      for (const literal of numericLiterals(node.text)) {
        literalsChecked += 1;
        const canonical = canonicalNumber(Number(literal.replace(/,/g, '')));
        if (allowed.has(canonical)) continue;
        if (matchesShareEnvelope(literal, nearShares)) continue;
        if (looksLikeAxisTick(literal, min, max)) continue;
        // Dates rendered as bare years are almost always source categories.
        const asNumber = Number(literal.replace(/,/g, ''));
        if (Number.isInteger(asNumber) && asNumber >= 1900 && asNumber <= 2100) {
          const yearInSource = sourceTable.rows.some((row) =>
            sourceTable!.columns.some((column) => {
              const value = row[column];
              if (typeof value === 'number') return value === asNumber;
              return typeof value === 'string' && value.includes(literal);
            }),
          );
          if (yearInSource) continue;
        }
        unverifiable += 1;
        if (unverifiable <= 10) {
          issues.push({
            code: 'UNVERIFIED_RENDERED_NUMBER',
            message: `Rendered label "${node.text}" prints ${literal}, which is not derivable from the source data.`,
            suggestion:
              'Compute label text from #chart-data at render time instead of hardcoding the number.',
            where: 'svg text',
          });
        }
      }
    }

    if (unverifiable > 10) {
      issues.push({
        code: 'UNVERIFIED_RENDERED_NUMBER_TRUNCATED',
        message: `${unverifiable - 10} further unverifiable label number(s) suppressed.`,
        suggestion: 'Drive every printed number from the embedded dataset.',
      });
    }
  }

  const summary =
    issues.length === 0
      ? `Verified ${rows.length} embedded record(s)${sourceTable ? ` against ${cellsChecked} source cell(s)` : ''}${literalsChecked > 0 ? ` and ${literalsChecked} rendered number(s)` : ''}.`
      : `Data fidelity failed with ${issues.length} issue(s).`;

  return {
    gate: 'data-fidelity',
    status: issues.length === 0 ? 'pass' : 'fail',
    summary,
    issues,
    metrics: {
      records: rows.length,
      sourceCellsChecked: cellsChecked,
      renderedNumbersChecked: literalsChecked,
      unverifiableNumbers: unverifiable,
    },
    durationMs: performance.now() - started,
  };
}

/**
 * Gate 1 — Data Fidelity.
 *
 * Two independent audits:
 *  A. `#chart-data` must reproduce the source dataset cell-for-cell (no rounding,
 *     no dropped rows, no invented columns).
 *  B. Rebuild ChartCraft SVGs from their source and saved render options.
 *     Older and third-party SVGs use a heuristic check of their numeric labels.
 */

import { canonicalNumber, isNumericCell, loadTable, type DataTable } from '../core/data.ts';
import {
  extractSvgRoot,
  extractSvgTextNodes,
  findChartDataScript,
  findChartScript,
  numericLiterals,
} from '../core/html.ts';
import { renderChartScene } from '../render/engine.ts';
import { applyTransforms } from '../core/transforms.ts';
import type { ChartSpec } from '../render/document.ts';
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
    if (actual !== expectedNumber) {
      return { ok: false, expected: expectedTrimmed, actual: String(actual) };
    }
    return { ok: true };
  }

  return actualString.trim() === expectedTrimmed
    ? { ok: true }
    : { ok: false, expected: expectedTrimmed, actual: actualString };
}

function isRecord(row: unknown): row is Record<string, unknown> {
  return row !== null && typeof row === 'object' && !Array.isArray(row);
}

function compareEmbeddedRows(
  rows: Record<string, unknown>[],
  expected: DataTable,
  block: string,
  issues: GateIssue[],
  sourcePrefix = '',
): number {
  if (rows.length !== expected.rows.length) {
    issues.push({
      code: `${sourcePrefix}ROW_COUNT_MISMATCH`,
      message: `${block} has ${rows.length} row(s); expected ${expected.rows.length}.`,
      suggestion: `Regenerate ${block} from the declared dataset and transform pipeline.`,
      where: block,
    });
  }

  const embeddedColumns = new Set<string>();
  for (const row of rows) {
    if (isRecord(row)) Object.keys(row).forEach((column) => embeddedColumns.add(column));
  }
  const missing = expected.columns.filter((column) => !embeddedColumns.has(column));
  if (missing.length > 0) {
    issues.push({
      code: `${sourcePrefix}MISSING_COLUMN`,
      message: `${block} is missing column(s): ${missing.join(', ')}.`,
      suggestion: `Keep every column required to reproduce ${block}.`,
      where: block,
    });
  }

  const pairCount = Math.min(rows.length, expected.rows.length);
  let cellsChecked = 0;
  let mismatches = 0;
  for (let rowIndex = 0; rowIndex < pairCount; rowIndex += 1) {
    const row = rows[rowIndex];
    if (!isRecord(row)) continue;
    for (const [columnIndex, column] of expected.columns.entries()) {
      cellsChecked += 1;
      if (!Object.hasOwn(row, column)) {
        mismatches += 1;
        if (mismatches <= 12) {
          issues.push({
            code: `${sourcePrefix}MISSING_SOURCE_CELL`,
            message: `Row ${rowIndex + 1}, column "${column}" is missing from ${block}.`,
            where: `row ${rowIndex + 1} · ${column}`,
          });
        }
        continue;
      }
      const result = compareCell(expected.rawRows[rowIndex][columnIndex] ?? '', row[column]);
      if (!result.ok) {
        mismatches += 1;
        if (mismatches <= 12) {
          issues.push({
            code: `${sourcePrefix}VALUE_MISMATCH`,
            message: `Row ${rowIndex + 1}, column "${column}": expected ${result.expected}, found ${result.actual} in ${block}.`,
            suggestion: `Regenerate ${block} mechanically from the source data.`,
            where: `row ${rowIndex + 1} · ${column}`,
          });
        }
      }
    }
  }
  if (mismatches > 12) {
    issues.push({
      code: `${sourcePrefix}VALUE_MISMATCH_TRUNCATED`,
      message: `${mismatches - 12} further cell mismatch(es) suppressed for ${block}.`,
      suggestion: `Regenerate ${block} mechanically from the source data.`,
    });
  }
  return cellsChecked;
}

function compareRenderedChart(html: string, specText: string, table: DataTable): GateIssue | undefined {
  let rebuilt: ReturnType<typeof renderChartScene>['rendered'];
  try {
    const spec = JSON.parse(specText) as ChartSpec;
    if ((spec.schema !== 1 && spec.schema !== 2) || !Number.isFinite(spec.width) || !Number.isFinite(spec.height)) {
      throw new Error('Unsupported chart specification.');
    }
    const transformed = spec.transforms?.length ? applyTransforms(table, spec.transforms) : table;
    rebuilt = renderChartScene(transformed, spec).rendered;
  } catch (error) {
    return {
      code: 'INVALID_CHART_SPEC',
      message: 'The chart could not be reconstructed from its source and specification: ' + (error as Error).message,
      where: '#chart-spec',
    };
  }

  const expected = rebuilt.scene.toString().trim();
  const actual = /<svg\b[^>]*>([\s\S]*?)<\/svg>/i.exec(html)?.[1].trim().replace(/\r\n/g, '\n');
  const viewBox = extractSvgRoot(html)?.viewBox;
  if (viewBox?.some((coordinate, index) => coordinate !== rebuilt.viewBox[index])) {
    return {
      code: 'RENDERED_VIEWBOX_MISMATCH',
      message: `Expected SVG viewBox "${rebuilt.viewBox.join(' ')}"; found "${viewBox.join(' ')}".`,
      where: 'svg[viewBox]',
    };
  }
  if (actual === expected) return undefined;
  const expectedLabels = extractSvgTextNodes(expected);
  const actualLabels = extractSvgTextNodes(actual ?? '');
  for (let index = 0; index < Math.max(expectedLabels.length, actualLabels.length); index += 1) {
    const want = expectedLabels[index]?.text;
    const found = actualLabels[index]?.text;
    if (want === found) continue;
    return {
      code: 'UNVERIFIED_RENDERED_NUMBER',
      message: 'Chart label ' + (index + 1) + ' should read "' + (want ?? '(no label)') + '"; found "' + (found ?? '(missing)') + '".',
      where: 'SVG label ' + (index + 1),
      suggestion: 'Regenerate the chart from the original data and column mapping.',
    };
  }
  return {
    code: 'RENDERED_MARK_MISMATCH',
    message: 'The SVG marks do not match the geometry or tooltip values recalculated from the source.',
    where: 'svg',
    suggestion: 'Regenerate the chart instead of editing the SVG marks.',
  };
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
  if (rows.some((row) => !isRecord(row))) {
    issues.push({
      code: 'INVALID_CHART_ROW',
      message: 'Every embedded chart row must be an object.',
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

  const specText = findChartScript(html, 'chart-spec');
  let spec: ChartSpec | null = null;
  if (specText !== null) {
    try {
      spec = JSON.parse(specText) as ChartSpec;
    } catch {
      // compareRenderedChart reports the actionable invalid-spec issue below.
    }
  }

  let sourceTable: DataTable | null = null;
  let chartTable: DataTable | null = null;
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

  if (sourceTable && !spec?.transforms?.length) {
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
      if (isRecord(row)) Object.keys(row).forEach((column) => chartColumns.add(column));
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
      const row = rows[i];
      if (!isRecord(row)) continue;
      for (const [columnIndex, column] of sourceTable.columns.entries()) {
        cellsChecked += 1;
        if (!Object.hasOwn(row, column)) {
          tampered += 1;
          if (tampered <= 12) issues.push({
            code: 'MISSING_SOURCE_CELL',
            message: `Row ${i + 1}, column "${column}" is missing from #chart-data.`,
            where: `row ${i + 1} · ${column}`,
          });
          continue;
        }
        const result = compareCell(sourceTable.rawRows[i][columnIndex] ?? '', row[column]);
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

  if (sourceTable) {
    chartTable = sourceTable;
    if (spec?.transforms?.length) {
      try {
        chartTable = applyTransforms(sourceTable, spec.transforms);
      } catch (error) {
        issues.push({
          code: 'INVALID_DATA_TRANSFORM',
          message: `The chart transform pipeline could not be applied: ${(error as Error).message}`,
          where: '#chart-spec',
        });
      }

      const sourceRowsText = findChartScript(html, 'chart-source-data');
      if (sourceRowsText === null) {
        issues.push({
          code: 'MISSING_CHART_SOURCE_DATA',
          message: 'A transformed chart must embed the original source rows in #chart-source-data.',
          suggestion: 'Regenerate the chart with chartcraft render-spec.',
          where: '#chart-source-data',
        });
      } else {
        try {
          const sourceRows = JSON.parse(sourceRowsText.trim());
          if (Array.isArray(sourceRows) && sourceRows.every(isRecord)) {
            cellsChecked += compareEmbeddedRows(sourceRows, sourceTable, '#chart-source-data', issues, 'SOURCE_');
          } else {
            issues.push({
              code: 'INVALID_CHART_SOURCE_DATA',
              message: '#chart-source-data must be a JSON array of row objects.',
              where: '#chart-source-data',
            });
          }
        } catch (error) {
          issues.push({
            code: 'INVALID_CHART_SOURCE_DATA',
            message: `Invalid JSON inside #chart-source-data: ${(error as Error).message}`,
            where: '#chart-source-data',
          });
        }
      }
    }
  }

  if (chartTable && spec?.transforms?.length) {
    cellsChecked += compareEmbeddedRows(rows, chartTable, '#chart-data', issues);
  }

  // ---------- Audit B: rendered numeric literals ----------
  const textNodes = extractSvgTextNodes(html);
  let literalsChecked = 0;
  let unverifiable = 0;

  if (specText === null && /<meta\s+name="chartcraft-spec"\s+content="[12]"\s*\/?\s*>/i.test(html)) {
    issues.push({
      code: 'MISSING_CHART_SPEC',
      message: 'This chart is missing its saved render specification.',
      where: '#chart-spec',
    });
  }
  if (chartTable && specText !== null) {
    literalsChecked = textNodes.reduce((total, node) => total + numericLiterals(node.text).length, 0);
    const mismatch = compareRenderedChart(html, specText, sourceTable ?? chartTable);
    if (mismatch) {
      issues.push(mismatch);
      unverifiable = mismatch.code === 'UNVERIFIED_RENDERED_NUMBER' ? 1 : 0;
    }
  } else if (chartTable) {
    const { exact: allowed, nearShares } = buildAllowedValues(chartTable);
    const allNumeric = chartTable.rows.flatMap((row) =>
      chartTable!.columns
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
          const yearInSource = chartTable.rows.some((row) =>
            chartTable!.columns.some((column) => {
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
      ? sourceTable
        ? `Checked ${rows.length} embedded record(s) against ${cellsChecked} source cell(s)${spec === null ? ' with a heuristic check of SVG numbers' : ' and matched the rebuilt SVG'}.`
        : `Checked the structure of ${rows.length} embedded record(s). Source data was not provided.`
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

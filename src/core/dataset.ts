/**
 * Chart dataset model.
 *
 * Turns a flat DataTable into the small set of shapes every chart type needs
 * (categories + series), while keeping the original rows untouched for
 * fidelity checks.
 */

import { DataParseError, loadTable, type CellValue, type DataTable } from './data.ts';
import { findChartDataScript } from './html.ts';

export type ChartKind =
  | 'annotated-line'
  | 'dumbbell'
  | 'slope'
  | 'small-multiples'
  | 'bullet'
  | 'waterfall'
  | 'diverging-bar'
  | 'heatmap'
  | 'ranked-bar'
  | 'beeswarm'
  | 'kpi-card'
  | 'data-table';

export interface SeriesPoint {
  category: string;
  value: number | null;
  /** Index into the original rows array. */
  rowIndex: number;
}

export interface Series {
  name: string;
  points: SeriesPoint[];
}

export interface ChartDataset {
  table: DataTable;
  categoryColumn: string;
  seriesColumns: string[];
  /** Unique category labels in first-appearance order. */
  categories: string[];
  series: Series[];
  /** Longest category label, drives left margin in horizontal charts. */
  longestCategory: string;
  /** True when the category column is numeric (a time axis). */
  numericCategory: boolean;
}

/** Heuristic: the category column is the first non-numeric column, else column 0. */
export function inferCategoryColumn(table: DataTable): string {
  const nonNumeric = table.columns.find((column) => !table.numericColumns.includes(column));
  return nonNumeric ?? table.columns[0];
}

export function buildDataset(
  table: DataTable,
  options: { category?: string; series?: string[] } = {},
): ChartDataset {
  const categoryColumn = options.category ?? inferCategoryColumn(table);

  if (!table.columns.includes(categoryColumn)) {
    throw new DataParseError(
      `Category column "${categoryColumn}" not found. Available: ${table.columns.join(', ')}`,
    );
  }

  const seriesColumns =
    options.series && options.series.length > 0
      ? options.series
      : table.numericColumns.filter((column) => column !== categoryColumn);

  if (seriesColumns.length === 0) {
    throw new DataParseError('No numeric column available to chart. Provide at least one value column.');
  }
  for (const column of seriesColumns) {
    if (!table.columns.includes(column)) {
      throw new DataParseError(
        `Series column "${column}" not found. Available: ${table.columns.join(', ')}`,
      );
    }
  }

  const categories: string[] = [];
  for (const row of table.rows) {
    const label = String(row[categoryColumn] ?? '').trim() || '(blank)';
    if (!categories.includes(label)) categories.push(label);
  }

  const series: Series[] = seriesColumns.map((column) => {
    const points: SeriesPoint[] = table.rows.map((row, rowIndex) => {
      const raw = row[column];
      return {
        category: String(row[categoryColumn] ?? '').trim() || '(blank)',
        value: typeof raw === 'number' && Number.isFinite(raw) ? raw : null,
        rowIndex,
      };
    });
    return { name: column, points };
  });

  const longestCategory = categories.reduce(
    (longest, current) => (current.length > longest.length ? current : longest),
    '',
  );

  const numericCategory = table.rows.every(
    (row) => typeof row[categoryColumn] === 'number' || row[categoryColumn] === null,
  );

  return {
    table,
    categoryColumn,
    seriesColumns,
    categories,
    series,
    longestCategory,
    numericCategory,
  };
}

export function loadDataset(
  sourceText: string,
  sourceName: string,
  options: { category?: string; series?: string[] } = {},
): ChartDataset {
  return buildDataset(loadTable(sourceText, sourceName), options);
}

/** Read `#chart-data` out of a chart HTML file and normalize it. */
export function parseChartData(html: string): ChartDataset | null {
  const raw = findChartDataScript(html);
  if (raw === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.trim());
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length === 0) return null;

  const rows = parsed as Record<string, unknown>[];
  const columns: string[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    for (const key of Object.keys(row)) if (!columns.includes(key)) columns.push(key);
  }
  if (columns.length < 2) return null;

  const matrix: string[][] = [columns];
  const rawRows: string[][] = [];
  for (const row of rows) {
    const cells: string[] = columns.map((column) => {
      const value = row?.[column];
      return value === null || value === undefined ? '' : String(value);
    });
    rawRows.push(cells);
    matrix.push(cells);
  }

  const table: DataTable = {
    columns,
    numericColumns: columns.filter((column) =>
      rows.every((row) => {
        const value = row?.[column];
        return value === null || value === undefined || typeof value === 'number';
      }) && rows.some((row) => typeof row?.[column] === 'number'),
    ),
    rows: rows.map((row) => {
      const record: Record<string, CellValue> = {};
      for (const column of columns) {
        const value = row?.[column];
        if (value === null || value === undefined) record[column] = null;
        else if (typeof value === 'number') record[column] = value;
        else record[column] = String(value);
      }
      return record;
    }),
    rawRows,
  };

  try {
    return buildDataset(table);
  } catch {
    return null;
  }
}

export function extent(values: number[]): [number, number] {
  const finite = values.filter((value) => Number.isFinite(value));
  if (finite.length === 0) return [0, 1];
  return [Math.min(...finite), Math.max(...finite)];
}

export function seriesExtent(dataset: ChartDataset): [number, number] {
  const values = dataset.series.flatMap((s) =>
    s.points.map((p) => p.value).filter((v): v is number => v !== null),
  );
  return extent(values);
}

/** Sum of a series — used by waterfall, KPI and stacked charts. */
export function seriesSum(series: Series): number {
  return series.points.reduce((acc, point) => acc + (point.value ?? 0), 0);
}

/** Sorted descending copy of a series — used by ranked bars. */
export function rankedPoints(series: Series): SeriesPoint[] {
  return [...series.points].sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
}

/** Top-N with an explicit "Other" bucket, the recommended grouping for long tails. */
export function topNWithOther(series: Series, n = 5, otherLabel = 'Other'): SeriesPoint[] {
  if (series.points.length <= n + 1) return rankedPoints(series);
  const sorted = rankedPoints(series);
  const head = sorted.slice(0, n);
  const tail = sorted.slice(n);
  const otherValue = tail.reduce((acc, point) => acc + (point.value ?? 0), 0);
  return [
    ...head,
    { category: otherLabel, value: Number(otherValue.toFixed(6)), rowIndex: -1 },
  ];
}

/** Compute share-of-total percentages without rounding drift. */
export function toShares(values: number[]): number[] {
  const total = values.reduce((acc, value) => acc + value, 0);
  if (total === 0) return values.map(() => 0);
  const raw = values.map((value) => (value / total) * 100);
  const floored = raw.map((value) => Math.floor(value * 10) / 10);
  const remainder = 100 - floored.reduce((acc, value) => acc + value, 0);
  if (floored.length > 0) {
    let maxIdx = 0;
    for (let i = 1; i < raw.length; i += 1) {
      if (raw[i] - floored[i] > raw[maxIdx] - floored[maxIdx]) maxIdx = i;
    }
    floored[maxIdx] = Math.round((floored[maxIdx] + remainder) * 10) / 10;
  }
  return floored;
}

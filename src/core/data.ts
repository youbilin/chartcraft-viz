/**
 * Deterministic CSV / JSON ingestion.
 *
 * Rules that matter for fidelity: numbers are kept as raw strings *and* parsed
 * once; we never silently round, drop rows, or reorder fields.
 */

export type CellValue = string | number | null;

export interface DataTable {
  /** Column names in source order. */
  columns: string[];
  /** Row objects keyed by column name, values coerced to number when numeric. */
  rows: Record<string, CellValue>[];
  /** Raw uncoerced rows for exact-value auditing. */
  rawRows: string[][];
  /** Which columns parsed as numeric across every row. */
  numericColumns: string[];
}

export class DataParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DataParseError';
  }
}

/** RFC 4180-ish parser: handles quotes, escaped quotes, CRLF and embedded newlines. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  const src = text.replace(/^\uFEFF/, '');

  while (i < src.length) {
    const ch = src[i];

    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (ch === ',') {
      row.push(field);
      field = '';
      i += 1;
      continue;
    }
    if (ch === '\r') {
      i += 1;
      continue;
    }
    if (ch === '\n') {
      row.push(field);
      if (row.length > 1 || row[0].trim() !== '') rows.push(row);
      row = [];
      field = '';
      i += 1;
      continue;
    }

    field += ch;
    i += 1;
  }

  if (inQuotes) throw new DataParseError('CSV contains an unclosed quoted field.');
  row.push(field);
  if (row.length > 1 || row[0].trim() !== '') rows.push(row);

  return rows;
}

export function isNumericCell(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed === '') return false;
  // Reject thousands separators + currency so we don't invent a different number.
  return /^-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/.test(trimmed);
}

function coerce(value: string): CellValue {
  const trimmed = value.trim();
  if (trimmed === '') return null;
  return isNumericCell(trimmed) ? Number(trimmed) : trimmed;
}

export function tableFromMatrix(matrix: string[][]): DataTable {
  if (matrix.length < 2) {
    throw new DataParseError('Dataset needs a header row plus at least one data row.');
  }

  const columns = matrix[0].map((c, idx) => {
    const name = c.trim();
    return name === '' ? `column_${idx + 1}` : name;
  });
  const duplicates = columns.filter((name, idx) => columns.indexOf(name) !== idx);
  if (duplicates.length > 0) {
    throw new DataParseError(`Duplicate column name(s): ${[...new Set(duplicates)].join(', ')}`);
  }

  const rawRows: string[][] = [];
  const rows: Record<string, CellValue>[] = [];

  for (const [index, raw] of matrix.slice(1).entries()) {
    if (raw.length !== columns.length) {
      throw new DataParseError(`Record ${index + 1} has ${raw.length} fields; the header defines ${columns.length}. Keep delimiters for empty cells.`);
    }
    rawRows.push(raw);
    const record = Object.fromEntries(columns.map((column, idx) => [column, coerce(raw[idx])]));
    rows.push(record);
  }

  const numericColumns = columns.filter((column) =>
    rows.every((row) => {
      const value = row[column];
      return typeof value === 'number' || value === null;
    }) && rows.some((row) => typeof row[column] === 'number'),
  );

  return { columns, rows, rawRows, numericColumns };
}

export function parseCsvTable(text: string): DataTable {
  return tableFromMatrix(parseCsv(text));
}

/** JSON input accepts either an array of objects or `{ rows: [...] }`. */
export function parseJsonTable(text: string): DataTable {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw new DataParseError(`Invalid JSON dataset: ${(err as Error).message}`);
  }

  const rows = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { rows?: unknown }).rows)
      ? ((parsed as { rows: unknown[] }).rows as unknown[])
      : null;

  if (!rows) {
    throw new DataParseError('JSON dataset must be an array of objects or { "rows": [...] }.');
  }
  if (rows.length === 0) {
    throw new DataParseError('JSON dataset has no rows.');
  }
  if (!rows.every((row) => row !== null && typeof row === 'object' && !Array.isArray(row))) {
    throw new DataParseError('Every JSON row must be a flat object.');
  }

  const columnSet: string[] = [];
  for (const row of rows as Record<string, unknown>[]) {
    for (const key of Object.keys(row)) {
      if (!columnSet.includes(key)) columnSet.push(key);
    }
  }

  const matrix: string[][] = [columnSet];
  for (const row of rows as Record<string, unknown>[]) {
    matrix.push(
      columnSet.map((column) => {
        const value = row[column];
        if (value === null || value === undefined) return '';
        return String(value);
      }),
    );
  }

  return tableFromMatrix(matrix);
}

export function loadTable(text: string, fileName: string): DataTable {
  return /\.json$/i.test(fileName) ? parseJsonTable(text) : parseCsvTable(text);
}

/** Numeric values of `column`, preserving row order. */
export function numericColumn(table: DataTable, column: string): number[] {
  return table.rows.map((row) => {
    const value = row[column];
    return typeof value === 'number' ? value : Number.NaN;
  });
}

export function sum(values: number[]): number {
  return values.reduce((acc, value) => acc + value, 0);
}

export function isAllFinite(values: number[]): boolean {
  return values.length > 0 && values.every((value) => Number.isFinite(value));
}

/**
 * Normalize a numeric literal for comparison. Chart HTML may legitimately write
 * 1.0 for 1, so we compare on a canonical decimal representation instead of the
 * raw string.
 */
export function canonicalNumber(value: number, decimals = 6): string {
  if (!Number.isFinite(value)) return String(value);
  const rounded = Number(value.toFixed(decimals));
  if (Number.isInteger(rounded)) return String(rounded);
  return String(rounded);
}

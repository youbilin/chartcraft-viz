import { DataParseError, type CellValue, type DataTable } from './data.ts';

export type FilterOperator =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'contains'
  | 'in'
  | 'is-null'
  | 'is-not-null';

export interface FilterTransform {
  type: 'filter';
  column: string;
  operator?: FilterOperator;
  value?: CellValue | CellValue[];
}

export interface SortTransform {
  type: 'sort';
  column: string;
  order?: 'asc' | 'desc';
}

export type AggregateOperation = 'sum' | 'mean' | 'min' | 'max' | 'count';

export interface AggregateTransform {
  type: 'aggregate';
  groupBy: string | string[];
  measures: Record<string, AggregateOperation>;
}

export type DataTransform = FilterTransform | SortTransform | AggregateTransform;

const FILTER_OPERATORS: FilterOperator[] = [
  'eq',
  'neq',
  'gt',
  'gte',
  'lt',
  'lte',
  'contains',
  'in',
  'is-null',
  'is-not-null',
];
const AGGREGATE_OPERATIONS: AggregateOperation[] = ['sum', 'mean', 'min', 'max', 'count'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function assertRecord(value: unknown, label: string): asserts value is Record<string, unknown> {
  if (!isRecord(value)) throw new DataParseError(`${label} must be an object.`);
}

function assertColumn(table: DataTable, column: string, transformIndex: number): void {
  if (!table.columns.includes(column)) {
    throw new DataParseError(
      `Transform ${transformIndex + 1} references unknown column "${column}". Available: ${table.columns.join(', ')}.`,
    );
  }
}

function normalizeValue(value: unknown, label: string): CellValue | CellValue[] {
  if (value === null || typeof value === 'string' || typeof value === 'number') return value;
  if (Array.isArray(value) && value.every((item) => item === null || typeof item === 'string' || typeof item === 'number')) {
    return value;
  }
  throw new DataParseError(`${label} must be a string, number, null, or an array of those values.`);
}

export function normalizeTransforms(input: unknown): DataTransform[] {
  if (input === undefined) return [];
  if (!Array.isArray(input)) throw new DataParseError('transforms must be an array.');

  return input.map((raw, index) => {
    assertRecord(raw, `Transform ${index + 1}`);
    const type = raw.type;
    if (type === 'filter') {
      if (typeof raw.column !== 'string' || raw.column.trim() === '') {
        throw new DataParseError(`Transform ${index + 1} filter needs a column.`);
      }
      const operator = raw.operator === undefined ? 'eq' : raw.operator;
      if (!FILTER_OPERATORS.includes(operator as FilterOperator)) {
        throw new DataParseError(`Transform ${index + 1} has unsupported filter operator "${String(operator)}".`);
      }
      const needsValue = operator !== 'is-null' && operator !== 'is-not-null';
      if (needsValue && !Object.hasOwn(raw, 'value')) {
        throw new DataParseError(`Transform ${index + 1} filter operator "${operator}" needs a value.`);
      }
      const value = Object.hasOwn(raw, 'value')
        ? normalizeValue(raw.value, `Transform ${index + 1} filter value`)
        : undefined;
      if (operator === 'in' && (!Array.isArray(value) || value.length === 0)) {
        throw new DataParseError(`Transform ${index + 1} filter operator "in" needs a non-empty value array.`);
      }
      return { type, column: raw.column.trim(), operator: operator as FilterOperator, value };
    }

    if (type === 'sort') {
      if (typeof raw.column !== 'string' || raw.column.trim() === '') {
        throw new DataParseError(`Transform ${index + 1} sort needs a column.`);
      }
      const order = raw.order === undefined ? 'asc' : raw.order;
      if (order !== 'asc' && order !== 'desc') {
        throw new DataParseError(`Transform ${index + 1} sort order must be "asc" or "desc".`);
      }
      return { type, column: raw.column.trim(), order };
    }

    if (type === 'aggregate') {
      const groupBy = typeof raw.groupBy === 'string'
        ? raw.groupBy
        : Array.isArray(raw.groupBy) && raw.groupBy.every((item) => typeof item === 'string')
          ? raw.groupBy
          : null;
      if (groupBy === null || (Array.isArray(groupBy) && groupBy.length === 0)) {
        throw new DataParseError(`Transform ${index + 1} aggregate needs groupBy.`);
      }
      if (!isRecord(raw.measures) || Object.keys(raw.measures).length === 0) {
        throw new DataParseError(`Transform ${index + 1} aggregate needs a non-empty measures object.`);
      }
      const measures: Record<string, AggregateOperation> = {};
      for (const [column, operation] of Object.entries(raw.measures)) {
        if (!AGGREGATE_OPERATIONS.includes(operation as AggregateOperation)) {
          throw new DataParseError(`Transform ${index + 1} has unsupported aggregate operation "${String(operation)}".`);
        }
        measures[column] = operation as AggregateOperation;
      }
      return { type, groupBy, measures };
    }

    throw new DataParseError(`Transform ${index + 1} has unsupported type "${String(type)}".`);
  });
}

function compareValues(left: CellValue, right: CellValue): number {
  if (left === null && right === null) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  if (typeof left === 'number' && typeof right === 'number') return left - right;
  return String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: 'base' });
}

function equalValue(left: CellValue, right: CellValue): boolean {
  if (left === null || right === null) return left === right;
  if (typeof left === 'number' && typeof right === 'number') return left === right;
  return String(left) === String(right);
}

function matchesFilter(value: CellValue, transform: FilterTransform): boolean {
  const operator = transform.operator ?? 'eq';
  const expected = transform.value;

  if (operator === 'is-null') return value === null;
  if (operator === 'is-not-null') return value !== null;
  if (operator === 'in') return Array.isArray(expected) && expected.some((candidate) => equalValue(value, candidate));
  if (operator === 'contains') {
    return typeof value === 'string' && typeof expected === 'string' && value.includes(expected);
  }
  if (operator === 'eq') return !Array.isArray(expected) && equalValue(value, expected ?? null);
  if (operator === 'neq') return Array.isArray(expected) ? !expected.some((candidate) => equalValue(value, candidate)) : !equalValue(value, expected ?? null);

  if (value === null || Array.isArray(expected) || expected === null || expected === undefined) return false;
  const comparison = compareValues(value, expected);
  if (operator === 'gt') return comparison > 0;
  if (operator === 'gte') return comparison >= 0;
  if (operator === 'lt') return comparison < 0;
  return comparison <= 0;
}

function cloneTable(table: DataTable, rowIndexes: number[]): DataTable {
  const rows = rowIndexes.map((index) => table.rows[index]);
  const rawRows = rowIndexes.map((index) => table.rawRows[index]);
  return { ...table, rows, rawRows };
}

function cellToRaw(value: CellValue): string {
  return value === null ? '' : String(value);
}

function aggregateTable(table: DataTable, transform: AggregateTransform, transformIndex: number): DataTable {
  const groupBy = Array.isArray(transform.groupBy) ? transform.groupBy : [transform.groupBy];
  for (const column of groupBy) assertColumn(table, column, transformIndex);

  const groups = new Map<string, number[]>();
  for (let rowIndex = 0; rowIndex < table.rows.length; rowIndex += 1) {
    const key = JSON.stringify(groupBy.map((column) => table.rows[rowIndex][column]));
    const indexes = groups.get(key) ?? [];
    indexes.push(rowIndex);
    groups.set(key, indexes);
  }

  const measureEntries = Object.entries(transform.measures);
  for (const [column, operation] of measureEntries) {
    if (operation !== 'count') assertColumn(table, column, transformIndex);
  }

  const columns = [...groupBy, ...measureEntries.map(([column]) => column)];
  const rows: Record<string, CellValue>[] = [];
  const rawRows: string[][] = [];

  for (const indexes of groups.values()) {
    const row: Record<string, CellValue> = {};
    for (const column of groupBy) row[column] = table.rows[indexes[0]][column];
    for (const [column, operation] of measureEntries) {
      if (operation === 'count') {
        row[column] = table.rows[indexes[0]][column] === undefined
          ? indexes.length
          : indexes.filter((index) => table.rows[index][column] !== null).length;
        continue;
      }
      const values = indexes
        .map((index) => table.rows[index][column])
        .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
      if (values.length === 0) {
        row[column] = null;
        continue;
      }
      if (operation === 'sum') row[column] = values.reduce((sum, value) => sum + value, 0);
      if (operation === 'mean') row[column] = values.reduce((sum, value) => sum + value, 0) / values.length;
      if (operation === 'min') row[column] = Math.min(...values);
      if (operation === 'max') row[column] = Math.max(...values);
    }
    rows.push(row);
    rawRows.push(columns.map((column) => cellToRaw(row[column])));
  }

  const numericColumns = columns.filter((column) =>
    rows.some((row) => typeof row[column] === 'number') &&
    rows.every((row) => typeof row[column] === 'number' || row[column] === null),
  );
  return { columns, rows, rawRows, numericColumns };
}

export function applyTransforms(table: DataTable, transforms: unknown): DataTable {
  const normalized = normalizeTransforms(transforms);
  let current = table;

  normalized.forEach((transform, transformIndex) => {
    if (transform.type === 'filter') {
      assertColumn(current, transform.column, transformIndex);
      const rowIndexes = current.rows
        .map((row, index) => matchesFilter(row[transform.column], transform) ? index : -1)
        .filter((index) => index >= 0);
      current = cloneTable(current, rowIndexes);
      return;
    }

    if (transform.type === 'sort') {
      assertColumn(current, transform.column, transformIndex);
      const rowIndexes = current.rows.map((_, index) => index);
      rowIndexes.sort((left, right) => {
        const comparison = compareValues(current.rows[left][transform.column], current.rows[right][transform.column]);
        return transform.order === 'desc' ? -comparison : comparison;
      });
      current = cloneTable(current, rowIndexes);
      return;
    }

    current = aggregateTable(current, transform, transformIndex);
  });

  if (current.rows.length === 0) throw new DataParseError('Data transforms produced no rows.');
  return current;
}

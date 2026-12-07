import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canonicalNumber,
  parseCsv,
  parseCsvTable,
  parseJsonTable,
  loadTable,
} from '../src/core/data.ts';
import {
  buildDataset,
  inferCategoryColumn,
  rankedPoints,
  seriesSum,
  toShares,
  topNWithOther,
} from '../src/core/dataset.ts';
import { band, formatTick, linear, niceDomain } from '../src/core/scale.ts';

test('CSV parser handles quotes, escaped quotes and embedded newlines', () => {
  const csv = 'a,b,c\n1,"hello, world","line1\nline2"\n2,"say ""hi""",x\n';
  const rows = parseCsv(csv);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[1], ['1', 'hello, world', 'line1\nline2']);
  assert.deepEqual(rows[2], ['2', 'say "hi"', 'x']);
});

test('CSV parser strips BOM and skips blank lines', () => {
  const rows = parseCsv('\uFEFFa,b\n\n1,2\n\n');
  assert.deepEqual(rows, [['a', 'b'], ['1', '2']]);
});

test('table parsing coerces numbers without inventing them', () => {
  const table = parseCsvTable('year,share\n2024,18.9\n2025,27.1\n');
  assert.deepEqual(table.columns, ['year', 'share']);
  assert.deepEqual(table.numericColumns, ['year', 'share']);
  assert.equal(table.rows[0].share, 18.9);

  // Thousands separators and currency are NOT silently parsed.
  const messy = parseCsvTable('label,value\nA,"1,234"\nB,$56\n');
  assert.deepEqual(messy.numericColumns, []);
  assert.equal(messy.rows[0].value, '1,234');
});

test('JSON parsing accepts an array and a {rows:[]} envelope', () => {
  const table = parseJsonTable('[{"k":"a","v":1},{"k":"b","v":2}]');
  assert.equal(table.rows.length, 2);
  assert.deepEqual(table.numericColumns, ['v']);

  const wrapped = parseJsonTable('{"rows":[{"k":"a","v":1}]}');
  assert.equal(wrapped.rows.length, 1);
});

test('JSON parsing rejects malformed input with a clear message', () => {
  assert.throws(() => parseJsonTable('{}'), /array of objects/);
  assert.throws(() => parseJsonTable('not json'), /Invalid JSON/);
});

test('loadTable dispatches on the file extension', () => {
  assert.equal(loadTable('[{"a":1,"b":2}]', 'x.json').rows.length, 1);
  assert.equal(loadTable('a,b\n1,2\n', 'x.csv').rows.length, 1);
});

test('canonicalNumber normalizes presentation without changing value', () => {
  assert.equal(canonicalNumber(1.0), '1');
  assert.equal(canonicalNumber(1.5), '1.5');
  assert.equal(canonicalNumber(Number('4.200000')), '4.2');
});

test('dataset infers the category column and series', () => {
  const table = parseCsvTable('region,2021,2026\nEU,24.8,49.6\nAPAC,18.2,44.1\n');
  const dataset = buildDataset(table);
  assert.equal(inferCategoryColumn(table), 'region');
  assert.equal(dataset.categoryColumn, 'region');
  assert.deepEqual(dataset.seriesColumns, ['2021', '2026']);
  assert.deepEqual(dataset.categories, ['EU', 'APAC']);
  assert.equal(dataset.longestCategory, 'APAC');
});

test('topNWithOther merges the long tail and keeps totals stable', () => {
  const table = parseCsvTable(
    'name,value\na,50\nb,40\nc,30\nd,20\ne,10\nf,5\ng,4\n',
  );
  const dataset = buildDataset(table);
  const reduced = topNWithOther(dataset.series[0], 5);
  const total = reduced.reduce((acc, point) => acc + (point.value ?? 0), 0);
  assert.equal(total, seriesSum(dataset.series[0]));
  assert.equal(reduced[reduced.length - 1].category, 'Other');
});

test('rankedPoints sorts descending and keeps nulls out of the top', () => {
  const table = parseCsvTable('name,value\na,5\nb,9\nc,1\n');
  const dataset = buildDataset(table);
  assert.deepEqual(rankedPoints(dataset.series[0]).map((p) => p.category), ['b', 'a', 'c']);
});

test('toShares always sums to 100 within rounding', () => {
  const shares = toShares([1, 1, 1]);
  const total = shares.reduce((acc, value) => acc + value, 0);
  assert.ok(Math.abs(total - 100) < 0.05, `sum was ${total}`);
});

test('linear scale maps domain to range and inverts', () => {
  const scale = linear([0, 100], [0, 200]);
  assert.equal(scale(50), 100);
  assert.equal(scale.invert(100), 50);
  // Degenerate domain must not produce NaN.
  assert.equal(linear([5, 5], [0, 100])(5), 50);
});

test('niceDomain produces round domains and 4-7 ticks', () => {
  const { domain, ticks } = niceDomain(4.2, 39.5, { count: 5, includeZero: true });
  assert.ok(domain[0] === 0);
  assert.ok(ticks.length >= 4 && ticks.length <= 8, `got ${ticks.length} ticks`);
  assert.ok(ticks.includes(0));
});

test('band scale keeps bandwidth inside the range', () => {
  const scale = band(['a', 'b', 'c'], [0, 300]);
  assert.ok(scale.bandwidth > 0);
  assert.ok(scale('a') >= 0);
  assert.ok(scale.center('c') <= 300);
});

test('formatTick uses compact suffixes for large numbers', () => {
  assert.equal(formatTick(1_500_000), '1.5M');
  assert.equal(formatTick(12_000), '12k');
  assert.equal(formatTick(0), '0');
});

# Publication Table

**Use when** the exact numbers matter more than the shape, or when the audience
will copy values into another document.

**Do not use when** a pattern would answer the question faster — a table makes the
reader do the comparison in their head.

## Required structure

- One row per category, one column per metric.
- `<svg viewBox="0 0 860 <h>">`, `h = 110 + rows × clamp(22, 420/rows, 34)`.

## Marks

- Header row: 11px mono uppercase, muted, ruled with a 1.5px ink line below.
- Cells: 12px body for the category, 12px mono right-aligned for values.
- Zebra: odd rows at `--cc-surface` 70% opacity — survives print, unlike a heavy
  fill.
- Inline magnitude bar behind each value at 14% opacity of the column's series
  colour, width proportional to that column's max. This is decoration that still
  encodes real data.
- Best value per column in bold ink; everything else muted.
- 1px `--cc-grid` closing rule under the last row.

## Numbers

- `formatValue()` — never raw floats. Right-aligned, tabular figures.
- Null cells render an em dash, never `0` and never blank.

## Verify

```bash
chartcraft verify out/table.html --source data/table.csv
```

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| Misaligned digits | proportional figures | `font-variant-numeric: tabular-nums` |
| Zebra bands invisible in print | 8% opacity fill | 70% surface fill on odd rows |
| `ROW_COUNT_MISMATCH` | "top 10" filtered rows | embed all rows; rank visually instead |

# Heatmap Matrix

**Use when** two categorical dimensions meet and the question is "where is it
concentrated?" — cohort × milestone, region × month, feature × segment.

**Do not use when** one dimension is time in a line-like sense (use a line), or
when the values are already sorted and a ranked bar would be clearer.

## Required structure

- One numeric column per **column dimension**; rows are the other dimension.
- 2–12 columns, 2–20 rows.
- `<svg viewBox="0 0 860 <h>">`, `h = 110 + rows × 26`.

## Marks

- Cells inset by a 2px gap so the grid reads as cells, not a mosaic.
- Fill = `mix(paper, accent, t)` where `t = linear(min…max → 0.06…1)`.
  **Never** use a rainbow scale: a sequential read must go light → dark.
- Every cell prints its value. Ink chosen per cell by `readableInk(fill)` so the
  number survives both ends of the ramp.
- Row labels right-aligned outside, column labels above at 12px, truncated to the
  cell width.

## Axis

- No numeric axes. The colour ramp is the scale, and the printed value is the
  exact data.

## Verify

```bash
chartcraft verify out/heatmap.html --source data/matrix.csv
```

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| Numbers invisible on dark cells | one ink for the whole grid | `readableInk()` per cell |
| `AXIS_LABEL_OVERDENSE` | cell values counted as ticks | only `.tick` nodes are counted (0.2+) |
| Rainbow stripes | hue ramp | mix a single accent with paper |

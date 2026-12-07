# KPI Cards

**Use when** a report opens with numbers, and each number deserves its own
context line (delta, sparkline, unit).

**Do not use when** the reader needs to compare magnitudes precisely (use a
ranked bar) or when the delta is the whole story (use an annotated line).

## Required structure

- One numeric column per card; the column name becomes the card label.
- Cells: 1–2 cards → full width; 3 → 3 across; 4+ → 4 across, wrapping.
- `<svg viewBox="0 0 860 <h>">`, `h = 70 + rows × 172`.

## Marks

- Card frame: `--cc-surface` fill, 1px `--cc-grid` stroke, 2px radius.
- Label 11px muted mono uppercase.
- Value at 24–40px (scaled to card height) in the display face, tabular figures.
- Delta line: `▲ 24.7 (+199%)`, `--cc-positive` / `--cc-negative`. Both the
  absolute delta and the percentage come from the same rows as the value.
- Sparkline in the bottom third, series colour, 2px, endpoint dot 3px.

## The honesty constraint

The headline figure, the delta, and the sparkline must all be computed from the
same `#chart-data` array. Gate 1 checks the rendered numbers against the source;
if you type "199%" by hand it will not survive.

## Verify

```bash
chartcraft verify out/kpi.html --source data/weekly.csv
```

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| `UNVERIFIED_RENDERED_NUMBER` on a % | percentage typed manually | derive from `(last-first)/abs(first)*100` |
| Cards clipped | fixed card height | `h` scales with row count |
| Sparkline contradicts the number | different slice | one source array for both |

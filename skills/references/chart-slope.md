# Slope

**Use when** you have exactly two periods and many categories, and you want to
show **direction and magnitude of change** plus who crossed whom.

**Do not use when** there are more than two periods (use an annotated line) or
when the categories are unrelated parts of a whole.

## Required structure

- Exactly **two** numeric columns; column order defines left → right.
- Categories are ranked by the **left** period and never re-sorted, so crossings
  stay meaningful.
- `<svg viewBox="0 0 860 <h>">`, `h = 120 + rows × 46`.

## Marks

- 2px line per category at 72% opacity; rising = `--cc-series-2`, falling =
  `--cc-accent`.
- 3.6px dots at both endpoints.
- Left column: category name only, right-aligned in a **78px gutter** so it never
  shares a column with the axis ticks.
- Right column: category name + its new value, the value coloured by direction.
- Label columns are **de-collided**: sort by y, push each label at least
  `fontSize × 1.9` below its predecessor, then push the whole stack back inside
  the frame if it overflowed.

## Axis

- 4 ticks, `includeZero: false`, `padRatio` 0.16.
- Period names as bold column headers 38px below the plot.

## Verify

```bash
chartcraft verify out/slope.html --source data/two-periods.csv
```

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| `LABEL_COLLISION` | labels not de-collided | run the sweep, don't just nudge |
| `LABEL_COLLISION` with axis ticks | gutter too narrow | left gutter ≥ 78px |
| Crossing lines unreadable | order re-sorted | rank by the left period only |

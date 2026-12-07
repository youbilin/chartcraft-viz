# Ranked Bar

**Use when** categories differ in magnitude and the order is the message.
The single safest chart in existence: readable at any size, print, and in
grayscale.

**Do not use when** the categories are ordered by time (use a line) or when you
need to show composition (use a stacked 100% bar or a table).

## Required structure

- `#chart-data`: `[{"<category>": …, "<metric>": …}, …]` verbatim.
- One metric only. If you want two, use a dumbbell instead.
- `<svg viewBox="0 0 860 <h>" …>` where `h = 92 + rows × clamp(30, 320/rows, 50)`.

## Marks

- Horizontal bars, sorted descending, 26px max thickness, `rx=1`.
- Top bar in `--cc-accent`; the rest in `--cc-series-2`.
- Value label at the tip: `formatValue(value)`, plus `· share%` when every value
  is non-negative and the total is meaningful.
- Category labels right-aligned in the left gutter, top row bold ink, rest muted.

## Axis

- Zero baseline is mandatory — bar length *is* the encoding.
- Vertical gridlines behind bars, no x-axis line.

## Verify

```bash
chartcraft verify out/ranked.html --source data/categories.csv
```

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| `BRANCH`/`BAR_WITHOUT_VALUE_LABELS` | no `.value-label` | print the value at the tip |
| Truncated axis | domain starts at min | force `includeZero: true` |
| 12 bars, unreadable | no long-tail merge | keep top 5 + "Other" |

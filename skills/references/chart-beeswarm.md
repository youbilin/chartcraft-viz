# Beeswarm

**Use when** you want the **distribution** — every observation visible, no
binning decisions, no hidden shape.

**Do not use when** you have more than ~400 points (bin into a histogram or a
violin) or when only the mean matters (use a bullet).

## Required structure

- One or more numeric columns; each column becomes one colour of dots spread
  across the same categories.
- `<svg viewBox="0 0 860 460">`.

## Marks

- Dot radius `clamp(3, 260 / n, 8)` — density shrinks the dot, not the canvas.
- Dots are placed by outward zig-zag search (`0, +1, -1, +2, -2, …` × `r × 1.8`)
  and accepted at the first offset with no bounding-box overlap. This is a
  deterministic relaxation, not random jitter.
- 82% opacity, 1px paper stroke so clustered dots stay separable.
- Median rule per category (only for the first series, only when n ≥ 3):
  1.6px ink at 55% opacity.

## Axis

- Value axis 5 ticks, `includeZero: false`, `padRatio` 0.16.
- Category labels centred under each band, never rotated.

## Verify

```bash
chartcraft verify out/beeswarm.html --source data/distribution.csv
```

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| Solid blob | dots too big for the count | shrink radius with n |
| Random-looking cloud | true random jitter | use the deterministic offset search |
| Median line implies a box plot | too many decorations | one rule, first series only |

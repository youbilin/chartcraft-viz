# Diverging Bar

**Use when** values sit above and below a meaningful zero — net change, variance
to plan, sentiment — and both directions matter equally.

**Do not use when** all values share a sign (that is a ranked bar; a diverging
layout just wastes half the canvas).

## Required structure

- One numeric column, signed.
- `<svg viewBox="0 0 860 <h>">`, `h = 92 + rows × clamp(28, 320/rows, 46)`.

## Marks

- Bars grow from the zero rule: positives `--cc-positive` to the right,
  negatives `--cc-negative` to the left.
- 24px max thickness. Labels right-aligned in the left gutter.
- Value labels on the outside end of each bar, always signed (`+312`, `-88`).
- Zero rule drawn **last**, 1px ink at 50% opacity, so it reads through the bars.

## Axis

- Zero baseline mandatory and visually explicit.
- 5 ticks symmetric enough that the reader can compare sides by eye.

## Verify

```bash
chartcraft verify out/diverging.html --source data/net-change.csv
```

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| Zero rule hidden | drawn before the bars | draw it after |
| Sides look unequal | asymmetric domain | `niceDomain(min(0,…), max(0,…))` |
| Positive/negative indistinguishable | red/green chosen by hand | use the theme's `--cc-positive/negative` pair (CVD-audited) |

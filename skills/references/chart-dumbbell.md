# Dumbbell

**Use when** the same categories are measured twice (before/after, us/them,
2021 vs 2026) and the *gap* is the story.

**Do not use when** you have more than two states (use small multiples) or want
to imply part-to-whole.

## Why not clustered bars

Two bars side by side force a shared zero baseline, which visually inflates a
2-point difference at 50% into a 30% height change. A dumbbell encodes only the
two positions, so the gap you see is the gap that exists.

## Required structure

- Exactly **two** numeric columns in `#chart-data`.
- Column order = time order. First column is the "before" (muted dot), second is
  the "after" (`--cc-accent` dot).
- `<svg viewBox="0 0 860 <h>">`, `h = 104 + rows × clamp(32, 330/rows, 58)`.

## Marks

- 5.5px dots, 1.5px paper-coloured stroke so overlapping dots separate.
- 3px `--cc-grid` connector rule between the dots.
- Change label outside the wider end: `+18.8` in `--cc-positive` /
  `-4.2` in `--cc-negative`, `unchanged` in muted.
- Legend replaced by two labelled dots above the first row.

## Axis

- **No zero baseline required** — this is a position encoding.
- 4–5 ticks, `padRatio` 0.18 so endpoint dots never touch the frame.

## Verify

```bash
chartcraft verify out/dumbbell.html --source data/before-after.csv
```

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| `MARK_OUT_OF_CANVAS` | domain too tight | raise `padRatio` to 0.18–0.22 |
| Dots indistinguishable | CVD collision | themes are pre-audited; do not hand-pick colours |
| `ROW_COUNT_MISMATCH` | filtered a row | embed every source row |

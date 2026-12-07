# Bullet

**Use when** each row is a KPI with a target, and the reader's question is
"are we there yet?".

**Do not use when** there is no target (use a ranked bar) or when the trend over
time matters more than the current position (use an annotated line).

## Required structure

- Three numeric columns in this order: **actual**, **target**, then optional
  **capacity / ceiling**.
- `<svg viewBox="0 0 860 <h>">`, `h = 82 + rows × 44`.

## Marks

- Track: full ceiling width in `--cc-surface`, 1px radius, no stroke.
- Actual bar: 56% of row height, `--cc-accent` when it meets target,
  `--cc-negative` when it misses.
- Target: 2px vertical ink rule extending 3px past the bar, no cap.
- Value label right of the track: `actual / target` in mono.
- No value axis, no gridlines — the track *is* the scale.

## Axis

- Domain always starts at zero; bullets are length encodings.
- `niceDomain(0, max(actual, target, ceiling))`, 4 ticks (unused, but keeps the
  domain honest if you later add an axis).

## Verify

```bash
chartcraft verify out/bullet.html --source data/kpi-targets.csv
```

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| `BAR_WITHOUT_VALUE_LABELS` | label lacked the class | add `class="value-label"` |
| Target marker invisible | same colour as bar | ink rule, 2px, overhangs the bar |
| `needs at least two series` | only actual provided | add a target column |

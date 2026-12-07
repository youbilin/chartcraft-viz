# Waterfall

**Use when** a total is built from named gains and losses and the reader needs to
see **which contribution moved it**.

**Do not use when** the components are parts of a static whole (use a stacked
bar) or when they are all the same sign (use a ranked bar).

## Required structure

- One numeric column of **signed deltas**, in narrative order.
- Optional final row named `Total` / `合计` — if absent, the renderer synthesises
  one so the bridge terminates.
- `<svg viewBox="0 0 860 450">`.

## Marks

- Floating bars: `y = scale(running)`, `height = |scale(running + delta) - scale(running)|`.
- Gains `--cc-positive`, losses `--cc-negative`, totals `--cc-ink` (always from
  zero).
- 1px dashed connector from each bar's end to the next bar's start.
- Value label above gains/totals, below losses: `+4,820` / `-1,875`, formatted
  with thousands separators.

## Axis

- Zero baseline mandatory; domain spans `min(0, …)` to `max(0, …)` with 5% pad.
- 5 ticks on the value axis only.

## Verify

```bash
chartcraft verify out/waterfall.html --source data/bridge.csv
```

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| Numbers split wrongly | `numericLiterals` saw `4,820` as `4` and `820` | thousands separators are parsed as one literal (fixed in 0.2) |
| Bridge doesn't close | no total row | name the last row `Total` or let it synthesise |
| Bars float off-scale | mixed totals and deltas | totals always anchor to zero |

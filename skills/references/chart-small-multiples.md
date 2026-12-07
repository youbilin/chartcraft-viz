# Small Multiples

**Use when** you have 3–12 series and the question is "do they behave the same
way?" — not "which is biggest?".

**Do not use when** the reader must compare exact values (use a table) or when a
single series carries the story (use an annotated line).

## Required structure

- One numeric column **per panel**; all panels share one value domain.
- Layout: ≤2 series → 1 column; 3–4 → 2 columns; ≥5 → 3 columns.
- `<svg viewBox="0 0 860 <h>">`, `h = 96 + rows × 172`.

## Marks

- 2px line per panel from `--cc-series-N` where N is the panel index, not the
  data value — panels are identities, not a scale.
- 3.4px endpoint dot.
- Panel title above each panel in bold ink, truncated to the panel width.
- Axis ticks: numeric labels only in the **leftmost column**, every other tick;
  gridlines in every panel so shape comparison stays honest.

## Axis

- Shared `niceDomain` across all panels. A per-panel domain silently lies.
- First and last period labels under the bottom row only, merged when they would
  collide.

## Verify

```bash
chartcraft verify out/multiples.html --source data/panel-series.csv
```

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| `LABEL_OUT_OF_CANVAS` at x<0 | no left gutter | `leftPad ≥ 54` |
| Panels look different but aren't | per-panel domains | one shared domain |
| `TOO_MANY_SERIES` | >8 series | facet into two rows of multiples |

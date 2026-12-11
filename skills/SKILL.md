---
name: chartcraft-viz
description: Editorial data-visualization skill. Route a dataset to the one right chart type, render a zero-build single-file HTML chart, then prove it with `chartcraft verify` (4 deterministic gates) before showing it to anyone.
---

# ChartCraft — editorial charts that survive verification

You are not decorating a dataset. You are making **one claim** legible and
**provable**. Every number on the canvas must be traceable to the source file,
and every pixel of type must be legible to a reader with normal vision, low
vision, or deuteranopia.

## The loop (do not skip a step)

1. **Diagnose the relationship** → pick exactly one template below.
2. **Read that one reference file** → `skills/references/chart-<kind>.md`.
3. **Render** → `chartcraft render <data> --chart <kind> …` (or hand-write the
   single HTML following the reference's structure).
4. **Verify** → `chartcraft verify <file.html> --source <data>`.
5. **Fix only what the gate reported**, re-run until `4/4 editorial checks passed`.
   Never hand-tweak a number to make a gate pass.

For repeatable agent workflows, put the data path, chart options and ordered
`filter`/`sort`/`aggregate` pipeline in a schema-1 JSON file and run
`chartcraft render-spec <file.json>`. The generated HTML keeps the transformed
rows in `#chart-data` and the original rows in `#chart-source-data` so the same
source can be verified later.

```bash
chartcraft render data/agent-adoption.csv --chart annotated-line --theme economist \
  --title "One sentence stating the finding, not the topic" \
  --subtitle "Metric and unit (%), period" \
  --source "Source: Publisher, dataset name (2026)" \
  --out out/chart.html
chartcraft verify out/chart.html --source data/agent-adoption.csv
```

## Route: relationship → template

| If the question is… | Relationship | Template (load exactly one) |
| --- | --- | --- |
| "How did it change over time?" | trend | `chart-annotated-line.md` |
| "How do many periods compare, side by side?" | trend | `chart-small-multiples.md` |
| "Who ranks where?" | comparison | `chart-ranked-bar.md` |
| "What changed between these two states?" | comparison | `chart-dumbbell.md` |
| "Who gained and who lost between two periods?" | comparison | `chart-slope.md` |
| "Are we hitting the target?" | comparison | `chart-bullet.md` |
| "Where are we versus the exact numbers?" | comparison | `chart-data-table.md` |
| "What are the headline numbers?" | composition | `chart-kpi-card.md` |
| "What adds up to this total?" | composition | `chart-waterfall.md` |
| "What is above and below the norm?" | deviation | `chart-diverging-bar.md` |
| "Where is intensity concentrated?" | distribution | `chart-heatmap.md` |
| "What does the spread actually look like?" | distribution | `chart-beeswarm.md` |

Rules of thumb: **ranking** beats pie for parts-of-a-whole; **two periods** beats
a clustered column; **more than four series** means small multiples, not a
rainbow; **bars must start at zero**, dots and lines must not.

## Non-negotiables (the gates enforce these)

- `<script type="application/json" id="chart-data">` holds the source rows
  **verbatim** for an ordinary render. A transformed render also carries the
  original rows in `#chart-source-data` and records the pipeline in `#chart-spec`.
- Every printed number is computed from `#chart-data` at render time.
- Theme tokens only: `--cc-paper`, `--cc-ink`, `--cc-muted`, `--cc-accent`,
  `--cc-grid`, `--cc-surface`, `--cc-series-1…6`. No literal hex in marks.
- `.chart-title` states the finding; `.chart-subtitle` carries units and period;
  `.chart-source` starts with `Source:` and includes a year.
- `<svg viewBox="0 0 W H" role="img" aria-label="…">`. No external `<script src>`,
  no `<link rel=stylesheet>`, no CDN.
- Forbidden: 3D, drop shadows, gradients on marks, rainbow cycling, dual Y axes
  without an explicit `dual-axis-justified` marker, pie charts over 5 slices.

## When a gate fails

Read the code, apply the `fix:` line, re-run. Codes you will meet most:

| Code | Meaning | Usual fix |
| --- | --- | --- |
| `VALUE_MISMATCH` | `#chart-data` disagrees with the source cell | regenerate the block from the file |
| `ROW_COUNT_MISMATCH` | rows were dropped or merged | embed every row |
| `UNVERIFIED_RENDERED_NUMBER` | a `<text>` prints a number the source cannot explain | compute the label from `#chart-data` |
| `WCAG_AA_CONTRAST_FAIL` | ink on paper under 4.5:1 | change the theme, not the font size |
| `CVD_SERIES_COLLISION` | two series look identical to deuteranopes | reorder the palette or add direct labels |
| `LABEL_COLLISION` | two label boxes overlap | thin the ticks, widen the canvas, or de-collide |
| `LABEL_OUT_OF_CANVAS` | text spills past the viewBox | reserve a margin for it |
| `MISSING_SOURCE_FOOTNOTE` | no provenance | add `.chart-source` |
| `GENERIC_TITLE` | "Chart" / "Revenue Chart" | write the finding |

## Output contract

Deliver **one self-contained `.html`** file: double-click openable, offline,
with hover tooltips and SVG/PNG/CSV export buttons. Alongside it, report the
gate receipt verbatim (`4/4 editorial checks passed`) and the theme used.

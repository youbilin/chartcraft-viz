---
name: chartcraft-viz
description: Editorial data visualization skill and deterministic 4-gate verification loop.
---

# ChartCraft Editorial Data-Viz Skill

Produce publication-grade, zero-build single-file HTML/SVG charts and verify every output with `chartcraft verify` before presenting it to the user.

## Workflow (Progressive Disclosure)

1. **Diagnose Data Relationship**:
   Classify the analytical intent into exactly one relationship:
   - `Trend` -> `skills/references/chart-annotated-line.md`
   - `Comparison` / `Distribution` / `Composition` / `Deviation` -> load only the matching template under `skills/references/chart-*.md` (planned for P0).
2. **Load One Reference Only**:
   Never preload multiple chart reference files into context simultaneously. Read only the single matched template.
3. **Render Self-Contained Single-File HTML**:
   - Embed the exact source records inside `<script type="application/json" id="chart-data">`.
   - Render SVG geometry and labels deterministically from `#chart-data` via inline JS; never hardcode numeric pixel positions or rounded values manually.
   - Include semantic theme tokens (`--cc-paper`, `--cc-ink`, `--cc-accent`), a takeaway `<h1>` / `.chart-title`, subtitle units, and a `.chart-source` footnote.
4. **Run Deterministic Gate Loop**:
   Execute:
   ```bash
   chartcraft verify <chart.html> --source <data.csv>
   ```
   If any of the 4 gates fail, fix only the reported JSON issue and re-run until `4/4 editorial checks passed`.

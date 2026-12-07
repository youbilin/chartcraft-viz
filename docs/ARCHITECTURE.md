# ChartCraft Architecture

ChartCraft separates AI editorial judgment from deterministic engineering verification via a 4-stage closed-loop pipeline:

1. **Input Layer**: Raw CSV/JSON dataset, natural-language analytical goal, and optional website URL for semantic brand token onboarding (`--cc-paper`, `--cc-ink`, `--cc-muted`, `--cc-accent`).
2. **Progressive Skill Router (`skills/SKILL.md`)**: Minimal (<120 lines) router that diagnoses the analytical relationship first (`Trend`, `Comparison`, `Distribution`, `Composition`, `Deviation`) and loads only the single matched template under `skills/references/chart-*.md` to avoid context bloat.
3. **Deterministic 4-Gate Verifier (`src/verifier.ts`)**:
   - **Gate 1 (`data-fidelity.ts`)**: Validates embedded `<script type="application/json" id="chart-data">` against source CSV/JSON.
   - **Gate 2 (`color-contrast.ts`)**: Verifies WCAG AA (>= 4.5:1) contrast and color-vision deficiency (CVD) separability.
   - **Gate 3 (`layout-overflow.ts`)**: Verifies SVG `viewBox` geometry, bounding-box collisions, and canvas clipping.
   - **Gate 4 (`editorial-lint.ts`)**: Audits takeaway titles, source footnotes, and rejects decorative AI chart slop.
4. **Zero-Build Delivery**: Outputs a self-contained, double-click-openable single-file HTML artifact with embedded SVG, interactive tooltips, and client-side SVG/PNG export.

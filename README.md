# ChartCraft

**Stop shipping charts with numbers nobody checked.**

A publication-grade chart engine that an AI agent can drive — and a deterministic
four-gate verifier that proves the result before anyone puts it in a deck.

```bash
chartcraft render data/agent-adoption.csv --chart annotated-line --theme economist \
  --title "Agent-written pull requests more than tripled since 2023" \
  --subtitle "Share of sampled pull requests drafted with coding agents (%), 2021–2026" \
  --source "Source: ChartCraft Sample Benchmark (2026)" \
  --out out/adoption.html
```

```text
[PASS] data-fidelity 1.4ms
       Checked 6 embedded record(s) against 12 source cell(s) and matched the rebuilt SVG.
[PASS] color-contrast 1.0ms
       WCAG AA contrast passed (ink 15.85:1) and 6 series stay ≥ ΔE 12 under CVD.
[PASS] layout-overflow 0.5ms
       Geometry verified: 15 label box(es), 0 collision(s), nothing outside the 860×430 canvas.
[PASS] editorial-lint 2.8ms
       All 23 editorial rules passed (title, provenance, palette discipline, zero slop).

4/4 editorial checks passed (6.5ms, chartcraft v0.2.0)
```

**[▶ Live gallery — 24 charts across 4 themes, all verified, all interactive](https://youbilin.github.io/chartcraft-viz/)**  
**[Before / after](https://youbilin.github.io/chartcraft-viz/#compare)** — the same rows, one chart that fails the gates and one that passes.

---

## Why it exists

Ask a model for a chart and you get three failure modes at once:

1. **Fabricated numbers.** A value gets rounded, a row gets dropped, or a label is
   hand-typed with a number the source never contained.
2. **Illegible output.** Low-contrast grey-on-grey text, red/green series that
   vanish for the 8% of men with deuteranopia, labels stacked on each other.
3. **Default-slop design.** 3D pies, drop shadows, rainbow palettes, dual Y axes,
   a legend nobody reads and a title that says "Revenue Chart".

ChartCraft's answer is not a longer prompt. It is a **renderer that only emits
data-derived geometry** plus **four gates that fail loudly** when anything drifts.
The model keeps the editorial judgement; the code keeps the arithmetic and the
pixels honest.

## Install

```bash
git clone https://github.com/youbilin/chartcraft-viz
cd chartcraft-viz
npm ci
npm pack
npm install -g ./chartcraft-viz-0.2.0.tgz
chartcraft --help
```

Node.js 22.18 or newer is required. From the checkout, you can also run the CLI directly with `node src/cli.ts --help`. For the browser editor, run `npm ci` and `npm run build`, then serve `gallery/` over HTTP and open `studio.html`.

Optional, only for PNG rasterising from the terminal:

```bash
npm i -D playwright && npx playwright install chromium   # best fidelity
# or: npm i -D @resvg/resvg-js   /   npm i -D sharp
```

Browsers export PNG from the generated HTML with no dependency at all.

## The four gates

| Gate | Question it answers | Codes |
| --- | --- | --- |
| **01 Data fidelity** | Does `#chart-data` match the source or its declared transform output, and is every number printed in the SVG derivable from it? | `VALUE_MISMATCH`, `ROW_COUNT_MISMATCH`, `UNVERIFIED_RENDERED_NUMBER` |
| **02 Colour & CVD** | Are ink/muted/accent at WCAG AA, and do all six series stay perceptually separate under deuteranopia, protanopia and tritanopia? | `WCAG_AA_CONTRAST_FAIL`, `CVD_SERIES_COLLISION`, `SERIES_NEAR_DUPLICATE` |
| **03 Geometry** | Do real label bounding boxes collide, leave the viewBox, or does a bar hide a truncated baseline? | `LABEL_COLLISION`, `LABEL_OUT_OF_CANVAS`, `BAR_BASELINE_TRUNCATED` |
| **04 Anti-slop** | Is there a takeaway title, a dated source, a disciplined palette, and none of 23 editorial anti-patterns? | `GENERIC_TITLE`, `DUAL_Y_AXIS`, `EXTERNAL_SCRIPT`, … |

All four are pure functions of the HTML plus optional source data: no browser, no
network, no randomness. The whole suite runs in **under 10 ms** on a normal chart
and is asserted against a **200 ms budget** in CI.

### Optional pixel pass

The layout gate estimates text width from a deliberately conservative glyph
table. `--browser-check` adds the ground truth: the chart is rendered in Chromium
and every label is measured with `getBoundingClientRect()`. A **measured** overlap
fails Gate 3 even when the estimate passed, and the report carries the calibration
number (`worstWidthRatio`) showing how much of the safety margin is actually in
use. It is a refinement, never a dependency — without a browser the suite still
runs, and the report says which mode it used.

```bash
chartcraft verify out/adoption.html --source data/agent-adoption.csv --browser-check
```

### What data fidelity covers

With the source file, ChartCraft compares each embedded cell and rebuilds the SVG using the saved chart type, column mapping and render options. It compares the actual labels, geometry and tooltip values with that rebuild. Earlier ChartCraft files and third-party charts without a saved chart specification use a heuristic check of SVG numbers.

Omitting the source runs a structure check and reports `sourceComparison: "not-provided"`. An explicitly specified file that cannot be read exits with code `2`. A chart that fails verification is written as a draft with a failure label. Use `--browser-check --json` to keep the full report on stdout as JSON.

## Declarative specs and data transforms

The CLI accepts a small JSON spec for repeatable, agent-friendly chart builds. A
spec keeps the chart choice, column mapping, editorial copy and data pipeline in
one reviewable file. `filter`, `sort` and `aggregate` run deterministically before
chart inference. Transformed charts embed both the rendered rows and the original
source rows, so `verify` can check the source and rebuild the transformed result.

```json
{
  "schema": 1,
  "data": "../data/weekly-series.csv",
  "chart": "annotated-line",
  "theme": "economist",
  "category": "week",
  "series": ["value"],
  "title": "The weekly series accelerates after launch",
  "subtitle": "Weekly value, filtered and sorted before rendering",
  "source": "Source: Internal weekly series (2026)",
  "transforms": [
    { "type": "filter", "column": "value", "operator": "gte", "value": 10 },
    { "type": "sort", "column": "value", "order": "asc" }
  ]
}
```

```bash
chartcraft render-spec specs/weekly.json --out out/weekly.html
chartcraft verify out/weekly.html --source data/weekly-series.csv
```

See [docs/SPEC.md](docs/SPEC.md) for the supported operators and aggregate
semantics.


## 12 chart types

| Family | Template | Use when |
| --- | --- | --- |
| Trend | `annotated-line` | a metric moves over time and one moment explains it |
| Trend | `small-multiples` | 3–12 series; compare shape, not size |
| Comparison | `ranked-bar` | ranking is the message |
| Comparison | `dumbbell` | two states, and the gap is the story |
| Comparison | `slope` | two periods, many categories, who gained/lost |
| Comparison | `bullet` | actual vs target per KPI |
| Comparison | `data-table` | exact numbers matter more than shape |
| Composition | `waterfall` | gains and losses bridge an opening to a closing total |
| Composition | `kpi-card` | headline figures with their own sparkline |
| Deviation | `diverging-bar` | values straddle a meaningful zero |
| Distribution | `heatmap` | intensity across two categorical dimensions |
| Distribution | `beeswarm` | the full distribution, no binning decisions |

`chartcraft types` lists them; `skills/references/chart-<kind>.md` documents each
one's structure, marks, axis policy and failure modes.

## Four themes, one token contract

| id | Voice | paper | accent | min CVD ΔE |
| --- | --- | --- | --- | --- |
| `economist` | newsprint, serif | `#F6F3EC` | `#C41E22` | 13.3 |
| `financial-times` | pale claret, teal | `#FFF1E5` | `#0D7680` | 13.5 |
| `nyt` | white, cobalt | `#FFFFFF` | `#326891` | 14.2 |
| `noir` | near-black, amber | `#111315` | `#F0A72B` | 13.1 |

Templates never reference a literal colour; every mark reads `var(--cc-*)`.
`chartcraft themes` re-audits all four on demand, and `chartcraft onboard <url>`
extracts a brand palette from any site, then repairs each role until it clears
WCAG before writing it to disk.

## Output artifact

One self-contained `.html` file per chart:

- inline SVG, inline CSS, inline JS — **zero external requests**, works offline
- hover/focus tooltips on every data mark, keyboard reachable
- working **SVG / PNG / CSV export** buttons in the page itself
- embedded `#chart-data` (verbatim source rows) and `#chart-layout` (the geometry
  manifest Gate 3 verifies)
- `prefers-reduced-motion` and print styles included

## Commands

```bash
chartcraft render <data.csv|.json> --chart <kind> [--theme nyt] [--out file.html]
chartcraft render-spec <chartcraft.spec.json> [--out file.html] [--browser-check]
chartcraft verify <chart.html> [--source data.csv] [--browser-check] [--json]
chartcraft export <chart.html> [--svg|--png] [--out path] [--scale 2]
chartcraft onboard <url> [--out brand-theme.json]
chartcraft themes [--json]
chartcraft types  [--json]
```

`verify` exits `1` on any gate failure and `--json` emits a machine-readable
report, so CI can gate a pull request on the receipt.

## Using it as an agent skill

`skills/SKILL.md` is the 87-line router: diagnose the relationship → read exactly
one reference file → render → verify → fix only what the gate reported. Drop the
`skills/` folder into Claude Code, Codex, Cursor, OpenCode or Gemini CLI as a
skill and the agent gets both the editorial rules and the verifier loop.

## Development

```bash
npm test                 # gates, colour science, data, render, perf
node scripts/build-gallery.ts   # renders + verifies all 24 cases, fails on any gate
node scripts/build-compare.ts   # builds before/after and asserts one fails, one passes
npm run site                    # builds the static gallery and browser editor
npm run build                   # all three, in order
npx tsc --noEmit         # types only, no build output
```

Layout:

```text
src/core/        colour science, CSV/JSON ingestion, transforms, themes, palette, scales
src/gates/       the four deterministic gates
src/charts/      the 12 templates
src/render/      scene graph, layout manifest, document assembler, spec parser, client runtime
src/export/      variable-freezing SVG export, optional PNG rasterisers
src/onboard/     brand palette extraction with WCAG repair
skills/          SKILL.md router + 13 references
scripts/         gallery and site builders (both run in CI)
data/            sample datasets used by the gallery and the tests
```

中文说明见 [README.zh-CN.md](README.zh-CN.md)。

## Privacy

Zero telemetry. Verification, rendering and export run entirely locally. The only
command that touches the network is the explicit `chartcraft onboard <url>`, which
performs a single capped GET (plus at most one stylesheet) and stores nothing
remotely. See [docs/PRIVACY.md](docs/PRIVACY.md).

## License

MIT.

# ChartCraft Architecture

## The one-sentence version

ChartCraft separates **editorial judgement** (which relationship to show, what the
headline claims) from **deterministic engineering** (where every pixel and every
digit comes from), and puts four independent gates on the boundary.

```text
[CSV / JSON + intent + theme]
            │
            ▼
  1. Skill router (skills/SKILL.md, 87 lines)
     classify the relationship → load exactly one reference
            │
            ▼
  2. Renderer (src/render/*, src/charts/*)
     scene graph → inline SVG + #chart-data + #chart-layout manifest
            │
            ▼
  3. Four gates (src/gates/*)   ← pure functions, no DOM, no network
     ├── data-fidelity    cell + rendered-literal audit
     ├── color-contrast   WCAG AA + CIEDE2000 under CVD
     ├── layout-overflow  real label boxes, collisions, canvas
     └── editorial-lint   23 anti-slop rules
            │  4/4 passed
            ▼
  4. Single self-contained .html
     inline SVG/CSS/JS · tooltips · SVG/PNG/CSV export · offline
```

## Why the renderer emits a manifest

Gate 3 must check the geometry that was **actually drawn**, not a re-derivation
that might drift from it. So the scene builder records every measured text box and
every mark rect while serializing, and the document embeds that manifest as
`#chart-layout`. The gate reads the manifest when present and falls back to
reconstructing boxes from `<text x y font-size text-anchor>` attributes for
hand-written third-party files.

That single design choice is what makes the layout gate both exact and honest: it
cannot pass a chart whose real labels overlap, and it still works on HTML that
ChartCraft did not generate.

## Module responsibilities

**`src/core/`**

| Module | Responsibility |
| --- | --- |
| `color.ts` | sRGB/linear conversion, WCAG luminance and contrast, Machado 2009 CVD matrices, CIEDE2000, HSL helpers |
| `data.ts` | RFC 4180 CSV parser (quotes, escaped quotes, embedded newlines, BOM), JSON ingestion, strict numeric coercion |
| `dataset.ts` | category/series inference, ranking, `topNWithOther`, largest-remainder `toShares` |
| `themes.ts` | four themes, the `--cc-*` token map, `auditTheme` self-check |
| `palette.ts` | deterministic palette synthesis that repairs the worst CVD pair until it clears the floor |
| `scale.ts` | linear/band scales, `niceDomain`, tick and value formatting |
| `text-metrics.ts` | conservative per-glyph advance table (CJK full width), `measureText`, `truncate`, box math |
| `html.ts` | `#chart-data` extraction, SVG text nodes, token map, entity decoding, numeric literal scanner |

**`src/gates/`** — one file per gate, each exporting a `check*(html, ...)` that
returns a `GateResult` with a status, summary, actionable issues and local timing.

**`src/render/`** — `scene.ts` (node builder + SVG serializer + manifest
accumulation), `layout.ts` (frame, axes, category axis, truncation),
`document.ts` (token CSS + base CSS + runtime + embedded JSON),
`runtime.ts` (tooltip, SVG/PNG/CSV export), `engine.ts` (public entry point),
`registry.ts` (the 12 definitions + `suggestChart`).

**`src/charts/`** — 12 templates. Each is a pure function of
`(dataset, theme, copy) → { scene, manifest }`. No template touches the filesystem,
the network, or a literal colour.

**`src/export/`** — `toStandaloneSvg` freezes `var(--cc-*)` into literal values,
adds namespaces and a paper background rect, and strips inline handlers.
`exportPng` tries playwright → `@resvg/resvg-js` → sharp in order and writes the
vector beside the requested path when no engine exists, naming the one-line fix.

**`src/onboard/`** — one capped GET (plus at most one stylesheet), colour
clustering, then per-role contrast repair before anything is written to disk.

## Invariants

1. **Every printed number is a function of `#chart-data`.** Gate 1 fails anything
   else, including hand-typed percentages.
2. **No literal colour in a mark.** Gate 2 audits `--cc-*` tokens; a hex literal
   escapes the audit and is treated as a defect.
3. **No external request in the artifact.** Gate 4 rejects `<script src>`,
   `<link rel=stylesheet>`, `@import` and CDN URLs.
6. **The pixel pass is a refinement, never a dependency.** Without a browser the
   suite still passes or fails on the estimate, and the report says which mode it
   ran in rather than pretending the measurement happened.
4. **Verification is O(html), not O(browser).** The whole suite is pure Node; the
   optional Playwright path is a *pixel* refinement, never a requirement.
5. **Themes must pass their own audit at load time.** `chartcraft themes` is the
   regression test for palette edits.

## Test strategy

| File | What it locks down |
| --- | --- |
| `tests/verifier.test.ts` | the 10 bad-sample acceptance set + 2 extra defects; CLI exit codes and `--json` |
| `tests/color.test.ts` | WCAG reference values, CIEDE2000 against the Sharma pair, CVD properties |
| `tests/data.test.ts` | parser edge cases, inference, shares, scales |
| `tests/render.test.ts` | all 12 templates render + pass, artifact structure, SVG freezing, suggestion rules |
| `tests/themes.test.ts` | every theme self-audited, token completeness, palette synthesis floor |
| `tests/performance.test.ts` | 200 ms verification budget, 60-row interactive render |
| `tests/pixel-layout.test.ts` | the Chromium pass measures real boxes, fails a font-resolved overlap the estimate misses, and stays conservative on clean charts |

`scripts/build-gallery.ts` is the integration test: it renders all 12 gallery
cases, verifies each, writes `gallery/manifest.json`, and exits non-zero if any
gate fails. CI runs it on Linux, Windows and macOS across two Node versions.

## Known limits

- Text metrics use a conservative advance table, not real font metrics. It
  over-estimates width by design (12% padding), so a passing chart should not
  overlap once rendered — at the cost of occasionally flagging a borderline case
  that a browser would have accepted. `--browser-check` closes the gap: it
  renders the document in Chromium and folds `getBoundingClientRect()` geometry
  into Gate 3, so a *measured* overlap fails even when the estimate passed. The
  pass reports `worstWidthRatio`, the calibration number that says how much of
  the safety margin is actually in use (a value above 1.0 means the margin needs
  raising — `tests/pixel-layout.test.ts` asserts it stays at or below 1.0).
- Gate 1 accepts a family of derived numbers (roundings, shares, deltas,
  aggregates). It cannot detect a value that is wrong but happens to equal another
  legitimate derived number.
- Tritanopia has a lower separation floor (ΔE 8) than deuteranopia/protanopia
  (ΔE 12); forcing six categorical colours to clear ΔE 12 under all three would
  push every palette into four hues.
- PNG export from the CLI needs one optional rasteriser; SVG export never does.

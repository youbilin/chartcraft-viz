# ChartCraft Roadmap

Status legend: **done** · **partial** · **next**

## 1. Architecture

```text
[CSV / JSON + intent + optional brand URL]
                 │
                 ▼
  ┌──────────────────────────────────┐
  │ 1. Skill router (87 lines)       │  diagnose the relationship first
  │    skills/SKILL.md               │  then load exactly one reference
  └──────────────┬───────────────────┘
                 │
                 ▼
  ┌──────────────────────────────────┐
  │ 2. Deterministic renderer        │  #chart-data holds the source rows
  │    12 templates × 4 themes       │  geometry is derived, never typed
  └──────────────┬───────────────────┘
                 │
                 ▼
  ┌──────────────────────────────────┐
  │ 3. Four gates                    │
  │ 01 data-fidelity  → tampering    │
  │ 02 color-contrast → WCAG + CVD   │
  │ 03 layout-overflow→ collisions   │
  │ 04 editorial-lint → slop         │
  └──────────────┬───────────────────┘
                 │  4/4 passed
                 ▼
  [single-file HTML + SVG + PNG + CSV]
```

## 2. Phase plan

### P0 — the closed loop · **done**

| Item | Status | Where |
| --- | --- | --- |
| 12 high-frequency chart templates | done | `src/charts/`, `skills/references/` |
| 4 publication themes, machine-audited | done | `src/core/themes.ts` |
| Gate 1: cell-by-cell + rendered-literal fidelity | done | `src/gates/data-fidelity.ts` |
| Gate 2: WCAG AA + Machado CVD + CIEDE2000 | done | `src/gates/color-contrast.ts` |
| Gate 3: pure-Node label boxes, collisions, canvas, bar baseline | done | `src/gates/layout-overflow.ts` |
| Gate 4: 23 anti-slop rules | done | `src/gates/editorial-lint.ts` |
| Single-file HTML with tooltip + SVG/PNG/CSV export | done | `src/render/` |
| 10 bad-sample acceptance test | done | `tests/verifier.test.ts` |
| `<200ms` verification budget asserted in CI | done | `tests/performance.test.ts` |

**P0 acceptance:** any real public CSV renders a zero-error single-file HTML in one
pass, and 10 hand-built defects are detected 100%. Met: all 12 gallery cases pass
4/4; the verifier averages single-digit milliseconds per chart.

### P1 — distribution and polish · **done**

| Item | Status | Where |
| --- | --- | --- |
| `chartcraft onboard <url>` brand extraction with WCAG repair | done | `src/onboard/brand.ts` |
| `chartcraft export --svg` (variable freezing, printable) | done | `src/export/exporter.ts` |
| `chartcraft export --png` with engine cascade | done | playwright → resvg → sharp |
| 24-case interactive live gallery (12 types × 2 themes) | done | `gallery/`, `scripts/build-gallery.ts` |
| Self-verifying before/after comparison | done | `scripts/build-compare.ts` |
| GitHub Actions: 3 OS × 2 Node, typecheck, tests, 12/12 gates, CLI smoke | done | `.github/workflows/ci.yml` |
| GitHub Pages publish of the gallery | done | same workflow |
| Agent entry points documented (Claude Code / Codex / Cursor / OpenCode / Gemini) | done | `README.md`, `skills/SKILL.md` |

### P2 — reach · **next**

| Item | Status | Notes |
| --- | --- | --- |
| 20-second terminal GIF of a gate catching a tampered number | next | the tamper + re-run is already scripted in `tests/verifier.test.ts` |
| Two-line install (`npx skills add`) | next | depends on registry naming |
| English walkthrough video | next | script exists as the gallery's RUN IT section |
| LaTeX / academic export preset | next | SVG already embeds cleanly; needs a paper-size theme |
| Optional Playwright pixel pass (`--browser-check`) | **done** | `src/gates/pixel-layout.ts`, CI `pixel` job |
| Chinese chart references (`skills/references/zh/`) | next | the gates already handle CJK metrics |

## 3. Differentiation

- **Against prompt-only rule sets:** they ship advice; this ships a failing exit
  code. `4/4 editorial checks passed` is an artifact, not an opinion.
- **Against heavy chart libraries:** no bundler, no runtime, no version lock. The
  output is one file that opens on a plane.
- **Against "the model is good enough now":** the moat is not typography taste, it
  is *provable* data fidelity, *computed* colour accessibility, and *exact*
  geometry — the three things a probabilistic generator cannot guarantee by
  construction.

## 4. Engineering notes and traps

1. **Text metrics without a browser.** A per-glyph advance table over-estimates by
   design (12% padding, CJK at 1.0em), so passing charts do not overlap when
   rendered. `--browser-check` settles the borderline cases by measuring real
   `getBoundingClientRect()` geometry; across the 24 gallery charts the measured
   width never exceeded the estimate, which confirms the margin is genuinely
   conservative rather than lucky.
2. **Models hand-writing SVG numbers.** Gate 1 scans every `<text>`/`<tspan>`
   literal against the derivable-number envelope. This is why the envelope must
   include shares, deltas, aggregates and span deltas — without them, correct
   charts fail, and developers start disabling the gate.
3. **Context bloat from too many references.** `SKILL.md` is capped at 120 lines
   and the router loads exactly one reference per chart. Adding a 13th reference
   should never add a line to the router's decision logic.
4. **Theme drift.** Themes are audited at load time and in `tests/themes.test.ts`.
   A palette edit that breaks CVD separation fails the test suite, not a user's
   report.
5. **Gate false positives kill adoption faster than gate false negatives.** Every
   legitimate derived number discovered in a real chart gets added to the fidelity
   envelope with a test that proves it — thousands separators, largest-remainder
   shares, row-pair deltas, KPI span percentages all came from this loop.

# Themes & Token Contract

Four built-in publication themes, each self-audited at load time. Every template
reads colours through CSS custom properties, so switching a theme never touches a
mark's geometry or a gate's logic.

| id | name | mode | paper | ink | accent | min CVD ΔE |
| --- | --- | --- | --- | --- | --- | --- |
| `economist` | The Economist | light | `#F6F3EC` | `#1A1917` | `#C41E22` | 13.3 |
| `financial-times` | Financial Times | light | `#FFF1E5` | `#0F2A38` | `#0D7680` | 13.5 |
| `nyt` | The New York Times | light | `#FFFFFF` | `#121212` | `#326891` | 14.2 |
| `noir` | Minimal Noir | dark | `#111315` | `#F2EFE9` | `#F0A72B` | 13.1 |

Aliases accepted by `--theme`: `eco`, `ft`, `new-york-times`, `dark`, `midnight`.

## The token contract

```css
:root {
  /* surfaces */
  --cc-paper:   /* page + plot background */
  --cc-surface: /* cards, zebra bands, bullet tracks */
  --cc-grid:    /* gridlines, hairlines, card borders */
  /* type */
  --cc-ink:     /* headlines, primary labels ≥ 4.5:1 on paper */
  --cc-muted:   /* axis ticks, subtitles, footnotes ≥ 4.5:1 on paper */
  /* emphasis */
  --cc-accent:  /* the one series that carries the story ≥ 3:1 on paper */
  --cc-positive / --cc-negative   /* deviation direction */
  /* categorics */
  --cc-series-1 … --cc-series-6   /* pairwise ΔE ≥ 12 under deuteranopia+protanopia */
  /* type stacks */
  --cc-display-font / --cc-body-font / --cc-mono-font
}
```

Gate 2 reads these exact names. A literal `#hex` inside a mark's `fill` is
treated as a defect because it escapes the audit.

## Choosing a theme

- **economist** — research notes, weekly reports, anything with a serif voice.
- **financial-times** — dashboards and product metrics; the teal keeps the accent
  from reading as "alert".
- **nyt** — whitepapers, academic handouts, grayscale print.
- **noir** — slides, terminals, dark-mode READMEs.

## Rebuilding a palette for a brand accent

`synthesizeSeries()` does not guess hues independently. It seeds from the accent,
steps hue/lightness through a designer ladder, then repairs the worst pair by
searching hue × lightness × saturation until every pair clears the CVD floor while
holding ≥ 3:1 contrast. Deterministic: same accent in, same palette out.

```ts
import { synthesizeSeries } from './src/core/palette.ts';
const series = synthesizeSeries({ paper: '#FFFFFF', accent: '#7C3AED', count: 5 });
```

## Brand onboarding

```bash
chartcraft onboard https://example.com --out brand-theme.json
```

One HTTP GET (plus at most one stylesheet), hard 2 MB cap, no JS execution. It
extracts the surface/ink/accent triplet, repairs each role until it clears WCAG,
and reports which roles were adjusted.

## Adding a theme

1. Add an entry to `THEMES` in `src/core/themes.ts` with all token roles.
2. Run `chartcraft themes` — it must print `ok` for the new theme.
3. Run `npm test` — `tests/themes.test.ts` asserts every theme passes its own
   audit and contains every token a template references.

# Annotated Line Chart (Editorial Trend Template)

Use when showing a time-series trajectory where specific inflection points deserve direct editorial callouts.

## Layout & Typography Rules
- **Takeaway Title**: State the main finding in `<h1 class="chart-title">` (not a generic label like "Revenue Chart").
- **Subtitle & Units**: Specify exact metric units and time span right below the title.
- **Direct Series Labels**: Label lines directly near their endpoints instead of relying on distant legend boxes.
- **Zero Slop**: No 3D effects, no drop shadows, no rainbow cycling colors, and no misleading dual Y-axes.

## Editorial Palette Tokens (Economist-Inspired Light Preset)
- `--cc-paper`: `#F6F3EC`
- `--cc-ink`: `#1A1917`
- `--cc-muted`: `#5F5B53`
- `--cc-accent`: `#C41E22`
- `--cc-grid`: `#DDD7CC`

## Required HTML Structure
- `<script type="application/json" id="chart-data">` containing an array of row objects matching the source CSV/JSON.
- `<svg viewBox="0 0 800 450">` populated by an inline deterministic rendering script.
- `<p class="chart-source">` citing the exact dataset source and date.

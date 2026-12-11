# Annotated Line

**Use when** a metric moves over an ordered period and one or two moments explain
the whole story.

**Do not use when** the x axis is categorical and unordered (use ranked bar), or
when you have more than three series (use small multiples).

## Required structure

- `#chart-data`: `[{"<period>": …, "<metric>": …}, …]` verbatim from source.
- `.chart-title`: the finding, e.g. "Agent-written pull requests tripled since 2023".
- `.chart-subtitle`: metric, unit, period range.
- `.chart-source`: `Source: … (YYYY)`.
- `<svg viewBox="0 0 860 430" role="img" aria-label="…">`.

## Marks

- One 2.6px rule for the key series, 1.9px for the rest.
- 4.4px hollow dots at every observation (paper fill, series stroke).
- Direct series name at the **last** point plus its value beneath. No legend.
- Annotations: max 3, dashed leader from the point, alternating above/below, and
  flipped to `end` anchor when the label would leave the plot.

## Axis

- Value axis: 4–6 `niceDomain` ticks. Start at zero **only** when min/max < 0.35.
- Gridlines at `--cc-grid`, 1px, skipped at zero.
- Period labels thinned to fit — never rotate 45°.

## Inline JS contract

```js
const rows = JSON.parse(document.getElementById('chart-data').textContent);
// x = band scale over rows[i][period]
// y = linear scale over rows[i][metric]
// every <text> you emit is derived from `rows`, never a literal
```

## Verify

```bash
chartcraft verify out/adoption.html --source data/agent-adoption.csv
```

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| `LABEL_COLLISION` on x axis | every period labelled | thin to every 2nd tick |
| `UNVERIFIED_RENDERED_NUMBER` | rounded value typed by hand | format from `rows` |
| Flat-looking line | axis padded to 0 | `includeZero: false` |

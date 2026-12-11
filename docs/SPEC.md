# ChartCraft render spec

`chartcraft render-spec` turns a JSON file into the same self-contained HTML
artifact produced by `chartcraft render`. The spec is deterministic and offline.
The `data` field accepts a path relative to the spec file or inline JSON values.

```json
{
  "schema": 1,
  "data": "../data/agent-adoption.csv",
  "chart": "annotated-line",
  "theme": "economist",
  "category": "year",
  "series": ["share"],
  "title": "Agent-assisted PRs kept climbing",
  "subtitle": "Share of sampled pull requests (%), 2023–2026",
  "source": "Source: ChartCraft sample benchmark (2026)",
  "transforms": [
    { "type": "filter", "column": "year", "operator": "gte", "value": 2024 },
    { "type": "sort", "column": "year", "order": "asc" }
  ]
}
```

## Fields

- `schema` is currently `1`.
- `data` is a CSV or JSON path, or `{ "values": [{...}] }`.
- `chart` is one of the kinds listed by `chartcraft types --json`.
- `theme`, `title`, `subtitle`, `source`, `category`, `series`, `annotations`,
  `note`, `width` and `height` use the same meanings as the render command.
- `transforms` is an ordered list. Each transform receives the output of the
  previous transform.

## Filter

```json
{ "type": "filter", "column": "region", "operator": "eq", "value": "APAC" }
```

Supported operators are `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `contains`, `in`,
`is-null` and `is-not-null`. `eq` is the default. `in` accepts an array of values.
Numeric comparisons operate on numeric cells. Null values are excluded from
ordered comparisons.

## Sort

```json
{ "type": "sort", "column": "value", "order": "desc" }
```

`order` defaults to `asc`. Nulls sort after non-null values in ascending order.

## Aggregate

```json
{
  "type": "aggregate",
  "groupBy": "region",
  "measures": { "revenue": "sum", "orders": "count" }
}
```

`groupBy` accepts one column or an array of columns. Measures support `sum`,
`mean`, `min`, `max` and `count`. A `count` measure counts non-null values when
the input column exists. A new measure name counts rows in the group.

## Verification

Transformed output is written to `#chart-data`. The unmodified input rows are
written to `#chart-source-data`. When a source file is supplied to `verify`, Gate
1 checks both blocks and reapplies the transform pipeline before rebuilding the
SVG. This preserves source-level traceability while allowing intentional row
filtering, ordering and aggregation.

```bash
chartcraft render-spec specs/weekly.json --out out/weekly.html
chartcraft verify out/weekly.html --source data/weekly-series.csv --json
```

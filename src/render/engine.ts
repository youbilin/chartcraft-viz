/**
 * Public rendering entry point used by the CLI and the test suite.
 */

import { buildDataset, loadDataset, type ChartDataset } from '../core/dataset.ts';
import { getTheme, type Theme } from '../core/themes.ts';
import type { Annotation } from './types.ts';
import { getChart } from './registry.ts';
import { renderDocument } from './document.ts';
import type { DataTable } from '../core/data.ts';

export interface RenderOptions {
  chart: string;
  theme?: string;
  title?: string;
  subtitle?: string;
  source?: string;
  category?: string;
  series?: string[];
  annotations?: Annotation[];
  width?: number;
  height?: number;
  note?: string;
  /** Rows to embed in #chart-data; defaults to the source table rows. */
  rows?: Record<string, unknown>[];
}

export interface RenderResult {
  html: string;
  chart: string;
  theme: Theme;
  dataset: ChartDataset;
  title: string;
  subtitle: string;
  source: string;
}

function defaultTitle(dataset: ChartDataset): string {
  const value =
    dataset.table.numericColumns.find((column) => column !== dataset.categoryColumn) ?? 'value';
  const first = dataset.series[0]?.points.find((point) => point.value !== null)?.value;
  const last = [...(dataset.series[0]?.points ?? [])].reverse().find((point) => point.value !== null)?.value;
  const label = `${value} by ${dataset.categoryColumn}`;

  if (first !== undefined && first !== null && last !== undefined && last !== null && first !== last) {
    const change = ((last - first) / Math.abs(first || 1)) * 100;
    const direction = change >= 0 ? 'up' : 'down';
    return `${value} is ${direction} ${Math.abs(change).toFixed(0)}% across ${dataset.categories[0]}–${dataset.categories[dataset.categories.length - 1]}`;
  }
  return label;
}

function defaultSubtitle(dataset: ChartDataset): string {
  const unit = dataset.seriesColumns.length === 1 ? dataset.seriesColumns[0] : 'multiple series';
  return `${unit} · ${dataset.table.rows.length} observation(s)`;
}

export function renderFromTable(table: DataTable, options: RenderOptions): RenderResult {
  const theme = getTheme(options.theme);
  const dataset = buildDataset(table, { category: options.category, series: options.series });
  const definition = getChart(options.chart);

  if (dataset.series.length < definition.minSeries) {
    throw new Error(
      `${definition.kind} needs at least ${definition.minSeries} series, dataset provides ${dataset.series.length}.`,
    );
  }
  if (dataset.series.length > definition.maxSeries) {
    throw new Error(
      `${definition.kind} supports at most ${definition.maxSeries} series, dataset provides ${dataset.series.length}. Pick a small-multiples template instead.`,
    );
  }

  const title = options.title?.trim() || defaultTitle(dataset);
  const subtitle = options.subtitle?.trim() || defaultSubtitle(dataset);
  const source = options.source?.trim() || `Source: ${dataset.categoryColumn} / ${dataset.seriesColumns.join(', ')} (unspecified)`;

  const rendered = definition.render({
    dataset,
    theme,
    title,
    subtitle,
    source,
    annotations: options.annotations ?? [],
    width: options.width ?? 860,
    height: options.height ?? definition.preferredHeight(dataset),
    labels: {
      first: dataset.categories[0] ?? '',
      last: dataset.categories[dataset.categories.length - 1] ?? '',
    },
  });

  const rows = options.rows ?? (dataset.table.rows as unknown as Record<string, unknown>[]);

  const html = renderDocument({
    scene: rendered.scene,
    manifest: rendered.manifest,
    theme,
    title,
    subtitle,
    source,
    rows,
    note: options.note,
  });

  return { html, chart: definition.kind, theme, dataset, title, subtitle, source };
}

export function renderChart(sourceText: string, sourceName: string, options: RenderOptions): RenderResult {
  const table = loadDataset(sourceText, sourceName);
  return renderFromTable(table.table, options);
}

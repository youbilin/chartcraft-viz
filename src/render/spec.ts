import { DataParseError } from '../core/data.ts';
import { normalizeTransforms, type DataTransform } from '../core/transforms.ts';
import type { Annotation } from './types.ts';

export interface InlineSpecData {
  values: Record<string, unknown>[];
}

export interface RenderSpecFile {
  schema: 1;
  data: string | InlineSpecData;
  chart: string;
  theme?: string;
  title?: string;
  subtitle?: string;
  source?: string;
  category?: string;
  series?: string[];
  annotations?: Annotation[];
  transforms: DataTransform[];
  note?: string;
  width?: number;
  height?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function optionalString(value: unknown, label: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw new DataParseError(`${label} must be a string.`);
  return value;
}

function positiveNumber(value: unknown, label: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new DataParseError(`${label} must be a positive number.`);
  }
  return value;
}

export function parseRenderSpec(text: string, sourceName = 'chartcraft.spec.json'): RenderSpecFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new DataParseError(`Invalid render spec JSON: ${(error as Error).message}`);
  }
  if (!isRecord(parsed)) throw new DataParseError('Render spec must be a JSON object.');
  if (parsed.schema !== 1) throw new DataParseError(`${sourceName} must use schema 1.`);
  if (typeof parsed.chart !== 'string' || parsed.chart.trim() === '') {
    throw new DataParseError('Render spec needs a chart kind.');
  }

  const data = typeof parsed.data === 'string'
    ? parsed.data.trim()
    : isRecord(parsed.data) && Array.isArray(parsed.data.values)
      ? { values: parsed.data.values as Record<string, unknown>[] }
      : null;
  if (data === null || (typeof data === 'string' && data === '')) {
    throw new DataParseError('Render spec data must be a file path or { "values": [...] }.');
  }
  if (typeof data !== 'string' && (!data.values.length || !data.values.every(isRecord))) {
    throw new DataParseError('Render spec inline data must contain at least one row object.');
  }

  const series = parsed.series === undefined
    ? undefined
    : Array.isArray(parsed.series) && parsed.series.every((value) => typeof value === 'string')
      ? parsed.series
      : null;
  if (series === null) throw new DataParseError('Render spec series must be an array of column names.');

  const annotations = parsed.annotations === undefined
    ? undefined
    : Array.isArray(parsed.annotations) && parsed.annotations.every((value) =>
      isRecord(value) && typeof value.category === 'string' && typeof value.text === 'string',
    )
      ? parsed.annotations as Annotation[]
      : null;
  if (annotations === null) throw new DataParseError('Render spec annotations must contain { category, text } objects.');

  return {
    schema: 1,
    data,
    chart: parsed.chart.trim(),
    theme: optionalString(parsed.theme, 'theme'),
    title: optionalString(parsed.title, 'title'),
    subtitle: optionalString(parsed.subtitle, 'subtitle'),
    source: optionalString(parsed.source, 'source'),
    category: optionalString(parsed.category, 'category'),
    series,
    annotations,
    transforms: normalizeTransforms(parsed.transforms),
    note: optionalString(parsed.note, 'note'),
    width: positiveNumber(parsed.width, 'width'),
    height: positiveNumber(parsed.height, 'height'),
  };
}

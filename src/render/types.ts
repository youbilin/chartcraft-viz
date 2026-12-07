/**
 * Shared contract between the chart types and the document assembler.
 */

import type { Theme } from '../core/themes.ts';
import type { ChartDataset, ChartKind } from '../core/dataset.ts';
import type { Scene } from './scene.ts';
import type { LayoutManifest } from '../types.ts';

export interface Annotation {
  /** Category label the annotation points at. */
  category: string;
  /** Short editorial note rendered next to the point. */
  text: string;
}

export interface ChartRenderInput {
  dataset: ChartDataset;
  theme: Theme;
  title: string;
  subtitle: string;
  source: string;
  annotations: Annotation[];
  /** Canvas width/height overrides. */
  width: number;
  height: number;
  /** Horizontal layout hint: index 0 = first period, 1 = last period. */
  labels: { first: string; last: string };
}

export interface ChartRenderResult {
  scene: Scene;
  manifest: LayoutManifest;
  /** Canvas the chart wants, after any per-type adjustment. */
  viewBox: [number, number, number, number];
}

export interface ChartDefinition {
  kind: ChartKind;
  /** Human name used in the gallery and help output. */
  name: string;
  /** One-line description used by `chartcraft types`. */
  intent: string;
  /** Relationship family, drives the SKILL router. */
  family: 'trend' | 'comparison' | 'distribution' | 'composition' | 'deviation';
  /** Minimum series needed. */
  minSeries: number;
  /** Maximum series that still reads well. */
  maxSeries: number;
  render: (input: ChartRenderInput) => ChartRenderResult;
}

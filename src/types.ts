export type GateStatus = 'pass' | 'fail';

export interface GateIssue {
  code: string;
  message: string;
  /** Machine-actionable fix hint the agent can apply without re-reading docs. */
  suggestion?: string;
  /** Where the problem lives: a selector, a field name, a label text. */
  where?: string;
}

export interface GateResult {
  gate: string;
  status: GateStatus;
  summary: string;
  issues: GateIssue[];
  /** Gate-local metrics, useful for CI dashboards and regressions. */
  metrics?: Record<string, number | string | boolean>;
  /** Milliseconds spent, always measured with performance.now(). */
  durationMs?: number;
}

export interface VerificationReport {
  file: string;
  source?: string;
  sourceComparison: 'matched' | 'not-provided' | 'failed';
  passedCount: number;
  totalGates: number;
  passed: boolean;
  gates: GateResult[];
  /** Total wall time of the 4 gates, excluding file I/O. */
  durationMs: number;
  chartcraft: {
    version: string;
    generatedAt: string;
  };
  /**
   * Present only when the optional Chromium pixel pass ran (or tried to).
   * `available: false` means the run fell back to the text-metric estimate.
   */
  pixel?: {
    available: boolean;
    reason?: string;
    boxes: number;
    collisions: number;
    worstWidthRatio: number;
    worstWidthErrorPx: number;
  };
}

export interface BrandTokens {
  paper: string;
  ink: string;
  muted: string;
  accent: string;
}

/** A label box emitted by the renderer so Gate 3 can check real geometry. */
export interface LayoutBlock {
  role: string;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  fontSize: number;
  anchor: 'start' | 'middle' | 'end';
}

export interface LayoutRect {
  role: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Baseline policy for bar/area marks. */
  baseline?: number;
}

/** Machine-readable layout manifest embedded as `#chart-layout`. */
export interface LayoutManifest {
  viewBox: [number, number, number, number];
  blocks: LayoutBlock[];
  rects: LayoutRect[];
  /** Tick values drawn on the value axis. */
  valueTicks: number[];
  /** Marks counted per chart, used by the slop linter. */
  markCount: number;
  seriesCount: number;
  /** Chart type id, e.g. "annotated-line". */
  chartType: string;
  /** Whether the value axis starts at zero. */
  zeroBaseline: boolean;
  /** Whether the document declares a secondary Y axis. */
  dualAxis: boolean;
}

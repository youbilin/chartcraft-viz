import { checkDataFidelity } from './gates/data-fidelity.ts';
import { checkColorContrast } from './gates/color-contrast.ts';
import { checkLayoutOverflow } from './gates/layout-overflow.ts';
import { checkEditorialLint } from './gates/editorial-lint.ts';
import { layoutGeometry } from './gates/layout-overflow.ts';
import { pixelCheckLayout, type PixelCheckResult } from './gates/pixel-layout.ts';
import type { GateIssue, GateResult, VerificationReport } from './types.ts';

export const VERSION = '0.2.0';

export interface VerifyOptions {
  file: string;
  html: string;
  /** Human-readable label for the source dataset, used in errors. */
  source?: string;
  /** Raw source CSV/JSON text. */
  sourceData?: string;
  /**
   * Additionally render the chart in Chromium and verify the *measured* label
   * geometry. Optional and never required: without it the gates run on the
   * conservative text-metric estimate in single-digit milliseconds.
   */
  browserCheck?: boolean;
}

/**
 * Runs all 4 deterministic ChartCraft gates in order.
 * Gates are pure functions of the HTML (+ optional source data): no network, no DOM.
 */
/**
 * Fold the pixel pass into the returned gate result.
 *
 * A measured collision is a hard failure: the browser is the ground truth, so
 * if the estimate said "pass" and the real font says "overlap", the chart is
 * wrong. A missing browser is not a failure — it downgrades the run to the
 * estimate and says so in the metrics.
 */
function applyPixelResult(layout: GateResult, pixel: PixelCheckResult): GateResult {
  if (!pixel.available) {
    return {
      ...layout,
      metrics: { ...(layout.metrics ?? {}), pixelPass: false, pixelReason: pixel.reason ?? 'unavailable' },
    };
  }

  const issues: GateIssue[] = [...layout.issues];

  for (const collision of pixel.collisions.slice(0, 8)) {
    issues.push({
      code: 'PIXEL_LABEL_COLLISION',
      message: `Measured in Chromium: "${collision.a}" and "${collision.b}" overlap by ${Math.round(collision.areaPx)} px².`,
      suggestion: 'The rendered font is wider than the estimate — shorten the label or reduce tick density.',
      where: `text "${collision.a}" ↔ "${collision.b}"`,
    });
  }

  for (const label of pixel.overflowing.slice(0, 6)) {
    issues.push({
      code: 'PIXEL_LABEL_OUT_OF_CANVAS',
      message: `Measured in Chromium: "${label}" leaves the viewBox.`,
      suggestion: 'Reserve margin for the rendered width, or anchor the label to the opposite side.',
      where: `text "${label}"`,
    });
  }

  return {
    ...layout,
    status: issues.length === 0 ? 'pass' : 'fail',
    summary:
      issues.length === 0
        ? `${layout.summary.replace(/\.$/, '')} Pixel pass confirmed ${pixel.rects.length} box(es) in Chromium.`
        : `Layout check failed with ${issues.length} issue(s).`,
    issues,
    metrics: {
      ...(layout.metrics ?? {}),
      pixelPass: true,
      pixelBoxes: pixel.rects.length,
      pixelCollisions: pixel.collisions.length,
      pixelOverflowing: pixel.overflowing.length,
      pixelWorstWidthRatio: pixel.worstWidthRatio,
      pixelWorstWidthErrorPx: pixel.worstWidthErrorPx,
    },
  };
}

/**
 * Async verification: the four synchronous gates, then — when requested — the
 * Chromium pixel pass folded into Gate 3.
 *
 * A measured collision fails the gate even if the estimate passed, because the
 * browser is the ground truth for "does this text actually overlap".
 */
export async function verifyChartAsync(options: VerifyOptions): Promise<VerificationReport> {
  const started = performance.now();
  const report = verifyChart(options);
  if (!options.browserCheck) return report;

  const geometry = layoutGeometry(options.html);
  const pixel = await pixelCheckLayout(options.html, {
    estimate: geometry.boxes,
    viewBox: geometry.viewBox,
  });

  const gates = report.gates.map((gate) =>
    gate.gate === 'layout-overflow' ? applyPixelResult(gate, pixel) : gate,
  );
  const passedCount = gates.filter((gate) => gate.status === 'pass').length;

  return {
    ...report,
    gates,
    passedCount,
    passed: passedCount === gates.length,
    durationMs: Number((performance.now() - started).toFixed(2)),
    chartcraft: report.chartcraft,
    pixel: {
      available: pixel.available,
      reason: pixel.reason,
      boxes: pixel.rects.length,
      collisions: pixel.collisions.length,
      worstWidthRatio: pixel.worstWidthRatio,
      worstWidthErrorPx: pixel.worstWidthErrorPx,
    },
  };
}

export function verifyChart(options: VerifyOptions): VerificationReport {
  const started = performance.now();
  const sourceName = options.source ?? 'data.csv';

  const gates = [
    checkDataFidelity(options.html, options.sourceData, sourceName),
    checkColorContrast(options.html),
    checkLayoutOverflow(options.html),
    checkEditorialLint(options.html),
  ];

  const passedCount = gates.filter((gate) => gate.status === 'pass').length;

  return {
    file: options.file,
    source: options.source,
    passedCount,
    totalGates: gates.length,
    passed: passedCount === gates.length,
    gates,
    durationMs: Number((performance.now() - started).toFixed(2)),
    chartcraft: {
      version: VERSION,
      generatedAt: new Date().toISOString(),
    },
  };
}

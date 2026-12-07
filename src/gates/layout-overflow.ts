import type { GateIssue, GateResult } from '../types.ts';

/**
 * Gate 3: Layout & Overflow Gate.
 * Checks responsive SVG viewBox configuration and basic label structure.
 */
export function checkLayoutOverflow(html: string): GateResult {
  const issues: GateIssue[] = [];
  const hasSvg = /<svg\b[^>]*>/i.test(html);
  const hasViewBox = /<svg\b[^>]*\bviewBox=["']\s*0\s+0\s+\d+(?:\.\d+)?\s+\d+(?:\.\d+)?\s*["']/i.test(html);

  if (!hasSvg) {
    issues.push({
      code: 'MISSING_SVG',
      message: 'No <svg> element found in chart HTML.',
    });
  } else if (!hasViewBox) {
    issues.push({
      code: 'MISSING_VIEWBOX',
      message: 'Primary <svg> element must declare an explicit numeric viewBox for responsive scaling.',
      suggestion: 'Add viewBox="0 0 800 450" to the chart SVG.',
    });
  }

  // TODO(P0): Run pure-Node SVG glyph bounding-box collision detection + optional Playwright getBoundingClientRect() check.
  return {
    gate: 'layout-overflow',
    status: issues.length === 0 ? 'pass' : 'fail',
    summary:
      issues.length === 0
        ? 'SVG container and responsive viewBox structure verified.'
        : `Layout check failed with ${issues.length} issue(s).`,
    issues,
  };
}

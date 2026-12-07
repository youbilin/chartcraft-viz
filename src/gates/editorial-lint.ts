import type { GateIssue, GateResult } from '../types.ts';

/**
 * Gate 4: Editorial Anti-Slop Linter.
 * Enforces editorial hierarchy (takeaway title + source footnote) and rejects AI chart slop patterns.
 */
export function checkEditorialLint(html: string): GateResult {
  const issues: GateIssue[] = [];

  const hasTitle = /<(h1|h2)\b[^>]*class=["'][^"']*chart-title[^"']*["'][^>]*>[\s\S]+?<\/\1>/i.test(html);
  if (!hasTitle) {
    issues.push({
      code: 'MISSING_TAKEAWAY_TITLE',
      message: 'Missing editorial takeaway title element with class "chart-title".',
    });
  }

  const hasSource = /<[^>]*class=["'][^"']*chart-source[^"']*["'][^>]*>[\s\S]+?<\/[a-z0-9]+>/i.test(html);
  if (!hasSource) {
    issues.push({
      code: 'MISSING_SOURCE_FOOTNOTE',
      message: 'Missing source citation element with class "chart-source".',
    });
  }

  if (/drop-shadow\s*\(/i.test(html) || /\bchart-3d\b/i.test(html)) {
    issues.push({
      code: 'FORBIDDEN_DECORATIVE_SLOP',
      message: 'Detected decorative 3D/drop-shadow styling banned by editorial chart rules.',
      suggestion: 'Remove CSS drop-shadow filters and 3D embellishments.',
    });
  }

  // TODO(P0): Expand to 20+ editorial lint rules (zero-baseline bars, >5 categories grouping, dual Y-axis ban).
  return {
    gate: 'editorial-lint',
    status: issues.length === 0 ? 'pass' : 'fail',
    summary:
      issues.length === 0
        ? 'Editorial hierarchy and anti-slop lint rules passed.'
        : `Editorial lint failed with ${issues.length} issue(s).`,
    issues,
  };
}

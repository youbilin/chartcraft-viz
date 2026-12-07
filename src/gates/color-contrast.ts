import type { GateIssue, GateResult } from '../types.ts';

function relativeLuminance(hex: string): number | null {
  const normalized = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    return null;
  }
  const channels = [0, 2, 4].map((idx) => {
    const srgb = parseInt(normalized.slice(idx, idx + 2), 16) / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

export function computeContrastRatio(hexA: string, hexB: string): number | null {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  if (lumA === null || lumB === null) {
    return null;
  }
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

function extractCssToken(html: string, tokenName: string): string | null {
  const pattern = new RegExp(`${tokenName}\\s*:\\s*(#[0-9a-fA-F]{6})`, 'i');
  const match = html.match(pattern);
  return match ? match[1] : null;
}

/**
 * Gate 2: WCAG AA Contrast & Color-Vision Deficiency (CVD) Gate.
 * Checks semantic theme tokens (`--cc-paper`, `--cc-ink`, `--cc-accent`) and text contrast.
 */
export function checkColorContrast(html: string): GateResult {
  const issues: GateIssue[] = [];
  const paper = extractCssToken(html, '--cc-paper');
  const ink = extractCssToken(html, '--cc-ink');
  const accent = extractCssToken(html, '--cc-accent');

  if (!paper || !ink || !accent) {
    issues.push({
      code: 'MISSING_COLOR_TOKENS',
      message: 'Chart must define --cc-paper, --cc-ink, and --cc-accent hex tokens.',
      suggestion: 'Include semantic CSS custom properties on :root for editorial theme consistency.',
    });
  } else {
    const ratio = computeContrastRatio(paper, ink);
    if (ratio !== null && ratio < 4.5) {
      issues.push({
        code: 'WCAG_AA_CONTRAST_FAIL',
        message: `Paper (${paper}) vs ink (${ink}) contrast ratio is ${ratio.toFixed(2)}:1 (< 4.5:1).`,
        suggestion: 'Darken --cc-ink or lighten --cc-paper to satisfy WCAG AA.',
      });
    }
  }

  // TODO(P0): Add Deuteranopia/Protanopia simulation + CIEDE2000 Delta-E check across all series colors.
  return {
    gate: 'color-contrast',
    status: issues.length === 0 ? 'pass' : 'fail',
    summary:
      issues.length === 0
        ? 'Semantic color tokens present and WCAG AA foreground/background contrast passed.'
        : `Color contrast check failed with ${issues.length} issue(s).`,
    issues,
  };
}

/**
 * Gate 2 — WCAG AA contrast + colour-vision-deficiency separability.
 *
 * Audits what a publication actually renders:
 *  - declared `--cc-*` semantic tokens (paper/literals/ink/muted/accent/series)
 *  - every literal hex colour used by SVG marks and text
 *  - pairwise perceptual distance of the categorical series under deuteranopia
 *    and protanopia using CIEDE2000
 */

import {
  CVD_MIN_DELTA_E,
  CVD_TYPES,
  contrastRatio,
  deltaE2000,
  hueOf,
  parseColor,
  saturationOf,
  simulateCvd,
  toHex,
  type CvdType,
  type Rgb,
} from '../core/color.ts';
import { extractCssTokenMap } from '../core/html.ts';
import type { GateIssue, GateResult } from '../types.ts';

export const MIN_SERIES_DELTA_E = CVD_MIN_DELTA_E.deuteranopia;
export const MIN_GRAPHIC_CONTRAST = 3;

const TEXT_HEX_RE = /\b(?:fill|stroke|color|background(?:-color)?)\s*[:=]\s*["']?\s*(#[0-9a-fA-F]{3,8})\b/g;
const ANY_HEX_RE = /#[0-9a-fA-F]{3,8}\b/g;

function tokenList(tokens: Map<string, string>, prefix: string): { name: string; value: string; color: Rgb }[] {
  const out: { name: string; value: string; color: Rgb }[] = [];
  for (const [name, value] of tokens) {
    if (!name.startsWith(prefix)) continue;
    const color = parseColor(value);
    if (color) out.push({ name, value, color });
  }
  return out;
}

/** Near-duplicates can survive paper/blending: flag anything under ΔE 4. */
function findNearDuplicates(entries: { name: string; value: string; color: Rgb }[]): GateIssue[] {
  const issues: GateIssue[] = [];
  for (let i = 0; i < entries.length; i += 1) {
    for (let j = i + 1; j < entries.length; j += 1) {
      const d = deltaE2000(entries[i].color, entries[j].color);
      if (d < 4) {
        issues.push({
          code: 'SERIES_NEAR_DUPLICATE',
          message: `${entries[i].name} (${toHex(entries[i].color)}) and ${entries[j].name} (${toHex(entries[j].color)}) differ by only ΔE ${d.toFixed(1)}; they will read as one colour.`,
          suggestion: 'Pick a genuinely different hue or lightness for the second series.',
          where: entries[i].name,
        });
      }
    }
  }
  return issues;
}

export function checkColorContrast(html: string): GateResult {
  const started = performance.now();
  const issues: GateIssue[] = [];
  const tokens = extractCssTokenMap(html);

  const paper = parseColor(tokens.get('--cc-paper') ?? '');
  const ink = parseColor(tokens.get('--cc-ink') ?? '');
  const muted = parseColor(tokens.get('--cc-muted') ?? '');
  const accent = parseColor(tokens.get('--cc-accent') ?? '');

  if (!paper || !ink) {
    issues.push({
      code: 'MISSING_COLOR_TOKENS',
      message: 'Chart must define parseable --cc-paper and --cc-ink hex tokens.',
      suggestion: 'Emit the theme token block on :root; all marks reference var(--cc-…).',
      where: ':root',
    });
  }

  if (!accent) {
    issues.push({
      code: 'MISSING_ACCENT_TOKEN',
      message: 'Missing parseable --cc-accent token.',
      suggestion: 'Add --cc-accent for the single key-series colour.',
      where: ':root',
    });
  }

  let paperInkRatio: number | null = null;
  let mutedRatio: number | null = null;
  let accentRatio: number | null = null;

  if (paper && ink) {
    paperInkRatio = contrastRatio(paper, ink);
    if (paperInkRatio < 4.5) {
      issues.push({
        code: 'WCAG_AA_CONTRAST_FAIL',
        message: `ink on paper contrast is ${paperInkRatio.toFixed(2)}:1 (< 4.5:1).`,
        suggestion: 'Darken --cc-ink or lighten --cc-paper until ratio ≥ 4.5.',
        where: '--cc-ink',
      });
    }
  }

  if (paper && muted) {
    mutedRatio = contrastRatio(paper, muted);
    if (mutedRatio < 4.5) {
      issues.push({
        code: 'WCAG_AA_MUTED_CONTRAST_FAIL',
        message: `muted text on paper contrast is ${mutedRatio.toFixed(2)}:1 (< 4.5:1).`,
        suggestion: 'Axis labels and footnotes use --cc-muted and must stay legible at 4.5:1.',
        where: '--cc-muted',
      });
    }
  }

  if (paper && accent) {
    accentRatio = contrastRatio(paper, accent);
    if (accentRatio < MIN_GRAPHIC_CONTRAST) {
      issues.push({
        code: 'WCAG_GRAPHIC_CONTRAST_FAIL',
        message: `accent on paper contrast is ${accentRatio.toFixed(2)}:1 (< 3:1 for graphical objects).`,
        suggestion: 'Increase accent darkness/saturation or lighten the paper.',
        where: '--cc-accent',
      });
    }
  }

  // ---------- categorical series separation ----------
  const seriesEntries = tokenList(tokens, '--cc-series-');
  if (seriesEntries.length === 0) {
    issues.push({
      code: 'MISSING_SERIES_TOKENS',
      message: 'No --cc-series-N token declared; multi-series marks cannot be audited.',
      suggestion: 'Declare at least --cc-series-1 and --cc-series-2 from the selected theme.',
      where: '--cc-series-1',
    });
  }

  issues.push(...findNearDuplicates(seriesEntries));

  let worstCvd: { delta: number; a: string; b: string; type: CvdType; ratio: number } = {
    delta: Number.POSITIVE_INFINITY,
    a: '',
    b: '',
    type: 'deuteranopia',
    ratio: 1,
  };

  for (let i = 0; i < seriesEntries.length; i += 1) {
    for (let j = i + 1; j < seriesEntries.length; j += 1) {
      for (const cvd of CVD_TYPES) {
        const da = simulateCvd(seriesEntries[i].color, cvd);
        const db = simulateCvd(seriesEntries[j].color, cvd);
        const delta = deltaE2000(da, db);
        const floor = CVD_MIN_DELTA_E[cvd];
        // Rank by how badly the pair misses *its own* floor, not raw distance.
        const ratio = delta / floor;
        if (ratio < worstCvd.ratio) {
          worstCvd = { delta, a: seriesEntries[i].name, b: seriesEntries[j].name, type: cvd, ratio };
        }
      }
    }
  }

  if (seriesEntries.length >= 2 && worstCvd.ratio < 1) {
    issues.push({
      code: 'CVD_SERIES_COLLISION',
      message: `${worstCvd.a} and ${worstCvd.b} collapse to ΔE ${worstCvd.delta.toFixed(1)} under ${worstCvd.type} (minimum ${CVD_MIN_DELTA_E[worstCvd.type]}).`,
      suggestion:
        'Swap to the theme palette order, or add direct labels / different dash patterns instead of relying on colour.',
      where: worstCvd.a,
    });
  }

  // ---------- literal colours outside the token system ----------
  const tokenColors = new Set([...tokens.values()].map((v) => v.toLowerCase()));
  const literals = new Map<string, number>();
  let m: RegExpExecArray | null;

  TEXT_HEX_RE.lastIndex = 0;
  while ((m = TEXT_HEX_RE.exec(html)) !== null) {
    const raw = m[1].toLowerCase();
    if (tokenColors.has(raw)) continue;
    literals.set(raw, (literals.get(raw) ?? 0) + 1);
  }

  // Allow the pure neutrals that themes legitimately use in shadows/overlays.
  const allowed = new Set(['#fff', '#ffffff', '#000', '#000000', 'transparent', 'none', 'currentcolor']);
  const suspicious = [...literals.entries()].filter(([hex]) => !allowed.has(hex));

  let rainbow = false;
  if (suspicious.length >= 4 && paper) {
    const hues = suspicious
      .map(([hex]) => parseColor(hex))
      .filter((c): c is Rgb => c !== null && saturationOf(c) > 0.25)
      .map(hueOf);
    if (hues.length >= 4) {
      const distinct = new Set(hues.map((h) => Math.round(h / 30)));
      rainbow = distinct.size >= 4 && distinct.size >= hues.length - 1;
      if (rainbow) {
        issues.push({
          code: 'RAINBOW_LITERAL_PALETTE',
          message: `${suspicious.length} hardcoded hex colours spanning ${distinct.size} hue buckets look like a default rainbow palette.`,
          suggestion: 'Delete literal hex colours; use var(--cc-series-N) from the chosen theme.',
          where: 'inline styles',
        });
      }
    }
  }

  if (suspicious.length > 0 && suspicious.length <= 8) {
    // Hardcoded literals that also fail contrast against paper are a real defect.
    if (paper) {
      for (const [hex, count] of suspicious) {
        const color = parseColor(hex);
        if (!color) continue;
        const ratio = contrastRatio(paper, color);
        if (ratio < 1.6 && count >= 2) {
          issues.push({
            code: 'LOW_CONTRAST_LITERAL',
            message: `${count} element(s) use ${hex} on paper at ${ratio.toFixed(2)}:1 — effectively invisible.`,
            suggestion: 'Replace with var(--cc-muted) or var(--cc-ink).',
            where: hex,
          });
        }
      }
    }
  }

  const summary =
    issues.length === 0
      ? `WCAG AA contrast passed (ink ${paperInkRatio?.toFixed(2) ?? 'n/a'}:1) and ${seriesEntries.length} series stay ≥ ΔE ${MIN_SERIES_DELTA_E} under CVD.`
      : `Color contrast check failed with ${issues.length} issue(s).`;

  return {
    gate: 'color-contrast',
    status: issues.length === 0 ? 'pass' : 'fail',
    summary,
    issues,
    metrics: {
      inkContrast: paperInkRatio === null ? 0 : Number(paperInkRatio.toFixed(2)),
      mutedContrast: mutedRatio === null ? 0 : Number(mutedRatio.toFixed(2)),
      accentContrast: accentRatio === null ? 0 : Number(accentRatio.toFixed(2)),
      seriesCount: seriesEntries.length,
      worstCvdDeltaE: Number.isFinite(worstCvd.delta) ? Number(worstCvd.delta.toFixed(1)) : 0,
      literalColors: suspicious.length,
    },
    durationMs: performance.now() - started,
  };
}

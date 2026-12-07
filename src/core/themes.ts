/**
 * Publication-grade semantic themes.
 *
 * Every theme exposes the same token contract so gates can audit them
 * uniformly and templates never hardcode a brand colour:
 *   --cc-paper / --cc-ink / --cc-muted / --cc-accent / --cc-grid / --cc-surface
 *   --cc-series-1..6 (categorical, CVD-separated)
 */

import { contrastRatio, deltaE2000, parseColor, simulateCvd, toHex, type Rgb } from './color.ts';

export interface Theme {
  id: string;
  name: string;
  /** One-line editorial provenance, shown in `chartcraft themes`. */
  blurb: string;
  mode: 'light' | 'dark';
  colors: {
    paper: string;
    ink: string;
    muted: string;
    accent: string;
    grid: string;
    surface: string;
    series: string[];
    /** Semantic up/down pair for deviation charts. */
    positive: string;
    negative: string;
  };
  typography: {
    /** Full CSS font stack, ready to drop into a rule. */
    display: string;
    body: string;
    mono: string;
    titleSize: number;
    subtitleSize: number;
    axisSize: number;
    labelSize: number;
    sourceSize: number;
  };
}

const SERIF_STACK = '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, "Songti SC", "Noto Serif CJK SC", serif';
const SANS_STACK = '"Helvetica Neue", Helvetica, Inter, Arial, "PingFang SC", "Noto Sans CJK SC", sans-serif';
const MONO_STACK = '"SF Mono", "JetBrains Mono", Menlo, Consolas, monospace';

export const THEMES: Theme[] = [
  {
    id: 'economist',
    name: 'The Economist',
    blurb: 'Warm newsprint paper, crimson accent, serif display type.',
    mode: 'light',
    colors: {
      paper: '#F6F3EC',
      ink: '#1A1917',
      muted: '#5F5B53',
      accent: '#C41E22',
      grid: '#DDD7CC',
      surface: '#FFFFFF',
      series: ['#C41E22', '#1C4E80', '#2E7D6B', '#0D1930', '#4A4038', '#7F6CB4'],
      positive: '#1F5C99',
      negative: '#C41E22',
    },
    typography: {
      display: SERIF_STACK,
      body: SERIF_STACK,
      mono: MONO_STACK,
      titleSize: 26,
      subtitleSize: 14,
      axisSize: 11,
      labelSize: 12,
      sourceSize: 10.5,
    },
  },
  {
    id: 'financial-times',
    name: 'Financial Times',
    blurb: 'Pale claret paper, teal key line, sans-serif data voice.',
    mode: 'light',
    colors: {
      paper: '#FFF1E5',
      ink: '#0F2A38',
      muted: '#5C6B70',
      accent: '#0D7680',
      grid: '#E2D3C4',
      surface: '#FFFDFA',
      series: ['#0D7680', '#990F3D', '#B06A10', '#3F4396', '#171727', '#629682'],
      positive: '#0D7680',
      negative: '#990F3D',
    },
    typography: {
      display: SANS_STACK,
      body: SANS_STACK,
      mono: MONO_STACK,
      titleSize: 25,
      subtitleSize: 13.5,
      axisSize: 11,
      labelSize: 12,
      sourceSize: 10.5,
    },
  },
  {
    id: 'nyt',
    name: 'The New York Times',
    blurb: 'Pure white, graphite ink, one restrained cobalt accent.',
    mode: 'light',
    colors: {
      paper: '#FFFFFF',
      ink: '#121212',
      muted: '#666666',
      accent: '#326891',
      grid: '#DFDFDF',
      surface: '#F7F7F7',
      series: ['#326891', '#A8181F', '#6E8798', '#1E234E', '#D3821E', '#666666'],
      positive: '#326891',
      negative: '#A8181F',
    },
    typography: {
      display: SERIF_STACK,
      body: SANS_STACK,
      mono: MONO_STACK,
      titleSize: 26,
      subtitleSize: 13.5,
      axisSize: 11,
      labelSize: 12,
      sourceSize: 10.5,
    },
  },
  {
    id: 'noir',
    name: 'Minimal Noir',
    blurb: 'Near-black canvas, amber key light, terminal-grade restraint.',
    mode: 'dark',
    colors: {
      paper: '#111315',
      ink: '#F2EFE9',
      muted: '#9AA0A6',
      accent: '#F0A72B',
      grid: '#2A2E33',
      surface: '#191C1F',
      series: ['#F0A72B', '#58A6D6', '#E9DCC4', '#E06C4F', '#3868A3', '#98A0A6'],
      positive: '#6FCF97',
      negative: '#E06C4F',
    },
    typography: {
      display: SANS_STACK,
      body: SANS_STACK,
      mono: MONO_STACK,
      titleSize: 24,
      subtitleSize: 13,
      axisSize: 11,
      labelSize: 12,
      sourceSize: 10,
    },
  },
];

export const DEFAULT_THEME_ID = 'economist';

/** Short aliases so the CLI accepts `--theme ft` and friends. */
const THEME_ALIASES: Record<string, string> = {
  eco: 'economist',
  economist_light: 'economist',
  ft: 'financial-times',
  'financialtimes': 'financial-times',
  'new-york-times': 'nyt',
  nytimes: 'nyt',
  dark: 'noir',
  midnight: 'noir',
};

export function getTheme(id?: string): Theme {
  if (!id) return THEMES[0];
  const key = id.toLowerCase().trim();
  const resolved = THEME_ALIASES[key] ?? key;
  const found = THEMES.find((theme) => theme.id === resolved);
  if (!found) {
    const available = THEMES.map((theme) => theme.id).join(', ');
    throw new Error(`Unknown theme "${id}". Available themes: ${available} (aliases: ${Object.keys(THEME_ALIASES).join(', ')})`);
  }
  return found;
}

/** Flatten a theme into the `--cc-*` custom properties the gates look for. */
export function themeTokenMap(theme: Theme): Record<string, string> {
  const tokens: Record<string, string> = {
    '--cc-paper': theme.colors.paper,
    '--cc-ink': theme.colors.ink,
    '--cc-muted': theme.colors.muted,
    '--cc-accent': theme.colors.accent,
    '--cc-grid': theme.colors.grid,
    '--cc-surface': theme.colors.surface,
    '--cc-positive': theme.colors.positive,
    '--cc-negative': theme.colors.negative,
  };
  theme.colors.series.forEach((color, idx) => {
    tokens[`--cc-series-${idx + 1}`] = color;
  });
  return tokens;
}

export function renderTokenCss(theme: Theme): string {
  const tokens = themeTokenMap(theme);
  const lines = Object.entries(tokens).map(([name, value]) => `    ${name}: ${value};`);
  return `  :root {\n${lines.join('\n')}\n  }`;
}

export interface ThemeAuditIssue {
  code: string;
  message: string;
}

export interface ThemeAudit {
  themeId: string;
  passed: boolean;
  issues: ThemeAuditIssue[];
  seriesMinDeltaE: number;
}

/**
 * Self-audit a theme: WCAG AA for text roles, and every categorical series pair
 * must stay perceptually distinct under deuteranopia/protanopia.
 */
export function auditTheme(theme: Theme, minSeriesDeltaE = 12): ThemeAudit {
  const issues: ThemeAuditIssue[] = [];
  const { paper, ink, muted, accent, series } = theme.colors;

  const checkContrast = (label: string, fg: string, bg: string, min: number): void => {
    const a = parseColor(fg);
    const b = parseColor(bg);
    if (!a || !b) {
      issues.push({ code: 'INVALID_TOKEN_COLOR', message: `${label} is not a parseable hex colour.` });
      return;
    }
    const ratio = contrastRatio(a, b);
    if (ratio < min) {
      issues.push({
        code: 'THEME_CONTRAST_FAIL',
        message: `${label} contrast ${ratio.toFixed(2)}:1 is under ${min}:1 on paper.`,
      });
    }
  };

  checkContrast('ink on paper', ink, paper, 4.5);
  checkContrast('muted on paper', muted, paper, 4.5);
  checkContrast('accent on paper', accent, paper, 3);

  let minObserved = Number.POSITIVE_INFINITY;
  const parsedSeries = series.map((hex) => parseColor(hex));

  for (let i = 0; i < parsedSeries.length; i += 1) {
    for (let j = i + 1; j < parsedSeries.length; j += 1) {
      const a = parsedSeries[i];
      const b = parsedSeries[j];
      if (!a || !b) continue;
      for (const cvd of ['deuteranopia', 'protanopia'] as const) {
        const da = deltaE2000(simulateCvd(a, cvd), simulateCvd(b, cvd));
        minObserved = Math.min(minObserved, da);
        if (da < minSeriesDeltaE) {
          issues.push({
            code: 'THEME_CVD_COLLISION',
            message: `Series ${i + 1} (${toHex(a)}) and series ${j + 1} (${toHex(b)}) differ by only ΔE ${da.toFixed(1)} under ${cvd} (min ${minSeriesDeltaE}).`,
          });
        }
      }
    }
  }

  const seen = new Map<string, Rgb>();
  for (const color of parsedSeries) {
    if (!color) continue;
    const key = toHex(color);
    if (seen.has(key)) {
      issues.push({ code: 'THEME_DUPLICATE_SERIES', message: `Duplicate series colour ${key}.` });
    }
    seen.set(key, color);
  }

  return {
    themeId: theme.id,
    passed: issues.length === 0,
    issues,
    seriesMinDeltaE: Number.isFinite(minObserved) ? minObserved : 0,
  };
}

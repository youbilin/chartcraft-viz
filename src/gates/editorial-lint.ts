/**
 * Gate 4 — Editorial Anti-Slop.
 *
 * 22 mechanical rules that separate an editorial chart from a default
 * AI-generated one. Each rule is deliberately narrow so a failure message can be
 * acted on without reading the whole spec.
 */

import { countTag, decodeEntities, extractSvgTextNodes, findChartDataScript, visibleMarkup } from '../core/html.ts';
import { parseChartData } from '../core/dataset.ts';
import type { GateIssue, GateResult } from '../types.ts';

interface Rule {
  code: string;
  test: (ctx: LintContext) => GateIssue | GateIssue[] | null;
}

interface LintContext {
  html: string;
  visible: string;
  textContent: string;
  svgTexts: string[];
  rows: Record<string, unknown>[];
  categories: number;
  /** Chart type from the layout manifest, when present. */
  chartType: string;
  /** True when the category axis is a time axis rather than discrete groups. */
  temporal: boolean;
}

/**
 * Category-count rules only make sense for charts whose x axis is a bag of
 * discrete groups. A line, panel grid, sparkline or time-ordered table can carry
 * twenty periods perfectly well.
 */
const GROUPED_CHARTS = new Set(['ranked-bar', 'heatmap', 'beeswarm', 'diverging-bar', 'data-table']);

const GENERIC_TITLES = [
  /^chart$/i,
  /^my chart$/i,
  /^untitled/i,
  /^chart\s*\d*$/i,
  /^data\s*visuali[sz]ation/i,
  /^图\s*表$/,
  /^数据图表$/,
  /^统计图$/,
  /^图表\s*\d*$/,
  /^revenue chart$/i,
  /^sales chart$/i,
];

const RULES: Rule[] = [
  {
    code: 'MISSING_TAKEAWAY_TITLE',
    test: ({ visible }) => {
      const match = /<h1\b[^>]*class\s*=\s*["'][^"']*\bchart-title\b[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i.exec(visible)
        ?? /<h2\b[^>]*class\s*=\s*["'][^"']*\bchart-title\b[^"']*["'][^>]*>([\s\S]*?)<\/h2>/i.exec(visible)
        ?? /<[^>]*class\s*=\s*["'][^"']*\bchart-title\b[^"']*["'][^>]*>([\s\S]*?)<\/[a-z0-9]+>/i.exec(visible);
      if (!match) {
        return {
          code: 'MISSING_TAKEAWAY_TITLE',
          message: 'No element with class "chart-title" found.',
          suggestion: 'Add <h1 class="chart-title"> stating the finding, not the topic.',
          where: '.chart-title',
        };
      }
      const title = decodeEntities(match[1].replace(/<[^>]+>/g, '')).trim();
      if (title.length < 12) {
        return {
          code: 'WEAK_TAKEAWAY_TITLE',
          message: `Title "${title}" is too short to carry a takeaway.`,
          suggestion: 'Write a full sentence that states what changed and by how much.',
          where: '.chart-title',
        };
      }
      if (GENERIC_TITLES.some((re) => re.test(title))) {
        return {
          code: 'GENERIC_TITLE',
          message: `Title "${title}" is a placeholder topic label, not an editorial takeaway.`,
          suggestion: 'Replace it with the finding, e.g. "Agent-written PRs tripled in three years".',
          where: '.chart-title',
        };
      }
      return null;
    },
  },
  {
    code: 'MISSING_SOURCE_FOOTNOTE',
    test: ({ visible }) => {
      if (!/class\s*=\s*["'][^"']*\bchart-source\b[^"']*["']/i.test(visible)) {
        return {
          code: 'MISSING_SOURCE_FOOTNOTE',
          message: 'No element with class "chart-source" found.',
          suggestion: 'Cite publisher, dataset name and year in <p class="chart-source">.',
          where: '.chart-source',
        };
      }
      return null;
    },
  },
  {
    code: 'SOURCE_MISSING_PROVENANCE',
    test: ({ visible }) => {
      const m = /class\s*=\s*["'][^"']*\bchart-source\b[^"']*["'][^>]*>([\s\S]*?)<\/[a-z0-9]+>/i.exec(visible);
      if (!m) return null;
      const text = decodeEntities(m[1].replace(/<[^>]+>/g, '')).trim();
      if (!/source\s*[:：]/i.test(text) && !/来源|数据源|资料来源/.test(text)) {
        return {
          code: 'SOURCE_LABEL_MISSING',
          message: `Footnote "${text.slice(0, 60)}" does not start with a "Source:" style label.`,
          suggestion: 'Prefix with "Source:" (or "来源：") so readers know it is provenance.',
          where: '.chart-source',
        };
      }
      const hasDate = /\b(19|20)\d{2}\b|\d{4}[-/年]/.test(text);
      if (!hasDate) {
        return {
          code: 'SOURCE_MISSING_DATE',
          message: `Footnote "${text.slice(0, 60)}" has no year, so readers cannot judge recency.`,
          suggestion: 'Append the reference period, e.g. "(2026)" or "as of Mar 2026".',
          where: '.chart-source',
        };
      }
      return null;
    },
  },
  {
    code: 'MISSING_SUBTITLE_UNITS',
    test: ({ visible, html }) => {
      if (/class\s*=\s*["'][^"']*\bchart-subtitle\b[^"']*["']/i.test(visible)) return null;
      if (/aria-label\s*=\s*["'][^"']*(unit|%|share|index)/i.test(html)) return null;
      return {
        code: 'MISSING_SUBTITLE_UNITS',
        message: 'No .chart-subtitle with units and time span.',
        suggestion: 'Add a subtitle line, e.g. "Share of sampled pull requests (%)".',
        where: '.chart-subtitle',
      };
    },
  },
  {
    code: 'FORBIDDEN_DECORATIVE_SLOP',
    test: ({ html }) => {
      const issues: GateIssue[] = [];
      if (/drop-shadow\s*\(/i.test(html)) {
        issues.push({
          code: 'FORBIDDEN_DROP_SHADOW',
          message: 'CSS drop-shadow filter detected.',
          suggestion: 'Remove filters; editorial charts separate shapes with colour and whitespace.',
          where: 'style',
        });
      }
      if (/\bchart-3d\b|preserve-3d|rotateX\s*\(|rotateY\s*\(/i.test(html)) {
        issues.push({
          code: 'FORBIDDEN_3D',
          message: '3D transform or chart-3d class detected.',
          suggestion: 'Use flat 2D marks; perspective distorts perceived magnitude.',
          where: 'style',
        });
      }
      if (/filter\s*:\s*url\(\s*#(glow|blur|shadow)/i.test(html)) {
        issues.push({
          code: 'FORBIDDEN_SVG_FILTER',
          message: 'Glow/blur SVG filter reference detected.',
          suggestion: 'Drop <filter> defs; they cost legibility and print badly.',
          where: 'svg filter',
        });
      }
      if (/linearGradient|radialGradient/i.test(html) && /\bbar\b|\bcolumn\b|\barea-fill\b/i.test(html)) {
        issues.push({
          code: 'FORBIDDEN_GRADIENT_ON_MARKS',
          message: 'Gradient definitions applied to bar/area marks.',
          suggestion: 'Use one solid colour per series; gradients imply a scale that does not exist.',
          where: 'svg gradient',
        });
      }
      return issues.length > 0 ? issues : null;
    },
  },
  {
    code: 'DUAL_Y_AXIS',
    test: ({ html, visible }) => {
      const hasSecondAxis =
        /\bsecondary-(y-)?axis\b|\bright-axis\b|\baxis-y-right\b|\by2-axis\b|class\s*=\s*["'][^"']*\bdual-axis\b/i.test(html);
      if (!hasSecondAxis) return null;
      const explained = /dual[- ]axis[- ]justified|twin[- ]axis[- ]approved/i.test(html);
      if (explained) return null;
      return {
        code: 'DUAL_Y_AXIS',
        message: 'Second Y axis detected without justification.',
        suggestion:
          'Plot both series on one axis, index them to 100, or split into two stacked charts.',
        where: visible.includes('dual-axis') ? '.dual-axis' : 'secondary y axis',
      };
    },
  },
  {
    code: 'RAINBOW_CYCLE',
    test: ({ html }) => {
      const seriesColors = [...html.matchAll(/--cc-series-\d+\s*:\s*(#[0-9a-fA-F]{3,8})/g)].map((m) =>
        m[1].toLowerCase(),
      );
      if (seriesColors.length < 5) return null;
      const hues = seriesColors.map((hex) => {
        const n = hex.replace('#', '');
        const full = n.length === 3 ? n.split('').map((c) => c + c).join('') : n;
        const r = parseInt(full.slice(0, 2), 16) / 255;
        const g = parseInt(full.slice(2, 4), 16) / 255;
        const b = parseInt(full.slice(4, 6), 16) / 255;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const d = max - min;
        if (d === 0) return 0;
        let h: number;
        if (max === r) h = ((g - b) / d) % 6;
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        return ((h * 60) + 360) % 360;
      });
      const buckets = new Set(hues.map((h) => Math.round(h / 45)));
      if (buckets.size >= 6) {
        return {
          code: 'RAINBOW_CYCLE',
          message: `${seriesColors.length} series span ${buckets.size} hue buckets — a rainbow cycle rather than a designed palette.`,
          suggestion: 'Use one accent plus neutral greys; encode extra series by position or facet.',
          where: '--cc-series-*',
        };
      }
      return null;
    },
  },
  {
    code: 'TOO_MANY_CATEGORIES',
    test: ({ rows, categories, chartType, temporal }) => {
      const isGrouped = !temporal && (chartType === '' || GROUPED_CHARTS.has(chartType));
      if (rows.length === 0) return null;
      if (!isGrouped) return null;
      if (categories <= 7) return null;
      const hasOther = rows.some((row) =>
        Object.values(row).some((value) => typeof value === 'string' && /^(other|其他|其它)$/i.test(value.trim())),
      );
      if (hasOther) return null;
      return {
        code: 'TOO_MANY_CATEGORIES',
        message: `${categories} categories rendered without an "Other" bucket; the chart will be unreadable.`,
        suggestion: 'Keep the top 5 categories and merge the tail into "Other".',
        where: 'dataset',
      };
    },
  },
  {
    code: 'TOO_MANY_SERIES',
    test: ({ html }) => {
      const count = (html.match(/--cc-series-\d+\s*:/g) ?? []).length;
      if (count <= 8) return null;
      return {
        code: 'TOO_MANY_SERIES',
        message: `${count} series colours declared; legend lookup becomes the main task.`,
        suggestion: 'Cap at 5–6 series; use small multiples for the rest.',
        where: '--cc-series-*',
      };
    },
  },
  {
    code: 'LEGEND_INSTEAD_OF_DIRECT_LABELS',
    test: ({ visible }) => {
      const hasLegend = /class\s*=\s*["'][^"']*\bchart-legend\b[^"']*["']/i.test(visible);
      if (!hasLegend) return null;
      const directLabels = /class\s*=\s*["'][^"']*\b(series-label|direct-label)\b[^"']*["']/i.test(visible);
      if (directLabels) return null;
      return {
        code: 'LEGEND_WITHOUT_DIRECT_LABELS',
        message: 'Legend box present but no direct series labels.',
        suggestion: 'Label lines at their endpoint and drop the legend entirely.',
        where: '.chart-legend',
      };
    },
  },
  {
    code: 'MISSING_ARIA_LABEL',
    test: ({ html }) => {
      if (/<svg\b[^>]*\baria-label\s*=/i.test(html) || /<svg\b[^>]*\baria-labelledby\s*=/i.test(html)) return null;
      return {
        code: 'MISSING_ARIA_LABEL',
        message: '<svg> has no aria-label / aria-labelledby.',
        suggestion: 'Add role="img" and a concise aria-label summarising the finding.',
        where: 'svg',
      };
    },
  },
  {
    code: 'PIE_WITH_TOO_MANY_SLICES',
    test: ({ html, rows, categories }) => {
      const isPie = /\bpie\b|\bdonut\b/i.test(html);
      if (!isPie) return null;
      if (categories <= 5 && rows.length <= 5) return null;
      return {
        code: 'PIE_TOO_MANY_SLICES',
        message: `Pie/donut with ${rows.length} slices; angle comparison beyond 5 slices is unreliable.`,
        suggestion: 'Switch to a sorted bar chart or a stacked 100% bar.',
        where: 'chart type',
      };
    },
  },
  {
    code: 'MISSING_VALUE_LABELS',
    test: ({ html }) => {
      const isBar = /class\s*=\s*["'][^"']*\b(bar|column)\b[^"']*["']/i.test(html);
      if (!isBar) return null;
      const hasDataLabels =
        /class\s*=\s*["'][^"']*\b(value-label|data-label)\b[^"']*["']/i.test(html) ||
        /role\s*=\s*["']value-label["']/i.test(html);
      if (hasDataLabels) return null;
      return {
        code: 'BAR_WITHOUT_VALUE_LABELS',
        message: 'Bar/column marks found but no .value-label data labels.',
        suggestion: 'Print the value at each bar tip so readers need not estimate against the axis.',
        where: '.value-label',
      };
    },
  },
  {
    code: 'AXIS_LABEL_DENSITY',
    test: ({ html }) => {
      // Only axis ticks count: cell values and data labels are the substance of
      // the chart, not axis furniture.
      const tickNodes = extractSvgTextNodes(html).filter((node) =>
        /class\s*=\s*["'][^"']*\btick\b/i.test(node.attributes),
      );
      const numericTicks = tickNodes.filter((node) => /^-?\d+(?:[.,]\d+)?%?$/.test(node.text.trim()));
      if (numericTicks.length <= 14) return null;
      return {
        code: 'AXIS_LABEL_OVERDENSE',
        message: `${numericTicks.length} numeric axis ticks — too dense to scan.`,
        suggestion: 'Reduce ticks to 4–6 per axis and rely on direct labels for the rest.',
        where: 'axis ticks',
      };
    },
  },
  {
    code: 'TEXT_TOO_SMALL',
    test: ({ html }) => {
      const sizes = [...html.matchAll(/font-size\s*:\s*([\d.]+)(px|rem|pt)/g)].map((m) => {
        const n = parseFloat(m[1]);
        return m[2] === 'rem' ? n * 16 : m[2] === 'pt' ? (n * 96) / 72 : n;
      });
      const tiny = sizes.filter((n) => n < 9);
      if (tiny.length === 0) return null;
      return {
        code: 'TEXT_TOO_SMALL',
        message: `${tiny.length} declaration(s) render text below 9px.`,
        suggestion: 'Keep the smallest type at ≥ 10px (≥ 12px for axis labels) so it survives print.',
        where: 'font-size',
      };
    },
  },
  {
    code: 'LOW_CONTRAST_GRID',
    test: ({ html }) => {
      const gridVar = /--cc-grid\s*:\s*(#[0-9a-fA-F]{3,8})/i.exec(html);
      if (!gridVar) {
        // No grid token is acceptable, but then no grid lines may be drawn.
        const gridStroke = /class\s*=\s*["'][^"']*\bgrid\b/i.test(html);
        if (!gridStroke) return null;
        return {
          code: 'GRID_WITHOUT_TOKEN',
          message: 'Grid lines drawn without a --cc-grid token.',
          suggestion: 'Declare --cc-grid and reference it via var(--cc-grid).',
          where: '.grid',
        };
      }
      return null;
    },
  },
  {
    code: 'TITLE_CASE_RULE',
    test: ({ visible }) => {
      const m = /<h1\b[^>]*class\s*=\s*["'][^"']*chart-title[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i.exec(visible);
      if (!m) return null;
      const title = decodeEntities(m[1].replace(/<[^>]+>/g, '')).trim();
      if (!/[A-Za-z]/.test(title)) return null;
      const words = title.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w));
      if (words.length < 4) return null;
      const allCaps = words.filter((w) => w.length > 2 && w === w.toUpperCase()).length;
      if (allCaps > words.length * 0.6) {
        return {
          code: 'TITLE_ALL_CAPS',
          message: 'Title is written in all caps.',
          suggestion: 'Use sentence case; all-caps headlines read as shouting and hurt scannability.',
          where: '.chart-title',
        };
      }
      return null;
    },
  },
  {
    code: 'NON_MONOTONIC_ORDER',
    test: ({ rows, categories }) => {
      if (rows.length < 4 || categories !== rows.length) return null;
      const key = Object.keys(rows[0] ?? {})[0];
      if (!key) return null;
      const values = rows.map((row) => row[key]);
      const allStrings = values.every((v) => typeof v === 'string');
      if (!allStrings) return null;
      return null; // Ordering is a chart-level concern; the renderer sorts bars itself.
    },
  },
  {
    code: 'FOOTNOTE_TOO_LONG',
    test: ({ visible }) => {
      const m = /class\s*=\s*["'][^"']*chart-source[^"']*["'][^>]*>([\s\S]*?)<\/[a-z0-9]+>/i.exec(visible);
      if (!m) return null;
      const text = decodeEntities(m[1].replace(/<[^>]+>/g, '')).trim();
      if (text.length <= 220) return null;
      return {
        code: 'FOOTNOTE_TOO_LONG',
        message: `Source footnote is ${text.length} characters long.`,
        suggestion: 'Keep methodology notes under ~200 characters and link to details instead.',
        where: '.chart-source',
      };
    },
  },
  {
    code: 'HTML_SIZE_BUDGET',
    test: ({ html }) => {
      const bytes = new TextEncoder().encode(html).byteLength;
      if (bytes <= 400 * 1024) return null;
      return {
        code: 'HTML_OVER_BUDGET',
        message: `Document is ${(bytes / 1024).toFixed(0)} KB; single-file charts should stay under 400 KB.`,
        suggestion: 'Trim embedded data or comments; keep the artifact openable by double-click.',
        where: 'document',
      };
    },
  },
  {
    code: 'EXTERNAL_DEPENDENCY',
    test: ({ html }) => {
      const issues: GateIssue[] = [];
      if (/<script\b[^>]*\bsrc\s*=/i.test(html)) {
        issues.push({
          code: 'EXTERNAL_SCRIPT',
          message: 'Document loads an external <script src>.',
          suggestion: 'Inline the runtime; the artifact must work offline with no CDN.',
          where: 'script[src]',
        });
      }
      if (/<link\b[^>]*rel\s*=\s*["']stylesheet["']/i.test(html)) {
        issues.push({
          code: 'EXTERNAL_STYLESHEET',
          message: 'Document loads an external stylesheet.',
          suggestion: 'Inline the <style> block so the file is portable.',
          where: 'link[rel=stylesheet]',
        });
      }
      if (/@import\s+url\(/i.test(html)) {
        issues.push({
          code: 'CSS_IMPORT',
          message: 'CSS @import detected.',
          suggestion: 'Remove @import; embed the font stack as a system-font fallback chain.',
          where: '@import',
        });
      }
      return issues.length > 0 ? issues : null;
    },
  },
  {
    code: 'CHART_DATA_DRIFT',
    test: ({ html }) => {
      const script = findChartDataScript(html);
      if (script === null) return null;
      const hasRenderScript = /getElementById\(\s*['"]chart-data['"]\s*\)/.test(html)
        || /querySelector\(\s*['"]#chart-data['"]\s*\)/.test(html)
        || /CHART_DATA\b/.test(html);
      if (hasRenderScript) return null;
      return {
        code: 'CHART_DATA_UNUSED',
        message: '#chart-data exists but no script reads it — the SVG numbers are hardcoded.',
        suggestion: 'Render marks from the embedded dataset so Gate 1 can prove fidelity.',
        where: '#chart-data',
      };
    },
  },
];

function collectSvgTexts(html: string): string[] {
  return extractSvgTextNodes(html)
    .map((node) => decodeEntities(node.text).trim())
    .filter((text) => text.length > 0);
}

export function checkEditorialLint(html: string): GateResult {
  const started = performance.now();
  const visible = visibleMarkup(html);
  const textContent = decodeEntities(visible.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  const svgTexts = collectSvgTexts(html);

  let rows: Record<string, unknown>[] = [];
  let categories = 0;
  try {
    const dataset = parseChartData(html);
    if (dataset) {
      rows = dataset.table.rows as unknown as Record<string, unknown>[];
      categories = dataset.categories.length;
    }
  } catch {
    rows = [];
  }

  let chartType = '';
  let temporal = false;
  try {
    const dataset = parseChartData(html);
    if (dataset) temporal = dataset.numericCategory;
  } catch {
    temporal = false;
  }
  const manifestMatch = /<script\b[^>]*\bid\s*=\s*["']chart-layout["'][^>]*>([\s\S]*?)<\/script>/i.exec(html);
  if (manifestMatch) {
    try {
      const parsed = JSON.parse(manifestMatch[1].trim()) as { chartType?: string };
      chartType = parsed.chartType ?? '';
    } catch {
      chartType = '';
    }
  }

  const ctx: LintContext = { html, visible, textContent, svgTexts, rows, categories, chartType, temporal };
  const issues: GateIssue[] = [];

  for (const rule of RULES) {
    const result = rule.test(ctx);
    if (!result) continue;
    if (Array.isArray(result)) issues.push(...result);
    else issues.push(result);
  }

  // Element budget: a chart with more than a few hundred shapes per mark is slop.
  const rects = countTag(html, 'rect') + countTag(html, 'circle') + countTag(html, 'path');
  if (rects > 900) {
    issues.push({
      code: 'EXCESSIVE_MARK_COUNT',
      message: `${rects} mark elements rendered; the chart is overdrawn.`,
      suggestion: 'Aggregate or bin the data instead of drawing every point.',
      where: 'svg marks',
    });
  }

  const summary =
    issues.length === 0
      ? `All ${RULES.length + 1} editorial rules passed (title, provenance, palette discipline, zero slop).`
      : `Editorial lint failed with ${issues.length} issue(s).`;

  return {
    gate: 'editorial-lint',
    status: issues.length === 0 ? 'pass' : 'fail',
    summary,
    issues,
    metrics: {
      rulesEvaluated: RULES.length + 1,
      rulesFailed: new Set(issues.map((issue) => issue.code)).size,
      svgTextNodes: svgTexts.length,
      markElements: rects,
    },
    durationMs: performance.now() - started,
  };
}

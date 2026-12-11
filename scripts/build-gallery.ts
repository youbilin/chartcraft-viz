#!/usr/bin/env node
/**
 * Gallery build: renders every chart type from a real public-shaped dataset,
 * verifies all four gates, and writes `gallery/manifest.json` for the static
 * gallery page. Any gate failure fails the build, which is what CI runs.
 */

import { mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { renderChart } from '../src/render/engine.ts';
import { stampVerification } from '../src/render/document.ts';
import { verifyChart } from '../src/verifier.ts';
import { listCharts } from '../src/render/registry.ts';
import { THEMES } from '../src/core/themes.ts';

interface Case {
  id: string;
  chart: string;
  data: string;
  theme: string;
  title: string;
  subtitle: string;
  source: string;
  note?: string;
  annotations?: { category: string; text: string }[];
  /** Alternate theme pass for the same chart type, e.g. "dark". */
  variant?: string;
}

const CASES: Case[] = [
  {
    id: 'annotated-line',
    chart: 'annotated-line',
    data: 'data/agent-adoption.csv',
    theme: 'economist',
    title: 'Agent-written pull requests more than tripled since 2023',
    subtitle: 'Share of sampled pull requests drafted with coding agents (%), 2021–2026',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
    annotations: [
      { category: '2023', text: 'First year above 10%' },
      { category: '2026', text: '39.5% and climbing' },
    ],
  },
  {
    id: 'ranked-bar',
    chart: 'ranked-bar',
    data: 'data/agent-adoption.csv',
    theme: 'financial-times',
    title: 'Adoption has climbed every single year since 2021',
    subtitle: 'Share of sampled pull requests drafted with coding agents (%)',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
  },
  {
    id: 'dumbbell',
    chart: 'dumbbell',
    data: 'data/regional-adoption.csv',
    theme: 'economist',
    title: 'Every region roughly doubled, so the ranking never changed',
    subtitle: 'Agent-drafted share of pull requests (%), 2021 vs 2026',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
    note: 'Dumbbells compare two states without a shared bar baseline, so a 4-point gap at 50% still reads as 4 points.',
  },
  {
    id: 'slope',
    chart: 'slope',
    data: 'data/regional-adoption.csv',
    theme: 'nyt',
    title: 'Asia-Pacific gained the most, Latin America still trails',
    subtitle: 'Agent-drafted share of pull requests (%), 2021 vs 2026',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
  },
  {
    id: 'waterfall',
    chart: 'waterfall',
    data: 'data/mrr-bridge.csv',
    theme: 'economist',
    title: 'Net new MRR landed at 7,740 after churn and refunds',
    subtitle: 'Monthly recurring revenue bridge, Q4 2026 (USD)',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
  },
  {
    id: 'diverging-bar',
    chart: 'diverging-bar',
    data: 'data/segment-net-change.csv',
    theme: 'financial-times',
    title: 'Small teams drove growth while enterprise accounts shrank',
    subtitle: 'Net change in active accounts by segment, FY2026',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
  },
  {
    id: 'beeswarm',
    chart: 'beeswarm',
    data: 'data/review-times.csv',
    theme: 'noir',
    title: 'Review time doubles from solo projects to enterprise repos',
    subtitle: 'Minutes from pull request open to first substantive review',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
    note: 'Every observation is drawn: no binning, no smoothing, and the median rule keeps the central tendency explicit.',
  },
  {
    id: 'small-multiples',
    chart: 'small-multiples',
    data: 'data/weekly-series.csv',
    theme: 'economist',
    title: 'All three regions followed the same S-curve, weeks apart',
    subtitle: 'Weekly agent-drafted pull request share (%)',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
  },
  {
    id: 'bullet',
    chart: 'bullet',
    data: 'data/quota.csv',
    theme: 'financial-times',
    title: 'Seats closed 82% of the gap to quota while capacity sat idle',
    subtitle: 'Licensed seats vs quota vs provisioned capacity, FY2026',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
  },
  {
    id: 'heatmap',
    chart: 'heatmap',
    data: 'data/cohort-retention.csv',
    theme: 'economist',
    title: 'Cohort D holds retention best all the way to renewal',
    subtitle: 'Retained share of each cohort at key milestones (%)',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
  },
  {
    id: 'kpi-card',
    chart: 'kpi-card',
    data: 'data/weekly-series.csv',
    theme: 'economist',
    title: 'North America and Asia-Pacific ended above 30%, Europe just short',
    subtitle: 'Share of agent-drafted pull requests, W1–W9 2026 (%)',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
  },
  {
    id: 'data-table',
    chart: 'data-table',
    data: 'data/workflow-mix.csv',
    theme: 'nyt',
    title: 'Agent-assisted work now dominates the sampled workflow mix',
    subtitle: 'Share of sampled pull requests by workflow (%)',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
  },
];

/**
 * Second pass: the same chart on a different theme, with copy re-written for
 * the alternate framing. This is what makes the gallery a 2×12 matrix instead
 * of twelve one-offs.
 */
const ALT_CASES: Case[] = [
  {
    id: 'annotated-line-noir',
    chart: 'annotated-line',
    data: 'data/agent-adoption.csv',
    theme: 'noir',
    variant: 'dark',
    title: 'Six years of adoption, one accelerating curve',
    subtitle: 'Agent-drafted share of sampled pull requests (%), 2021–2026',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
    annotations: [{ category: '2024', text: 'Crosses 1 in 5' }],
  },
  {
    id: 'ranked-bar-economist',
    chart: 'ranked-bar',
    data: 'data/segment-net-change.csv',
    theme: 'economist',
    variant: 'economist',
    title: 'Two segments produced more growth than the other four combined',
    subtitle: 'Net change in active accounts by segment, FY2026',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
  },
  {
    id: 'dumbbell-nyt',
    chart: 'dumbbell',
    data: 'data/regional-adoption.csv',
    theme: 'nyt',
    variant: 'nyt',
    title: 'The leader doubled, and so did everyone behind it',
    subtitle: 'Agent-drafted share of pull requests (%), 2021 vs 2026',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
  },
  {
    id: 'slope-economist',
    chart: 'slope',
    data: 'data/regional-adoption.csv',
    theme: 'economist',
    variant: 'economist',
    title: 'No region changed rank: everyone moved, the order held',
    subtitle: 'Agent-drafted share of pull requests (%), 2021 vs 2026',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
  },
  {
    id: 'waterfall-noir',
    chart: 'waterfall',
    data: 'data/mrr-bridge.csv',
    theme: 'noir',
    variant: 'dark',
    title: 'Churn and refunds removed 3,135 from gross additions',
    subtitle: 'Monthly recurring revenue bridge, Q4 2026 (USD)',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
  },
  {
    id: 'diverging-bar-nyt',
    chart: 'diverging-bar',
    data: 'data/segment-net-change.csv',
    theme: 'nyt',
    variant: 'nyt',
    title: 'Enterprise and non-profit were the only segments to shrink',
    subtitle: 'Net change in active accounts by segment, FY2026',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
  },
  {
    id: 'beeswarm-economist',
    chart: 'beeswarm',
    data: 'data/review-times.csv',
    theme: 'economist',
    variant: 'economist',
    title: 'Enterprise review times start where solo projects end',
    subtitle: 'Minutes from pull request open to first substantive review',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
  },
  {
    id: 'small-multiples-noir',
    chart: 'small-multiples',
    data: 'data/weekly-series.csv',
    theme: 'noir',
    variant: 'dark',
    title: 'Three regions, one shape, nine weeks',
    subtitle: 'Weekly agent-drafted pull request share (%)',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
  },
  {
    id: 'bullet-nyt',
    chart: 'bullet',
    data: 'data/quota.csv',
    theme: 'nyt',
    variant: 'nyt',
    title: 'Quota was met in Q3 and missed in every other quarter',
    subtitle: 'Licensed seats vs quota vs provisioned capacity, FY2026',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
  },
  {
    id: 'heatmap-noir',
    chart: 'heatmap',
    data: 'data/cohort-retention.csv',
    theme: 'noir',
    variant: 'dark',
    title: 'Retention decays in every cohort, but not at the same rate',
    subtitle: 'Retained share of each cohort at key milestones (%)',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
  },
  {
    id: 'kpi-card-nyt',
    chart: 'kpi-card',
    data: 'data/weekly-series.csv',
    theme: 'nyt',
    variant: 'nyt',
    title: 'All three regions at least doubled their agent share in nine weeks',
    subtitle: 'Share of agent-drafted pull requests, W1–W9 2026 (%)',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
  },
  {
    id: 'data-table-noir',
    chart: 'data-table',
    data: 'data/workflow-mix.csv',
    theme: 'noir',
    variant: 'dark',
    title: 'Agent-assisted work is 58.4% of the sampled workflow mix',
    subtitle: 'Share of sampled pull requests by workflow (%)',
    source: 'Source: ChartCraft Sample Benchmark (2026)',
  },
];

const ALL_CASES: Case[] = [...CASES, ...ALT_CASES];

interface ManifestEntry {
  id: string;
  variant: string;
  chart: string;
  chartName: string;
  family: string;
  intent: string;
  theme: string;
  themeName: string;
  mode: string;
  title: string;
  subtitle: string;
  file: string;
  dataFile: string;
  passed: boolean;
  passedCount: number;
  totalGates: number;
  durationMs: number;
  gates: { gate: string; status: string; summary: string }[];
}

const outDir = resolve('gallery/charts');
const galleryDir = resolve('gallery');

if (existsSync(outDir)) rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const manifest: ManifestEntry[] = [];
const failures: string[] = [];

for (const testCase of ALL_CASES) {
  const dataPath = resolve(testCase.data);
  const sourceText = readFileSync(dataPath, 'utf8');

  let result;
  try {
    result = renderChart(sourceText, testCase.data, {
      chart: testCase.chart,
      theme: testCase.theme,
      title: testCase.title,
      subtitle: testCase.subtitle,
      source: testCase.source,
      note: testCase.note,
      annotations: testCase.annotations,
    });
  } catch (err) {
    failures.push(`${testCase.id}: render failed — ${(err as Error).message}`);
    continue;
  }

  const report = verifyChart({
    file: `${testCase.id}.html`,
    html: result.html,
    source: testCase.data,
    sourceData: sourceText,
  });

  const file = join(outDir, `${testCase.id}.html`);
  writeFileSync(file, stampVerification(result.html, report), 'utf8');

  const definition = listCharts().find((item) => item.kind === testCase.chart)!;
  const theme = THEMES.find((item) => item.id === testCase.theme)!;

  manifest.push({
    id: testCase.id,
    variant: testCase.variant ?? '',
    chart: testCase.chart,
    chartName: definition.name,
    family: definition.family,
    intent: definition.intent,
    theme: testCase.theme,
    themeName: theme.name,
    mode: theme.mode,
    title: testCase.title,
    subtitle: testCase.subtitle,
    file: `charts/${testCase.id}.html`,
    dataFile: testCase.data,
    passed: report.passed,
    passedCount: report.passedCount,
    totalGates: report.totalGates,
    durationMs: report.durationMs,
    gates: report.gates.map((gate) => ({ gate: gate.gate, status: gate.status, summary: gate.summary })),
  });

  const badge = report.passed ? 'PASS' : 'FAIL';
  process.stdout.write(
    `${badge}  ${testCase.id.padEnd(16)} ${report.passedCount}/${report.totalGates}  ${report.durationMs.toFixed(1)}ms  (${testCase.theme})\n`,
  );

  if (!report.passed) {
    for (const gate of report.gates) {
      for (const issue of gate.issues) {
        failures.push(`${testCase.id} · ${gate.gate} · ${issue.code}: ${issue.message}`);
      }
    }
  }
}

const covered = new Set(manifest.map((entry) => entry.chart));
const missing = listCharts()
  .map((definition) => definition.kind)
  .filter((kind) => !covered.has(kind as never));

if (missing.length > 0) {
  failures.push(`Gallery is missing chart type(s): ${missing.join(', ')}`);
}

writeFileSync(
  join(galleryDir, 'manifest.json'),
  `${JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      total: manifest.length,
      passed: manifest.filter((entry) => entry.passed).length,
      themes: THEMES.map((theme) => ({ id: theme.id, name: theme.name, mode: theme.mode })),
      charts: manifest,
    },
    null,
    2,
  )}\n`,
  'utf8',
);

process.stdout.write(`\n${manifest.filter((entry) => entry.passed).length}/${manifest.length} gallery charts pass all four gates.\n`);

if (failures.length > 0) {
  process.stdout.write(`\n${failures.length} failure(s):\n`);
  for (const failure of failures.slice(0, 40)) process.stdout.write(`  - ${failure}\n`);
  process.exitCode = 1;
}

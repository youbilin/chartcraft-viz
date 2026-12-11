#!/usr/bin/env node
/**
 * chartcraft CLI
 *
 *   chartcraft render <data.csv> --chart <kind> [--out chart.html] [--theme nyt]
 *   chartcraft verify <chart.html> [--source data.csv] [--json]
 *   chartcraft export <chart.html> --svg|--png [--out path] [--scale 2]
 *   chartcraft onboard <url> [--out theme.json] [--name "Brand"]
 *   chartcraft themes [--json]
 *   chartcraft types [--json]
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, resolve } from 'node:path';
import { verifyChartAsync, VERSION } from './verifier.ts';
import { renderChart } from './render/engine.ts';
import { stampVerification } from './render/document.ts';
import { parseRenderSpec, type InlineSpecData } from './render/spec.ts';
import { listCharts, chartFamilies } from './render/registry.ts';
import { THEMES, auditTheme, getTheme } from './core/themes.ts';
import { exportSvg, exportPng } from './export/exporter.ts';
import { onboardUrl } from './onboard/brand.ts';
import type { VerificationReport } from './types.ts';

const RESET = process.env.NO_COLOR ? '' : '\u001b[0m';
const DIM = process.env.NO_COLOR ? '' : '\u001b[2m';
const RED = process.env.NO_COLOR ? '' : '\u001b[31m';
const GREEN = process.env.NO_COLOR ? '' : '\u001b[32m';
const YELLOW = process.env.NO_COLOR ? '' : '\u001b[33m';
const BOLD = process.env.NO_COLOR ? '' : '\u001b[1m';

function printHelp(): void {
  process.stdout.write(`${BOLD}chartcraft${RESET} v${VERSION} — editorial data-viz with 4 deterministic gates

${BOLD}USAGE${RESET}
  chartcraft render <data.csv|data.json> --chart <kind> [options]
  chartcraft render-spec <chartcraft.spec.json> [--out file.html] [options]
  chartcraft verify <chart.html> [--source <data.csv>] [--browser-check] [--json]
  chartcraft export <chart.html> [--svg|--png] [--out <path>] [--scale <n>]
  chartcraft onboard <url> [--out <theme.json>] [--name <label>]
  chartcraft themes [--json]
  chartcraft types [--json]

${BOLD}RENDER OPTIONS${RESET}
  --chart <kind>       chart type (see \`chartcraft types\`)
  --out <file.html>    output path (default: <data>-<chart>.html)
  --theme <id>         theme id (default: economist)
  --title <text>       editorial takeaway headline
  --subtitle <text>    units + time span
  --source <text>      provenance footnote, must include a year
  --category <column>  category/time column (auto-detected)
  --series <a,b>       value column(s) to plot
  --annotate <cat=text>pin an editorial callout; repeatable
  --note <text>        methodology note under the chart
  --width / --height   canvas size in px
  --browser-check      also measure label geometry in Chromium (needs playwright)

${BOLD}SPEC FILE${RESET}
  schema 1 JSON with \`data\` as a relative CSV/JSON path or inline { values: [...] }
  transforms             filter, sort and aggregate rows before chart inference

${BOLD}VERIFY OPTIONS${RESET}
  --source <file>      reference dataset for the fidelity gate
  --browser-check      render in Chromium and verify the *measured* label boxes;
                       any real overlap fails Gate 3 even if the estimate passed
  --json               machine-readable report on stdout

${BOLD}EXAMPLES${RESET}
  chartcraft render data/agent-adoption.csv --chart annotated-line --theme economist \\
    --title "Agent-assisted PRs tripled in three years" \\
    --subtitle "Share of sampled pull requests (%)" \\
    --source "Source: Sample Benchmark (2026)" --out out/pr.html
  chartcraft verify out/pr.html --source data/agent-adoption.csv
`);
}

function parseFlags(argv: string[]): { positional: string[]; flags: Map<string, string[]> } {
  const positional: string[] = [];
  const flags = new Map<string, string[]>();

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      let key: string;
      let value: string | null;

      if (eq > 0) {
        key = arg.slice(2, eq);
        value = arg.slice(eq + 1);
      } else {
        key = arg.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('--')) {
          value = next;
          i += 1;
        } else {
          value = null;
        }
      }

      const list = flags.get(key) ?? [];
      list.push(value ?? 'true');
      flags.set(key, list);
    } else {
      positional.push(arg);
    }
  }

  return { positional, flags };
}

function flag(flags: Map<string, string[]>, name: string): string | undefined {
  const values = flags.get(name);
  return values && values.length > 0 ? values[values.length - 1] : undefined;
}

function allFlags(flags: Map<string, string[]>, name: string): string[] {
  return flags.get(name) ?? [];
}

function has(flags: Map<string, string[]>, name: string): boolean {
  return flags.has(name);
}

function parseNumber(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function printReport(report: VerificationReport): void {
  for (const gate of report.gates) {
    const badge = gate.status === 'pass' ? `${GREEN}[PASS]${RESET}` : `${RED}[FAIL]${RESET}`;
    const timing = gate.durationMs !== undefined ? `${DIM}${gate.durationMs.toFixed(1)}ms${RESET}` : '';
    process.stdout.write(`${badge} ${BOLD}${gate.gate}${RESET} ${timing}\n`);
    process.stdout.write(`       ${gate.summary}\n`);
    for (const issue of gate.issues) {
      process.stdout.write(`       ${RED}→${RESET} (${issue.code}) ${issue.message}\n`);
      if (issue.where) process.stdout.write(`         ${DIM}at ${issue.where}${RESET}\n`);
      if (issue.suggestion) process.stdout.write(`         ${YELLOW}fix:${RESET} ${issue.suggestion}\n`);
    }
  }

  const verdict = report.passed
    ? report.sourceComparison === 'not-provided'
      ? `${YELLOW}Structure checks passed · source not provided${RESET}`
      : `${GREEN}${BOLD}${report.passedCount}/${report.totalGates} editorial checks passed${RESET}`
    : `${RED}${BOLD}${report.passedCount}/${report.totalGates} editorial checks passed${RESET}`;
  process.stdout.write(`\n${verdict} ${DIM}(${report.durationMs}ms, chartcraft v${report.chartcraft.version})${RESET}\n`);
}

async function cmdVerify(argv: string[]): Promise<number> {
  const { positional, flags } = parseFlags(argv);
  const htmlPath = positional[0];

  if (!htmlPath) {
    process.stderr.write('Error: verify needs a <chart.html> argument.\n');
    return 2;
  }
  if (!existsSync(htmlPath)) {
    process.stderr.write(`Error: file not found: ${htmlPath}\n`);
    return 2;
  }

  const html = readFileSync(resolve(htmlPath), 'utf8');
  const sourcePath = flag(flags, 'source');
  let sourceData: string | undefined;
  if (sourcePath !== undefined) {
    try {
      sourceData = readFileSync(resolve(sourcePath), 'utf8');
    } catch {
      process.stderr.write(`Error: cannot read source file "${sourcePath}". Check the path passed to --source.\n`);
      return 2;
    }
  }

  const browserCheck = has(flags, 'browser-check');

  const report = await verifyChartAsync({
    file: htmlPath,
    html,
    source: sourcePath,
    sourceData,
    browserCheck,
  });

  if (browserCheck && !has(flags, 'json')) {
    if (report.pixel?.available) {
      process.stdout.write(
        `${DIM}pixel pass: ${report.pixel.boxes} measured box(es), ${report.pixel.collisions} collision(s), widest label ${(report.pixel.worstWidthRatio * 100).toFixed(1)}% of the estimate (±${report.pixel.worstWidthErrorPx.toFixed(1)}px)${RESET}\n`,
      );
    } else {
      process.stdout.write(`${YELLOW}pixel pass skipped:${RESET} ${report.pixel?.reason ?? 'unavailable'}\n`);
    }
  }

  if (has(flags, 'json')) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    printReport(report);
  }

  return report.passed ? 0 : 1;
}

async function cmdRender(argv: string[]): Promise<number> {
  const { positional, flags } = parseFlags(argv);
  const inputPath = positional[0];

  if (!inputPath) {
    process.stderr.write('Error: render needs an input CSV or JSON file.\n');
    return 2;
  }
  if (!existsSync(inputPath)) {
    process.stderr.write(`Error: file not found: ${inputPath}\n`);
    return 2;
  }

  const chart = flag(flags, 'chart') ?? 'annotated-line';
  const text = readFileSync(resolve(inputPath), 'utf8');

  const annotations = allFlags(flags, 'annotate').map((raw) => {
    const idx = raw.indexOf('=');
    if (idx < 0) return { category: raw.trim(), text: raw.trim() };
    return { category: raw.slice(0, idx).trim(), text: raw.slice(idx + 1).trim() };
  });

  const seriesRaw = flag(flags, 'series');

  let result;
  try {
    result = renderChart(text, inputPath, {
      chart,
      theme: flag(flags, 'theme'),
      title: flag(flags, 'title'),
      subtitle: flag(flags, 'subtitle'),
      source: flag(flags, 'source'),
      category: flag(flags, 'category'),
      series: seriesRaw ? seriesRaw.split(',').map((s) => s.trim()).filter(Boolean) : undefined,
      annotations,
      note: flag(flags, 'note'),
      width: flag(flags, 'width') ? parseNumber(flag(flags, 'width'), 860) : undefined,
      height: flag(flags, 'height') ? parseNumber(flag(flags, 'height'), 430) : undefined,
    });
  } catch (err) {
    process.stderr.write(`Error: ${(err as Error).message}\n`);
    return 1;
  }

  const stem = basename(inputPath, extname(inputPath));
  const outPath = resolve(flag(flags, 'out') ?? `${stem}-${result.chart}.html`);
  const report = await verifyChartAsync({
    file: outPath,
    html: result.html,
    source: inputPath,
    sourceData: text,
    browserCheck: has(flags, 'browser-check'),
  });
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, stampVerification(result.html, report), 'utf8');

  if (has(flags, 'json')) {
    process.stdout.write(`${JSON.stringify({ out: outPath, chart: result.chart, theme: result.theme.id, verification: report }, null, 2)}\n`);
  } else {
    process.stdout.write(`${GREEN}wrote${RESET} ${outPath}\n`);
    process.stdout.write(`${DIM}chart: ${result.chart} · theme: ${result.theme.id} · series: ${result.dataset.series.length}${RESET}\n\n`);
    printReport(report);
  }

  return report.passed ? 0 : 1;
}

async function cmdRenderSpec(argv: string[]): Promise<number> {
  const { positional, flags } = parseFlags(argv);
  const specPath = positional[0];

  if (!specPath) {
    process.stderr.write('Error: render-spec needs a <chartcraft.spec.json> argument.\n');
    return 2;
  }
  if (!existsSync(specPath)) {
    process.stderr.write(`Error: file not found: ${specPath}\n`);
    return 2;
  }

  let spec;
  try {
    spec = parseRenderSpec(readFileSync(resolve(specPath), 'utf8'), specPath);
  } catch (err) {
    process.stderr.write(`Error: ${(err as Error).message}\n`);
    return 1;
  }

  let sourceText: string;
  let sourceName: string;
  if (typeof spec.data === 'string') {
    const dataPath = resolve(dirname(resolve(specPath)), spec.data);
    if (!existsSync(dataPath)) {
      process.stderr.write(`Error: spec data file not found: ${spec.data}\n`);
      return 2;
    }
    sourceText = readFileSync(dataPath, 'utf8');
    sourceName = dataPath;
  } else {
    sourceText = JSON.stringify((spec.data as InlineSpecData).values);
    sourceName = `${resolve(specPath)}#inline-values.json`;
  }

  let result;
  try {
    result = renderChart(sourceText, sourceName, {
      chart: spec.chart,
      theme: spec.theme,
      title: spec.title,
      subtitle: spec.subtitle,
      source: spec.source,
      category: spec.category,
      series: spec.series,
      annotations: spec.annotations,
      transforms: spec.transforms,
      note: spec.note,
      width: spec.width,
      height: spec.height,
    });
  } catch (err) {
    process.stderr.write(`Error: ${(err as Error).message}\n`);
    return 1;
  }

  const stem = basename(specPath, extname(specPath));
  const outPath = resolve(flag(flags, 'out') ?? `${stem}-${result.chart}.html`);
  const report = await verifyChartAsync({
    file: outPath,
    html: result.html,
    source: sourceName,
    sourceData: sourceText,
    browserCheck: has(flags, 'browser-check'),
  });
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, stampVerification(result.html, report), 'utf8');

  if (has(flags, 'json')) {
    process.stdout.write(`${JSON.stringify({ out: outPath, chart: result.chart, theme: result.theme.id, verification: report }, null, 2)}\n`);
  } else {
    process.stdout.write(`${GREEN}wrote${RESET} ${outPath}\n`);
    process.stdout.write(`${DIM}chart: ${result.chart} · theme: ${result.theme.id} · transforms: ${spec.transforms.length}${RESET}\n\n`);
    printReport(report);
  }

  return report.passed ? 0 : 1;
}

async function cmdExport(argv: string[]): Promise<number> {
  const { positional, flags } = parseFlags(argv);
  const htmlPath = positional[0];

  if (!htmlPath || !existsSync(htmlPath)) {
    process.stderr.write(`Error: export needs an existing chart html (${htmlPath ?? 'none'}).\n`);
    return 2;
  }

  const wantPng = has(flags, 'png');
  const scale = parseNumber(flag(flags, 'scale'), 2);
  // Default output sits beside the HTML it came from, not in the shell's cwd.
  const resolvedHtml = resolve(htmlPath);
  const outDefault =
    flag(flags, 'out') ??
    resolvedHtml.replace(/\.html?$/i, wantPng ? '.png' : '.svg');

  // Both exporters take the HTML *path* and read it themselves; passing the
  // document text here would make readFileSync fail on the SVG string.
  if (wantPng) {
    try {
      const path = await exportPng(resolvedHtml, outDefault, scale);
      process.stdout.write(`${GREEN}wrote${RESET} ${path}\n`);
      return 0;
    } catch (err) {
      process.stderr.write(`Error: ${(err as Error).message}\n`);
      return 1;
    }
  }

  const path = exportSvg(resolvedHtml, outDefault);
  process.stdout.write(`${GREEN}wrote${RESET} ${path}\n`);
  return 0;
}

async function cmdOnboard(argv: string[]): Promise<number> {
  const { positional, flags } = parseFlags(argv);
  const url = positional[0];

  if (!url) {
    process.stderr.write('Error: onboard needs a <url>.\n');
    return 2;
  }

  try {
    const result = await onboardUrl(url, { name: flag(flags, 'name') });
    const outPath = resolve(flag(flags, 'out') ?? 'brand-theme.json');
    writeFileSync(outPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8');

    process.stdout.write(`${GREEN}extracted${RESET} theme from ${result.url}\n`);
    process.stdout.write(`  paper  ${result.colors.paper}\n`);
    process.stdout.write(`  ink    ${result.colors.ink}\n`);
    process.stdout.write(`  muted  ${result.colors.muted}\n`);
    process.stdout.write(`  accent ${result.colors.accent}\n`);
    process.stdout.write(`\n${result.passed ? GREEN : YELLOW}contrast audit: ${result.audit.issues.length === 0 ? 'clean' : `${result.audit.issues.length} issue(s)`}${RESET}\n`);
    for (const issue of result.audit.issues) {
      process.stdout.write(`  ${YELLOW}→${RESET} ${issue.message}\n`);
    }
    process.stdout.write(`\n${GREEN}wrote${RESET} ${outPath}\n`);
    return 0;
  } catch (err) {
    process.stderr.write(`Error: ${(err as Error).message}\n`);
    return 1;
  }
}

function cmdThemes(argv: string[]): number {
  const { flags } = parseFlags(argv);
  const audits = THEMES.map((theme) => ({ theme, audit: auditTheme(theme) }));

  if (has(flags, 'json')) {
    process.stdout.write(
      `${JSON.stringify(
        audits.map(({ theme, audit }) => ({
          id: theme.id,
          name: theme.name,
          mode: theme.mode,
          colors: theme.colors,
          passed: audit.passed,
          seriesMinDeltaE: Number(audit.seriesMinDeltaE.toFixed(1)),
          issues: audit.issues,
        })),
        null,
        2,
      )}\n`,
    );
    return 0;
  }

  for (const { theme, audit } of audits) {
    const badge = audit.passed ? `${GREEN}ok${RESET}` : `${RED}fail${RESET}`;
    process.stdout.write(`${BOLD}${theme.id}${RESET}  ${theme.name} ${DIM}(${theme.mode})${RESET}  ${badge}\n`);
    process.stdout.write(`  ${theme.blurb}\n`);
    process.stdout.write(
      `  ${DIM}paper ${theme.colors.paper} · ink ${theme.colors.ink} · accent ${theme.colors.accent} · min CVD ΔE ${audit.seriesMinDeltaE.toFixed(1)}${RESET}\n`,
    );
    for (const issue of audit.issues) process.stdout.write(`  ${RED}→${RESET} ${issue.message}\n`);
  }
  return 0;
}

function cmdTypes(argv: string[]): number {
  const { flags } = parseFlags(argv);
  const definitions = listCharts();

  if (has(flags, 'json')) {
    process.stdout.write(`${JSON.stringify(definitions.map(({ kind, name, intent, family, minSeries, maxSeries }) => ({ kind, name, intent, family, minSeries, maxSeries })), null, 2)}\n`);
    return 0;
  }

  const families = chartFamilies();
  for (const [family, kinds] of Object.entries(families)) {
    process.stdout.write(`${BOLD}${family}${RESET}\n`);
    for (const kind of kinds) {
      const def = definitions.find((d) => d.kind === kind)!;
      process.stdout.write(`  ${kind.padEnd(20)} ${DIM}${def.intent}${RESET}\n`);
    }
  }
  process.stdout.write(`\n${DIM}${definitions.length} chart type(s). Verify all output with \`chartcraft verify\`.${RESET}\n`);
  return 0;
}

function cmdThemeShow(argv: string[]): number {
  const { positional } = parseFlags(argv);
  const theme = getTheme(positional[0]);
  process.stdout.write(`${JSON.stringify(theme, null, 2)}\n`);
  return 0;
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  const command = argv[0];

  if (!command || command === '--help' || command === '-h' || command === 'help') {
    printHelp();
    return 0;
  }
  if (command === '--version' || command === '-v') {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }

  switch (command) {
    case 'verify':
      return await cmdVerify(argv.slice(1));
    case 'render':
      return await cmdRender(argv.slice(1));
    case 'render-spec':
      return await cmdRenderSpec(argv.slice(1));
    case 'export':
      return cmdExport(argv.slice(1));
    case 'onboard':
      return cmdOnboard(argv.slice(1));
    case 'themes':
      return cmdThemes(argv.slice(1));
    case 'theme':
      return cmdThemeShow(argv.slice(1));
    case 'types':
      return cmdTypes(argv.slice(1));
    default:
      process.stderr.write(`Unknown command: ${command}\n\n`);
      printHelp();
      return 2;
  }
}

main().then((code) => {
  process.exitCode = code;
});

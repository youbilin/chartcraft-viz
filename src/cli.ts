#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { verifyChart } from './verifier.ts';

function printHelp(): void {
  console.log(`chartcraft (v0.1.0-scaffold) - Editorial Data-Viz Verifier CLI

Usage:
  chartcraft verify <file.html> [--source <data.csv>] [--json]
  chartcraft onboard <url>
  chartcraft export <file.html> [--svg | --png]
  chartcraft --help
`);
}

function runVerify(args: string[]): number {
  let htmlPath = '';
  let sourcePath = '';
  let jsonOutput = false;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--source' && i + 1 < args.length) {
      sourcePath = args[i + 1];
      i += 1;
    } else if (arg === '--json') {
      jsonOutput = true;
    } else if (!arg.startsWith('-') && !htmlPath) {
      htmlPath = arg;
    }
  }

  if (!htmlPath) {
    console.error('Error: missing <file.html> argument for verify.');
    return 1;
  }

  const resolvedHtml = resolve(htmlPath);
  const html = readFileSync(resolvedHtml, 'utf8');
  const sourceCsv = sourcePath ? readFileSync(resolve(sourcePath), 'utf8') : undefined;

  const report = verifyChart({
    file: htmlPath,
    html,
    source: sourcePath || undefined,
    sourceCsv,
  });

  if (jsonOutput) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    for (const gate of report.gates) {
      const badge = gate.status === 'pass' ? '[PASS]' : '[FAIL]';
      console.log(`${badge} ${gate.gate}: ${gate.summary}`);
      for (const issue of gate.issues) {
        console.log(`       - (${issue.code}) ${issue.message}`);
      }
    }
    console.log(`\n${report.passedCount}/${report.totalGates} editorial checks passed`);
  }

  return report.passed ? 0 : 1;
}

function main(): number {
  const args = process.argv.slice(2);
  const command = args[0];

  if (!command || command === '--help' || command === '-h') {
    printHelp();
    return 0;
  }

  if (command === 'verify') {
    return runVerify(args.slice(1));
  }

  if (command === 'onboard') {
    const url = args[1] ?? '<url>';
    console.log(`[stub] chartcraft onboard ${url}: 60s brand palette & typography extraction planned for P1.`);
    return 0;
  }

  if (command === 'export') {
    const target = args[1] ?? '<file.html>';
    console.log(`[stub] chartcraft export ${target}: vector SVG / high-DPI PNG export planned for P1.`);
    return 0;
  }

  console.error(`Unknown command: ${command}`);
  printHelp();
  return 1;
}

process.exitCode = main();

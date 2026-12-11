import { parseCsvTable, type DataTable } from '../core/data.ts';
import { inferCategoryColumn } from '../core/dataset.ts';
import { slugify, stampVerification } from '../render/document.ts';
import { renderFromTable } from '../render/engine.ts';
import type { VerificationReport } from '../types.ts';
import { verifyChart } from '../verification.ts';

function element<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

const form = element<HTMLFormElement>('chart-form');
const file = element<HTMLInputElement>('file');
const settings = element<HTMLFieldSetElement>('settings');
const category = element<HTMLSelectElement>('category');
const value = element<HTMLSelectElement>('value');
const preview = element<HTMLIFrameElement>('preview');
const empty = element('preview-empty');
const download = element<HTMLButtonElement>('download');
const fileStatus = element('file-status');
const checkStatus = element('check-status');
const checkList = element('check-list');
const sharing = element('sharing');
const title = element<HTMLInputElement>('title');
const subtitle = element<HTMLInputElement>('subtitle');
const source = element<HTMLInputElement>('source');

let table: DataTable | undefined;
let dataRevision = 0;
let artifact: { html: string; filename: string } | undefined;

function fillSelect(select: HTMLSelectElement, choices: string[], preferred: string) {
  select.replaceChildren(...choices.map((choice) => new Option(choice, choice)));
  if (choices.includes(preferred)) select.value = preferred;
}

function updateValueOptions() {
  if (!table) return;
  const choices = table.numericColumns.filter((column) => column !== category.value);
  fillSelect(value, choices, value.value);
  value.setCustomValidity(choices.length ? '' : 'Choose a category column that leaves a numeric column for the values.');
}

function clearPreview(message = 'Update the preview to run the checks.') {
  artifact = undefined;
  download.disabled = true;
  preview.hidden = true;
  preview.removeAttribute('srcdoc');
  empty.hidden = false;
  sharing.hidden = true;
  checkList.hidden = true;
  checkStatus.textContent = message;
}

function presentReport(report: VerificationReport) {
  checkStatus.textContent = report.passed
    ? 'All four checks passed against the selected CSV columns.'
    : `${report.passedCount} of ${report.totalGates} checks passed. Fix the items below, then update the preview.`;
  const labels: Record<string, string> = {
    'data-fidelity': 'Source data',
    'color-contrast': 'Contrast and colour',
    'layout-overflow': 'Layout',
    'editorial-lint': 'Title and sourcing',
  };
  checkList.replaceChildren(...report.gates.map((gate) => {
    const item = document.createElement('li');
    const label = document.createElement('strong');
    item.dataset.pass = String(gate.status === 'pass');
    label.textContent = `${labels[gate.gate]} · ${gate.status === 'pass' ? 'Passed' : 'Needs attention'}`;
    item.append(label);
    for (const issue of gate.issues) {
      const detail = document.createElement('p');
      detail.textContent = `${issue.message}${issue.suggestion ? ' ' + issue.suggestion : ''}`;
      item.append(detail);
    }
    return item;
  }));
  checkList.hidden = false;
}

function updatePreview() {
  if (!table) return;
  clearPreview();
  try {
    const columns = [category.value, value.value];
    const indexes = columns.map((column) => table!.columns.indexOf(column));
    const selected: DataTable = {
      columns,
      numericColumns: table.numericColumns.filter((column) => columns.includes(column)),
      rows: table.rows.map((row) => Object.fromEntries(columns.map((column) => [column, row[column]]))),
      rawRows: table.rawRows.map((row) => indexes.map((index) => row[index])),
    };
    const result = renderFromTable(selected, {
      chart: element<HTMLSelectElement>('kind').value,
      theme: element<HTMLSelectElement>('theme').value,
      category: category.value,
      series: [value.value],
      title: title.value,
      subtitle: subtitle.value,
      source: /^(?:source\s*[:：]|来源\s*[:：]|数据源\s*[:：])/i.test(source.value.trim())
        ? source.value.trim()
        : `Source: ${source.value.trim()}`,
    });
    const filename = `${slugify(result.title)}.html`;
    const report = verifyChart({
      file: filename,
      html: result.html,
      source: 'selected-columns.json',
      sourceData: JSON.stringify(selected.rows),
    });
    const html = stampVerification(result.html, report);
    preview.srcdoc = html.replace('<body>', '<body data-cc-preview>');
    preview.hidden = false;
    empty.hidden = true;
    sharing.textContent = `The downloadable HTML includes these two data columns: ${columns.join(', ')}.`;
    sharing.hidden = false;
    presentReport(report);
    if (report.passed) {
      artifact = { html, filename };
      download.disabled = false;
    }
  } catch (error) {
    checkStatus.textContent = error instanceof Error ? error.message : String(error);
  }
}

async function loadCsv(name: string, read: () => Promise<string>, sample = false) {
  const revision = ++dataRevision;
  table = undefined;
  settings.disabled = true;
  clearPreview();
  fileStatus.textContent = `Reading ${name}…`;
  try {
    const text = await read();
    if (revision !== dataRevision) return;
    const parsed = parseCsvTable(text);
    if (parsed.columns.length < 2 || !parsed.numericColumns.length) {
      throw new Error('Choose a CSV with a category column and a numeric value column.');
    }
    table = parsed;
    fillSelect(category, table.columns, inferCategoryColumn(table));
    updateValueOptions();
    title.value = sample ? 'Agent-written pull requests more than tripled since 2023' : '';
    subtitle.value = sample ? 'Share of sampled pull requests drafted with coding agents (%), 2021–2026' : '';
    source.value = sample ? 'ChartCraft Sample Benchmark (2026)' : '';
    fileStatus.textContent = `${name} · ${table.rows.length} rows · ${table.columns.length} columns`;
    settings.disabled = false;
    if (sample) {
      element<HTMLSelectElement>('kind').value = 'annotated-line';
      updatePreview();
    }
  } catch (error) {
    if (revision === dataRevision) fileStatus.textContent = error instanceof Error ? error.message : String(error);
  }
}

file.addEventListener('change', () => {
  const selected = file.files?.[0];
  if (selected) void loadCsv(selected.name, () => selected.text());
});

element('sample').addEventListener('click', () => {
  file.value = '';
  void loadCsv('Sample CSV', async () => {
    const response = await fetch(new URL('../sample.csv', import.meta.url));
    if (!response.ok) throw new Error('The example could not be loaded. Choose a local CSV to continue.');
    return response.text();
  }, true);
});

category.addEventListener('change', updateValueOptions);
settings.addEventListener('input', () => clearPreview());
form.addEventListener('submit', (event) => {
  event.preventDefault();
  updatePreview();
});

download.addEventListener('click', () => {
  if (!artifact) return;
  const url = URL.createObjectURL(new Blob([artifact.html], { type: 'text/html;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = artifact.filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

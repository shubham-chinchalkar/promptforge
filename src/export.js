import { csvEscape } from './util.js';

export const COLUMNS = [['prompt', 'Prompt'], ['url', 'Source URL'], ['pageType', 'Page type'], ['type', 'Prompt type'], ['source', 'Prompt source'], ['keyword', 'Keyword / query']];

export function toCsv(rows) {
  return [COLUMNS.map((c) => c[1]).join(','), ...rows.map((r) => COLUMNS.map(([k]) => csvEscape(r[k])).join(','))].join('\n');
}

export function toPlainList(rows) { return rows.map((r) => r.prompt).join('\n'); }

export function download(name, content, mime = 'text/csv') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** XLSX via SheetJS, lazily loaded from CDN so the app stays dependency-free. */
export async function toXlsxBlob(rows) {
  const XLSX = await import('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm');
  const ws = XLSX.utils.json_to_sheet(rows.map((r) => Object.fromEntries(COLUMNS.map(([k, l]) => [l, r[k] || '']))));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Prompts');
  return new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/octet-stream' });
}

// =============================================================================
// FILE: lib/csv.ts — small, dependency-free CSV reader/writer (safe in the browser and on the server)
// Reads quoted fields, embedded commas/new lines, "" escapes, ; or tab separators and a BOM.
// Writes with a BOM (Excel) and neutralises spreadsheet formula injection.
// =============================================================================
export type CsvRow = Record<string, string>;

export function parseCsv(text: string, maxRows = 5000): { headers: string[]; rows: CsvRow[]; truncated: boolean } {
  const src = text.replace(/^\uFEFF/, '');
  const firstLine = src.slice(0, src.search(/\r?\n/) === -1 ? src.length : src.search(/\r?\n/));
  const count = (ch: string) => firstLine.split(ch).length - 1;
  const sep = count('\t') > count(',') ? '\t' : count(';') > count(',') ? ';' : ',';
  const table: string[][] = [];
  let row: string[] = [], cur = '', quoted = false, truncated = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') { if (src[i + 1] === '"') { cur += '"'; i++; } else quoted = false; }
      else cur += ch;
    } else if (ch === '"' && cur === '') quoted = true;
    else if (ch === sep) { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cur); cur = '';
      if (row.some((c) => c.trim() !== '')) table.push(row);
      row = [];
      if (table.length > maxRows) { truncated = true; break; }
    } else cur += ch;
  }
  if (!truncated) { row.push(cur); if (row.some((c) => c.trim() !== '')) table.push(row); }
  if (table.length > maxRows + 1) { table.length = maxRows + 1; truncated = true; }
  const headers = (table.shift() ?? []).map((h, i) => h.trim() || `column ${i + 1}`);
  const rows = table.map((r) => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? '').trim()])));
  return { headers, rows, truncated };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Value of the first column whose header equals or starts with one of the aliases (case/punctuation-insensitive). */
export function pick(row: CsvRow, aliases: string[]): string {
  const keys = Object.keys(row);
  for (const a of aliases.map(norm)) {
    const k = keys.find((h) => norm(h) === a) ?? keys.find((h) => norm(h).startsWith(a));
    if (k && row[k]) return row[k];
  }
  return '';
}

const cell = (v: unknown) => {
  let s = v instanceof Date ? v.toISOString() : Array.isArray(v) ? v.join('; ') : typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // spreadsheet formula injection
  return `"${s.replace(/"/g, '""')}"`;
};

export function toCsv(headers: string[], rows: unknown[][]): string {
  return '﻿' + [headers.map(cell).join(','), ...rows.map((r) => r.map(cell).join(','))].join('\r\n');
}

export function csvResponse(name: string, csv: string) {
  const file = `${name.replace(/[^a-z0-9-]+/gi, '-').toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`;
  return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${file}"`, 'cache-control': 'no-store' } });
}

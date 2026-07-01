// @motioncore/data — data-source adapters (SPEC-EDITORIAL §E.2). Resolve a source to
// an array of rows; each row becomes the inputProps of one render in a batch. Powers
// `motioncore render <id> --data <source>` and the matrix runner.
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export type Row = Record<string, unknown>;

/** Coerce numeric-looking strings to numbers; leave everything else as-is. */
function coerce(value: string): unknown {
  const t = value.trim();
  if (t === '') return '';
  if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
  if (t === 'true') return true;
  if (t === 'false') return false;
  return value;
}

/** Parse CSV text into rows (RFC-4180-ish: quoted fields, escaped quotes, CRLF). */
export function parseCsv(text: string): Row[] {
  const rows: string[][] = [];
  let field = '';
  let record: string[] = [];
  let inQuotes = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      record.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      record.push(field);
      field = '';
      if (record.length > 1 || record[0] !== '') rows.push(record);
      record = [];
    } else field += c;
  }
  if (field !== '' || record.length > 0) {
    record.push(field);
    rows.push(record);
  }
  if (rows.length === 0) return [];
  const header = rows[0]!;
  return rows.slice(1).map((r) => {
    const obj: Row = {};
    header.forEach((h, i) => (obj[h] = coerce(r[i] ?? '')));
    return obj;
  });
}

/** Rows from a local .csv or .json file. */
export async function loadFile(file: string): Promise<Row[]> {
  const abs = path.resolve(file);
  const text = await readFile(abs, 'utf8');
  if (abs.endsWith('.json')) {
    const json = JSON.parse(text) as unknown;
    if (Array.isArray(json)) return json as Row[];
    if (json && typeof json === 'object' && Array.isArray((json as { rows?: unknown }).rows)) {
      return (json as { rows: Row[] }).rows;
    }
    throw new Error(`${file}: expected a JSON array (or { rows: [...] }).`);
  }
  return parseCsv(text);
}

/** Rows from a public Google Sheet via its CSV export endpoint. */
export async function loadGoogleSheet(id: string, gid = '0'): Promise<Row[]> {
  const url = `https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=${gid}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Google Sheet ${id} → ${res.status} (is it shared "anyone with the link"?)`);
  return parseCsv(await res.text());
}

/** Rows from an Airtable table (needs a personal access token). */
export async function loadAirtable(base: string, table: string, apiKey: string): Promise<Row[]> {
  const out: Row[] = [];
  let offset: string | undefined;
  do {
    const url = new URL(`https://api.airtable.com/v0/${base}/${encodeURIComponent(table)}`);
    if (offset) url.searchParams.set('offset', offset);
    const res = await fetch(url, { headers: { Authorization: `Bearer ${apiKey}` } });
    if (!res.ok) throw new Error(`Airtable ${base}/${table} → ${res.status}`);
    const data = (await res.json()) as { records: Array<{ id: string; fields: Row }>; offset?: string };
    for (const rec of data.records) out.push({ id: rec.id, ...rec.fields });
    offset = data.offset;
  } while (offset);
  return out;
}

/**
 * Resolve a data-source string to rows. Supported:
 *   ./listings.csv | data.json           — local file
 *   sheet:<sheetId>[:<gid>]               — public Google Sheet (CSV export)
 *   airtable:<baseId>/<table>             — Airtable (AIRTABLE_API_KEY env)
 */
export async function loadRows(source: string): Promise<Row[]> {
  if (source.startsWith('sheet:')) {
    const [, id, gid] = source.split(':');
    return loadGoogleSheet(id!, gid ?? '0');
  }
  if (source.startsWith('airtable:')) {
    const rest = source.slice('airtable:'.length);
    const [base, table] = rest.split('/');
    const key = process.env.AIRTABLE_API_KEY;
    if (!key) throw new Error('airtable: requires AIRTABLE_API_KEY.');
    if (!base || !table) throw new Error('airtable: use airtable:<baseId>/<table>.');
    return loadAirtable(base, table, key);
  }
  return loadFile(source);
}

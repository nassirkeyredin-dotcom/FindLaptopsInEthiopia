import type { Listing } from '../types';

export const CSV_COLUMNS: (keyof Listing)[] = [
  'id', 'title', 'brand', 'model', 'cpu', 'cpuGen', 'ramGb', 'storageGb', 'storageType', 'gpu', 'screenIn',
  'condition', 'priceEtb', 'city', 'subCity', 'platform', 'sourceType', 'sellerName', 'postUrl', 'imageUrl',
  'postedAt', 'lastChecked', 'expectedResaleEtb', 'notes',
];

const esc = (v: unknown) => {
  if (v == null) return '';
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv(listings: Listing[]): string {
  return [CSV_COLUMNS.join(','), ...listings.map((l) => CSV_COLUMNS.map((c) => esc(l[c])).join(','))].join('\n');
}

/** Minimal RFC 4180 parser (quotes, escaped quotes, newlines inside quotes). */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [header, ...body] = rows.filter((r) => r.some((x) => x.trim()));
  if (!header) return [];
  const h = header.map((x) => x.trim());
  return body.map((r) => Object.fromEntries(h.map((k, i) => [k, (r[i] ?? '').trim()])));
}

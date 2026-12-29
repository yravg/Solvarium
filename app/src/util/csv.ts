// Shared CSV writer (CODE-17): RFC 4180 quoting, one rule everywhere. A cell with a quote, a comma, a CR or an LF is quoted and its quotes
// doubled (earlier copies missed the CR, so a cell with "\r" broke the row in Excel).
// A text cell that starts with = + - @ (or a tab / CR) gets a leading ' so Excel shows it as text instead of running it as a formula
// (CSV injection); numbers, and text that is a plain number such as '-2', are left alone.

export type CsvCell = string | number | boolean | null | undefined;
export type CsvRow = CsvCell[];

export interface CsvTextOpts {
  eol?: string;
  bom?: boolean;
  trailing?: boolean;
}

const risky = (v: CsvCell, s: string): boolean => typeof v === 'string' && /^[=+\-@\t\r]/.test(s) && !/^[-+]?\d+(\.\d+)?$/.test(s);
export const csvCell = (v: CsvCell): string => { const s = String(v == null ? '' : v), t = risky(v, s) ? "'" + s : s; return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };

/** rows: [[cell]] -> CSV text. opts: { eol = '\r\n', bom = false, trailing = true } */
export function csvText(rows: CsvRow[], { eol = '\r\n', bom = false, trailing = true }: CsvTextOpts = {}): string {
  const body = rows.map(r => r.map(csvCell).join(',')).join(eol);
  return (bom ? '\uFEFF' : '') + body + (trailing && rows.length ? eol : '');
}

/** RFC 4180 reader: quotes, doubled quotes, CR / LF inside a quoted cell; delim ',' (default), ';' or '\t'. A quote opens a quoted cell only
 *  at the start of the cell, so an inch mark inside text (5" dia) stays text. BOM dropped, blank rows dropped. -> [[cell]] */
export function readCsv(text: string | null | undefined, delim = ','): string[][] {
  const rows: string[][] = []; let row: string[] = [], cell = '', q = false, quoted = false;
  const s = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
    if (c === '"' && cell === '' && !quoted) { q = true; quoted = true; }
    else if (c === delim) { row.push(cell); cell = ''; quoted = false; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; quoted = false; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim() !== ''));
}

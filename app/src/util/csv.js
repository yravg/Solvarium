// Shared CSV writer (CODE-17): RFC 4180 quoting, one rule everywhere. A cell with a quote, a comma, a CR or an LF is quoted and its quotes
// doubled (earlier copies missed the CR, so a cell with "\r" broke the row in Excel).
// A text cell that starts with = + - @ (or a tab / CR) gets a leading ' so Excel shows it as text instead of running it as a formula
// (CSV injection); numbers, and text that is a plain number such as '-2', are left alone.
const risky = (v, s) => typeof v === 'string' && /^[=+\-@\t\r]/.test(s) && !/^[-+]?\d+(\.\d+)?$/.test(s);
export const csvCell = (v) => { const s = String(v == null ? '' : v), t = risky(v, s) ? "'" + s : s; return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };

/** rows: [[cell]] -> CSV text. opts: { eol = '\r\n', bom = false, trailing = true } */
export function csvText(rows, { eol = '\r\n', bom = false, trailing = true } = {}) {
  const body = rows.map(r => r.map(csvCell).join(',')).join(eol);
  return (bom ? '\uFEFF' : '') + body + (trailing && rows.length ? eol : '');
}

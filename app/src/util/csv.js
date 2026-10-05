// Shared CSV writer (CODE-17): RFC 4180 quoting, one rule everywhere. A cell with a quote, a comma, a CR or an LF is quoted and its quotes
// doubled (earlier copies missed the CR, so a cell with "\r" broke the row in Excel).
export const csvCell = (v) => { const s = String(v == null ? '' : v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

/** rows: [[cell]] -> CSV text. opts: { eol = '\r\n', bom = false, trailing = true } */
export function csvText(rows, { eol = '\r\n', bom = false, trailing = true } = {}) {
  const body = rows.map(r => r.map(csvCell).join(',')).join(eol);
  return (bom ? '\uFEFF' : '') + body + (trailing && rows.length ? eol : '');
}

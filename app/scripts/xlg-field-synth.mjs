// Synthetic file builders for the Solvarium Field suites (test-xlg-field-*.mjs): a minimal .xlsx (shared strings, formulas with or
// without a cached value, hidden sheets, tables), a .docx (paragraphs, tables, tracked changes, comments) and a .pdf (signature
// dictionaries, annotations, a font or none). Synthetic names only; nothing here reads a real file.
import { zipSync, strToU8 } from 'fflate';

const x = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const colIdx = (l) => [...l].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);

/** sheets: [{ name, hidden, cells: { B3: 'text' | 12 | { f: 'SUM(E4:E6)', v: 3 } | { f, v: null } }, tables: [{ name, ref, header }] }] */
export function xlsx(sheets) {
  const sst = [], si = (s) => { let i = sst.indexOf(s); if (i < 0) { sst.push(s); i = sst.length - 1; } return i; };
  const files = {}; let tableNo = 0;
  sheets.forEach((sh, k) => {
    const byRow = new Map();
    for (const [a, v] of Object.entries(sh.cells || {})) { const [, c, r] = /^([A-Z]+)(\d+)$/.exec(a); if (!byRow.has(+r)) byRow.set(+r, []); byRow.get(+r).push([c, v]); }
    const rows = [...byRow].sort((a, b) => a[0] - b[0]).map(([r, cs]) => `<row r="${r}">${cs.sort((a, b) => colIdx(a[0]) - colIdx(b[0])).map(([c, v]) => {
      const at = c + r;
      if (v && typeof v === 'object') return `<c r="${at}"${typeof v.v === 'string' ? ' t="str"' : ''}><f>${x(v.f)}</f>${v.v == null ? '' : `<v>${x(v.v)}</v>`}</c>`;
      return typeof v === 'number' ? `<c r="${at}"><v>${v}</v></c>` : `<c r="${at}" t="s"><v>${si(String(v))}</v></c>`;
    }).join('')}</row>`).join('');
    const rels = (sh.tables || []).map(() => { tableNo++; return `<Relationship Id="rT${tableNo}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/table" Target="../tables/table${tableNo}.xml"/>`; });
    (sh.tables || []).forEach((t, i) => {
      const n = tableNo - (sh.tables.length - 1) + i;
      files[`xl/tables/table${n}.xml`] = `<?xml version="1.0"?><table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" id="${n}" name="${x(t.name)}" displayName="${x(t.name)}" ref="${t.ref}"><tableColumns count="${t.header.length}">${t.header.map((h, j) => `<tableColumn id="${j + 1}" name="${x(h)}"/>`).join('')}</tableColumns></table>`;
    });
    if (rels.length) files[`xl/worksheets/_rels/sheet${k + 1}.xml.rels`] = `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`;
    files[`xl/worksheets/sheet${k + 1}.xml`] = `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`;
  });
  files['xl/workbook.xml'] = `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, k) => `<sheet name="${x(s.name)}" sheetId="${k + 1}"${s.hidden ? ' state="hidden"' : ''} r:id="rId${k + 1}"/>`).join('')}</sheets></workbook>`;
  files['xl/_rels/workbook.xml.rels'] = `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, k) => `<Relationship Id="rId${k + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${k + 1}.xml"/>`).join('')}</Relationships>`;
  files['xl/sharedStrings.xml'] = `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${sst.map(s => `<si><t>${x(s)}</t></si>`).join('')}</sst>`;
  files['[Content_Types].xml'] = '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>';
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
}

/** rows: [[label, value] ...] -> cells of a column-B-anchored sheet starting at `row` (label in B, value in `col`) */
export function block(row, pairs, col = 'F') {
  const out = {};
  pairs.forEach(([l, v], i) => { if (l != null) out['B' + (row + i)] = l; if (v != null) out[col + (row + i)] = v; });
  return out;
}

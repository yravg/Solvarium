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

const esc = (s) => String(s).replace(/[\\()]/g, c => '\\' + c);
const pdfWhen = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})([+-])(\d{2}):(\d{2})$/.exec(iso); return `D:${m[1]}${m[2]}${m[3]}${m[4]}${m[5]}00${m[6]}${m[7]}'${m[8]}'`; };
/** pages: [{ words: [[str, x, y]], image, annots: [{ author, text }] }]; signatures: [{ name, when: '2025-11-24T10:05+06:30' }] each added as
 *  its own incremental update (PAdES style, each covering everything before it) with a CMS stub that carries the messageDigest. */
export async function pdf({ pages = [{ words: [] }], signatures = [] } = {}) {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', null, pages.some(p => (p.words || []).length) ? '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>' : '<< >>',pages.some(p => p.image) ? '<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length 1 >>\nstream\n\x80\nendstream' : '<< >>'];
  const kids = [];
  for (const pg of pages) {
    const txt = (pg.words || []).map(([s, x, y]) => `BT /F1 8 Tf ${x} ${y} Td (${esc(s)}) Tj ET`).join('\n') + (pg.image ? '\nq 595 0 0 842 0 0 cm /Im1 Do Q' : '');
    objs.push(`<< /Length ${txt.length} >>\nstream\n${txt}\nendstream`); const content = objs.length;
    const annots = (pg.annots || []).map(a => { objs.push(`<< /Type /Annot /Subtype /Text /Rect [10 10 20 20] /T (${esc(a.author)}) /Contents (${esc(a.text)}) >>`); return objs.length + ' 0 R'; });
    const res = `<< ${(pg.words || []).length ? '/Font << /F1 3 0 R >> ' : ''}${pg.image ? '/XObject << /Im1 4 0 R >>' : ''} >>`;
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources ${res} /Contents ${content} 0 R${annots.length ? ` /Annots [${annots.join(' ')}]` : ''} >>`);
    kids.push(objs.length + ' 0 R');
  }
  objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
  let s = '%PDF-1.7\n'; const off = [];
  objs.forEach((o, i) => { off.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  let xref = s.length, size = objs.length + 1;
  s += `xref\n0 ${size}\n0000000000 65535 f \n` + off.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  let bytes = new Uint8Array([...s].map(c => c.charCodeAt(0)));
  const HEX = 2 * 64;
  for (const sg of signatures) {
    const head = Array.from(bytes, ch => String.fromCharCode(ch)).join(''), at = head.length;
    const obj = `${size} 0 obj\n<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /ETSI.CAdES.detached /ByteRange [0 ${'#'.repeat(10)} ${'#'.repeat(10)} ${'#'.repeat(10)}] /Contents <${'0'.repeat(HEX)}> /M (${pdfWhen(sg.when)}) /Name (${esc(sg.name)}) >>\nendobj\n`;
    const tail = `xref\n0 1\n0000000000 65535 f \n${size} 1\n${String(at).padStart(10, '0')} 00000 n \ntrailer\n<< /Size ${size + 1} /Root 1 0 R /Prev ${xref} >>\nstartxref\n${at + obj.length}\n%%EOF\n`;
    let doc = head + obj + tail;
    const b = at + obj.indexOf('/Contents <') + 10, c = b + HEX + 2, len = doc.length;
    const br = [b, c, len - c].map(n => String(n).padEnd(10, ' '));
    doc = doc.replace(`[0 ${'#'.repeat(10)} ${'#'.repeat(10)} ${'#'.repeat(10)}]`, `[0 ${br[0]} ${br[1]} ${br[2]}]`);
    const u = new Uint8Array([...doc].map(ch => ch.charCodeAt(0)));
    const signed = new Uint8Array(b + len - c); signed.set(u.subarray(0, b)); signed.set(u.subarray(c), b);
    const dg = new Uint8Array(await crypto.subtle.digest('SHA-256', signed));
    const der = [0x30, 0x2f, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x09, 0x04, 0x31, 0x22, 0x04, 0x20, ...dg];
    const hex = der.map(x => x.toString(16).padStart(2, '0')).join('').padEnd(HEX, '0');
    for (let i = 0; i < HEX; i++) u[b + 1 + i] = hex.charCodeAt(i);
    bytes = u; xref = at + obj.length; size++;
  }
  return bytes;
}

/** blocks: [string | { p: [run] } | { table: [[cell]] }] with run = string | { del, author } | { ins, author } | { comment: id };
 *  comments: { id: text } -> a minimal .docx (tracked changes as w:del / w:ins, comments anchored by w:commentRangeStart) */
export function docx(blocks, { comments = {} } = {}) {
  const r = (t) => `<w:r><w:t xml:space="preserve">${x(t)}</w:t></w:r>`;
  const run = (u) => typeof u === 'string' ? r(u) : u.del != null ? `<w:del w:id="1" w:author="${x(u.author || '')}"><w:r><w:delText>${x(u.del)}</w:delText></w:r></w:del>`
    : u.ins != null ? `<w:ins w:id="2" w:author="${x(u.author || '')}">${r(u.ins)}</w:ins>` : `<w:commentRangeStart w:id="${u.comment}"/>`;
  const para = (b) => `<w:p>${(typeof b === 'string' ? [b] : b.p).map(run).join('')}</w:p>`;
  const body = blocks.map(b => b.table ? `<w:tbl>${b.table.map(row => `<w:tr>${row.map(c => `<w:tc>${para(c)}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>` : para(b)).join('');
  const files = {
    'word/document.xml': `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`,
    '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
  };
  if (Object.keys(comments).length) files['word/comments.xml'] = `<?xml version="1.0"?><w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${Object.entries(comments).map(([id, t]) => `<w:comment w:id="${id}" w:author="Contractor A"><w:p>${r(t)}</w:p></w:comment>`).join('')}</w:comments>`;
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
}

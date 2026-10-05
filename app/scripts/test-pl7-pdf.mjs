// GEN-001: a PDF is read as text for the schedule builder (lazy reader, text layer only). The PDF is built here, byte by byte.
// Usage: node scripts/test-pl7-pdf.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pdfToText, isPDF } from '../src/io/pdfText.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };
function makePdf(pages) {
  const objs = [];
  const add = (s) => { objs.push(s); return objs.length; };
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add('<< /Type /Pages /Kids [' + pages.map((_, i) => (4 + i * 2) + ' 0 R').join(' ') + '] /Count ' + pages.length + ' >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  pages.forEach((t, i) => {
    add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ' + (5 + i * 2) + ' 0 R /Resources << /Font << /F1 3 0 R >> >> >>');
    const s = t ? 'BT /F1 12 Tf 50 700 Td (' + t.replace(/[()\\]/g, '\\$&') + ') Tj ET' : '';
    add('<< /Length ' + s.length + ' >>\nstream\n' + s + '\nendstream');
  });
  let out = '%PDF-1.4\n'; const off = [];
  objs.forEach((o, i) => { off.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
  const x = out.length;
  out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + off.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + x + '\n%%EOF\n';
  return new TextEncoder().encode(out);
}

console.log('GEN-001 PDF text reader');
const pdf = makePdf(['Mobilise crane (10 days)', 'Pile driving after mobilise (20 days)', '']);
ok(isPDF(pdf) && !isPDF(new TextEncoder().encode('ERMHDR')), 'a PDF is told by its %PDF signature');
const r = await pdfToText(pdf);
ok(r.pages === 3 && /\[page 1\] Mobilise crane \(10 days\)/.test(r.text) && /\[page 2\] Pile driving/.test(r.text), 'every page with text comes back with its page marker: ' + JSON.stringify(r.text));
ok(!/\[page 3\]/.test(r.text) && !r.truncated, 'an empty page adds nothing');
ok((await pdfToText(pdf, { maxChars: 40 })).truncated, 'a long document is cut at the character budget and says so');
let msg = ''; try { await pdfToText(makePdf(['', ''])); } catch (e) { msg = e.message; }
ok(/no text layer/.test(msg), 'a PDF without text (a scan) is refused with the reason: ' + msg);
msg = ''; try { await pdfToText(new TextEncoder().encode('hello')); } catch (e) { msg = e.message; }
ok(/not a PDF/.test(msg), 'a file that is not a PDF is refused');
const src = readFileSync(new URL('../src/io/pdfText.js', import.meta.url), 'utf8');
ok(src.includes("await import('unpdf')") && !/^import .*unpdf/m.test(src), 'the reader is imported lazily, not at the top of the module');
console.log(`\n✓ pl7-pdf suite passed (${n} checks)`);

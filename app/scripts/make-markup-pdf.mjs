// Builds a tiny synthetic PDF (one 600 x 400 pt page, no client data) with three markups, for the site canvas read path (test:site-canvas):
//   a Square "Zone A" [60,100,180,160], a Polygon "Zone B" [300,200,420,320], a Link (must be ignored).
// node scripts/make-markup-pdf.mjs [out.pdf]   writes the file; markupPdf() returns the bytes.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function markupPdf() {
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 400] /Contents 4 0 R /Annots [5 0 R 6 0 R 7 0 R] >>',
    '<< /Length 0 >>\nstream\n\nendstream',
    '<< /Type /Annot /Subtype /Square /Rect [60 100 180 160] /Contents (Zone A) /C [1 0 0] /F 4 >>',
    '<< /Type /Annot /Subtype /Polygon /Rect [300 200 420 320] /Vertices [300 200 420 200 360 320] /Contents (Zone B) /C [0 0 1] /F 4 >>',
    '<< /Type /Annot /Subtype /Link /Rect [10 10 50 30] /Border [0 0 0] /F 4 >>',
  ];
  let out = '%PDF-1.4\n';
  const at = [];
  objs.forEach((o, i) => { at.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
  const x = out.length;
  out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + at.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('');
  out += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + x + '\n%%EOF\n';
  return new Uint8Array(Buffer.from(out, 'latin1'));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { const f = process.argv[2] || 'markup-sample.pdf'; writeFileSync(f, markupPdf()); console.log('wrote ' + f); }

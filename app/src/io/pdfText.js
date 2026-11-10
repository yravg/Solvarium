// GEN-001: text of a PDF for the schedule builder. Text only (no OCR, no images). The reader (unpdf, pdf.js inside) is loaded when a PDF is
// opened, never with the shell, so the single file does not carry it.
export const PDF_MAX_PAGES = 60;
export const PDF_MAX_CHARS = 24000;
export const isPDF = (bytes) => !!bytes && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46; // %PDF

/** bytes: Uint8Array/ArrayBuffer -> { pages, text, truncated } with "[page N]" before each page, so a generated activity can cite its page (srcRef);
 *  one text line per PDF line. */
export async function pdfToText(bytes, opts = {}) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!isPDF(u8)) throw new Error('not a PDF file');
  const { extractText, getDocumentProxy } = await import('unpdf');
  let doc;
  try { doc = await getDocumentProxy(new Uint8Array(u8)); } catch (e) { throw new Error('the PDF could not be read: ' + (e && e.message || e)); }
  const { totalPages, text } = await extractText(doc, { mergePages: false });
  const maxPages = opts.maxPages || PDF_MAX_PAGES, maxChars = opts.maxChars || PDF_MAX_CHARS;
  let out = '', truncated = totalPages > maxPages;
  for (let i = 0; i < Math.min(text.length, maxPages); i++) {
    // WF-T21: keep the text layer's line breaks (pdf.js marks the end of each PDF line), so a letter's "Subject: ..." line is not run into the
    // sentence below it; spaces inside a line are folded as before
    const t = String(text[i] || '').split(/\r?\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
    if (!t) continue;
    const block = '[page ' + (i + 1) + '] ' + t + '\n';
    if (out.length + block.length > maxChars) { out += block.slice(0, Math.max(0, maxChars - out.length)); truncated = true; break; }
    out += block;
  }
  if (!out.trim()) throw new Error('the PDF has no text layer (a scan needs OCR, which is not built)');
  return { pages: totalPages, text: out.trim(), truncated };
}

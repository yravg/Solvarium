// GEN-001: text of a PDF for the schedule builder. The text layer; a scan with none goes to OCR (OCR-01, io/fieldPdf.js ocrText). The reader (unpdf, pdf.js inside) is loaded when a PDF is
// opened, never with the shell, so the single file does not carry it.
export const PDF_MAX_PAGES = 60;
export const PDF_MAX_CHARS = 24000;
export const isPDF = (bytes: ArrayLike<number> | null | undefined) => !!bytes && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46; // %PDF

/** bytes: Uint8Array/ArrayBuffer -> { pages, text, truncated, ocr? } with "[page N]" before each page, so a generated activity can cite its page (srcRef);
 *  one text line per PDF line. ocr { confidence, lowPages } is there only when the text came from OCR (a scan with no text layer). */
export interface PdfTextOpts {
  maxPages?: number;
  maxChars?: number;
  ocr?: (bytes: Uint8Array) => Promise<any>;
}

export async function pdfToText(bytes: ArrayBuffer | Uint8Array, opts: PdfTextOpts = {}): Promise<{ text: string; pages?: number; truncated?: boolean; [k: string]: any }> {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!isPDF(u8)) throw new Error('not a PDF file');
  const { extractText, getDocumentProxy } = await import('unpdf');
  let doc;
  try { doc = await getDocumentProxy(new Uint8Array(u8)); } catch (e) { throw new Error('the PDF could not be read: ' + (e instanceof Error ? e.message : String(e))); }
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
  if (!out.trim()) { // a scan: OCR in this browser (io/fieldPdf.js ocrText; opts.ocr is the tests' stand-in), else the refusal with its reason
    const ocr = opts.ocr || (typeof document !== 'undefined' ? async (b) => (await import('./fieldPdf.ts')).ocrText(b, { maxChars }) : null);
    if (!ocr) throw new Error('the PDF has no text layer (a scan; OCR runs in the browser only)');
    try { return await ocr(u8); } catch (e) { throw new Error('the PDF has no text layer and OCR did not read it: ' + (e instanceof Error ? e.message : String(e))); }
  }
  return { pages: totalPages, text: out.trim(), truncated };
}

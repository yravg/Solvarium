// WF-T02: the documents attached as chat references (agent/contextRead.js: PDF, Word, e-mail, text), as the text a model reads before the
// question, beside the table references of workspace/logic/chatRefs.js refsBlock. Pure and light (no imports), so the Home composer can load it.
//
// Contract
//   docsBlock(refs, max = DOCS_MAX_CHARS) -> string   '' when no reference is a document (kind 'document'); else a heading per document, the
//     rules' reading of it (letter date, time limits with their due date and count, clauses) and its text, cut at max characters (said in the text)
//   refsNote(refs) -> string   '' for no refs; else one line under a rules answer (a first review, a query) asked with files attached: each
//     file by name and what it is (document, or its sheet count), read as context and not the open schedule

export interface DocumentOcrInfo {
  confidence: number;
  lowPages: number[];
}

export interface DocumentFacts {
  dated?: { iso: string } | null;
  periods?: Array<{ text: string; due?: { iso: string; rule: string } | null }>;
  clauses?: string[];
}

export interface ChatDocRef {
  name?: string;
  kind?: string;
  text?: string;
  pages?: number;
  ocr?: DocumentOcrInfo | null;
  facts?: DocumentFacts | null;
  sheets?: unknown[];
}

export const DOCS_MAX_CHARS = 20000;

const ocrSaid = (r: ChatDocRef, tail: (ocr: DocumentOcrInfo) => string): string => (r.ocr ? 'a scan read by OCR at about ' + r.ocr.confidence + '% confidence; ' + tail(r.ocr) : '');

export function refsNote(refs: Array<ChatDocRef | null | undefined> | null | undefined): string {
  const list = (refs || []).filter((r): r is ChatDocRef & { name: string } => !!(r && r.name));
  if (!list.length) return '';
  const what = (r: ChatDocRef): string => (r.kind === 'document' ? 'document' + (r.ocr ? ', ' + ocrSaid(r, () => 'check figures against the page') : '') : (r.sheets || []).length === 1 ? '1 sheet' : (r.sheets || []).length + ' sheets');
  return 'Read as context with this question, not the open schedule: ' + list.map(r => '**' + r.name + '** (' + what(r) + ')').join(', ') + '. Ask about them by name.';
}

export function docsBlock(refs: Array<ChatDocRef | null | undefined> | null | undefined, max = DOCS_MAX_CHARS): string {
  let out = '';
  for (const r of (refs || []).filter((x): x is ChatDocRef & { text: string } => !!(x && x.kind === 'document' && x.text))) {
    const f = r.facts || {};
    const facts = [f.dated ? 'letter date ' + f.dated.iso : 'no letter date found', ...(f.periods || []).map(p => `"${p.text}"${p.due ? ' -> due ' + p.due.iso + ' (' + p.due.rule + ')' : ''}`), f.clauses && f.clauses.length ? 'clauses ' + f.clauses.join(', ') : ''].filter(Boolean).join('; ');
    const block = `\n### ${r.name} (document${r.pages ? ', ' + r.pages + ' pages' : ''}; ${ocrSaid(r, o => (o.lowPages.length ? 'low on page ' + o.lowPages.join(', ') : 'no weak page') + '; do not state a figure from it as certain; ')}read-only, not the open schedule)\nRead by the rules: ${facts}\n${r.text}\n`;
    if (out.length + block.length > max) { out += block.slice(0, Math.max(0, max - out.length)) + '\n[the document text is cut here]\n'; break; }
    out += block;
  }
  return out ? 'The planner attached these documents as context. Quote them with their page when you use them.\n' + out : '';
}

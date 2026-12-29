// Upload guard (T-12-03): size, extension and file-signature checks before any reader parses a file.
// Pure (no DOM), so the browser import and a server upload endpoint share it. Returns a message or null.
import { tr } from '../i18n/index.ts';
import { precheck } from './importCheck.ts';
import { isSprj } from './sprj.js';

// Largest local fixture measured 30 Sep 2026: an 11.2 MB .xlsx Gantt; P6 .xer fixtures are 2-3 MB.
export const MAX_UPLOAD_MB = 50;
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

const headOf = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes.subarray(0, 4096)).replace(/^(\xEF\xBB\xBF|﻿)/, '').trimStart();
const isZip = (b: Uint8Array) => b[0] === 0x50 && b[1] === 0x4B;
const isText = (b: Uint8Array) => !b.subarray(0, 4096).includes(0);
const isOle = (b: Uint8Array) => b[0] === 0xD0 && b[1] === 0xCF && b[2] === 0x11 && b[3] === 0xE0;
// Extension -> does the content look like that format?
type SigFn = (b: Uint8Array, h?: string) => boolean;
const hstr = (h?: string) => h || '';
const SIGNATURE: Record<string, SigFn> = {
  slv: (b, h) => isZip(b) || hstr(h).startsWith('{'),
  yrm: (b, h) => hstr(h).startsWith('{'),
  ifc: (b, h) => hstr(h).startsWith('ISO-10303-21'),
  xer: (b, h) => hstr(h).startsWith('ERMHDR'),
  xlsx: isZip, xlsm: isZip,
  json: (b, h) => /^[{[]/.test(hstr(h)),
  xml: (b, h) => hstr(h).startsWith('<'), p6xml: (b, h) => hstr(h).startsWith('<'), // .p6xml = a P6 XML file saved under P6's own extension
  sprj: isSprj, // Spider native binary: magic 0x2E539A16
  mpp: isOle,
  sm: isText, txt: isText, csv: isText, // .txt: PSPLIB text (HOM-021; importCheck OPENS reads it)
};
export const UPLOAD_EXTS = Object.keys(SIGNATURE); // the extensions a reader opens: file picker accept lists (Home Dropzone, HOM-021)
// WF-T02: letters, minutes and e-mails are never a schedule; the chat on Home reads them as context (agent/contextRead.js), so the refusal says so
export const CONTEXT_EXTS = ['pdf', 'docx', 'eml'];
export const PHOTO_EXTS = ['jpg', 'jpeg', 'png']; // WF-T13 (UPDATE-18): site photos, kept as dated progress evidence (agent/progressChat.js photoTurn)

/** Size check alone, for a File/Blob before its bytes are read. */
export function sizeProblem(size: number) {
  return size > MAX_UPLOAD_BYTES ? tr('import.guard_too_big', { mb: (size / 1048576).toFixed(1), max: MAX_UPLOAD_MB }) : null;
}

/** bytes: Uint8Array of the file; name: its file name. A reason to refuse it, or null. */
export function guardUpload(bytes: Uint8Array, name = '') {
  const big = sizeProblem(bytes.length);
  if (big) return big;
  if (!bytes.length || !headOf(bytes)) return precheck(bytes, name); // "the file is empty"
  const ext = ((/\.([^.]+)$/.exec(name) || [])[1] || '').toLowerCase();
  if (!ext && isOle(bytes)) return tr('import.mpp_xml');
  if (ext) {
    const sig = SIGNATURE[ext];
    if (!sig) return tr(CONTEXT_EXTS.includes(ext) || PHOTO_EXTS.includes(ext) ? 'import.doc_context' : 'parity.import_unsupported', { ext: '.' + ext });
    if (!sig(bytes, headOf(bytes))) return tr('import.guard_signature', { ext: '.' + ext });
  }
  return precheck(bytes, name);
}

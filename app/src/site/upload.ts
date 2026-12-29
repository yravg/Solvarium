// G36 site canvas upload check (C-01, boards SC02 and SC10). Pure. The type is decided by the file CONTENT, never by the name:
// a text file named plan.png is refused. The image stays in the project and is never sent anywhere.
//   kindOf(bytes) -> 'png' | 'jpg' | 'svg' | 'pdf' | null
//   checkUpload({ name, bytes, size?, pages? }) -> { ok: true, kind } | { ok: false, reason: 'empty'|'size'|'type'|'unsafe'|'pages', limit? }
// pages is the page count of a PDF, read by the caller after the type check passes (the page limit is MAX_PAGES = 10).
// An SVG is drawn through an <img>, which does not run scripts, but it is also kept in the project and re-exported, so a script,
// an event handler, a foreignObject or an external reference is refused here rather than trusted later (ASSUMED: refuse, not strip).
export type UploadKind = 'png' | 'jpg' | 'svg' | 'pdf';

export type UploadCheckResult =
  | { ok: true; kind: UploadKind }
  | { ok: false; reason: 'empty' | 'size' | 'type' | 'unsafe' | 'pages'; limit?: number };

export const MAX_BYTES = 8 * 1024 * 1024;
export const MAX_PAGES = 10;

const starts = (b: Uint8Array, sig: readonly number[]): boolean => sig.every((v, i) => b[i] === v);
export function kindOf(bytes?: Uint8Array | null): UploadKind | null {
  if (!bytes || !bytes.length) return null;
  if (starts(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (starts(bytes, [0xff, 0xd8, 0xff])) return 'jpg';
  if (starts(bytes, [0x25, 0x50, 0x44, 0x46])) return 'pdf';
  const head = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, 2048)).replace(/^﻿/, '').trimStart();
  if (/^(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head)) return 'svg';
  return null;
}

const UNSAFE = /<script|<foreignObject|\son[a-z]+\s*=|javascript:|<iframe|<object|<embed|(?:href|src)\s*=\s*["']\s*(?:https?:)?\/\//i;

export function checkUpload({ bytes, size, pages }: { bytes?: Uint8Array | null; size?: number | null; pages?: number | null } = {}): UploadCheckResult {
  const n = size == null ? (bytes ? bytes.length : 0) : size;
  if (!bytes || !bytes.length || !n) return { ok: false, reason: 'empty' };
  if (n > MAX_BYTES) return { ok: false, reason: 'size', limit: MAX_BYTES };
  const kind = kindOf(bytes);
  if (!kind) return { ok: false, reason: 'type' };
  if (kind === 'svg' && UNSAFE.test(new TextDecoder().decode(bytes))) return { ok: false, reason: 'unsafe' };
  if (kind === 'pdf' && pages != null && pages > MAX_PAGES) return { ok: false, reason: 'pages', limit: MAX_PAGES };
  return { ok: true, kind };
}

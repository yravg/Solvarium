// XLG-105..108 PDFcraft extract (board 47): the PDF of a field report read in place. Trust boundary: an imported file. The size is checked
// first (uploadGuard limit) and the header must be %PDF; the text and annotations come from pdf.js (unpdf, loaded only when a PDF is opened).
// The PDF is never edited, flattened or re-saved, so its signatures stay valid.
// probeLayer(bytes) -> 'text' | 'image' | 'mixed' | 'none' (fonts and image XObjects named in the file; ponytail: a font hidden inside an
//   object stream reads as none, upgrade to a pdf.js operator list if that shows up).
// readSignatures(bytes) -> { signatures: [{ field, when, intact, coversToEnd }], unchangedSinceLast }: every /ByteRange signature
//   dictionary; `when` from /M with its UTC offset as signed ('2025-11-24T10:05+06:30'); `intact` = the SHA-256 of the signed byte ranges
//   equals the CMS messageDigest. Integrity only: the signer's certificate chain is not checked.
// readPdf(bytes) -> { pages: [{ words: [{ str, x, y }] }], comments: [{ page, text }] }
//   The signer /Name and the comment author are person names: never read.
// anchorMap(words, profile) -> { anchors, missing, columns, values }: pure, on positional words (x right, y up, PDF points).
//   profile: { anchors: [label], right: { field: label }, table: { headers: [label], rows: [label] }, timelog: label }
// crossCheck(pdfVals, twinVals) -> { equal, rounding, differ, total }; grade(field) -> 'A' | 'B' | 'C'
// ocrPlan({ name, twin, pages: [{ ink, sigBoxes }], zones }) -> { mode, review, dropped, signatures }: the plan for an image-only scan
//   (zones: [{ field, page, box, kind?, text?, confidence?, ink? }]; every value goes to Review, needsConfirmation, for a person to confirm).
// ocrScan(bytes, { name, zones }) -> the plan with OCR values (tesseract.js, browser only, loaded on the first image-only page); OcrUnavailable
//   when the engine, its worker or its language data cannot load (offline, desktop): the caller shows it and goes on without OCR.
import { MAX_UPLOAD_BYTES } from './uploadGuard.ts';

import {
  wasmFieldPdfAnchorMap,
  wasmFieldPdfCrossCheck,
  wasmFieldPdfDespeckle,
  wasmFieldPdfProbe,
} from '../engine/ioWasmBridge.ts';

export type PdfLayerKind = 'text' | 'image' | 'mixed' | 'none';

export interface PdfWord {
  str: string;
  x: number;
  y: number;
}

export interface PdfSignatureInfo {
  field: string;
  when: string | null;
  intact: boolean;
  coversToEnd: boolean;
}

export interface PixelRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface OcrReaderHandle {
  read: (image: any, rect: PixelRect) => Promise<{ text: string; confidence: number }>;
  close?: () => Promise<any> | void;
}

const u8of = (b: Uint8Array | ArrayBuffer | ArrayLike<number>): Uint8Array => (b instanceof Uint8Array ? b : new Uint8Array(b as any));
function guard(bytes: Uint8Array | ArrayBuffer | ArrayLike<number>): Uint8Array {
  const u8 = u8of(bytes);
  if (u8.length > MAX_UPLOAD_BYTES) throw new Error('the PDF is larger than ' + Math.round(MAX_UPLOAD_BYTES / 1048576) + ' MB');
  if (!(u8[0] === 0x25 && u8[1] === 0x50 && u8[2] === 0x44 && u8[3] === 0x46)) throw new Error('not a PDF file');
  return u8;
}
const latin1 = (u8: Uint8Array): string => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000) as unknown as number[]); return s; };

export function probeLayer(bytes: Uint8Array | ArrayBuffer | ArrayLike<number>): PdfLayerKind {
  const u8 = guard(bytes);
  const w = wasmFieldPdfProbe<{ ok: boolean; layer?: PdfLayerKind | null }>(u8);
  if (w?.ok && w.layer) return w.layer;
  const raw = latin1(u8), font = /\/Font\b/.test(raw), img = /\/Subtype\s*\/Image\b/.test(raw);
  return font && img ? 'mixed' : font ? 'text' : img ? 'image' : 'none';
}

const MD_OID = [0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x09, 0x04];
function messageDigest(der: Uint8Array): Uint8Array | null {
  for (let i = 0; i + MD_OID.length + 36 <= der.length; i++) {
    if (!MD_OID.every((b, k) => der[i + k] === b)) continue;
    const j = i + MD_OID.length; // SET { OCTET STRING (32) }
    if (der[j] === 0x31 && der[j + 2] === 0x04 && der[j + 3] === 0x20) return der.subarray(j + 4, j + 36);
  }
  return null;
}
const pdfDate = (s: string | undefined): string | null => { const m = /D:(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(?:\d{2})?(?:([+-])(\d{2})'?(\d{2})'?|Z)?/.exec(s || ''); return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}${m[6] ? m[6] + m[7] + ':' + m[8] : 'Z'}` : null; };

export async function readSignatures(bytes: Uint8Array | ArrayBuffer | ArrayLike<number>): Promise<{ signatures: PdfSignatureInfo[]; unchangedSinceLast: boolean }> {
  const u8 = guard(bytes), raw = latin1(u8), out: PdfSignatureInfo[] = [], re = /\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g;
  for (let m: RegExpExecArray | null; (m = re.exec(raw));) {
    const [a, b, c, d] = m.slice(1, 5).map(Number);
    if (a !== 0 || b > c || c + d > u8.length) { out.push({ field: 'Signature' + (out.length + 1), when: null, intact: false, coversToEnd: false }); continue; }
    const start = raw.lastIndexOf('<<', m.index), end = raw.indexOf('>>', Math.max(c, m.index));
    const dict = raw.slice(start, end < 0 ? raw.length : end);
    const hex = raw.slice(b + 1, c - 1).replace(/[^0-9a-f]/gi, ''), der = new Uint8Array(hex.length >> 1);
    for (let i = 0; i < der.length; i++) der[i] = parseInt(hex.substr(i * 2, 2), 16);
    const signed = new Uint8Array(b + d); signed.set(u8.subarray(0, b)); signed.set(u8.subarray(c, c + d), b);
    const want = messageDigest(der), got = new Uint8Array(await crypto.subtle.digest('SHA-256', signed));
    out.push({ field: 'Signature' + (out.length + 1),
      when: pdfDate((/\/M\s*\(([^)]*)\)/.exec(dict) || [])[1]), intact: !!want && want.every((x, i) => x === got[i]), coversToEnd: c + d === u8.length });
  }
  return { signatures: out, unchangedSinceLast: out.length > 0 && out[out.length - 1].coversToEnd };
}

export async function readPdf(bytes: Uint8Array | ArrayBuffer | ArrayLike<number>, { maxPages = 60 }: { maxPages?: number } = {}): Promise<{ pages: { words: PdfWord[] }[]; comments: { page: number; text: string }[]; numPages: number }> {
  const u8 = guard(bytes);
  const { getDocumentProxy } = await import('unpdf');
  const doc = await getDocumentProxy(new Uint8Array(u8)), pages: { words: PdfWord[] }[] = [], comments: { page: number; text: string }[] = [];
  for (let n = 1; n <= Math.min(doc.numPages, maxPages); n++) {
    const p = await doc.getPage(n), tc = await p.getTextContent();
    pages.push({ words: (tc.items as any[]).filter(i => i.str && i.str.trim()).map(i => ({ str: i.str.trim(), x: Math.round(i.transform[4]), y: Math.round(i.transform[5]) })) });
    for (const a of await p.getAnnotations()) if (a.subtype === 'Text' || a.subtype === 'FreeText') comments.push({ page: n, text: (a.contentsObj && a.contentsObj.str) || '' });
  }
  return { pages, comments, numPages: doc.numPages };
}

const norm = (s: unknown): string => String(s).trim().toUpperCase().replace(/\s+/g, ' ');
const sameLine = (a: PdfWord, b: PdfWord): boolean => Math.abs(a.y - b.y) <= 3;
export function anchorMap(words: PdfWord[], profile: Record<string, any>): { anchors: { label: string; x: number; y: number }[]; missing: string[]; columns: Record<string, number>; values: Record<string, any> } {
  const w = wasmFieldPdfAnchorMap<{ anchors: { label: string; x: number; y: number }[]; missing: string[]; columns: Record<string, number>; values: Record<string, any> }>(words, profile);
  if (w && Array.isArray(w.anchors)) return w;
  const find = (label: string) => words.find(w => norm(w.str) === norm(label)) || null;
  const anchors: { label: string; x: number; y: number }[] = [], missing: string[] = [];
  for (const l of profile.anchors || []) { const w = find(l); if (w) anchors.push({ label: l, x: w.x, y: w.y }); else missing.push(l); }
  const values: Record<string, any> = {};
  for (const [field, label] of Object.entries(profile.right || {}) as [string, string][]) {
    const w = find(label);
    const v = w && words.filter(o => o !== w && sameLine(o, w) && o.x > w.x).sort((p, q) => p.x - q.x)[0];
    values[field] = v ? v.str : null;
  }
  const columns: Record<string, number> = {};
  if (profile.table) {
    const heads = (profile.table.headers as string[]).map(h => ({ h, w: find(h) })).filter((c): c is { h: string; w: PdfWord } => !!c.w);
    for (const c of heads) columns[c.h] = c.w.x;
    for (const r of profile.table.rows as string[]) {
      const lab = find(r); if (!lab) continue;
      const cells = words.filter(o => o !== lab && sameLine(o, lab) && o.x > lab.x);
      values[r] = heads.map(c => { const hit = cells.filter(o => Math.abs(o.x - c.w.x) < 40).sort((p, q) => Math.abs(p.x - c.w.x) - Math.abs(q.x - c.w.x))[0]; return hit ? hit.str : null; });
    }
  }
  if (profile.timelog) {
    const t = find(profile.timelog), rows: { from: string; to: string; text: string }[] = [];
    if (t) {
      const below = words.filter(o => o.y < t.y && /^\d{2}:\d{2}$/.test(o.str)).sort((p, q) => q.y - p.y || p.x - q.x);
      const lines: PdfWord[][] = []; for (const w of below) { const l = lines.find(L => sameLine(L[0], w)); if (l) l.push(w); else lines.push([w]); }
      for (const l of lines) if (l.length >= 2) rows.push({ from: l[0].str, to: l[1].str, text: words.filter(o => sameLine(o, l[0]) && o.x > l[1].x && !/^\d+(\.\d+)?$/.test(o.str)).map(o => o.str).join(' ') });
    }
    values.timelog = rows;
  }
  return { anchors, missing, columns, values };
}

const num = (v: unknown): number | null => { const s = String(v == null ? '' : v).replace(/,/g, '').trim(); return s !== '' && isFinite(+s) ? +s : null; };
export function crossCheck(pdfVals: Record<string, any>, twinVals: Record<string, any>): { equal: number; rounding: number; differ: number; total: number } {
  const w = wasmFieldPdfCrossCheck<{ equal: number; rounding: number; differ: number; total: number }>(pdfVals, twinVals);
  if (w && typeof w.total === 'number') return w;
  let equal = 0, rounding = 0, differ = 0;
  for (const k of Object.keys(twinVals)) {
    const a = pdfVals[k], b = twinVals[k], na = num(a), nb = num(b);
    if (na != null && nb != null) {
      if (na === nb) equal++;
      else { const dp = (String(a).split('.')[1] || '').length; if (Math.round(nb * 10 ** dp) / 10 ** dp === na) rounding++; else differ++; }
    } else if (norm(a ?? '') === norm(b ?? '')) equal++; else differ++;
  }
  return { equal, rounding, differ, total: Object.keys(twinVals).length };
}
/** A automatic; B automatic and a person confirms (format drift, rounding against the twin, read from text only); C OCR or manual */
export function grade({ source, drift, rounding }: { source?: string; drift?: boolean; rounding?: boolean }): 'A' | 'B' | 'C' {
  if (source === 'ocr' || source === 'manual') return 'C';
  return drift || rounding || source === 'file name' ? 'B' : 'A';
}

export const BLANK_INK = 0.002, SIG_INK = 0.01;
const clean = (s: unknown): string => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
export function ocrPlan({ name, twin, pages = [], zones = [] }: { name?: string; twin?: unknown; pages?: Record<string, any>[]; zones?: Record<string, any>[] }): { mode: string; review: Record<string, any>[]; dropped: number; signatures: number } {
  if (twin) return { mode: 'twin', review: [], dropped: 0, signatures: 0 };
  const blank = (n: number | undefined) => !!(n && pages[n - 1] && pages[n - 1].ink < BLANK_INK);
  const dropped = pages.filter(p => p.ink < BLANK_INK).length;
  const signatures = pages.reduce((s, p) => s + (p.sigBoxes || 0), 0) + zones.filter(z => z.kind === 'signature' && !blank(z.page) && (z.ink || 0) >= SIG_INK).length;
  const review: Record<string, any>[] = zones.filter(z => z.kind !== 'signature' && !blank(z.page))
    .map(z => ({ field: z.field || z, page: z.page || null, value: clean(z.text) || null, confidence: z.confidence == null ? null : Math.round(z.confidence), source: 'ocr', needsConfirmation: true }));
  const coa = /\b(C\d{4,5})\b/.exec(name || '');
  if (/coa/i.test(name || '') && coa) review.push({ field: 'CoA number', value: coa[1], source: 'file name', needsConfirmation: true });
  return { mode: zones.length ? 'ocr' : 'name', review, dropped, signatures };
}

/** share of dark pixels (luminance < below, default 128) of an RGBA buffer, inside rect { left, top, width, height } (default the whole image) */
export function inkOf(rgba: ArrayLike<number>, w: number, h: number, rect: PixelRect = { left: 0, top: 0, width: w, height: h }, below = 128): number {
  const x0 = Math.max(0, rect.left), y0 = Math.max(0, rect.top), x1 = Math.min(w, rect.left + rect.width), y1 = Math.min(h, rect.top + rect.height);
  let dark = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * w + x) * 4;
    if (0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2] < below && rgba[i + 3] > 0) dark++;
  }
  const n = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  return n ? dark / n : 0;
}
/** zone box [x, y, w, h] as page fractions (top left origin) -> pixel rect */
export const rectOf = (box: readonly number[], w: number, h: number): PixelRect => ({ left: Math.round(box[0] * w), top: Math.round(box[1] * h), width: Math.max(1, Math.round(box[2] * w)), height: Math.max(1, Math.round(box[3] * h)) });
// shortcut: no zone map per form template yet, so a scan without one is read as one text zone per page; add maps when templates are agreed
export const zonesFor = (n: number, map?: Record<string, any>[]): Record<string, any>[] => (map && map.length ? map : Array.from({ length: n }, (_, i) => ({ field: 'page ' + (i + 1) + ' text', page: i + 1, box: [0, 0, 1, 1] })));

/** OCR not available (engine, worker or language data could not load): the import goes on without it */
export class OcrUnavailable extends Error {}

/** where the engine loads its worker, core and English data: this origin only (app/public/ocr/, built by scripts/ocr-assets.mjs from
 *  scripts/ocr.pin.json), never a CDN; a real worker URL, not a blob, so the server can give it its own content policy */
export function ocrPaths(base?: string | null): { workerPath: string; corePath: string; langPath: string; workerBlobURL: boolean; gzip: boolean } {
  let b = base; if (b == null) { try { b = ((import.meta as any).env && (import.meta as any).env.BASE_URL) || '/'; } catch { b = '/'; } }
  return { workerPath: b + 'ocr/worker.min.js', corePath: b + 'ocr/', langPath: b + 'ocr/', workerBlobURL: false, gzip: true };
}

// tesseract.js is loaded here, on the first image-only page, never in the main bundle; it fetches its worker and English data the first time
export async function tesseractReader(langs = 'eng'): Promise<OcrReaderHandle> {
  let worker: any;
  try {
    const T: any = await import('tesseract.js');
    // a stalled download (offline, blocked by a content policy) gives up after a minute instead of leaving the import busy
    worker = await Promise.race([(T.createWorker || T.default.createWorker)(langs, 1, ocrPaths()), new Promise((_, no) => setTimeout(() => no(new Error('no answer in 60 s')), 60000))]);
  } catch (e: any) { throw new OcrUnavailable('the OCR engine could not load its worker or language data from /ocr/ (' + ((e && e.message) || e) + ')'); }
  return {
    read: async (image: any, rect: PixelRect) => { const { data } = await worker.recognize(image, { rectangle: rect }); return { text: data.text, confidence: data.confidence }; },
    close: () => worker.terminate(),
  };
}

// pdf.js (unpdf) renders each page to a canvas in this browser; the pixels stay on this computer
async function renderPages(u8: Uint8Array, { maxPages = 60, scale = 2 }: { maxPages?: number; scale?: number } = {}): Promise<{ width: number; height: number; rgba: Uint8ClampedArray; image: HTMLCanvasElement }[]> {
  if (typeof document === 'undefined') throw new OcrUnavailable('OCR runs in the browser only');
  const { getDocumentProxy } = await import('unpdf');
  const doc = await getDocumentProxy(new Uint8Array(u8)), out: { width: number; height: number; rgba: Uint8ClampedArray; image: HTMLCanvasElement }[] = [];
  for (let n = 1; n <= Math.min(doc.numPages, maxPages); n++) {
    const p = await doc.getPage(n), vp = p.getViewport({ scale }), c = document.createElement('canvas');
    c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await (p.render({ canvasContext: ctx, viewport: vp } as any)).promise;
    out.push({ width: c.width, height: c.height, rgba: ctx.getImageData(0, 0, c.width, c.height).data, image: c });
  }
  return out;
}

/** ocrScan(bytes, { name, zones, render, reader }) -> ocrPlan with the recognised values: blank pages dropped, signature zones measured
 *  for ink only (never read), every other zone recognised and sent to Review to confirm. render / reader are swapped in by the tests. */
export async function ocrScan(bytes: Uint8Array | ArrayBuffer | ArrayLike<number>, { name, zones, render = renderPages, reader = tesseractReader }: { name?: string; zones?: Record<string, any>[]; render?: (u8: Uint8Array) => Promise<any[]>; reader?: () => Promise<OcrReaderHandle> } = {}): Promise<{ mode: string; review: Record<string, any>[]; dropped: number; signatures: number; pages: number }> {
  const shots = await render(guard(bytes)), pages = shots.map(s => ({ ink: inkOf(s.rgba, s.width, s.height) })), out: Record<string, any>[] = [];
  let rd: OcrReaderHandle | null = null;
  try {
    for (const z of zonesFor(shots.length, zones)) {
      const s = shots[(z.page || 1) - 1];
      if (!s || pages[(z.page || 1) - 1].ink < BLANK_INK) { out.push(z); continue; }
      const r = rectOf(z.box || [0, 0, 1, 1], s.width, s.height);
      if (z.kind === 'signature') { out.push({ ...z, ink: inkOf(s.rgba, s.width, s.height, r) }); continue; }
      rd = rd || await reader();
      out.push({ ...z, ...(await rd.read(s.image, r)) });
    }
  } finally { if (rd && rd.close) await rd.close(); }
  return { ...ocrPlan({ name, pages, zones: out }), pages: pages.length };
}

/** a copy of the page with speckle removed: a dark pixel (luminance < 160) with at most 4 dark pixels in its 3 x 3 block, itself included,
 *  becomes white. Dots and 2 x 2 specks go; a printed stroke keeps its body (it can thin hairlines, so it is only a second reading). */
export function despeckle(rgba: ArrayLike<number>, w: number, h: number): Uint8ClampedArray {
  const u8 = rgba instanceof Uint8Array ? rgba : new Uint8Array(rgba);
  const res = wasmFieldPdfDespeckle(u8, w, h);
  if (res && res.length === u8.length) return new Uint8ClampedArray(res);
  const dark = new Uint8Array(w * h), out = new Uint8ClampedArray(rgba);
  for (let p = 0, i = 0; p < w * h; p++, i += 4) dark[p] = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2] < 160 ? 1 : 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!dark[y * w + x]) continue;
    let n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < h && xx >= 0 && xx < w) n += dark[yy * w + xx]; }
    if (n <= 4) { const i = (y * w + x) * 4; out[i] = out[i + 1] = out[i + 2] = 255; }
  }
  return out;
}
// the cleaned page as something the engine reads: a canvas in the browser; the plain pixels elsewhere (the tests' stand-in reader)
function imageOf(rgba: Uint8ClampedArray, w: number, h: number): HTMLCanvasElement | { rgba: Uint8ClampedArray; width: number; height: number } {
  if (typeof document === 'undefined') return { rgba, width: w, height: h };
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d')!.putImageData(new ImageData(rgba as any, w, h), 0, 0);
  return c;
}
const FAINT = 200; // a weak photocopy prints grey, lighter than the 128 line the signature and blank-zone checks use
export const OCR_LOW = 70; // a page under this mean confidence is named, so its figures get checked against the page
/** ocrText(bytes, { maxChars, render, reader }) -> { pages, text, truncated, ocr: { confidence, lowPages } }: the whole text of a scan as
 *  "[page N] ..." blocks (the shape io/pdfText.js gives for a text layer), blank pages skipped. Throws when nothing readable is found. */
export async function ocrText(bytes: Uint8Array | ArrayBuffer | ArrayLike<number>, { maxChars = 24000, render = renderPages, reader = tesseractReader }: { maxChars?: number; render?: (u8: Uint8Array) => Promise<any[]>; reader?: () => Promise<OcrReaderHandle> } = {}): Promise<{ pages: number; text: string; truncated: boolean; ocr: { confidence: number; lowPages: number[] } }> {
  const shots = await render(guard(bytes)), conf: number[] = [], lowPages: number[] = [];
  let rd: OcrReaderHandle | null = null, out = '', truncated = false;
  try {
    for (let i = 0; i < shots.length && !truncated; i++) {
      const s = shots[i];
      if (inkOf(s.rgba, s.width, s.height, undefined, FAINT) < BLANK_INK) continue; // blank: nothing darker than light grey
      rd = rd || await reader();
      const rect: PixelRect = { left: 0, top: 0, width: s.width, height: s.height };
      let r = await rd.read(s.image, rect);
      if ((r.confidence || 0) < OCR_LOW) { // a weak page: read a despeckled copy too and keep the more confident reading
        const r2 = await rd.read(imageOf(despeckle(s.rgba, s.width, s.height), s.width, s.height), rect);
        if ((r2.confidence || 0) > (r.confidence || 0)) r = r2;
      }
      const t = String(r.text || '').split(/\r?\n/).map(clean).filter(Boolean).join('\n'); // one line per printed line, as io/pdfText.js keeps them (WF-T21)
      if (!t) continue;
      conf.push(r.confidence || 0); if ((r.confidence || 0) < OCR_LOW) lowPages.push(i + 1);
      const block = '[page ' + (i + 1) + '] ' + t + '\n';
      if (out.length + block.length > maxChars) { out += block.slice(0, Math.max(0, maxChars - out.length)); truncated = true; } else out += block;
    }
  } finally { if (rd && rd.close) await rd.close(); }
  if (!out.trim()) throw new Error('the scan has no readable text');
  return { pages: shots.length, text: out.trim(), truncated, ocr: { confidence: Math.round(conf.reduce((a, b) => a + b, 0) / conf.length), lowPages } };
}

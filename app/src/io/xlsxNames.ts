// XLG-3 Name Manager entries follow their bars when the Gantt sheet is rewritten (port target RS-XLG.2, `remapNames` only;
// the workbook.xml glue below stays JS).
//   remapNames({ names, sheet, oldSpans, newSpans }) -> { names: [{ name, ref }], moved, kept, orphans: [{ name, ref, reason }] }
// Input:  names = [{ name, ref }] in workbook order (ref = the formula text, XML-unescaped); sheet = the Gantt sheet's name;
//         oldSpans / newSpans = [{ key, row, col, colEnd }] (1-based row and column numbers of a bar's merge; key = activity id).
// A name whose ref is one cell of `sheet` (sheet name compared without ASCII case, `$` kept as written) inside an old span moves to the
// top-left cell of the span with the same key in newSpans; a span missing from newSpans makes the name an orphan (old ref kept,
// reason 'bar not written'). Any other name is kept as is. moved = refs changed, kept = names - moved - orphans.
//   parseDefinedNames(workbookXml) -> [{ name, ref, localSheetId }]   in document order
//   patchWorkbookXml(workbookXml, refs) -> workbookXml                  refs[k] replaces the k-th definedName's text; sets fullCalcOnLoad="1"

import { wasmXlsxNamesParse, wasmXlsxNamesPatch, wasmXlsxNamesRemap } from '../engine/ioWasmBridge.ts';

export interface NamedRef {
  name: string;
  ref: string;
}

export interface DefinedNameEntry extends NamedRef {
  localSheetId: number | null;
}

export interface BarSpan {
  key: string;
  row: number;
  col: number;
  colEnd: number;
}

export interface OrphanNamedRef extends NamedRef {
  reason: string;
}

export interface RemapNamesInput {
  names: NamedRef[];
  sheet: string;
  oldSpans: BarSpan[];
  newSpans: BarSpan[];
}

export interface RemapNamesResult {
  names: NamedRef[];
  moved: number;
  kept: number;
  orphans: OrphanNamedRef[];
}

const CELL = /^(?:'((?:[^']|'')+)'|([^'!]+))!(\$?)([A-Z]{1,3})(\$?)([1-9]\d*)$/;
const colIdx = (s: string): number => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
const low = (s: string): string => s.replace(/[A-Z]/g, (c) => c.toLowerCase());
const colName = (n: number): string => { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

export function remapNames({ names, sheet, oldSpans, newSpans }: RemapNamesInput): RemapNamesResult {
  const w = wasmXlsxNamesRemap<RemapNamesResult>({ names, sheet, oldSpans, newSpans });
  if (w) return w;
  const target = low(sheet);
  const fresh = new Map(newSpans.map((s) => [s.key, s]));
  const out: NamedRef[] = [];
  const orphans: OrphanNamedRef[] = [];
  let moved = 0;
  for (const n of names) {
    const m = CELL.exec(n.ref);
    const sh = m ? (m[1] != null ? m[1].replace(/''/g, "'") : m[2]) : null;
    const row = m ? +m[6] : null;
    const col = m ? colIdx(m[4]) : null;
    const old = m && sh != null && row != null && col != null && low(sh) === target
      ? oldSpans.find((s) => s.row === row && s.col <= col && col <= s.colEnd)
      : null;
    if (!old || !m) { out.push({ name: n.name, ref: n.ref }); continue; }
    const now = fresh.get(old.key);
    if (!now) { orphans.push({ name: n.name, ref: n.ref, reason: 'bar not written' }); out.push({ name: n.name, ref: n.ref }); continue; }
    const ref = n.ref.slice(0, n.ref.length - (m[3] + m[4] + m[5] + m[6]).length) + m[3] + colName(now.col) + m[5] + now.row;
    if (ref !== n.ref) moved++;
    out.push({ name: n.name, ref });
  }
  return { names: out, moved, kept: names.length - moved - orphans.length, orphans };
}

const XML_ENTITY: Record<string, string> = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };
const unxml = (s: string): string => s.replace(/&(lt|gt|quot|apos|amp);/g, (_, e: string) => XML_ENTITY[e] ?? e);
const xml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const DN = /<definedName\b([^>]*?)(?:\/>|>([\s\S]*?)<\/definedName>)/g;

export function parseDefinedNames(wb: string): DefinedNameEntry[] {
  const w = wasmXlsxNamesParse<DefinedNameEntry[]>(wb);
  if (w) return w;
  return [...wb.matchAll(DN)].map((m) => {
    const ls = /\blocalSheetId="(\d+)"/.exec(m[1]);
    return { name: unxml((/\bname="([^"]*)"/.exec(m[1]) || ['', ''])[1]), ref: unxml(m[2] || ''), localSheetId: ls ? +ls[1] : null };
  });
}

export function patchWorkbookXml(wb: string, refs: ReadonlyArray<string | null | undefined>): string {
  const w = wasmXlsxNamesPatch(wb, refs.map((r) => (r == null ? null : r)));
  if (w !== null) return w;
  let k = 0;
  let out = wb.replace(DN, (all, attrs: string) => { const r = refs[k++]; return r == null ? all : `<definedName${attrs}>${xml(r)}</definedName>`; });
  if (/<calcPr\b/.test(out)) out = out.replace(/<calcPr\b([^>]*?)(\/?)>/, (_, a: string, sl: string) => `<calcPr${a.replace(/\s*\bfullCalcOnLoad="[^"]*"/, '')} fullCalcOnLoad="1"${sl}>`);
  else if (out.includes('</definedNames>')) out = out.replace('</definedNames>', '</definedNames><calcPr fullCalcOnLoad="1"/>');
  else out = out.replace('</sheets>', '</sheets><calcPr fullCalcOnLoad="1"/>');
  return out;
}

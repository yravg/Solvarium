// Spider layout file .scnf (P6BP-237, Spider Mode SM-010). Pure: no DOM, no storage.
//
// Grammar. ASSUMED until scnf-grammar.md (REA pass 2026-11-07, outside the repo) is reachable here: a .scnf holds one Mode Source, the same
// XML-like text the .sprj `layouts` table keeps and io/spiderModes.ts already reads:
//   <Version>2</Version><ConfName>name</ConfName><Project><GantAct><Columns2>field width flag ...</Columns2><Filter>..</Filter><Sort>..</Sort>
//   <ScaleUnit>s/px</ScaleUnit><ScaleBegin>unix s</ScaleBegin><ScaleEnd>unix s</ScaleEnd><CurStruct>..</CurStruct><Diags>..</Diags></GantAct></Project>
// Bytes: UTF-8 (with or without BOM) or UTF-16 LE / BE (BOM, or a NUL in every other byte); written as UTF-8 without BOM.
//
//   decodeScnf(bytes)                       Uint8Array | ArrayBuffer | string -> string
//   readScnf(text, fileName)                -> { ok: true, name, mode, report } | { ok: false, error }
//                                              mode = an io/spiderModes.ts Mode ({ code, name, gantt, panes, unknownBits }) plus `source`, the file text,
//                                              so saving it again writes the same layout back (panes included)
//   ganttOfSettings(settings)               Gantt settings (analysis/gantt/settings.js: fieldCols, zoom, rangeFrom, rangeTo) -> a Mode's gantt part
//   writeScnf({ name, gantt, source })      -> .scnf text. With `source` (a Mode read from Spider): that text with the new name. Else the Gantt part
//                                              is written; panes are not (a pane description does not map back to Spider's Diag bits)
// Refusals: nothing throws; a file over MAX_BYTES or without a Gantt layout is refused with its reason.
import { importModes, type SpiderGanttConfig, type SpiderMode, type SpiderModeReport } from './spiderModes.ts';
import { ZOOM_PPD } from '../analysis/gantt/settings.js';

import { wasmScnfDecode, wasmScnfRead, wasmScnfWrite } from '../engine/ioWasmBridge.ts';

export const MAX_BYTES = 5 * 1024 * 1024;
const FIXED = ['Name', 'Code'] as const; // the Gantt table always shows them; Spider's own files list them first

export type ScnfBytesInput = Uint8Array | ArrayBuffer | ArrayLike<number> | string | null | undefined;

export interface ScnfMode extends SpiderMode {
  source: string;
}

export type ScnfReadResult =
  | { ok: true; name: string; mode: ScnfMode; report: SpiderModeReport[] }
  | { ok: false; error: string };

export interface GanttSettingsInput {
  fieldCols?: string[];
  zoom?: string;
  rangeFrom?: string;
  rangeTo?: string;
}

export interface WriteScnfInput {
  name?: string;
  gantt?: Partial<SpiderGanttConfig> | null;
  source?: string | null;
}

export function decodeScnf(bytes: ScnfBytesInput): string {
  if (typeof bytes === 'string') return bytes.replace(/^\uFEFF/, '');
  const b = bytes instanceof Uint8Array ? bytes : bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : new Uint8Array(bytes || []);
  const w = wasmScnfDecode(b);
  if (w !== null) return w;
  const le = (b[0] === 0xFF && b[1] === 0xFE) || (b.length > 3 && b[0] !== 0 && b[1] === 0 && b[3] === 0);
  const be = (b[0] === 0xFE && b[1] === 0xFF) || (b.length > 3 && b[0] === 0 && b[1] !== 0 && b[2] === 0);
  const enc = le ? 'utf-16le' : be ? 'utf-16be' : 'utf-8';
  return new TextDecoder(enc).decode(b).replace(/^\uFEFF/, '');
}

const esc = (s: unknown): string => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unesc = (s: unknown): string => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const baseName = (f: unknown): string => String(f || '').replace(/^.*[\\/]/, '').replace(/\.(scnf|stc)$/i, '').trim();

export function readScnf(text: unknown, fileName?: string): ScnfReadResult {
  const s = typeof text === 'string' ? text : '';
  const w = wasmScnfRead<ScnfReadResult>(s, fileName || '');
  if (w) return w;
  if (s.length > MAX_BYTES) return { ok: false, error: 'too large' };
  if (!/<GantAct>/.test(s)) return { ok: false, error: 'no Gantt layout (GantAct)' };
  const conf = /<ConfName>([\s\S]*?)<\/ConfName>/.exec(s), name = (conf && unesc(conf[1]).trim()) || baseName(fileName) || 'Layout';
  const { modes, report } = importModes([{ Code: name, Name: name, Source: s }]);
  if (!modes.length) return { ok: false, error: (report[0] && report[0].result) || 'no Gantt layout' };
  return { ok: true, name, mode: { ...modes[0], source: s }, report };
}

const isoSec = (iso: unknown): number | null => { const t = Date.parse(String(iso || '') + 'T00:00:00Z'); return Number.isFinite(t) ? Math.round(t / 1000) : null; };

export function ganttOfSettings(st: GanttSettingsInput = {}): SpiderGanttConfig {
  const fixedSet: ReadonlyArray<string> = FIXED;
  const cols = [...FIXED, ...(Array.isArray(st.fieldCols) ? st.fieldCols : []).filter(f => /^\S{1,64}$/.test(String(f)) && !fixedSet.includes(f))];
  const ppd = st.zoom ? (ZOOM_PPD as Record<string, number>)[st.zoom] : undefined;
  return { columns: cols.map(field => ({ field, width: 100, flag: -1 })), filters: [], sort: null, scale: { unit: ppd ? Math.round(86400 / ppd) : null, begin: isoSec(st.rangeFrom), end: isoSec(st.rangeTo) } };
}

export function writeScnf({ name, gantt, source }: WriteScnfInput = {}): string {
  const w = wasmScnfWrite({ name, gantt, source });
  if (w !== null) return w;
  const nm = esc(String(name || 'Layout').trim() || 'Layout');
  if (typeof source === 'string' && /<GantAct>/.test(source)) {
    return /<ConfName>[\s\S]*?<\/ConfName>/.test(source) ? source.replace(/<ConfName>[\s\S]*?<\/ConfName>/, '<ConfName>' + nm + '</ConfName>') : '<ConfName>' + nm + '</ConfName>' + source;
  }
  const g = gantt || {}, sc: Partial<SpiderGanttConfig['scale']> = g.scale || {}, num = (v: number | null | undefined): string => (Number.isFinite(v) ? '' + v : '');
  const cols = (Array.isArray(g.columns) ? g.columns : []).map(c => [c.field, Number(c.width) || 100, Number.isFinite(c.flag) ? c.flag : -1].join(' ')).join(' ');
  const opt = (tag: string, v: string | null | undefined): string => (v ? '<' + tag + '>' + esc(v) + '</' + tag + '>' : '');
  return '<Version>2</Version><ConfName>' + nm + '</ConfName><Project><GantAct>'
    + '<Columns2>' + esc(cols) + (cols ? ' ' : '') + '</Columns2>' + opt('Filter', (g.filters || [])[0]) + opt('Sort', g.sort)
    + '<ScaleUnit>' + num(sc.unit) + '</ScaleUnit><ScaleBegin>' + num(sc.begin) + '</ScaleBegin><ScaleEnd>' + num(sc.end) + '</ScaleEnd>'
    + '<Diags><DiagsNum>0</DiagsNum></Diags></GantAct></Project>';
}

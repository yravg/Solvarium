import type { SpiderGanttConfig, SpiderMode, SpiderModeReport } from './spiderModes.ts';
import { ZOOM_PPD } from '../analysis/gantt/settings.js';
import { requireIoWasm, wasmScnfDecode, wasmScnfRead, wasmScnfWrite } from '../engine/ioWasmBridge.ts';

export const MAX_BYTES = 5 * 1024 * 1024;
const FIXED = ['Name', 'Code'] as const;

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
  return requireIoWasm('decodeScnf', wasmScnfDecode(b));
}

export function readScnf(text: unknown, fileName?: string): ScnfReadResult {
  const s = typeof text === 'string' ? text : '';
  return requireIoWasm('readScnf', wasmScnfRead<ScnfReadResult>(s, fileName || ''));
}

const isoSec = (iso: unknown): number | null => { const t = Date.parse(String(iso || '') + 'T00:00:00Z'); return Number.isFinite(t) ? Math.round(t / 1000) : null; };

export function ganttOfSettings(st: GanttSettingsInput = {}): SpiderGanttConfig {
  const fixedSet: ReadonlyArray<string> = FIXED;
  const cols = [...FIXED, ...(Array.isArray(st.fieldCols) ? st.fieldCols : []).filter(f => /^\S{1,64}$/.test(String(f)) && !fixedSet.includes(f))];
  const ppd = st.zoom ? (ZOOM_PPD as Record<string, number>)[st.zoom] : undefined;
  return { columns: cols.map(field => ({ field, width: 100, flag: -1 })), filters: [], sort: null, scale: { unit: ppd ? Math.round(86400 / ppd) : null, begin: isoSec(st.rangeFrom), end: isoSec(st.rangeTo) } };
}

export function writeScnf({ name, gantt, source }: WriteScnfInput = {}): string {
  return requireIoWasm('writeScnf', wasmScnfWrite({ name, gantt, source }));
}

// Standards as Rules in the app (F137-F139): the tenant's library kept in the user's storage (api.prefs('F137')), and the .solstd sharing file.
// state = { user, custom: [standard] (edited or imported, replace the demo standard of the same id + version), pins: [pin], metrics: { scheme: [name] } }
// The library is the synthetic demo (analysis/xlg/rulesDemo.js) with the tenant's own changes on top; other tenants' standards are never listed.
// .solstd = a zip of standard.json (rulesStd.toSolstd) and a read-only workbook with the sheets Rules, Bindings and Tests. An import is read
// through io/safeZip.js (size caps) and rulesStd.fromSolstd (validated flat copy owned by the importing tenant).
import { strToU8, strFromU8, zipSync } from 'fflate';
import { writeXlsx } from '../../analysis/quality/xlsx.ts';
import { safeUnzip } from '../../io/safeZip.ts';
import { toSolstd, fromSolstd } from '../../analysis/xlg/rulesStd.ts';
import { LIBRARY, PINS, SCHEMES } from '../../analysis/xlg/rulesDemo.ts';
import { buildCore } from './xlgRules.js';

export const TENANT = 'Contractor A';
export const USERS: string[] = ['planning lead', 'contracts engineer', 'Operator B planning', 'project planner'];

export interface XlgStandardRef {
  id: string;
  version: string;
  name: string;
  level: string;
  tenant: string;
  effective: string;
  owner: string;
  [key: string]: unknown;
}

export interface XlgRulesState {
  user: string;
  custom?: XlgStandardRef[];
  pins?: unknown[];
  metrics?: Record<string, string[]>;
  [key: string]: unknown;
}

export interface PrefsBucket {
  get: <T = unknown>(key: string, fallback: T) => T;
  set: (key: string, value: unknown) => unknown;
}

const key = (s: { id: string; version: string | number }): string => s.id + '@' + s.version;

export function loadState(pf: PrefsBucket | unknown): XlgRulesState {
  const bucket = pf as PrefsBucket;
  const s = (bucket.get('state', null) || {}) as Partial<XlgRulesState>;
  return {
    user: USERS.includes(s.user || '') ? (s.user as string) : USERS[0],
    custom: Array.isArray(s.custom) ? s.custom : [],
    pins: Array.isArray(s.pins) ? s.pins : (PINS as unknown[]),
    metrics: s.metrics && typeof s.metrics === 'object' ? s.metrics : {},
  };
}
export const saveState = (pf: PrefsBucket | unknown, state: XlgRulesState): unknown => (pf as PrefsBucket).set('state', state);

/** the demo library with the tenant's edited and imported standards in place */
export function libraryOf(state: XlgRulesState): XlgStandardRef[] {
  const custom = state.custom || [];
  const mine = new Map(custom.map((s) => [key(s), s]));
  const demo = LIBRARY as unknown as XlgStandardRef[];
  return [...demo.map((s) => mine.get(key(s)) || s), ...custom.filter((s) => !demo.some((d) => key(d) === key(s)))];
}
export const withStd = (state: XlgRulesState, std: XlgStandardRef | unknown): XlgRulesState => {
  const rec = std as XlgStandardRef;
  return { ...state, custom: [...(state.custom || []).filter((s) => key(s) !== key(rec)), rec] };
};

export function coreOf(state: XlgRulesState): unknown {
  const schemes = Object.fromEntries(Object.entries(SCHEMES as Record<string, string[]>).map(([k, v]) => [k, [...v, ...((state.metrics || {})[k] || []).filter((m) => !v.includes(m))]]));
  return buildCore(schemes);
}
export const addMetric = (state: XlgRulesState, scheme: string, metric: string): XlgRulesState =>
  ({ ...state, metrics: { ...state.metrics, [scheme]: [...new Set([...((state.metrics || {})[scheme] || []), metric])] } });

const cell = (v: unknown): string | number | boolean => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : (v as string | number | boolean));
export const solstdName = (std: { name: string; version: string | number }): string => `${std.name.replace(/[^A-Za-z0-9]+/g, '_')}_v${std.version}.solstd`;

export function solstdZip(lib: unknown, std: XlgStandardRef): Uint8Array {
  const j = toSolstd(lib as never, std as never) as unknown as {
    rules: Array<{ id: string; section: string; label: string; value: unknown; unit: string; range: unknown; clause?: string }>;
    bindings: Array<{ id: string; rule?: string; engine: string; value: unknown; source?: string }>;
    tests: Array<{ id: string; kind: string; input: unknown; expected: unknown; note?: string }>;
  };
  const xlsx = writeXlsx([
    { name: 'Rules', rows: [['ID', 'Section', 'Rule', 'Value', 'Unit', 'Range', 'Clause'], ...j.rules.map((r) => [r.id, r.section, r.label, cell(r.value), r.unit, cell(r.range), r.clause || ''])] },
    { name: 'Bindings', rows: [['ID', 'Rule', 'Engine', 'Setting', 'Source'], ...j.bindings.map((b) => [b.id, b.rule || '', b.engine, cell(b.value), b.source || ''])] },
    { name: 'Tests', rows: [['ID', 'Kind', 'Input', 'Expected', 'Note'], ...j.tests.map((v) => [v.id, v.kind, cell(v.input), cell(v.expected), v.note || ''])] },
  ]);
  return zipSync({ 'standard.json': strToU8(JSON.stringify(j, null, 1)), [solstdName(std).replace(/\.solstd$/, '.xlsx')]: xlsx }, { level: 6 });
}
export function readSolstd(bytes: Uint8Array, tenant: string, user: string): unknown {
  const parts = safeUnzip(bytes, { maxMB: 16 }) as Record<string, Uint8Array>;
  if (!parts['standard.json']) throw new Error('not a .solstd file: standard.json is missing');
  let obj: unknown;
  try { obj = JSON.parse(strFromU8(parts['standard.json'])); } catch { throw new Error('standard.json is not valid JSON'); }
  return fromSolstd(obj as never, tenant, user);
}

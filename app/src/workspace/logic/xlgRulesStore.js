// Standards as Rules in the app (F137-F139): the tenant's library kept in the user's storage (api.prefs('F137')), and the .solstd sharing file.
// state = { user, custom: [standard] (edited or imported, replace the demo standard of the same id + version), pins: [pin], metrics: { scheme: [name] } }
// The library is the synthetic demo (analysis/xlg/rulesDemo.js) with the tenant's own changes on top; other tenants' standards are never listed.
// .solstd = a zip of standard.json (rulesStd.toSolstd) and a read-only workbook with the sheets Rules, Bindings and Tests. An import is read
// through io/safeZip.js (size caps) and rulesStd.fromSolstd (validated flat copy owned by the importing tenant).
import { strToU8, strFromU8, zipSync } from 'fflate';
import { writeXlsx } from '../../analysis/quality/xlsx.js';
import { safeUnzip } from '../../io/safeZip.js';
import { toSolstd, fromSolstd } from '../../analysis/xlg/rulesStd.js';
import { LIBRARY, PINS, SCHEMES } from '../../analysis/xlg/rulesDemo.js';
import { buildCore } from './xlgRules.js';

export const TENANT = 'Contractor A';
export const USERS = ['planning lead', 'contracts engineer', 'Operator B planning', 'project planner'];
const key = (s) => s.id + '@' + s.version;

export function loadState(pf) {
  const s = pf.get('state', null) || {};
  return { user: USERS.includes(s.user) ? s.user : USERS[0], custom: Array.isArray(s.custom) ? s.custom : [], pins: Array.isArray(s.pins) ? s.pins : PINS, metrics: s.metrics && typeof s.metrics === 'object' ? s.metrics : {} };
}
export const saveState = (pf, state) => pf.set('state', state);

/** the demo library with the tenant's edited and imported standards in place */
export function libraryOf(state) {
  const mine = new Map(state.custom.map((s) => [key(s), s]));
  return [...LIBRARY.map((s) => mine.get(key(s)) || s), ...state.custom.filter((s) => !LIBRARY.some((d) => key(d) === key(s)))];
}
export const withStd = (state, std) => ({ ...state, custom: [...state.custom.filter((s) => key(s) !== key(std)), std] });
export function coreOf(state) {
  const schemes = Object.fromEntries(Object.entries(SCHEMES).map(([k, v]) => [k, [...v, ...((state.metrics || {})[k] || []).filter((m) => !v.includes(m))]]));
  return buildCore(schemes);
}
export const addMetric = (state, scheme, metric) => ({ ...state, metrics: { ...state.metrics, [scheme]: [...new Set([...((state.metrics || {})[scheme] || []), metric])] } });

const cell = (v) => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : v);
export const solstdName = (std) => `${std.name.replace(/[^A-Za-z0-9]+/g, '_')}_v${std.version}.solstd`;
export function solstdZip(lib, std) {
  const j = toSolstd(lib, std);
  const xlsx = writeXlsx([
    { name: 'Rules', rows: [['ID', 'Section', 'Rule', 'Value', 'Unit', 'Range', 'Clause'], ...j.rules.map((r) => [r.id, r.section, r.label, cell(r.value), r.unit, cell(r.range), r.clause || ''])] },
    { name: 'Bindings', rows: [['ID', 'Rule', 'Engine', 'Setting', 'Source'], ...j.bindings.map((b) => [b.id, b.rule || '', b.engine, cell(b.value), b.source || ''])] },
    { name: 'Tests', rows: [['ID', 'Kind', 'Input', 'Expected', 'Note'], ...j.tests.map((v) => [v.id, v.kind, cell(v.input), cell(v.expected), v.note || ''])] },
  ]);
  return zipSync({ 'standard.json': strToU8(JSON.stringify(j, null, 1)), [solstdName(std).replace(/\.solstd$/, '.xlsx')]: xlsx }, { level: 6 });
}
export function readSolstd(bytes, tenant, user) {
  const parts = safeUnzip(bytes, { maxMB: 16 });
  if (!parts['standard.json']) throw new Error('not a .solstd file: standard.json is missing');
  let obj;
  try { obj = JSON.parse(strFromU8(parts['standard.json'])); } catch { throw new Error('standard.json is not valid JSON'); }
  return fromSolstd(obj, tenant, user);
}

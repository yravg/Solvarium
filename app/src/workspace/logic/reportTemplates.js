// F47 templates: Report, Variance, EVA, SP-trend and Print templates, stored with the project (project.ext.F47 = { v, templates, current }), per project or per recipient.
//   starters        the built-in ones (not editable: duplicate to change); View > Templates counts them: Report 10 (6 of them Standard), Variance 2, EVA 2, SP-trend 2, Print 3
//   sptrend         no table of its own: a starter names the window that computes the trend (F62 Monte Carlo ProbTerm by version, F63 three scenarios) and opens it
//   saveTemplate    a project or recipient template; the same kind + scope + recipient + name (case-insensitive) replaces; one default per kind and scope
//   resolve         the recipient's template, else the project's, else Generic EPCI (analysis/reports/cover.js GENERIC_TEMPLATE; here the kind's first starter)
//   availability    a variance template needs a second revision, an EVA template needs cost and progress (earned value); listed either way, run only when met
//   COMMANDS        the 127 report and trend commands of the story by family; only the spending family maps onto the generic table engine (reportGrid.js)
// Pure. Nothing here writes to the project: the window does it with api.setExt.
import { PACKS } from '../../analysis/reports/pack.js';
import { GENERIC_TEMPLATE, slug } from '../../analysis/reports/cover.js';
import { DEFAULT_DEF, FIELDS, OBJECTS, UNITS, MEASURES, epochDay } from './reportGrid.js';
import { DEFAULT_SETUP, normalizeSetup } from './printSetup.js';
import { MODES } from './reportSpan.js';
import { normalizeParams, VERSIONS as PARAM_VERSIONS } from './reportParams.js';

export const KINDS = ['report', 'variance', 'eva', 'sptrend', 'print'];
export const PACK_NAMES = PACKS.map(p => p.name);
export const COMMANDS = [
  { family: 'spending', n: 50, status: 'generic' }, { family: 'eva', n: 19, status: 'open' }, { family: 'sp_trend', n: 24, status: 'open' }, { family: 'mc_variance', n: 34, status: 'open' },
];
export const COMMAND_TOTAL = COMMANDS.reduce((a, c) => a + c.n, 0);

const isoOk = (s) => (Number.isFinite(epochDay(s)) ? s : null);
const bool = (v, d) => (v == null ? d : !!v);

const VERSIONS = PARAM_VERSIONS; // Current, Baseline, Compared (help: Version of a parameter)
const RES_TYPES = ['', 'labour', 'nonlabour', 'material'];
const shiftN = (v) => Math.max(-400, Math.min(400, Math.round(Number(v)) || 0));
const normSpan = (s) => { const x = s || {}; return { mode: MODES.includes(x.mode) ? x.mode : 'whole', start: isoOk(x.start), end: isoOk(x.end), unit: ['day', 'week', 'month', 'quarter', 'year'].includes(x.unit) ? x.unit : 'week', shiftStart: shiftN(x.shiftStart), shiftEnd: shiftN(x.shiftEnd) }; };
// the Total and Intermediate columns cannot both be off (help: with Intermediate off the Total column must be on)
const showCols = (x) => { const total = bool(x.showTotal, true), mid = bool(x.showIntermediate, true); return { showTotal: total || !mid, showIntermediate: mid }; };

export function normalizeDef(d) {
  const x = d || {}, object = OBJECTS.includes(x.object) ? x.object : DEFAULT_DEF.object;
  let fields = Array.isArray(x.fields) ? x.fields.filter(f => FIELDS[object].includes(f)) : [];
  if (!fields.length) fields = object === DEFAULT_DEF.object ? [...DEFAULT_DEF.fields] : FIELDS[object].slice(0, 2);
  const level = Math.floor(Number(x.level));
  return {
    ...DEFAULT_DEF, object, fields, groupBy: x.groupBy === 'none' ? 'none' : x.groupBy === 'wbs' ? 'wbs' : DEFAULT_DEF.groupBy, level: level > 0 ? level : 0,
    groupTotals: bool(x.groupTotals, DEFAULT_DEF.groupTotals), grandTotal: bool(x.grandTotal, DEFAULT_DEF.grandTotal), pctGrand: bool(x.pctGrand, DEFAULT_DEF.pctGrand),
    measure: MEASURES.includes(x.measure) ? x.measure : DEFAULT_DEF.measure, cumulative: bool(x.cumulative, DEFAULT_DEF.cumulative), budget: bool(x.budget, DEFAULT_DEF.budget),
    unit: UNITS.includes(x.unit) ? x.unit : DEFAULT_DEF.unit, start: isoOk(x.start), end: isoOk(x.end), custom: Array.isArray(x.custom) ? x.custom.filter(isoOk) : [],
    deleteBlankRows: bool(x.deleteBlankRows, false), deleteBlankCols: bool(x.deleteBlankCols, false), totalOnly: bool(x.totalOnly, false), resType: RES_TYPES.includes(x.resType) ? x.resType : '', summarize: bool(x.summarize, false), params: normalizeParams(x.params),
    ...showCols(x), version: VERSIONS.includes(x.version) ? x.version : 'current', askSpan: bool(x.askSpan, false), span: normSpan(x.span),
  };
}

const starter = (kind, key, name, body, needs) => ({ id: 'starter:' + kind + ':' + key, kind, name, builtin: true, scope: 'generic', recipient: '', default: false, ...(needs ? { needs } : {}), ...body });
const rdef = (o) => ({ def: normalizeDef(o) });
const psetup = (o) => ({ setup: normalizeSetup({ ...DEFAULT_SETUP, ...o }) });
export const STARTERS = Object.freeze([
  starter('report', 'weekly_cost_by_phase', 'Weekly cost by phase', rdef({ object: 'activities', groupBy: 'wbs', level: 1, unit: 'week' })),
  starter('report', 'monthly_cost_by_resource', 'Monthly cost by resource (cumulative)', rdef({ object: 'resources', groupBy: 'none', unit: 'month', cumulative: true })),
  starter('report', 'activity_hours_by_quarter', 'Activity list by quarter (hours)', rdef({ object: 'activities', groupBy: 'none', unit: 'quarter', measure: 'hours' })),
  starter('report', 'cost_by_assignment_weekly', 'Cost by assignment, weekly', rdef({ object: 'costs', groupBy: 'wbs', unit: 'week' })),
  // Spider's six standard report templates (help: Standard Report Templates), in the help order. ASSUMED: a material is a resource of type material and its quantity is the hours column of its
  // assignments (the model keeps no other quantity); All Resources - Quantity lists every resource that way. Resources - Overloads is the table of the Stats tab (no diagram), with its expand-to-assignments switch.
  starter('report', 'std_total_cost', 'Total Cost', { standard: true, ...rdef({ object: 'costs', groupBy: 'none', fields: ['id'], unit: 'month', totalOnly: true }) }),
  starter('report', 'std_cost_components', 'All Cost Components', { standard: true, ...rdef({ object: 'costs', groupBy: 'none', unit: 'month' }) }),
  starter('report', 'std_materials', 'All Materials', { standard: true, ...rdef({ object: 'resources', groupBy: 'none', unit: 'month', measure: 'hours', resType: 'material' }) }),
  starter('report', 'std_resource_quantity', 'All Resources - Quantity', { standard: true, ...rdef({ object: 'resources', groupBy: 'none', unit: 'month', measure: 'hours', fields: ['id', 'name'] }) }),
  starter('report', 'std_resource_hours', 'All Resources - Resource-Hours', { standard: true, ...rdef({ object: 'resources', groupBy: 'none', unit: 'month', measure: 'hours' }) }),
  starter('report', 'std_overloads', 'Resources - Overloads', { standard: true, target: { tab: 'stats' }, ...rdef({ object: 'resources', groupBy: 'none', unit: 'month' }) }),
  starter('variance', 'finish_by_phase', 'Finish variance by phase', rdef({ object: 'activities', groupBy: 'wbs', level: 1, unit: 'month' }), 'revision'),
  starter('variance', 'cost_by_resource', 'Cost variance by resource', rdef({ object: 'resources', groupBy: 'none', unit: 'month' }), 'revision'),
  starter('eva', 'earned_value_by_month', 'Earned value by month', rdef({ object: 'activities', groupBy: 'wbs', level: 1, unit: 'month', cumulative: true, budget: true }), 'earned_value'),
  starter('eva', 'spi_cpi_by_phase', 'SPI and CPI by phase', rdef({ object: 'activities', groupBy: 'wbs', level: 1, unit: 'month' }), 'earned_value'),
  starter('sptrend', 'monte_carlo', 'Success probability trend by Monte Carlo', { target: { id: 'F62', props: { tab: 'reports', tpl: 'sp-trend' } } }, 'revision'),
  starter('sptrend', 'three_scenarios', 'Success probability trend by three scenarios', { target: { id: 'F63', props: { tab: 'trends' } } }),
  starter('print', 'gantt_a3', 'Gantt A3 landscape', psetup({ paper: 'A3', orientation: 'landscape', fit: { mode: 'actual', n: 1 } })),
  starter('print', 'schedule_a4', 'Schedule A4 portrait (DWTS layout)', psetup({ paper: 'A4', orientation: 'portrait', header: { left: '{project}', center: 'Schedule report', right: '{date}' }, footer: { left: '', center: 'Page {page} of {pages}', right: '' } })),
  starter('print', 'resource_histogram_a3', 'Resource histogram A3', psetup({ paper: 'A3', orientation: 'landscape', fit: { mode: 'pages', n: 2 } })),
]);

export const emptyStore = () => ({ v: 1, templates: [], current: null });
export function normalizeStore(x) {
  const s = x && typeof x === 'object' ? x : {};
  return { v: 1, templates: Array.isArray(s.templates) ? s.templates.filter(t => t && typeof t === 'object' && t.id && KINDS.includes(t.kind)) : [], current: s.current && typeof s.current === 'object' ? s.current : null, ...(Array.isArray(s.stats) && s.stats.length ? { stats: s.stats } : {}) }; // stats: results statistics rows (logic/resultsStats.js, I-01)
}

export const listTemplates = (store, kind) => [...STARTERS.filter(t => t.kind === kind), ...normalizeStore(store).templates.filter(t => t.kind === kind)];
export function counts(store) { const o = {}; for (const k of KINDS) o[k] = listTemplates(store, k).length; return o; }

export function availability(t, ctx = {}) {
  if (t && t.needs === 'revision' && !ctx.hasRevision) return { ok: false, reason: 'needs_revision' };
  if (t && t.needs === 'earned_value' && !ctx.hasEarnedValue) return { ok: false, reason: 'needs_earned_value' };
  return { ok: true, reason: null };
}

const idOf = (kind, scope, recipient, name) => kind + ':' + (scope === 'recipient' ? 'r:' + slug(recipient) : 'p') + ':' + slug(name);

/** t = { kind, name, def | setup, scope, recipient, default, id? } -> { store, template } | { error: 'name' | 'kind' | 'recipient' | 'builtin' } */
export function saveTemplate(store, t, { by = '', at = new Date().toISOString() } = {}) {
  const s = normalizeStore(store), x = t || {};
  if (typeof x.id === 'string' && x.id.startsWith('starter:')) return { error: 'builtin' };
  if (!KINDS.includes(x.kind)) return { error: 'kind' };
  const name = String(x.name || '').trim(); if (!name) return { error: 'name' };
  const scope = x.scope === 'recipient' ? 'recipient' : 'project', recipient = scope === 'recipient' ? String(x.recipient || '').trim() : '';
  if (scope === 'recipient' && !slug(recipient)) return { error: 'recipient' };
  const id = idOf(x.kind, scope, recipient, name);
  const row = { id, kind: x.kind, name, builtin: false, scope, recipient, default: !!x.default, updatedAt: at, updatedBy: by, ...(x.kind === 'print' ? { setup: normalizeSetup(x.setup) } : { def: normalizeDef(x.def) }) };
  if (x.kind !== 'print' && x.needs) row.needs = x.needs;
  const same = (o) => o.kind === row.kind && o.scope === row.scope && slug(o.recipient) === slug(row.recipient);
  let templates = s.templates.map(o => (row.default && same(o) && o.id !== id ? { ...o, default: false } : o));
  templates = templates.some(o => o.id === id) ? templates.map(o => (o.id === id ? row : o)) : [...templates, row];
  return { store: { ...s, templates }, template: row };
}

export function removeTemplate(store, id) {
  const s = normalizeStore(store);
  if (String(id).startsWith('starter:')) return { error: 'builtin', store: s, removed: false };
  const templates = s.templates.filter(t => t.id !== id);
  return { store: { ...s, templates }, removed: templates.length !== s.templates.length };
}

export function duplicateStarter(store, id, { name, by, at } = {}) {
  const t = STARTERS.find(x => x.id === id); if (!t) return { error: 'unknown' };
  return saveTemplate(store, { kind: t.kind, name: name || 'Copy of ' + t.name, def: t.def, setup: t.setup, needs: t.needs }, { by, at });
}

/** the template that applies for a recipient: recipient, else project (a default first, then the newest), else Generic EPCI = the kind's first starter */
export function resolve(store, kind, recipient) {
  const all = normalizeStore(store).templates.filter(t => t.kind === kind), r = slug(recipient);
  const pick = (list) => [...list].sort((a, b) => (b.default ? 1 : 0) - (a.default ? 1 : 0) || String(b.updatedAt).localeCompare(String(a.updatedAt)))[0];
  const rec = r ? pick(all.filter(t => t.scope === 'recipient' && slug(t.recipient) === r)) : null;
  if (rec) return { template: rec, source: 'recipient' };
  const proj = pick(all.filter(t => t.scope === 'project'));
  if (proj) return { template: proj, source: 'project' };
  return { template: { ...STARTERS.find(t => t.kind === kind), id: 'generic:' + kind, name: GENERIC_TEMPLATE.name, scope: 'generic' }, source: 'generic' };
}

export const setCurrent = (store, cur) => ({ ...normalizeStore(store), current: cur ? { kind: cur.kind, templateId: cur.templateId, at: cur.at } : null });

// ---- Templates between projects (help: Report, Print template reference books). A file of templates is what the reference book of templates moves between projects here.
// ASSUMED: the file is JSON { type, v, templates }; only the project's own templates go in (starters are in every project); loading saves each one by name, so a template
// with the same kind, scope, recipient and name is replaced; a bad file or entry changes nothing / is skipped and counted.
export const FILE_TYPE = 'schedmate.report-templates';
export const MAX_FILE = 2e6, MAX_TEMPLATES = 200;
export function exportTemplates(store, kinds = KINDS) {
  const templates = normalizeStore(store).templates.filter(t => kinds.includes(t.kind));
  return JSON.stringify({ type: FILE_TYPE, v: 1, templates }, null, 1);
}
/** text -> { store, added, replaced, skipped } | { error: 'format' | 'big' | 'empty' } */
export function importTemplates(store, text, opts = {}) {
  if (String(text || '').length > MAX_FILE) return { error: 'big' };
  let doc; try { doc = JSON.parse(text); } catch { return { error: 'format' }; }
  if (!doc || doc.type !== FILE_TYPE || !Array.isArray(doc.templates)) return { error: 'format' };
  if (!doc.templates.length) return { error: 'empty' };
  let s = normalizeStore(store), added = 0, replaced = 0, skipped = 0;
  for (const t of doc.templates.slice(0, MAX_TEMPLATES)) {
    const had = s.templates.some(o => o.id === idOf(t && t.kind, t && t.scope === 'recipient' ? 'recipient' : 'project', t && t.recipient, String((t && t.name) || '').trim()));
    const r = t && typeof t === 'object' ? saveTemplate(s, { ...t, id: undefined }, opts) : { error: 'kind' };
    if (r.error) { skipped++; continue; }
    s = r.store; if (had) replaced++; else added++;
  }
  return { store: s, added, replaced, skipped };
}

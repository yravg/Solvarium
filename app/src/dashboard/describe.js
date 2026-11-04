// DSH-010: one widget description, drawn as a dashboard tile and (step 3) as a Gantt pane. Pure.
// The shape is fixed (the Spider Modes importer emits it too). normalizeDescription is the trust boundary: the agent, add-ins and
// imports all feed it, so unknown forms / sources / enums are refused with a reason, numbers are clamped, strings capped,
// unknown keys dropped. query.raw is kept as-is (the importer's untouched Spider data); nothing here ever evaluates it.
//
//   { v: 1, id, title, catalogue?, form, query: { source, measure?, split?, owner?, ids?, period, cumulative, baseline?, alap?,
//     withPlan?, withFact?, spend?, raw? }, options: { units?, decimals?, colors?, thresholds?, followFilters, height?, style? }, format? (format.js), layout?: { x, y, w, h } }
import { isKey } from '../plugins/manifest.js';
import { STYLE_IDS } from './styles.js';
import { normalizeFormat } from './format.js';

export const FORM_KEYS = ['histogram', 'stacked', 'line', 'scurve', 'banana', 'flow', 'availability', 'probtrend', 'distribution', 'scatter', 'tornado', 'pie',
  'trigger', 'timeloc', 'network', 'ganttstrip', 'kpi', 'progress', 'ranked', 'stepper', 'table', 'chips', 'notes', 'waterfall', 'picture',
  'heatmap', 'smallmultiples', 'sparktable', 'bullet', 'kpispark', // DFS-031 dense forms
  'stagebar', 'statusstrip', 'mta']; // AUTO-DASH AD-61..63
export const SOURCE_KEYS = ['cost', 'resource', 'material', 'cash', 'eva', 'risk', 'trend', 'dcma', 'milestones', 'float', 'activities', 'userfield', 'scenario', 'structure', 'bridge', 'register'];
export const PERIODS = ['day', 'week', 'month', 'project'];
const SPLITS = ['costCentre', 'component', 'member'], OWNERS = ['project', 'phase', 'wbs', 'obs', 'activity'], SPENDS = ['income', 'expense', 'balance'], RAG = ['red', 'amber', 'green'];
export const GRID_COLS = 12;
const MAX = { id: 64, title: 120, str: 64, units: 16, ids: 200, colors: 16, thresholds: 8 };
const HEX = /^#[0-9a-fA-F]{6}$/;

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const str = (x, cap) => String(x).slice(0, cap);
// DSH-041: a code tile of an add-in (a window placed on dashboard.tile / kpi.card) is form 'addin' with query.source 'addin' and
// query.raw { addin: key, window: id, placement }. Not a catalogue form: the Board draws it in the sandboxed frame, the evaluator never reads it.
export const ADDIN = 'addin', TILE_PLACEMENTS = ['dashboard.tile', 'kpi.card'];
const WIN_RE = /^[a-z][a-z0-9_-]{0,39}$/; // a window id of plugins/manifest.js
const addinRaw = (r) => (isObj(r) && isKey(r.addin) && WIN_RE.test(r.window) && TILE_PLACEMENTS.includes(r.placement) ? { addin: r.addin, window: r.window, placement: r.placement } : null);
const clamp = (x, lo, hi, d) => { const k = Math.round(+x); return Number.isFinite(k) ? Math.min(hi, Math.max(lo, k)) : d; };
const fail = (error) => ({ ok: false, error });
// an enum field: absent / null -> null, a known value -> itself, anything else -> the refusal text
const pick = (x, list, what) => (x == null ? { v: null } : list.includes(x) ? { v: x } : { err: 'unknown ' + what + " '" + str(x, MAX.str) + "'" });

/** query alone (query.js evaluates queries that did not come through a description too) -> { ok, value | error } */
export function normalizeQuery(q) {
  if (!isObj(q)) return fail('query must be an object');
  const src = pick(q.source, [...SOURCE_KEYS, ADDIN], 'source'); if (src.err || !src.v) return fail(src.err || 'query.source missing');
  const per = pick(q.period == null ? 'day' : q.period, PERIODS, 'period'); if (per.err) return fail(per.err);
  const split = pick(q.split, SPLITS, 'split'); if (split.err) return fail(split.err);
  const spend = pick(q.spend, SPENDS, 'spend'); if (spend.err) return fail(spend.err);
  const out = { source: src.v, period: per.v, cumulative: !!q.cumulative };
  if (q.measure != null && q.measure !== '') out.measure = str(q.measure, MAX.str);
  if (q.split !== undefined) out.split = split.v;
  if (q.owner != null) {
    if (!isObj(q.owner)) return fail('query.owner must be an object');
    const t = pick(q.owner.type, OWNERS, 'owner type'); if (t.err || !t.v) return fail(t.err || 'query.owner.type missing');
    out.owner = { type: t.v }; if (q.owner.id != null && q.owner.id !== '') out.owner.id = str(q.owner.id, MAX.str);
  }
  if (Array.isArray(q.ids)) out.ids = q.ids.filter(x => typeof x === 'string' || typeof x === 'number').slice(0, MAX.ids).map(x => str(x, MAX.str));
  if (q.baseline !== undefined) out.baseline = q.baseline == null ? null : str(q.baseline, MAX.str);
  for (const k of ['alap', 'withPlan', 'withFact']) if (q[k] !== undefined) out[k] = !!q[k];
  if (q.spend !== undefined) out.spend = spend.v;
  if (src.v === ADDIN) { const r = addinRaw(q.raw); if (!r) return fail('an add-in tile names its add-in key, window and placement (dashboard.tile or kpi.card)'); out.raw = r; }
  else if (isObj(q.raw)) out.raw = q.raw;
  return { ok: true, value: out };
}

function normalizeOptions(o) {
  const x = isObj(o) ? o : {}, out = { followFilters: x.followFilters !== false };
  if (x.units != null) out.units = str(x.units, MAX.units);
  if (x.decimals != null) out.decimals = clamp(x.decimals, 0, 6, 0);
  if (isObj(x.colors)) {
    const c = Object.entries(x.colors).filter(([, v]) => HEX.test(v)).slice(0, MAX.colors);
    if (c.length) out.colors = Object.fromEntries(c.map(([k, v]) => [str(k, MAX.str), v]));
  }
  if (Array.isArray(x.thresholds)) {
    const t = x.thresholds.filter(isObj).filter(r => typeof r.at === 'number' && Number.isFinite(r.at) && (r.above != null || r.below != null)
      && (r.above == null || RAG.includes(r.above)) && (r.below == null || RAG.includes(r.below))).slice(0, MAX.thresholds)
      .map(r => ({ at: r.at, ...(r.above != null ? { above: r.above } : {}), ...(r.below != null ? { below: r.below } : {}) }));
    if (t.length) out.thresholds = t;
  }
  if (x.height != null) out.height = clamp(x.height, 60, 800, 220);
  if (STYLE_IDS.includes(x.style)) out.style = x.style; // DFS-020: a tile's own style (styles.js); unknown or absent = follows the page
  return out;
}

/** input (untrusted) -> { ok: true, value } | { ok: false, error } */
export function normalizeDescription(input) {
  if (!isObj(input)) return fail('a description must be an object');
  if (input.v != null && input.v !== 1) return fail('unsupported description version ' + str(input.v, MAX.str));
  if (input.id == null || String(input.id).trim() === '') return fail('description id missing');
  const form = pick(input.form, [...FORM_KEYS, ADDIN], 'form'); if (form.err || !form.v) return fail(form.err || 'form missing');
  const cat = input.catalogue == null ? { v: null } : typeof input.catalogue === 'string' && /^C(0[1-9]|[1-4]\d|5[0-4])$/.test(input.catalogue) ? { v: input.catalogue } : { err: "unknown catalogue row '" + str(input.catalogue, MAX.str) + "'" };
  if (cat.err) return fail(cat.err);
  const q = normalizeQuery(input.query); if (!q.ok) return q;
  if ((form.v === ADDIN) !== (q.value.source === ADDIN)) return fail('form addin and query.source addin only come together');
  const value = { v: 1, id: str(input.id, MAX.id), title: input.title == null ? '' : str(input.title, MAX.title) };
  if (cat.v) value.catalogue = cat.v;
  Object.assign(value, { form: form.v, query: q.value, options: normalizeOptions(input.options) });
  const fmt = normalizeFormat(input.format); if (Object.keys(fmt).length) value.format = fmt; // DFS-001: the Format block (format.js)
  if (isObj(input.layout)) {
    const L = input.layout, w = clamp(L.w, 1, GRID_COLS, 3);
    value.layout = { x: Math.min(clamp(L.x, 0, GRID_COLS - 1, 0), GRID_COLS - w), y: clamp(L.y, 0, 9999, 0), w, h: clamp(L.h, 1, 48, 4) };
  }
  return { ok: true, value };
}

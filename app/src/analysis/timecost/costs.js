// Project contract + money inputs (F42): sidecar store, audit, cost template import and pricing.
// Digest s7 item 4 and s8 (cost spec v0.4): cost source per activity, first match wins —
//   1 XER resource/expense cost > 0 · 2 rate card × remaining quantity (resource short name, `exclude` skips
//   progress-weight resources) · 3 spreads charged once over the union of their tagged activities' dates ·
//   4 lump sums per activity or split over a WBS (add as fixed cost) · 5 WBS estimate fills only unpriced work.
// Anything unpriced stays null ("missing"), never 0. Keyed on project ID + activity ID; the XER is never modified.
import { strFromU8 } from 'fflate';
import { safeUnzip } from '../../io/safeZip.ts';
import { unxml, colToIdx } from '../../io/xlsxGantt.js';
import { parseXER, xerToProject } from '../../io/xer.js';
import { addWd } from '../forensics/eot.ts';
import { drivingNet } from './crash.js';
import { wasmTimecostCostsLdBatch, wasmTimecostCostsSpreadUnion } from '../../engine/analysisWasmBridge.ts';

export const TEMPLATE_SHEETS = ['Project', 'Rates', 'Spreads', 'Spread_Tags', 'LumpSums', 'WBSEstimate', 'Crash_Options'];

export function emptyInputs() {
  return {
    demo: false,
    money: { ldRate: null, ldCap: null, contractValue: null, ldCapPct: null, sectional: {}, sectionalCap: {}, vesselDayRate: null, indirectRateWeek: null, weatherAllowance: null, tdShare: null },
    ldRefs: {}, ldSource: {}, ldStart: {}, indirectEndMilestone: null, crashLimitPct: 20, contract: [], activities: {},
    rates: [], spreads: [], spreadTags: [], lumpSums: [], wbsEstimate: [], crashOptions: [], audit: [], entered: null, reviewed: null,
  };
}

// ---------------------------------------------------------------- setup schema (T-37-05)
// One row per scalar setup field: section, unit, and the rule it must pass. `pct100`: stored as a fraction 0–1.
// Crash limit is a % of remaining duration, so 0–100 keeps every activity's limit within its own duration.
export const SETUP_SCHEMA = [
  { key: 'main', section: 'contract', label: 'Main contract milestone', unit: 'date', rule: 'required' },
  { key: 'money.ldRate', section: 'contract', label: 'LD rate', unit: 'per day', rule: 'min0' },
  { key: 'money.ldCap', section: 'contract', label: 'LD cap', unit: 'total', rule: 'min0' },
  { key: 'money.weatherAllowance', section: 'contract', label: 'Weather allowance', unit: 'text', rule: null },
  { key: 'money.vesselDayRate', section: 'cost', label: 'Vessel day rate', unit: 'per day', rule: 'min0' },
  { key: 'money.indirectRateWeek', section: 'cost', label: 'Indirect rate', unit: 'per week', rule: 'min0' },
  { key: 'money.tdShare', section: 'cost', label: 'Time-dependent share', unit: '%', rule: 'pct100', fraction: true },
  { key: 'indirectEndMilestone', section: 'cost', label: 'Indirect end milestone', unit: 'activity', rule: null },
  { key: 'crashLimitPct', section: 'cost', label: 'Crash limit', unit: '% of remaining duration', rule: 'pct100' },
];
const setupValue = (inputs, key) => (key === 'main' ? ((inputs.contract || []).find(c => c.main) || {}).ldDate || null : key.split('.').reduce((x, k) => (x == null ? x : x[k]), inputs));

/** Field errors → { key: 'min0' | 'pct100' }; empty fields are not errors (they count as missing). */
export function validateSetup(inputs) {
  const out = {};
  for (const f of SETUP_SCHEMA) {
    const v = setupValue(inputs || {}, f.key);
    if (v == null || v === '' || !f.rule || f.rule === 'required') continue;
    const n = f.fraction ? v * 100 : v;
    if (typeof n !== 'number' || !isFinite(n) || n < 0 || (f.rule === 'pct100' && n > 100)) out[f.key] = f.rule;
  }
  for (const [k, v] of Object.entries((inputs && inputs.money && inputs.money.sectional) || {})) if (v != null && (!isFinite(v) || v < 0)) out['sec:' + k] = 'min0';
  for (const [k, v] of Object.entries((inputs && inputs.money && inputs.money.sectionalCap) || {})) if (v != null && (!isFinite(v) || v < 0)) out['seccap:' + k] = 'min0';
  return out;
}

// ---------------------------------------------------------------- LD rates with contract reference (owner decision, 30 Sep 2026)
// One LD rate per contract milestone, each with the contract reference it comes from (exhibit, clause, page).
// The whole-works rate stays in money.ldRate and sectional rates in money.sectional[id], so every reader keeps working;
// inputs.ldRefs[id] = { exhibit, clause, page } holds the reference, keyed by the contract milestone id.
export const LD_REF_FIELDS = ['exhibit', 'clause', 'page'];
/** LD cap as a share of the contract value (US-LD01): contractValue x ldCapPct / 100, or null while either is blank. An LD cap entered
 *  directly (money.ldCap) wins; this fills the whole-works cap only when that one is blank. ldCapPct is in percent (10 = 10 %). */
export const ldCapFrom = (money) => { const v = money && +money.contractValue, p = money && +money.ldCapPct; return v > 0 && p > 0 ? Math.round(v * p) / 100 : null; };
export const wholeKey = (inputs) => ((inputs.contract || []).find(c => c.main) || {}).id || 'main';

/** Rows for the LD table: whole works first, then the other contract milestones, then sectional rates entered without a contract row.
 *  row = { key, id, name, whole, rate, cap, ref, ldDate, start, source: 'demo' | 'manual' | null, status: 'empty' | 'draft' | 'referenced' }.
 *  start = working days after the LD date before the rate bites (inputs.ldStart[id], default 0 = the next working day).
 *  Draft rule (owner decision): a rate or cap without exhibit, clause and page is a draft, left out of every exposure and flagged. */
export function ldRows(inputs) {
  const m = (inputs && inputs.money) || {}, wk = wholeKey(inputs || {}), sec = m.sectional || {}, cap = m.sectionalCap || {}, ref = (inputs && inputs.ldRefs) || {}, src = (inputs && inputs.ldSource) || {}, st = (inputs && inputs.ldStart) || {};
  const row = (id, name, whole, rate, capV) => {
    const r = ref[id] || null, has = rate != null || capV != null, c = ((inputs && inputs.contract) || []).find(x => x.id === id);
    return { key: id, id, name, whole, rate, cap: capV, ref: r, ldDate: (c && c.ldDate) || null, start: st[id] > 0 ? Math.floor(st[id]) : 0, source: has ? src[id] || (inputs && inputs.demo ? 'demo' : 'manual') : null, status: !has ? 'empty' : ldComplete(r) ? 'referenced' : 'draft' };
  };
  const main = ((inputs && inputs.contract) || []).find(c => c.main);
  const rows = [row(wk, main ? main.name : '', true, m.ldRate ?? null, m.ldCap ?? ldCapFrom(m))];
  const seen = new Set([wk]);
  for (const c of (inputs && inputs.contract) || []) {
    if (!c.id || seen.has(c.id) || c.timeBarred || !(c.ldDate || c.contractDate || sec[c.id] != null)) continue;
    seen.add(c.id); rows.push(row(c.id, c.name || '', false, sec[c.id] ?? null, cap[c.id] ?? null));
  }
  for (const k of new Set([...Object.keys(sec), ...Object.keys(cap)])) if (!seen.has(k)) { seen.add(k); rows.push(row(k, '', false, sec[k] ?? null, cap[k] ?? null)); }
  return rows;
}

/** ISO date the LD rate starts to bite: the row's LD date plus its start-day offset in working days on `cal`; null without an LD date. */
export const ldStartOn = (row, cal) => (row.ldDate ? (row.start > 0 ? addWd(row.ldDate, row.start, cal) : row.ldDate) : null);

/** True when exhibit, clause and page are all filled. */
export const ldComplete = (ref) => LD_REF_FIELDS.every(f => ref && String(ref[f] ?? '').trim());
/** Parts of the reference still empty, in exhibit, clause, page order. */
export const ldMissingParts = (ref) => LD_REF_FIELDS.filter(f => !(ref && String(ref[f] ?? '').trim()));

/** "Exhibit C · cl. 12.3 · p. 45"; null when no part of the reference is filled. */
export function ldRefText(ref) {
  const r = ref || {}, t = [r.exhibit, r.clause && 'cl. ' + r.clause, r.page && 'p. ' + r.page].map(x => (x == null ? '' : String(x).trim())).filter(Boolean);
  return t.length ? t.join(' · ') : null;
}
/** Reference text of one milestone key, or of the whole-works row for key 'whole'. */
export const ldRefOf = (inputs, key) => ldRefText(((inputs && inputs.ldRefs) || {})[key === 'whole' ? wholeKey(inputs || {}) : key]);
/** Ids of draft rows: a rate or cap is entered but exhibit, clause or page is missing. */
export const ldRefMissing = (inputs) => ldRows(inputs).filter(r => r.status === 'draft').map(r => r.id);

/** Inputs as every reader must see them: draft rates and caps removed, `ldDrafts` = [{ id, missing: [exhibit|clause|page] }].
 *  Returns the same object when nothing is draft. Setup keeps editing the raw inputs. */
export function ldReferenced(inputs) {
  const drafts = ldRows(inputs || {}).filter(r => r.status === 'draft');
  const derived = inputs && inputs.money && inputs.money.ldCap == null && !drafts.some(r => r.whole) ? ldCapFrom(inputs.money) : null; // cap from contract value x cap %
  if (!drafts.length && derived == null) return inputs;
  const money = { ...inputs.money, sectional: { ...(inputs.money.sectional || {}) }, sectionalCap: { ...(inputs.money.sectionalCap || {}) } };
  for (const r of drafts) { if (r.whole) { money.ldRate = null; money.ldCap = null; } else { delete money.sectional[r.id]; delete money.sectionalCap[r.id]; } }
  if (derived != null) money.ldCap = derived;
  return { ...inputs, money, ...(derived != null ? { ldCapDerived: true } : {}), ...(drafts.length ? { ldDrafts: drafts.map(r => ({ id: r.id, missing: ldMissingParts(r.ref) })) } : {}) };
}

/** New inputs with one LD row changed: patch = { rate?, cap?, exhibit?, clause?, page? } (blank clears). An edit marks the row manual. */
export function setLd(inputs, key, patch) {
  const d = { ...inputs, money: { ...inputs.money, sectional: { ...(inputs.money.sectional || {}) }, sectionalCap: { ...(inputs.money.sectionalCap || {}) } }, ldRefs: { ...(inputs.ldRefs || {}) }, ldSource: { ...(inputs.ldSource || {}) }, ldStart: { ...(inputs.ldStart || {}) } };
  const whole = key === wholeKey(inputs);
  if ('rate' in patch) { if (whole) d.money.ldRate = patch.rate; else d.money.sectional[key] = patch.rate; }
  if ('cap' in patch) { if (whole) d.money.ldCap = patch.cap; else d.money.sectionalCap[key] = patch.cap; }
  if ('start' in patch) { const n = Math.floor(+patch.start); if (n > 0) d.ldStart[key] = n; else delete d.ldStart[key]; }
  const f = LD_REF_FIELDS.filter(x => x in patch);
  if (f.length) {
    const next = { ...(d.ldRefs[key] || {}) };
    for (const x of f) { const v = patch[x] == null ? '' : String(patch[x]); if (v.trim()) next[x] = v; else delete next[x]; }
    if (Object.keys(next).length) d.ldRefs[key] = next; else delete d.ldRefs[key];
  }
  for (const r of ldRows(inputs)) if (r.source === 'demo' && !d.ldSource[r.id]) d.ldSource[r.id] = 'demo';
  d.ldSource[key] = 'manual';
  return d;
}

/** Delay-against-cost curves of the referenced rows: LD money per row and combined for 0..days days late, each row capped at its own cap.
 *  → { days, series: [{ id, name, rate, cap, capDay, values }], combined, rowsLeftOut } or null when no referenced rate. */
export function ldCurves(inputs, days = 30) {
  const rows = ldRows(inputs || {}), used = rows.filter(r => r.status === 'referenced' && r.rate > 0);
  if (!used.length) return null;
  const at = (r, d) => { const n = Math.max(0, d - r.start); return r.cap != null ? Math.min(n * r.rate, r.cap) : n * r.rate; };
  const series = used.map(r => ({ id: r.id, name: r.name, rate: r.rate, cap: r.cap, start: r.start, capDay: r.cap != null ? r.start + r.cap / r.rate : null, values: Array.from({ length: days + 1 }, (_, d) => at(r, d)) }));
  return { days, series, combined: Array.from({ length: days + 1 }, (_, d) => series.reduce((t, x) => t + x.values[d], 0)), rowsLeftOut: rows.filter(r => r.status === 'draft').map(r => r.id) };
}

/** How many schema fields hold a value → { filled, total, missing: [key] }. */
export function setupCompleteness(inputs) {
  const missing = SETUP_SCHEMA.filter(f => { const v = setupValue(inputs || {}, f.key); return v == null || v === ''; }).map(f => f.key);
  return { filled: SETUP_SCHEMA.length - missing.length, total: SETUP_SCHEMA.length, missing };
}

// ---------------------------------------------------------------- sidecar store (per project, per revision)
const KEY = 'schedmate.costs.v1:';
const mem = new Map(); // node / blocked storage fallback
function rd(k) { try { const s = globalThis.localStorage && localStorage.getItem(k); if (s != null) return JSON.parse(s); } catch { /* ignore */ } return mem.has(k) ? JSON.parse(mem.get(k)) : null; }
function wr(k, v) { const s = JSON.stringify(v); mem.set(k, s); try { globalThis.localStorage && localStorage.setItem(k, s); } catch { /* ignore */ } }

/** Inputs stored for (project, rev); a revision with nothing stored inherits the latest stored revision. */
export function loadInputs(projectId, rev) {
  const doc = rd(KEY + projectId);
  if (!doc || !doc.order || !doc.order.length) return null;
  if (doc.revs[rev]) return { ...doc.revs[rev], rev, inherited: null };
  const last = doc.order[doc.order.length - 1];
  return { ...doc.revs[last], rev, inherited: last };
}

const FIELDS = [
  ['money.ldRate', 'LD rate'], ['money.ldCap', 'LD cap'], ['money.vesselDayRate', 'Vessel day rate'],
  ['money.indirectRateWeek', 'Indirect rate / week'], ['money.weatherAllowance', 'Weather allowance'], ['money.tdShare', 'Time-dependent share'],
  ['indirectEndMilestone', 'Indirect end milestone'], ['crashLimitPct', 'Crash limit %'],
];
const get = (o, p) => p.split('.').reduce((x, k) => (x == null ? x : x[k]), o);

/** Field-level differences old → new, as audit rows { when, role, field, old, new, text }. */
export function diffAudit(before, after, role, when) {
  const rows = [], add = (field, o, n) => {
    if (JSON.stringify(o ?? null) === JSON.stringify(n ?? null)) return;
    rows.push({ when, role, field, old: o ?? null, new: n ?? null, text: field + ' ' + fmtV(o) + ' → ' + fmtV(n) });
  };
  for (const [p, label] of FIELDS) add(label, get(before, p), get(after, p));
  const sec = new Set([...Object.keys(before.money?.sectional || {}), ...Object.keys(after.money?.sectional || {})]);
  for (const k of sec) add('Sectional LD ' + k, before.money?.sectional?.[k], after.money?.sectional?.[k]);
  for (const k of new Set([...Object.keys(before.money?.sectionalCap || {}), ...Object.keys(after.money?.sectionalCap || {})])) add('Sectional LD cap ' + k, before.money?.sectionalCap?.[k], after.money?.sectionalCap?.[k]);
  for (const k of new Set([...Object.keys(before.ldRefs || {}), ...Object.keys(after.ldRefs || {})])) add('LD reference ' + k, ldRefText(before.ldRefs?.[k]), ldRefText(after.ldRefs?.[k]));
  for (const k of new Set([...Object.keys(before.ldStart || {}), ...Object.keys(after.ldStart || {})])) add('LD start day ' + k, before.ldStart?.[k], after.ldStart?.[k]);
  const ids = new Set([...Object.keys(before.activities || {}), ...Object.keys(after.activities || {})]);
  for (const id of ids) add('Cost slope ' + id, before.activities?.[id]?.slope, after.activities?.[id]?.slope);
  for (const id of ids) add('Normal cost ' + id, before.activities?.[id]?.normal, after.activities?.[id]?.normal);
  const opt = (inputs) => Object.fromEntries((inputs.crashOptions || []).map(o => [o.optionId, optionText(o)]));
  const ob = opt(before), oa = opt(after);
  for (const id of new Set([...Object.keys(ob), ...Object.keys(oa)])) add('Crash option ' + id, ob[id], oa[id]);
  return rows;
}
const optionText = (o) => [o.act, o.mode, o.daysSaved + ' wd', o.totalCost, o.group, o.measure, o.minRem > 1 ? 'floor ' + o.minRem : null, o.risk].filter(x => x != null && x !== '').join(' · ');
const fmtV = (v) => (v == null || v === '' ? 'empty' : String(v));

/** Save inputs for (project, rev); appends one audit row per changed field. Returns the saved inputs. */
// before: the inputs being replaced (default: this sidecar's); write: false returns the stamped inputs without storing them.
export function saveInputs(projectId, rev, inputs, { role = 'Planner', when = new Date().toISOString().slice(0, 16), note, before: prev, write = true, keepEntered = false } = {}) {
  const doc = rd(KEY + projectId) || { revs: {}, order: [] };
  const before = prev || doc.revs[rev] || (doc.order.length ? doc.revs[doc.order[doc.order.length - 1]] : emptyInputs());
  const rows = diffAudit(before, inputs, role, when);
  if (note) rows.push({ when, role, field: null, old: null, new: null, text: note });
  const { inherited, ...clean } = inputs;
  const saved = { ...clean, rev, audit: [...rows.reverse(), ...(before.audit || [])], entered: keepEntered && before.entered ? before.entered : { by: role, when } };
  if (!write) return saved;
  doc.revs[rev] = saved;
  doc.order = [...doc.order.filter(r => r !== rev), rev];
  wr(KEY + projectId, doc);
  return saved;
}
export function clearInputs(projectId) { mem.delete(KEY + projectId); try { globalThis.localStorage && localStorage.removeItem(KEY + projectId); } catch { /* ignore */ } }

// ---------------------------------------------------------------- cost template (xlsx) reader
/** Parse the cost template workbook into { sheetName: [ {header: value, _row} ] }. */
export function readTemplate(bytes) {
  const pkg = safeUnzip(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  const txt = (p) => (pkg[p] ? strFromU8(pkg[p]) : '');
  const sst = [...txt('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => unxml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join('')));
  const rel = {};
  for (const m of txt('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b([^>]*)\/>/g)) {
    const id = (m[1].match(/Id="([^"]+)"/) || [])[1], t = (m[1].match(/Target="([^"]+)"/) || [])[1];
    if (id && t) rel[id] = t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, '');
  }
  const out = {};
  for (const m of txt('xl/workbook.xml').matchAll(/<sheet\b([^>]*)\/>/g)) {
    const name = unxml((m[1].match(/name="([^"]*)"/) || [])[1] || ''), rid = (m[1].match(/r:id="([^"]+)"/) || [])[1];
    const grid = [];
    for (const rm of txt(rel[rid]).matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const r = +(rm[1].match(/\br="(\d+)"/) || [0, 0])[1], cells = [];
      for (const cm of (rm[2] || '').matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const t = (cm[2].match(/\bt="(\w+)"/) || [])[1], inner = cm[3] || '', vm = inner.match(/<v>([\s\S]*?)<\/v>/);
        let v = null;
        if (t === 'inlineStr') v = unxml([...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join(''));
        else if (vm) v = t === 's' ? sst[+vm[1]] : t === 'str' ? unxml(vm[1]) : t === 'b' ? vm[1] === '1' : t === 'e' ? null : Number(vm[1]);
        if (typeof v === 'string' && !v.trim()) v = null;
        cells[colToIdx(cm[1]) - 1] = v;
      }
      grid.push({ r, cells });
    }
    if (!grid.length) { out[name] = []; continue; }
    const head = grid[0].cells.map(h => (h == null ? null : String(h).trim()));
    out[name] = grid.slice(1).filter(g => g.cells.some(v => v != null)).map(g => {
      const o = { _row: g.r }; head.forEach((h, i) => { if (h) o[h] = g.cells[i] ?? null; }); return o;
    });
  }
  return out;
}

const num = (v) => (v == null || v === '' || !isFinite(+v) ? null : +v);
const str = (v) => (v == null ? '' : String(v).trim());
const yes = (v) => ['Y', 'YES', 'TRUE', '1'].includes(str(v).toUpperCase());

// Blank-or-current cost template (T-37-08): the sheets applyTemplate reads, headed with its column names and filled
// with the current inputs, plus an 'Activities' reference sheet (ignored on import) listing the remaining activities.
// → [{ name, rows }] for writeXlsx; readTemplate + applyTemplate of it gives the same inputs back.
export function templateSheets(inputs, project) {
  const i = inputs || {}, m = i.money || {}, e = (v) => (v == null ? '' : v);
  return [
    { name: 'Project', rows: [['field', 'value'], ['indirect_rate_week', e(m.indirectRateWeek)], ['indirect_end_milestone', e(i.indirectEndMilestone)], ['contract_value', e(m.contractValue)], ['ld_cap_pct', e(m.ldCapPct)]] },
    { name: 'Rates', rows: [['rsrc_short_name', 'rate_per_unit', 'exclude'], ...(i.rates || []).map(r => [r.rsrc, e(r.rate), r.exclude ? 'Y' : ''])] },
    { name: 'Spreads', rows: [['spread_id', 'day_rate'], ...(i.spreads || []).map(r => [r.id, e(r.dayRate)])] },
    { name: 'Spread_Tags', rows: [['spread_id', 'task_code', 'wbs_code'], ...(i.spreadTags || []).map(r => [r.spread, e(r.act), e(r.wbs)])] },
    { name: 'LumpSums', rows: [['task_code', 'wbs_code', 'amount'], ...(i.lumpSums || []).map(r => [e(r.act), e(r.wbs), r.amount])] },
    { name: 'WBSEstimate', rows: [['wbs_code', 'td_cost_total', 'fixed_cost', 'fixed_target_task_code'], ...(i.wbsEstimate || []).map(r => [r.wbs, r.td, r.fixed, e(r.fixedTarget)])] },
    { name: 'Crash_Options', rows: [['option_id', 'task_code', 'label', 'mode', 'days_saved', 'total_cost', 'exclusive_group', 'min_rem_days', 'measure_type', 'risk_note'],
      ...(i.crashOptions || []).map(o => [o.optionId, e(o.act), e(o.label), o.mode, o.daysSaved, o.totalCost, e(o.group), e(o.minRem), e(o.measure), e(o.risk)])] },
    { name: 'Activities', rows: [['task_code', 'name', 'status', 'remaining_days'],
      ...((project && project.activities) || []).filter(a => a.status !== 'Complete').map(a => [a.id, a.name || '', a.status || 'Not Started', a.status === 'Active' ? a.remain : a.dur])] },
  ];
}

// ---------------------------------------------------------------- crash options editor (US-CC02)
// An option row is { optionId, act, label, mode: 'LINEAR' | 'STEP', daysSaved, totalCost, group, minRem, measure?, risk? }, the
// same shape applyTemplate reads from the Crash_Options sheet. LINEAR is priced per day (totalCost = slope × daysSaved), STEP is
// all-or-nothing (totalCost is the price of the whole cut). A draft row without a cost is never priced as free.
const round6 = (x) => Math.round(x * 1e6) / 1e6;
/** Slope per day of a LINEAR option (total / days); null when either is unset. */
export const optionSlope = (o) => (o && o.daysSaved > 0 && o.totalCost != null ? round6(o.totalCost / o.daysSaved) : null);

/** A blank option on activity `act`, with the next free id O1, O2 … */
export function newCrashOption(inputs, act) {
  const used = new Set(((inputs && inputs.crashOptions) || []).map(o => o.optionId));
  let n = 1; while (used.has('O' + n)) n++;
  return { optionId: 'O' + n, act, label: 'O' + n, mode: 'LINEAR', daysSaved: 1, totalCost: null, group: null, minRem: 1 };
}

/** Option with `patch` applied. patch.slope prices a LINEAR option per day; a LINEAR option keeps its slope when the days change. */
export function patchCrashOption(o, patch) {
  const { slope, ...rest } = patch, n = { ...o, ...rest };
  if ('slope' in patch) n.totalCost = slope == null || n.daysSaved == null ? null : round6(slope * n.daysSaved);
  else if ('daysSaved' in patch && n.daysSaved > 0 && o.mode !== 'STEP' && n.mode !== 'STEP' && optionSlope(o) != null) n.totalCost = round6(optionSlope(o) * n.daysSaved);
  return n;
}

/** Rows of the crash options that break a rule → { rowIndex: { dup, act, mode, days, cost, floor, over } }. Empty when all are fine. */
export function crashOptionIssues(inputs, project) {
  const list = (inputs && inputs.crashOptions) || [], acts = new Map(((project && project.activities) || []).map(a => [a.id, a])), count = {}, out = {};
  for (const o of list) count[o.optionId] = (count[o.optionId] || 0) + 1;
  list.forEach((o, i) => {
    const bad = {}, a = acts.get(o.act), floor = o.minRem ?? 1;
    if (!o.optionId || count[o.optionId] > 1) bad.dup = true;
    if (!a || a.status === 'Complete' || a.kind === 'LOE') bad.act = true;
    if (o.mode !== 'LINEAR' && o.mode !== 'STEP') bad.mode = true;
    if (!(o.daysSaved > 0)) bad.days = true;
    if (o.totalCost == null || !(o.totalCost >= 0)) bad.cost = true;
    if (!(floor >= 1)) bad.floor = true;
    if (a && o.daysSaved > 0 && o.daysSaved > remOf(a) - Math.max(1, floor) + 1e-9) bad.over = true;
    if (Object.keys(bad).length) out[i] = bad;
  });
  return out;
}

/** Merge a parsed template into inputs. Returns { inputs, errors, warnings, counts }. */
export function applyTemplate(base, sheets, project) {
  const errors = [], warnings = [], inputs = { ...base, money: { ...base.money } };
  const ids = new Set((project?.activities || []).map(a => a.id));
  const P = Object.fromEntries((sheets.Project || []).filter(r => r.field).map(r => [str(r.field), r.value]));
  if (P.indirect_rate_week != null) inputs.money.indirectRateWeek = num(P.indirect_rate_week);
  if (P.indirect_end_milestone != null) inputs.indirectEndMilestone = str(P.indirect_end_milestone);
  if (P.contract_value != null) inputs.money.contractValue = num(P.contract_value); // the LD cap as a share of it (US-LD01)
  if (P.ld_cap_pct != null) inputs.money.ldCapPct = num(P.ld_cap_pct);
  for (const req of ['indirect_rate_week', 'indirect_end_milestone']) if (P[req] == null) warnings.push('Project: ' + req + ' is empty · no least-cost point until it is set');
  if (inputs.indirectEndMilestone && ids.size && !ids.has(inputs.indirectEndMilestone)) errors.push('Project: indirect_end_milestone ' + inputs.indirectEndMilestone + ' is not in the schedule');
  const seen = new Set();
  inputs.rates = [];
  for (const r of sheets.Rates || []) {
    const k = str(r.rsrc_short_name); if (!k) continue;
    if (seen.has(k)) { errors.push('Rates row ' + r._row + ': duplicate resource ' + k); continue; }
    seen.add(k); inputs.rates.push({ rsrc: k, rate: num(r.rate_per_unit), exclude: yes(r.exclude) });
  }
  inputs.spreads = (sheets.Spreads || []).filter(r => r.spread_id != null).map(r => ({ id: str(r.spread_id), dayRate: num(r.day_rate) }));
  const sp = new Set(inputs.spreads.map(s => s.id));
  inputs.spreadTags = [];
  for (const r of sheets.Spread_Tags || []) {
    const sid = str(r.spread_id), act = str(r.task_code), wbs = str(r.wbs_code);
    if (!sp.has(sid)) { errors.push('Spread_Tags row ' + r._row + ': unknown spread ' + sid); continue; }
    if (!!act === !!wbs) { errors.push('Spread_Tags row ' + r._row + ': give task_code or wbs_code, not both'); continue; }
    inputs.spreadTags.push({ spread: sid, act: act || null, wbs: wbs || null });
  }
  inputs.lumpSums = [];
  for (const r of sheets.LumpSums || []) {
    const act = str(r.task_code), wbs = str(r.wbs_code), amt = num(r.amount);
    if (amt == null || !!act === !!wbs) { errors.push('LumpSums row ' + r._row + ': amount and one of task_code / wbs_code required'); continue; }
    inputs.lumpSums.push({ act: act || null, wbs: wbs || null, amount: amt });
  }
  inputs.wbsEstimate = (sheets.WBSEstimate || []).filter(r => str(r.wbs_code)).map(r => ({ wbs: str(r.wbs_code), td: num(r.td_cost_total) || 0, fixed: num(r.fixed_cost) || 0, fixedTarget: str(r.fixed_target_task_code) || null }));
  inputs.crashOptions = [];
  const oids = new Set();
  for (const r of sheets.Crash_Options || []) {
    const oid = str(r.option_id), mode = str(r.mode).toUpperCase(), ds = num(r.days_saved), tc = num(r.total_cost), act = str(r.task_code);
    if (!oid || oids.has(oid)) { errors.push('Crash_Options row ' + r._row + ': option_id missing or duplicate'); continue; }
    oids.add(oid);
    if (!['LINEAR', 'STEP'].includes(mode) || ds == null || tc == null) { errors.push('Crash_Options row ' + r._row + ': mode, days_saved and total_cost required'); continue; }
    const a = project?.activities.find(x => x.id === act);
    if (a && a.status === 'Complete') { warnings.push('Crash_Options row ' + r._row + ': ' + act + ' is complete, option ignored'); continue; }
    const minRem = num(r.min_rem_days) || 1, rem = a ? (a.status === 'Active' ? a.remain : a.dur) : null;
    if (rem != null && ds > rem - minRem + 1e-9) { errors.push('Crash_Options row ' + r._row + ': days_saved ' + ds + ' > remaining ' + rem + ' - floor ' + minRem); continue; }
    inputs.crashOptions.push({ optionId: oid, act, label: str(r.label) || oid, mode, daysSaved: ds, totalCost: tc, group: str(r.exclusive_group) || null, minRem,
      ...(str(r.measure_type) ? { measure: str(r.measure_type) } : {}), ...(str(r.risk_note) ? { risk: str(r.risk_note) } : {}) });
  }
  const counts = Object.fromEntries(TEMPLATE_SHEETS.map(s => [s, (sheets[s] || []).length]));
  return { inputs, errors, warnings, counts };
}

// ---------------------------------------------------------------- XER cost + remaining quantity per activity
/** { actId: { cost, qty: { rsrcShortName: remaining qty } } } from an XER's TASKRSRC / PROJCOST (text or parsed). */
export function xerCostRows(xerTextOrParsed, meta) {
  const px = typeof xerTextOrParsed === 'string' ? parseXER(xerTextOrParsed) : xerTextOrParsed;
  const m = meta || xerToProject(px).meta;
  const T = (n) => (px.tables[n] && px.tables[n].rows) || [];
  const rs = Object.fromEntries(T('RSRC').map(r => [r.rsrc_id, r]));
  const out = {};
  const slot = (tid) => { const id = m.taskIdMap[tid]; return id ? (out[id] || (out[id] = { cost: 0, qty: {} })) : null; };
  for (const x of T('TASKRSRC')) {
    const s = slot(x.task_id); if (!s) continue;
    s.cost += num(x.remain_cost) || num(x.target_cost) || 0;
    const k = rs[x.rsrc_id] && str(rs[x.rsrc_id].rsrc_short_name);
    if (k) s.qty[k] = (s.qty[k] || 0) + (num(x.remain_qty) || 0);
  }
  for (const x of T('PROJCOST')) { const s = slot(x.task_id); if (s) s.cost += num(x.remain_cost) || num(x.target_cost) || 0; }
  return out;
}

// ---------------------------------------------------------------- pricing
const under = (code, node) => !!code && (code === node || code.startsWith(node + '.'));
const remOf = (a) => (a.status === 'Active' ? (a.remain ?? a.dur) : a.dur);

// Project-setup pricing when it prices anything, else the resources' day rates (the same rates behind the Total cost KPI):
// units × rate × remaining duration per activity. {} when neither gives a cost.
export function pricedOrRated(P, priced) {
  if (priced && Object.values(priced).some(c => (c.td || 0) + (c.fixed || 0))) return priced;
  const rate = Object.fromEntries((P.resources || []).map(r => [r.id, +r.rate || 0])), per = {};
  for (const a of P.activities) {
    if (a.status === 'Complete') continue;
    const d = a.status === 'Active' ? (a.remain ?? a.dur) : a.dur;
    const c = Object.entries(a.req || {}).reduce((s, [k2, u]) => s + (+u || 0) * (rate[k2] || 0) * d, 0);
    if (c > 0) per[a.id] = { td: c / 1000 }; // setup prices are in thousands (k)
  }
  return per;
}

/**
 * Price the remaining work. cpm = solveCPM(project) (for dates and float); xer = xerCostRows() or null; endOverride = end milestone id
 * (default: the setup's indirect end milestone, else the project finish).
 * Returns { per: {id: {td, fixed, total, sources[], unrated[]}}, missing[], coverage: {state, priced, of, missing[], pct, wd, wdMissing, endId}, direct }
 */
export function priceProject(project, cpm, inputs, xer, endOverride) {
  const live = project.activities.filter(a => a.status !== 'Complete' && a.kind !== 'LOE' && remOf(a) > 0);
  const per = {};
  const slot = (id) => per[id] || (per[id] = { td: 0, fixed: 0, sources: [], unrated: [] });
  const src = (s, n) => { if (!s.sources.includes(n)) s.sources.push(n); };
  const cal = (a) => project.calendars[a.cal || project.defaultCal];
  const hpd = (a) => cal(a).hoursPerDay || 8;
  const DD = project.dataDate | 0;
  const startOf = (a) => Math.max(DD, cpm.S[a.id]), remCd = (a) => Math.max(0, cpm.F[a.id] - startOf(a));
  // 1 XER cost
  const xerPriced = new Set();
  for (const a of live) { const c = xer && xer[a.id] && xer[a.id].cost; if (c > 0) { const s = slot(a.id); s.td += c; src(s, 'xer'); xerPriced.add(a.id); } }
  const open = live.filter(a => !xerPriced.has(a.id));
  // 2 rate card × remaining quantity (XER quantity, else units × remaining wd × hours/day)
  const rate = Object.fromEntries((inputs.rates || []).map(r => [r.rsrc, r]));
  if ((inputs.rates || []).length) for (const a of open) {
    const qty = xer && xer[a.id] ? xer[a.id].qty : Object.fromEntries(Object.entries(a.req || {}).map(([k, u]) => [k, u * remOf(a) * hpd(a)]));
    for (const [k, q] of Object.entries(qty)) {
      const r = rate[k]; if (r && r.exclude) continue;
      const s = slot(a.id);
      if (!r || r.rate == null) { s.unrated.push(k); continue; }
      s.td += q * r.rate; src(s, 'rates');
    }
  }
  // 3 spreads: day rate × union of tagged calendar days, shared by remaining calendar days
  const members = {};
  for (const t of inputs.spreadTags || []) {
    const set = members[t.spread] || (members[t.spread] = new Set());
    for (const a of open) if (t.act ? a.id === t.act : under(a.wbs, t.wbs)) set.add(a);
  }
  const spList = inputs.spreads || [];
  if (spList.length && open.length) {
    const openIdx = new Map(open.map((a, i) => [a.id, i]));
    const spOff = new Uint32Array(spList.length + 1);
    const spRates = new Float64Array(spList.length);
    const aIdxList = [], ivSList = [], ivFList = [];
    for (let i = 0; i < spList.length; i++) {
      const sp = spList[i];
      spOff[i] = aIdxList.length;
      spRates[i] = sp.dayRate != null ? sp.dayRate : Number.NaN;
      for (const a of (members[sp.id] || [])) {
        aIdxList.push(openIdx.get(a.id));
        ivSList.push(startOf(a));
        ivFList.push(cpm.F[a.id]);
      }
    }
    spOff[spList.length] = aIdxList.length;
    const wSp = wasmTimecostCostsSpreadUnion(open.length, spOff, spRates, Uint32Array.from(aIdxList), Float64Array.from(ivSList), Float64Array.from(ivFList));
    if (wSp) {
      for (let i = 0; i < open.length; i++) {
        const add = wSp[spList.length + i];
        if (add > 0) { const s = slot(open[i].id); s.td += add; src(s, 'spreads'); }
      }
    } else {
      for (const sp of spList) {
        const acts = [...(members[sp.id] || [])]; if (!acts.length || sp.dayRate == null) continue;
        const iv = acts.map(a => [startOf(a), cpm.F[a.id]]).filter(([s, f]) => f > s).sort((x, y) => x[0] - y[0]);
        let span = 0, cs = null, ce = null;
        for (const [s, f] of iv) { if (ce == null || s > ce) { if (ce != null) span += ce - cs; cs = s; ce = f; } else ce = Math.max(ce, f); }
        if (ce != null) span += ce - cs;
        const w = acts.reduce((t, a) => t + remCd(a), 0); if (!(w > 0)) continue;
        for (const a of acts) { const s = slot(a.id); s.td += sp.dayRate * span * remCd(a) / w; src(s, 'spreads'); }
      }
    }
  }
  // 4 lump sums (fixed)
  for (const l of inputs.lumpSums || []) {
    const tg = open.filter(a => (l.act ? a.id === l.act : under(a.wbs, l.wbs)));
    for (const a of tg) { const s = slot(a.id); s.fixed += l.amount / tg.length; src(s, 'lump sums'); }
  }
  // setup entries (manual per-activity split, or demo values) price what the template did not
  const has = (id) => per[id] && (per[id].td || per[id].fixed);
  for (const a of open) {
    const e = inputs.activities && inputs.activities[a.id];
    // normal = the activity's direct cost at normal duration, entered in setup; it counts as fixed cost
    if (!has(a.id) && e && (e.td != null || e.fixed != null || e.normal != null)) { const s = slot(a.id); s.td += e.td || 0; s.fixed += e.fixed ?? e.normal ?? 0; (e.sources || ['setup']).forEach(n => src(s, n)); }
  }
  // 5 WBS estimate fills only unpriced work
  for (const w of inputs.wbsEstimate || []) {
    const tg = open.filter(a => under(a.wbs, w.wbs) && !has(a.id)); if (!tg.length) continue;
    const wd = tg.reduce((t, a) => t + remOf(a), 0);
    for (const a of tg) { const s = slot(a.id); if (wd > 0) s.td += w.td * remOf(a) / wd; src(s, 'WBS estimate'); }
    const ft = w.fixedTarget ? tg.filter(a => a.id === w.fixedTarget) : tg;
    for (const a of ft) slot(a.id).fixed += w.fixed / ft.length;
  }
  const missing = [];
  let direct = 0;
  for (const a of live) {
    const s = per[a.id];
    if (!s || (!s.td && !s.fixed)) { if (s) s.total = null; else per[a.id] = { td: null, fixed: null, total: null, sources: [], unrated: [] }; missing.push(a.id); continue; }
    s.total = s.td + s.fixed; direct += s.total;
  }
  // coverage of the remaining driving-path DURATION (US-CC01): the activities whose duration drives the end milestone
  // (drivingNet durOn, recomputed on the CPM; not TF <= 0, which also catches deadline-constrained work off the path),
  // weighted by remaining working days. pct = priced share of that duration; 'full' only at 100%.
  const endId = pathEnd(project, cpm, inputs, endOverride);
  const net = endId ? drivingNet(project, cpm, endId) : null;
  const path = live.filter(a => net && net.durOn.has(a.id));
  const pm = path.filter(a => missing.includes(a.id) || (per[a.id].unrated || []).length);
  const wdAll = path.reduce((t, a) => t + remOf(a), 0), wdMiss = pm.reduce((t, a) => t + remOf(a), 0);
  const state = !path.length ? 'none' : pm.length === 0 ? 'full' : wdMiss >= wdAll ? 'none' : 'partial';
  const pct = wdAll > 0 ? Math.round((1000 * (wdAll - wdMiss)) / wdAll) / 10 : null;
  return { per, missing, direct: missing.length === live.length ? null : direct, coverage: { state, priced: path.length - pm.length, of: path.length, missing: pm.map(a => a.id), pct, wd: wdAll, wdMissing: wdMiss, endId } };
}
// the end milestone the driving path is traced to: the setup's indirect end milestone when it is in the project, else the latest early finish
function pathEnd(project, cpm, inputs, endOverride) {
  const ids = new Set(project.activities.map(a => a.id));
  const given = endOverride || (inputs && inputs.indirectEndMilestone);
  if (given && ids.has(given)) return given;
  const last = project.activities.filter(a => a.kind !== 'LOE').reduce((b, a) => (!b || cpm.EF[a.id] > cpm.EF[b.id] ? a : b), null);
  return last ? last.id : null;
}

/** Days past the LD date → LD exposure, capped. Null when the rate is not set. */
export function ldExposure(money, daysLate) {
  if (money == null || money.ldRate == null) return null;
  const v = Math.max(0, daysLate) * money.ldRate;
  return money.ldCap != null ? Math.min(v, money.ldCap) : v;
}

/** LD saved by finishing `wd` instead of `normalWd` working days after the data date, against an LD date `ldWd` wd out. Null without a rate or date. */
export function ldAvoided(money, ldWd, normalWd, wd) {
  if (ldWd == null || !money || money.ldRate == null) return null;
  return ldExposure(money, normalWd - ldWd) - ldExposure(money, wd - ldWd);
}

/** Delay-vs-cost: per crash step, working days past the LD date (negative = early), the LD money that finish owes and the crash cost paid so far. Null without an LD date. */
export function delayCost(money, ldWd, steps) {
  if (ldWd == null) return null;
  const rate = money && money.ldRate != null ? money.ldRate : null, cap = money && money.ldCap != null ? money.ldCap : null;
  const w = wasmTimecostCostsLdBatch(rate != null ? rate : Number.NaN, cap != null ? cap : Number.NaN, ldWd, Float64Array.from(steps, r => r.wd));
  if (w) {
    return {
      rate, cap, capDays: Number.isNaN(w[0]) ? null : w[0],
      rows: steps.map((r, i) => ({ step: r.step, wd: r.wd, late: w[1 + i * 2], ld: Number.isNaN(w[2 + i * 2]) ? null : w[2 + i * 2], added: r.added ?? null })),
    };
  }
  return {
    rate, cap, capDays: rate > 0 && cap != null ? cap / rate : null,
    rows: steps.map(r => ({ step: r.step, wd: r.wd, late: r.wd - ldWd, ld: ldExposure(money, r.wd - ldWd), added: r.added ?? null })),
  };
}

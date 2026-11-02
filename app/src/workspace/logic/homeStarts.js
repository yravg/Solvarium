// Home tab step 4 (docs/requirements/home-tab.prd.md HOM-030, 031, 041, 043, 080; canvas boards HM01, HM06): the Start from buttons,
// the Recent schedules rows, the columns by width and the schedule thumbnail, as plain data. Pure: no React, no DOM, no storage, no clock.
//
// Contract
//   STARTS                    -> [{ id, label, icon, needs?, preset? }]   six, in the HM01 order
//       label: i18n key ws.home.s_<id>; icon: a name of the vendored A1 Icon set; needs: 'schedule' when it does nothing without
//       an open schedule (HOM-041); preset: the id of agent/presets.js the start sends through Assist (HOM-030: dcma, critical, summary)
//   startList(hasProject)     -> [{ ...start, disabled: bool, reason: i18n key | '' }]   reason ws.home.needs_a_schedule ("Needs a schedule")
//   recentRows(rows, limit = 6, gallery = []) -> [{ id, name, code, activities, dataDate, updated, demo, catalog }]
//       rows: the view's map of the Projects store rows { id, name, code, kind, activities, dataDate (yyyy-mm-dd of the latest version),
//       updated (ISO time of the last edit) }. Newest edit first, ties by name then id. activities null when unknown (never 0);
//       dataDate / updated '' when missing or unreadable; a blank name shows the id. Rows without an id are dropped. catalog null.
//       demo: the Projects rule, store.js isDemoGalleryProject (kind demo, a TUT / DEMO- code, a tutorial name), so a demo copy in the
//       store is tagged Demo here as on Projects.
//       gallery: the Projects demo gallery in its order ({ key, code, name, scope }). Fewer store rows than limit: its entries fill the
//       rest as { id: 'demo:' + key, name, code, activities: null, dataDate: '', updated: '', demo: true, catalog: key } (HOM-031),
//       skipping an entry a Demo-tagged store row already copies (code, or code-N) and scope 'benchmark' entries (ASSUMED: the
//       benchmark-only demos have no baseline, scenarios or risks, so they are not schedules to start from).
//   cardSlots(width)          -> 6 | 3   card slots, the last one is New from a template; 3 below 1100 px (HOM-080)
//   tableCols(width)          -> [col]   name, code, activities, dataDate, edited; below 1100 px Edited drops first (HOM-080)
//   recentView(stored)        -> 'cards' | 'table'   the stored switch value; anything else reads as Cards
//   thumbOf({ bars, wbs }, rows = 8) -> { kind: 'bars', bars: [{ x, w, crit }] } | { kind: 'wbs', rows: [name] } | { kind: 'none' }
//       bars: [{ es, ef, crit }] early start / finish on the engine day grid (solveCPM ES / EF); x and w in percent of the span
//       min(es)..max(ef), one decimal, w at least 1 and x pulled in so x + w <= 100. More bars than rows: evenly spread picks of the
//       start-sorted list (index floor(i x (n - 1) / (rows - 1))), so the thumbnail keeps the whole span. No bar with a readable date
//       (or a zero span): the first WBS names (HOM-031 "a schedule with no dated bars shows its first WBS rows"). Nothing: none.
// Refusals: nothing throws; unknown input gives the empty or default answer.

import { isDemoGalleryProject } from '../../projects/store.js';

const st = (id, icon, o = {}) => ({ id, label: 'ws.home.s_' + id, icon, ...o });
const NEED = { needs: 'schedule' };

export const STARTS = [
  st('import', 'upload'),
  st('new', 'plus'),
  st('build', 'spark'),
  st('health', 'check', { ...NEED, preset: 'dcma' }),
  st('critical', 'chart', { ...NEED, preset: 'critical' }),
  st('summary', 'list', { ...NEED, preset: 'summary' }),
];

export function startList(hasProject) {
  return STARTS.map(s => {
    const off = s.needs === 'schedule' && !hasProject;
    return { ...s, disabled: off, reason: off ? 'ws.home.needs_a_schedule' : '' };
  });
}

const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(+v) ? null : +v);
const isoDay = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
const isoTime = (v) => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : '');

export function recentRows(rows, limit = 6, gallery = []) {
  const list = (Array.isArray(rows) ? rows : []).filter(r => r && r.id != null).map(r => ({
    id: r.id, name: String(r.name || r.id), code: String(r.code || ''), activities: num(r.activities),
    dataDate: isoDay(r.dataDate), updated: isoTime(r.updated), demo: isDemoGalleryProject({ kind: r.kind, code: String(r.code || ''), name: String(r.name || '') }), catalog: null,
  }));
  const at = (r) => (r.updated ? Date.parse(r.updated) : 0), n = Math.max(0, limit);
  const out = list.sort((a, b) => at(b) - at(a) || a.name.localeCompare(b.name) || String(a.id).localeCompare(String(b.id))).slice(0, n);
  const copied = (c) => list.some(r => r.demo && (r.code === c.code || (r.code.startsWith(c.code + '-') && /^\d+$/.test(r.code.slice(c.code.length + 1)))));
  for (const c of Array.isArray(gallery) ? gallery : []) {
    if (out.length >= n) break;
    if (!c || !c.key || !c.code || c.scope === 'benchmark' || copied(c)) continue;
    out.push({ id: 'demo:' + c.key, name: String(c.name || c.key), code: String(c.code), activities: null, dataDate: '', updated: '', demo: true, catalog: c.key });
  }
  return out;
}

export const cardSlots = (width) => (width >= 1100 ? 6 : 3);

const COLS = ['name', 'code', 'activities', 'dataDate', 'edited'];
export const tableCols = (width) => (width >= 1100 ? COLS.slice() : COLS.filter(c => c !== 'edited'));

export const recentView = (stored) => (stored === 'table' ? 'table' : 'cards');

const r1 = (v) => Math.round(v * 10) / 10;

export function thumbOf({ bars, wbs } = {}, rows = 8) {
  const dated = (Array.isArray(bars) ? bars : []).map((b, i) => ({ es: Number(b && b.es), ef: Number(b && b.ef), crit: !!(b && b.crit), i }))
    .filter(b => Number.isFinite(b.es) && Number.isFinite(b.ef) && b.ef >= b.es);
  const lo = dated.length ? Math.min(...dated.map(b => b.es)) : 0, hi = dated.length ? Math.max(...dated.map(b => b.ef)) : 0;
  if (dated.length && hi > lo) {
    const sorted = dated.sort((a, b) => a.es - b.es || a.i - b.i), n = sorted.length, k = Math.max(1, Math.min(rows, n));
    const pick = k >= n ? sorted : Array.from({ length: k }, (_, i) => sorted[k === 1 ? 0 : Math.floor(i * (n - 1) / (k - 1))]);
    return { kind: 'bars', bars: pick.map(b => {
      const w = Math.max(1, r1((b.ef - b.es) / (hi - lo) * 100));
      return { x: Math.min(r1((b.es - lo) / (hi - lo) * 100), r1(100 - w)), w, crit: b.crit };
    }) };
  }
  const names = (Array.isArray(wbs) ? wbs : []).map(s => String(s || '').trim()).filter(Boolean).slice(0, Math.max(0, rows));
  return names.length ? { kind: 'wbs', rows: names } : { kind: 'none' };
}

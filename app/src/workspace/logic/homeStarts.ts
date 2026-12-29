// Home tab step 4 (docs/requirements/home-tab.prd.md HOM-030, 031, 041, 043, 080; canvas boards HM01, HM06): the Start from buttons,
// the Recent schedules rows, the columns by width and the schedule thumbnail, as plain data. Pure: no React, no DOM, no storage, no clock.
//
// Contract
//   STARTS                    -> [{ id, label, icon, needs?, preset? }]   seven: the HM01 six with New schedule (F190 wizard) after New project, in order
//       label: i18n key ws.home.s_<id>; icon: a name of the vendored A1 Icon set; needs: 'schedule' when it does nothing without
//       an open schedule (HOM-041); preset: the id of agent/presets.js the start sends through Assist (HOM-030: dcma, critical, summary)
//   startList(hasProject)     -> [{ ...start, disabled, reason: '' | ws.home.needs_a_schedule, fix: '' | ws.home.open_demo }]   hasProject: the Home chip's schedule (homeMenu openOf)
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
//   recommendDemo(usage, demos) -> { key, area, reason } | null   the demo card marked "Recommended for you" (owner decision 2026-11-02,
//       HOM-043 with demos). usage: what the browser already keeps, read by the view, { tabs: [tab key], screens: [feature id],
//       favs: ['tab:<key>' | feature id] } (tabs: the header's remembered tab per group, panels.js header.last; screens: the recent
//       screens of the launcher, newest first, app.wsRecent(), one entry per opening; favs: the user's own favourite sets, favs.js mine,
//       a launcher resolved to its feature id). demos: the catalog keys of the demo cards on show, in order.
//       Every entry that names an area of REC_AREAS scores 1 for it; the highest score wins, a tie goes to the first area of REC_AREAS
//       (resources, risk, spider; ASSUMED: the order of the canvas side menu). The area's demos are tried in order, the first on show
//       is the pick:
//         resources: tabs gantt, timecost; screens F11 assignments, F14 resource loading, F17 resource table, F18 resource-constrained
//           options, F44 levelling results, F51 crews, F57 resource periods -> demo-riv (Riverside: 6 crews, crash costs)
//         risk: tab risk; screens F43, F60, F61, F62, F63, F66 Monte Carlo, F98 risk results, F132 -> sample-offshore (an offshore
//           campaign opened with the demo pack's risk register and ranges), then demo-riv
//         spider: tab drag; screens F06 float, drag and criticality, F13 Spider tables, F33 Spider gap register -> demo-spider-5
//           (the Spider road: minute schedule, floats, drag, the Benchmark against Spider)
//       No score, or no demo of the area on show: the first card (demos[0], the demo the Projects page puts first, demo.js demoFirst),
//       area 'default'. reason: i18n key ws.home.rec_why_<area>. No demo on show: null.
// Refusals: nothing throws; unknown input gives the empty or default answer.

import { isDemoGalleryProject } from '../../projects/store.ts';

export interface HomeStartItem {
  id: string;
  label: string;
  icon: string;
  needs?: string;
  preset?: string;
}

export interface HomeStartState extends HomeStartItem {
  disabled: boolean;
  reason: string;
  fix: string;
}

export interface RecentScheduleRow {
  id: string;
  name: string;
  code: string;
  activities: number | null;
  dataDate: string;
  updated: string;
  demo: boolean;
  catalog: string | null;
}

export type HomeThumbResult =
  | { kind: 'bars'; bars: Array<{ x: number; w: number; crit: boolean }> }
  | { kind: 'wbs'; rows: string[] }
  | { kind: 'none' };

export interface RecommendedDemo {
  key: string;
  area: string;
  reason: string;
}

const st = (id: string, icon: string, o: Partial<HomeStartItem> = {}): HomeStartItem => ({ id, label: 'ws.home.s_' + id, icon, ...o });
const NEED: Partial<HomeStartItem> = { needs: 'schedule' };

export const STARTS: HomeStartItem[] = [
  st('import', 'upload'),
  st('new', 'plus'),
  st('schedule', 'file'),
  st('build', 'spark'),
  st('health', 'check', { ...NEED, preset: 'dcma' }),
  st('critical', 'chart', { ...NEED, preset: 'critical' }),
  st('summary', 'list', { ...NEED, preset: 'summary' }),
];

export function startList(hasProject: boolean): HomeStartState[] {
  return STARTS.map(s => {
    const off = s.needs === 'schedule' && !hasProject;
    return { ...s, disabled: off, reason: off ? 'ws.home.needs_a_schedule' : '', fix: off ? 'ws.home.open_demo' : '' };
  });
}

const num = (v: unknown): number | null => (v === null || v === undefined || v === '' || !Number.isFinite(+v) ? null : +v);
const isoDay = (v: unknown): string => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
const isoTime = (v: unknown): string => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : '');

export function recentRows(rows: any[] | null | undefined, limit = 6, gallery: any[] = []): RecentScheduleRow[] {
  const list: RecentScheduleRow[] = (Array.isArray(rows) ? rows : []).filter(r => r && r.id != null).map(r => ({
    id: r.id, name: String(r.name || r.id), code: String(r.code || ''), activities: num(r.activities),
    dataDate: isoDay(r.dataDate), updated: isoTime(r.updated), demo: isDemoGalleryProject({ kind: r.kind, code: String(r.code || ''), name: String(r.name || '') }), catalog: null,
  }));
  const at = (r: RecentScheduleRow): number => (r.updated ? Date.parse(r.updated) : 0), n = Math.max(0, limit);
  const out = list.sort((a, b) => at(b) - at(a) || a.name.localeCompare(b.name) || String(a.id).localeCompare(String(b.id))).slice(0, n);
  const copied = (c: any): boolean => list.some(r => r.demo && (r.code === c.code || (r.code.startsWith(c.code + '-') && /^\d+$/.test(r.code.slice(c.code.length + 1)))));
  for (const c of Array.isArray(gallery) ? gallery : []) {
    if (out.length >= n) break;
    if (!c || !c.key || !c.code || c.scope === 'benchmark' || copied(c)) continue;
    out.push({ id: 'demo:' + c.key, name: String(c.name || c.key), code: String(c.code), activities: null, dataDate: '', updated: '', demo: true, catalog: c.key });
  }
  return out;
}

export const cardSlots = (width: number): 6 | 3 => (width >= 1100 ? 6 : 3);

const COLS = ['name', 'code', 'activities', 'dataDate', 'edited'];
export const tableCols = (width: number): string[] => (width >= 1100 ? COLS.slice() : COLS.filter(c => c !== 'edited'));

export const recentView = (stored: unknown): 'cards' | 'table' => (stored === 'table' ? 'table' : 'cards');

const r1 = (v: number): number => Math.round(v * 10) / 10;

export function thumbOf({ bars, wbs }: { bars?: any[]; wbs?: any[] } = {}, rows = 8): HomeThumbResult {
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

const area = (tabs: string[], screens: string[], demos: string[]) => ({ tabs, screens, demos });
export const REC_AREAS: Record<string, { tabs: string[]; screens: string[]; demos: string[] }> = {
  resources: area(['gantt', 'timecost'], ['F11', 'F14', 'F17', 'F18', 'F44', 'F51', 'F57'], ['demo-riv']),
  risk: area(['risk'], ['F43', 'F60', 'F61', 'F62', 'F63', 'F66', 'F98', 'F132'], ['sample-offshore', 'demo-riv']),
  spider: area(['drag'], ['F06', 'F13', 'F33'], ['demo-spider-5']),
};

export function recommendDemo(usage: { tabs?: any; screens?: any; favs?: any } | null | undefined, demos: unknown): RecommendedDemo | null {
  const on = (Array.isArray(demos) ? demos : []).filter((k): k is string => typeof k === 'string');
  if (!on.length) return null;
  const u = usage || {}, list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const tabs = [...list(u.tabs), ...list(u.favs).filter(x => x.startsWith('tab:')).map(x => x.slice(4))];
  const screens = [...list(u.screens), ...list(u.favs).filter(x => !x.startsWith('tab:'))];
  let best: string | null = null, top = 0;
  for (const [name, a] of Object.entries(REC_AREAS)) {
    const n = tabs.filter(t => a.tabs.includes(t)).length + screens.filter(f => a.screens.includes(f)).length;
    if (n > top) { top = n; best = name; }
  }
  const key = best ? REC_AREAS[best].demos.find(k => on.includes(k)) : null;
  return key && best ? { key, area: best, reason: 'ws.home.rec_why_' + best } : { key: on[0], area: 'default', reason: 'ws.home.rec_why_default' };
}

// P6 activity-table layouts (P6BP-150 to 173). A preset is columns, widths, the WBS band and the bottom dock.
// Pure: applyPreset returns the previous slice so the caller can put it back. The Gantt reads layCols.
import { progressPct } from '../../analysis/gantt/progress.js';
import { P6_DEFAULT } from './tabs.js';
import { P6_GLOBAL } from './p6Layouts.generated.js';

const num = (v) => { const n = +v; return Number.isFinite(n) ? n : 0; };
const show = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));

// Keys the table can fill from the activity. sd / fd / dur / tf are the dates and float the Gantt already formats.
const COL = {
  id: { label: 'ws.p6bp7.col_id', w: 80 },
  name: { label: 'ws.p6bp7.col_name', w: 160 },
  sd: { label: 'ws.p6bp7.col_start', w: 78 },
  fd: { label: 'ws.p6bp7.col_finish', w: 78 },
  dur: { label: 'ws.p6bp7.col_dur', w: 90, num: true },
  remain: { label: 'ws.p6bp7.col_remain', w: 90, num: true, sum: true },
  schedPct: { label: 'ws.p6bp7.col_sched', w: 110, num: true },
  tf: { label: 'ws.p6bp7.col_tf', w: 60, num: true },
  budgCost: { label: 'ws.p6bp7.col_cost', w: 120, num: true, sum: true },
  actLabor: { label: 'ws.p6bp7.col_units', w: 110, num: true, sum: true },
  roles: { label: 'ws.p6bp7.col_roles', w: 100 },
  resources: { label: 'ws.p6bp7.col_res', w: 140 },
};
const SORT = new Set(['id', 'name', 'dur', 'sd', 'fd', 'tf']);

const spec = (pairs) => pairs.map(([key, w]) => ({
  key, label: COL[key].label, w: w || COL[key].w, num: !!COL[key].num, sum: !!COL[key].sum,
  just: COL[key].num ? 'flex-end' : (key === 'id' ? 'center' : 'flex-start'),
  sortKey: SORT.has(key) ? key : undefined,
}));

const SHARED = { structure: 'wbs', wbs: true, sortKey: 'id', sortDir: 'asc', groupTotals: true, openFilter: 'normal', view: 'act', rowH: 18 };

export const PRESETS = [
  {
    id: 'p6-wbs', name: 'Classic WBS',
    columns: spec([['id', 91], ['name', 178], ['sd', 78], ['fd', 67]]),
    gantt: { ...SHARED, bandColors: true, bandPalette: 'pastel', groupShow: 'name' },
    bottom: { open: false },
  },
  {
    id: 'p6-gantt', name: 'Gantt Chart',
    columns: spec([['id', 91], ['name', 178], ['budgCost', 73], ['actLabor', 63], ['sd', 78], ['fd', 67], ['roles', 60], ['resources', 200]]),
    gantt: { ...SHARED, bandColors: true, bandPalette: 'pastel', groupShow: 'both' },
    bottom: { open: true, panel: 'p6', tab: 'resources', max: false },
  },
  {
    id: 'p6-schedule', name: 'Classic Schedule',
    columns: spec([['id', 131], ['name', 143], ['dur', 90], ['remain', 90], ['schedPct', 90], ['sd', 65], ['fd', 62], ['tf', 60]]),
    gantt: { ...SHARED, bandColors: true, bandPalette: 'p6', groupShow: 'both' },
    bottom: { open: true, panel: 'p6', tab: 'general', max: false, display: P6_DEFAULT.slice() },
  },
];

// P6BP-162: no pane is a date grid of remaining labor units.
export const SKIPPED = [
  { id: 'P6BP-162', why: 'No spreadsheet pane shows remaining labor units by period. The Gantt panes are charts.' },
];

/** Activity-row pixels. A layout rowH wins while that layout is on; otherwise the F40 density pref. Compact scales only auto. This does not write the pref. */
export function activityRowPx(rowH, mode, nAct, denseK = 1) {
  const n = +rowH;
  if (rowH != null && rowH !== '' && Number.isFinite(n) && n > 0) return Math.round(n);
  const k = Number.isFinite(+denseK) ? +denseK : 1;
  return mode === '20' ? 20 : mode === '24' ? 24 : Math.round((nAct <= 45 ? 26 : nAct <= 80 ? 22 : 19) * k);
}

/** Bar, milestone and the largest grid font (11.5 px) inside one activity row. The 9 px diamond is the one ganttView paints. */
export function rowChrome(base) {
  const barH = Math.max(7, base - 12);
  const yPad = Math.floor((base - barH) / 2);
  const ms = 9;
  const msTop = yPad + barH / 2 - ms / 2;
  const fs = 11.5, labelFs = fs - 1.5, labelTop = (base - labelFs) / 2 - 1;
  const flexTop = yPad + barH + 2, alapTop = yPad - 1, alapH = barH + 2;
  const fits = yPad >= 0 && yPad + barH <= base && msTop >= 0 && msTop + ms <= base
    && labelTop >= 0 && labelTop + fs + 1 <= base && flexTop <= base && alapTop >= 0 && alapTop + alapH <= base;
  return { barH, yPad, ms, msTop, fits };
}

export const presetById = (id) => PRESETS.find(p => p.id === id) || null;

export function ganttOf(preset) {
  const colW = {};
  for (const c of preset.columns) colW[c.key] = c.w;
  return { ...preset.gantt, layCols: preset.columns.map(c => c.key), colW, layoutId: preset.id };
}

export function layColumns(keys, colW = {}) {
  return (keys || []).filter(k => COL[k]).map(k => ({ ...COL[k], key: k, w: colW[k] || COL[k].w, num: !!COL[k].num, sum: !!COL[k].sum, just: COL[k].num ? 'flex-end' : (k === 'id' ? 'center' : 'flex-start'), sortKey: SORT.has(k) ? k : undefined, label: COL[k].label }));
}

const laborish = (project, row) => {
  const own = String(row.type || row.rsrcType || '');
  if (/mat|equip|non/i.test(own)) return false;
  const res = (project.resources || []).find(r => r.id === row.rsrc);
  return !/mat|equip|non/i.test(String((res && (res.type || res.kind)) || ''));
};

export function budgetedCost(project, a) {
  const rows = Array.isArray(a.asg) ? a.asg : null;
  if (rows && rows.some(g => g.cost != null || g.costBudget != null)) return rows.reduce((t, g) => t + num(g.cost != null ? g.cost : g.costBudget), 0);
  if (+a.cost > 0) return +a.cost;
  const rates = Object.fromEntries((project.resources || []).map(r => [r.id, +r.rate || 0]));
  if (rows && rows.length) return rows.reduce((t, g) => t + num(g.unitsPerDay != null ? g.unitsPerDay : g.budgeted) * (rates[g.rsrc] || 0) * num(a.dur), 0);
  return Object.entries(a.req || {}).reduce((t, [k, u]) => t + num(u) * (rates[k] || 0) * num(a.dur), 0);
}

export function actualLabor(project, a) {
  if (Array.isArray(a.asg)) return a.asg.reduce((t, g) => t + (laborish(project, g) ? num(g.actual != null ? g.actual : g.actQty) : 0), 0);
  let t = 0;
  for (const [rid, q] of Object.entries(a.actQty || {})) if (laborish(project, { rsrc: rid })) t += num(q);
  return t;
}

export function remainOf(a) {
  if (a.remain != null && a.remain !== '') return num(a.remain);
  return a.status === 'Complete' ? 0 : null;
}

/** Schedule % from the progress helper. a.remain fills the helper when the activity has no P6 duration bag. */
export function schedulePct(a) {
  const direct = progressPct(a, 'dur');
  if (direct != null) return direct;
  if (!(a.dur > 0) || a.remain == null) return null;
  return progressPct({ ...a, p6: { ...(a.p6 || {}), target: a.dur, remain: a.remain } }, 'dur');
}

export function rolesOf(a) {
  return [...new Set((Array.isArray(a.asg) ? a.asg : []).map(g => g.role).filter(Boolean))].join(', ');
}

export function resourcesOf(project, a) {
  const name = (id) => { const r = (project.resources || []).find(x => x.id === id); return r ? (r.name || r.id) : id; };
  if (Array.isArray(a.asg) && a.asg.length) return [...new Set(a.asg.map(g => g.rsrc).filter(Boolean).map(name))].join(', ');
  return Object.keys(a.req || {}).map(name).join(', ');
}

function one(project, a, key, fmt) {
  if (key === 'id') return a.id || '';
  if (key === 'name') return fmt.name != null ? fmt.name : (a.name || '');
  if (key === 'sd') return fmt.sd || '';
  if (key === 'fd') return fmt.fd || '';
  if (key === 'dur') return fmt.dur || '';
  if (key === 'tf') return fmt.tf || '';
  if (key === 'remain') { const v = remainOf(a); return v == null ? '' : show(v); }
  if (key === 'schedPct') { const v = schedulePct(a); return v == null ? '' : v + '%'; }
  if (key === 'budgCost') return show(budgetedCost(project, a));
  if (key === 'actLabor') return show(actualLabor(project, a));
  if (key === 'roles') return rolesOf(a);
  if (key === 'resources') return resourcesOf(project, a);
  return '';
}

function rawNum(project, a, key) {
  if (key === 'budgCost') return budgetedCost(project, a);
  if (key === 'actLabor') return actualLabor(project, a);
  if (key === 'remain') return remainOf(a);
  return null;
}

export function layCellsOf(project, a, cols, fmt = {}) {
  return cols.map(c => one(project, a, c.key, fmt));
}

/** Band row: summed cost and labor units (and remaining duration). Dates and the name come from fmt. */
export function rollCells(project, acts, cols, fmt = {}) {
  const sums = {};
  for (const a of acts) for (const c of cols) if (c.sum) {
    const n = rawNum(project, a, c.key);
    if (n != null) sums[c.key] = (sums[c.key] || 0) + n;
  }
  return cols.map(c => {
    if (c.key === 'name') return fmt.name || '';
    if (c.sum && sums[c.key] != null) return show(sums[c.key]);
    if (c.key === 'sd') return fmt.sd || '';
    if (c.key === 'fd') return fmt.fd || '';
    if (c.key === 'dur') return fmt.dur || '';
    return '';
  });
}

const GKEYS = ['layCols', 'colW', 'structure', 'wbs', 'sortKey', 'sortDir', 'bandColors', 'bandPalette', 'groupTotals', 'openFilter', 'view', 'layoutId', 'rowH'];

export function shot(state) {
  const g = (state && state.gantt) || {}, b = (state && state.bottom) || {};
  const gantt = {};
  for (const k of GKEYS) {
    if (k === 'colW') gantt[k] = { ...(g.colW || {}) };
    else if (k === 'layCols') gantt[k] = Array.isArray(g.layCols) ? g.layCols.slice() : [];
    else gantt[k] = g[k] === undefined ? null : g[k];
  }
  return { gantt, bottom: { open: !!b.open, tab: b.tab || '', max: !!b.max, display: Array.isArray(b.display) ? b.display.slice() : [] } };
}

export function applyPreset(id, state) {
  const p = presetById(id);
  if (!p) return null;
  const prev = shot(state);
  const bottom = p.bottom.open
    ? { open: true, panel: 'p6', tab: p.bottom.tab, max: false, display: p.bottom.display ? p.bottom.display.slice() : prev.bottom.display }
    : { open: false, tab: prev.bottom.tab, max: false, display: prev.bottom.display };
  return { id: p.id, gantt: ganttOf(p), bottom, prev };
}

export const restorePreset = (applied) => (applied ? applied.prev : null);

/** Shell layout list entries. layoutPatch resolves the real patch. */
export const p6Shell = () => PRESETS.map(p => ({ id: p.id, p6: true, collapsed: true, nav: true, bottom: !!p.bottom.open, panes: ['props'], tab: 'gantt' }));

/** A W7 preset or one of the 31 P6 Global layouts (P6BP-231) as a shell patch; null when unknown. */
export function p6LayoutPatch(id) {
  const p = presetById(id);
  const g = p ? null : P6_GLOBAL.find(x => x.id === id);
  if (!p && !g) return null;
  const pb = p ? p.bottom : g.bottom;
  const bottom = pb.open
    ? { open: true, panel: 'p6', tab: pb.tab, max: false, ...(pb.display ? { display: pb.display.slice() } : {}) }
    : { open: false };
  return {
    id, tab: 'gantt',
    ribbon: { collapsed: true },
    nav: { open: true, folded: false },
    bottom, insp: { open: true, folded: false, fold: [], panes: ['props'] },
    gantt: p ? ganttOf(p) : { ...g.gantt, layCols: g.gantt.layCols.slice(), colW: { ...g.gantt.colW } },
  };
}

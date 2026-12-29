// F47 print preview: what a saved Gantt layout (analysis/gantt/layouts.js) and a saved filter (F24, project.ext.F24.saved) change in the printed Gantt. Pure.
// A print template carries both as references: setup.layout = layout id, setup.filter = saved filter name ('' = none), so a saved template reprints the same.
//   printView(project, cpm, setup, { layouts, day0 (epoch day), E (the engine, for F24 fields) }) -> { ppd, extra, ids, shown, of, missing }
//     ppd    px per day of the chart: layout.ppd, else the layout zoom (hour .. year); undefined = the print default; 'whole' / 'fromDD' also leave the default
//     extra  table columns after ID / Activity / Dur: the layout's labelFields tf (total float, days), sd (start), fd (finish); [] without a layout
//     right  the columns of the right table part (setup.more.rightCols: tf, sd, fd), printed after the chart; [] by default
//     ids    Set of the activities the filter keeps, null = all
//     missing  ['layout' | 'filter'] when a reference no longer exists (the print then runs without it, the window says so)
// ASSUMED: Spider's printpat table has no layout / filter field (probe pack: Code, Name, Corners, Scale, Print* flags; ContentCodes is empty), so these two references
// are this app's own extension of a print template. ASSUMED: the print table takes the layout's labelFields columns that the day-grid CPM can fill (no free float there).
import { ZOOM_PPD } from '../../analysis/gantt/settings.js';
import { evalFilter, savedOf } from './filterBuilder.js';
import { isoOfDay } from './reportGrid.ts';

export interface PrintViewActivity { id: string; [key: string]: unknown }
export interface PrintViewCpm { TF?: Record<string, number>; S: Record<string, number>; F: Record<string, number> }
export interface PrintViewCol { key: string; label: string; w: number; just?: string; of: (a: PrintViewActivity) => string }
export interface PrintViewSetup { layout?: string; filter?: string; more?: { rightCols?: string[] } }
export interface PrintViewLayout { id: string; settings: { ppd?: number | null; zoom?: string; labelFields?: string[] } }
export interface PrintViewOptions { layouts?: PrintViewLayout[]; day0?: number; E?: unknown }
export interface PrintViewResult {
  ppd: number | undefined;
  extra: PrintViewCol[];
  right: PrintViewCol[];
  ids: Set<string> | null;
  shown: number;
  of: number;
  missing: Array<'layout' | 'filter'>;
}

const COLS: Record<string, { label: string; w: number; just?: string; of: (a: PrintViewActivity, c: PrintViewCpm, d0: number) => string }> = {
  tf: { label: 'TF', w: 44, just: 'flex-end', of: (a, c) => String(Math.round((c.TF && c.TF[a.id]) || 0)) },
  sd: { label: 'Start', w: 78, of: (a, c, d0) => isoOfDay(d0 + Math.floor(c.S[a.id])) },
  fd: { label: 'Finish', w: 78, of: (a, c, d0) => isoOfDay(d0 + Math.floor(c.F[a.id])) },
};

export function printView(project: { activities: PrintViewActivity[] }, cpm: PrintViewCpm, setup?: PrintViewSetup | null, { layouts = [], day0 = 0, E }: PrintViewOptions = {}): PrintViewResult {
  const s = setup || {}, missing: Array<'layout' | 'filter'> = [];
  const out: PrintViewResult = { ppd: undefined, extra: [], right: ((s.more && s.more.rightCols) || []).filter(k => COLS[k]).map(k => ({ ...COLS[k], key: k, of: (a) => COLS[k].of(a, cpm, day0) })), ids: null, shown: project.activities.length, of: project.activities.length, missing };
  if (s.layout) {
    const l = layouts.find(x => x.id === s.layout), st = l && l.settings;
    if (!l || !st) missing.push('layout');
    else {
      out.ppd = st.ppd != null ? st.ppd : (st.zoom ? (ZOOM_PPD as Record<string, number>)[st.zoom] : undefined);
      out.extra = (st.labelFields || []).filter(k => COLS[k]).map(k => ({ ...COLS[k], key: k, of: (a) => COLS[k].of(a, cpm, day0) }));
    }
  }
  if (s.filter) {
    const f = (savedOf(project) as Array<{ name: string; def: unknown }>).find(x => x.name === s.filter);
    if (!f) missing.push('filter');
    else { const r = evalFilter(project, f.def, { E, cpm, day0: day0 * 86400000 }); if (r.active) { out.ids = r.ids; out.shown = r.count; } }
  }
  return out;
}

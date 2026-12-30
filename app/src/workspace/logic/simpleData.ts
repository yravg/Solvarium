import * as P from './pipeline.ts'; // Simple mode stage 2 (owner 13-Dec-2026): the board E dataset from the open project. The cards and wires are F207's (pipeline.js factsOf / chartsOf / buildGraph); a card is kept only when the schedule holds the data behind it, and the sources the file lacks are named on one note instead of drawn as cards. Pure: no React, no app; node-tested by scripts/test-simple-real.mjs.

export interface SimpleBaselineInfo {
  matched: number;
  name: string;
}

export interface SimpleRealGraphOptions {
  levelled?: boolean;
  baseline?: SimpleBaselineInfo | null;
}

export interface SimpleRunChangesInput {
  now: any;
  after: any;
  project: any;
  fmtFinish: (makespan: number) => string;
  unit?: string;
}

export interface SimpleRunChanges {
  moved: number;
  finishBefore: string;
  finishAfter: string;
  spanBefore: number;
  spanAfter: number;
  overBefore: number;
  overAfter: number;
  any: boolean;
}

const EMPTY = { n: [], e: [], t: [] };
const has = (v: unknown): boolean => Array.isArray(v) ? v.length > 0 : !!v;

export function realFacts({ project, cpm, health = [], startISO }: { project: any; cpm: any; health?: any[]; startISO?: string }): any { // input: { project, cpm, health, startISO, name, meta, levelled }; meta = the import meta (its baseline says whether the file holds a baseline project)
  const f: any = P.factsOf(project, cpm, { startISO, health });
  const known = new Set(((project && project.resources) || []).map((r: any) => r.id));
  f.demand = ((project && project.activities) || []).filter((a: any) => Object.entries(a.req || {}).some(([r, u]: [string, any]) => u > 0 && known.has(r))).length;
  return f;
}

export function baselineOf(meta: any): SimpleBaselineInfo | null {
  const b = meta && meta.baseline;
  return b && b.source && b.source !== 'none' ? { matched: b.matched | 0, name: b.shortName || '' } : null;
}

export function realGraph(f: any, t: (key: string, params?: Record<string, any>) => string, charts: Record<string, any> = {}, { levelled = false, baseline = null }: SimpleRealGraphOptions = {}): any {
  const keep: Record<string, boolean> = {
    UPD: f.progress > 0, RES: f.resources > 0, LEV: f.resources > 0 && f.demand > 0, COST: f.bac > 0, SC: f.bac > 0 && has(charts.SC),
    CAL: f.calendars.length > 0, LOGIC: f.links > 0, LA: f.ok && f.look > 0, RH: f.resources > 0 && has(charts.RH), FD: f.ok && has(charts.FD),
    DR: f.dcmaChecks > 0 && has(charts.DR), MC: false, SNAP: false,
  };
  const g: any = P.buildGraph(f, t, EMPTY, charts);
  const nodes: any[] = g.nodes.filter((n: any) => keep[n.id] !== false);
  if (baseline) nodes.splice(Math.max(0, nodes.findIndex((n: any) => n.st > 0)), 0, { id: 'BL', st: 0, k: 'source', l: t('ws.simple.e_bl'), s: t('ws.simple.e_bl_s', { n: baseline.matched }), why: t('ws.simple.e_bl_w') });
  const ids = new Set(nodes.map((n: any) => n.id));
  const edges: any[] = g.edges.filter((e: any) => ids.has(e[0]) && ids.has(e[1]));
  if (baseline && ids.has('GANTT')) edges.push(['BL', 'GANTT', t('ws.simple.e_bl_e'), '']);
  const missing: string[] = [];
  if (!keep.COST) missing.push(t('ws.simple.e_ns_cost'));
  if (!baseline) missing.push(t('ws.simple.e_ns_bl'));
  if (!keep.UPD) missing.push(t('ws.simple.e_ns_upd'));
  if (!keep.RES) missing.push(t('ws.simple.e_ns_res'));
  const todo = !levelled && ids.has('LEV') ? ['LEV'] : [];
  return { stages: g.stages, nodes, edges, todo, missing, keep };
}

export function boardData(input: any, t: (key: string, params?: Record<string, any>) => string): any {
  const f = realFacts(input);
  const charts = P.chartsOf(input.project, input.cpm, f, input.health || []);
  const baseline = baselineOf(input.meta);
  const g = realGraph(f, t, charts, { levelled: !!input.levelled, baseline });
  const name = input.name || f.name || t('ws.simple.e_untitled');
  const dd = P.fmtDay(f.dataISO), fin = f.ok ? P.fmtDay(f.finishISO) : '';
  const title = t('ws.simple.e_title', { name });
  const ids = new Set(g.nodes.map((n: any) => n.id)), only = (l: string[]): string[] => l.filter(id => ids.has(id));
  const secs = [
    [t('ws.simple.e_h_status'), f.ok ? t('ws.simple.e_r_status', { wd: f.makespanWd, date: fin, dd }) : f.error, only(['CPM', 'UPD'])],
    [t('ws.simple.e_h_crit'), t('ws.simple.e_r_crit', { n: f.critical }), only(['GANTT', 'CPM'])],
    ...(ids.has('LEV') ? [[t('ws.simple.e_h_res'), t('ws.simple.e_r_res', { n: f.overloads, res: f.overRes.join(', ') || '—' }), only(['LEV', 'RES', 'RH'])]] : []),
    ...(ids.has('COST') ? [[t('ws.simple.e_h_cost'), t('ws.simple.e_r_cost', { bac: P.fmtMoney(f.bac, f.currency) }), only(['COST', 'SC'])]] : []),
    ...(ids.has('LA') ? [[t('ws.simple.e_h_la'), t('ws.simple.e_r_la', { n: f.look }), only(['LA'])]] : []),
    [t('ws.simple.e_h_chk'), t('ws.simple.e_r_chk', { n: f.dcmaFail, of: f.dcmaChecks }), only(['DCMA', 'DR', 'FD'])],
  ];
  const notes = g.missing.length ? [{ id: 'NS', x: 40, y: 560, h: t('ws.simple.e_nosrc_h'), t: g.missing.join(' ') }] : [];
  return {
    name: 'Solvarium', title, sub: t('ws.simple.e_sub', { n: f.acts, date: dd }), url: 'solvarium://pipeline/' + encodeURIComponent(name),
    chip: t('ws.simple.e_chip', { name, date: dd }), appchip: f.ok ? t('ws.simple.e_appchip', { date: dd, fin }) : t('ws.simple.e_appchip_dd', { date: dd }),
    agent: null, notes, edit: '', before: '', stages: g.stages, off: [0, 0, 30, 40, 0, 120], nodes: g.nodes, edges: g.edges, sheets: [],
    crs: f.ok ? t('ws.simple.e_crs', { n: f.critical, date: fin, wd: f.makespanWd }) : f.error, chat: [],
    tabs: [title, t('ws.simple.k_gantt'), g.keep.SC ? t('ws.pl.n_sc') : '', t('ws.simple.e_rep_tab')],
    report: { title: t('ws.simple.e_rep_title', { name }), sub: t('ws.simple.e_rep_sub', { date: dd }), secs },
    charts: { nodes: [], edges: [] }, changed: [], todo: g.todo, run: { id: 0, seed: '—', fp: fingerprint(input.cpm) }, fail: {},
    facts: f, missing: g.missing,
  };
}

export function fingerprint(cpm: any): string {
  if (!cpm || !cpm.ok) return '—';
  let h = 5381;
  const S: Record<string, number> = cpm.S || cpm.ES || {};
  for (const k of Object.keys(S).sort()) { const s = k + ':' + S[k] + ';'; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; }
  return h.toString(16).padStart(8, '0').slice(0, 4) + '…' + String(cpm.makespan);
}

export function runChanges({ now, after, project, fmtFinish, unit }: SimpleRunChangesInput): SimpleRunChanges | null { // What a finished Run would change, for the right pane and the chat: finish, duration, overloads, moved activities.
  if (!now || !after || !now.ok || !after.ok) return null;
  const S0: Record<string, number> = now.S || now.ES || {}, S1: Record<string, number> = after.S || after.ES || {};
  const moved = ((project && project.activities) || []).filter((a: any) => a.id in S0 && a.id in S1 && S0[a.id] !== S1[a.id]).length;
  const span = (r: any): number => (unit === 'wd' && r.makespanWd != null ? r.makespanWd : r.makespan);
  return {
    moved, finishBefore: fmtFinish(now.makespan), finishAfter: fmtFinish(after.makespan), spanBefore: span(now), spanAfter: span(after),
    overBefore: (now.overloads || []).length, overAfter: (after.overloads || []).length,
    any: moved > 0 || now.makespan !== after.makespan || (now.overloads || []).length !== (after.overloads || []).length,
  };
}

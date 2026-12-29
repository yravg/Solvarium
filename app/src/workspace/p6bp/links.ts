// P6BP W3 predecessors, successors and the driving / critical flags (computed, not stored).
import { addLink, removeLink, updateLink, keyOf } from '../logic/links.ts';
import { setSuccLink } from '../logic/linkEdit.ts';
import { drivingLinkSet, longestPathLinks } from '../../analysis/gantt/layers.ts';
import { solveCPM } from '../../engine/engine.js';

export interface LinkFlags {
  driving: Set<string>;
  critical: Set<string>;
  cpm: Record<string, any> | null;
}

export interface LinkRow {
  pred: string;
  succ: string;
  actId: string;
  actName: string;
  type: string;
  lag: number;
  status: string;
  primaryRes: string;
  resName: string;
  projId: string;
  wbs: string;
  start: number | null;
  finish: number | null;
  float: number | null;
  freeFloat: number | null;
  driving: boolean;
  critical: boolean;
  pct: number;
  origDur: number;
  remDur: number;
}

export interface AssignGroup {
  wbs: string;
  rows: Array<{ id: string; name: string }>;
}

export function p6Status(project: Record<string, any> | null | undefined, a: Record<string, any> | null | undefined): string {
  if (!a) return '';
  const dd = (project && project.dataDate) | 0;
  if (a.cancelled) return 'Not Started';
  if (a.status === 'Complete') return 'Completed';
  if (a.status === 'Active' || a.actStart != null) {
    const held = a.suspendDay != null && a.suspendDay <= dd && !(a.resumeDay != null && a.resumeDay <= dd);
    return held || a.status === 'Active' || a.actStart != null ? 'In Progress' : 'Not Started';
  }
  return 'Not Started';
}
function pctOf(a: Record<string, any> | null | undefined): number {
  const p = a && a.p6 && a.p6.phys != null ? +a.p6.phys : a ? +a.pct : NaN;
  if (Number.isFinite(p)) return Math.max(0, Math.min(100, Math.round(p)));
  return a && a.status === 'Complete' ? 100 : 0;
}
function resOf(project: Record<string, any>, id: string): Record<string, any> | null {
  if (!id) return null;
  return (project.resources || []).find((r: any) => r.id === id) || null;
}
export function resourceLabel(project: Record<string, any>, a: Record<string, any> | null | undefined, { elseFirst = false } = {}): string {
  if (!a) return '';
  let id: string = a.primary || '';
  if (!id && elseFirst) id = Object.keys(a.req || {}).find(k => a.req[k] > 0) || '';
  if (!id) return '';
  const r = resOf(project, id);
  return r ? (r.name || r.id) : id;
}

export function linkFlags(project: Record<string, any>, cpm?: Record<string, any> | null): LinkFlags {
  let c: Record<string, any> | null = cpm && cpm.ES ? cpm : null;
  if (!c) { try { c = solveCPM(project); } catch { c = null; } }
  if (!c || !c.ES) return { driving: new Set(), critical: new Set(), cpm: c };
  const driving = drivingLinkSet(project, c);
  let onPath = new Set<string>();
  try { onPath = longestPathLinks(project, c).links; } catch { onPath = new Set(); }
  const crit = c.critical instanceof Set ? c.critical : new Set(c.critical || []);
  const critical = new Set<string>();
  for (const key of onPath) {
    const [p, s] = String(key).split('>');
    if (crit.has(p) && crit.has(s)) critical.add(p + '>' + s);
  }
  return { driving, critical, cpm: c };
}
export function relFreeFloat(cpm: Record<string, any> | null | undefined, predId: string, succId: string, type?: string, lag?: number): number | null {
  if (!cpm || cpm.ES == null || cpm.ES[predId] == null || cpm.ES[succId] == null) return null;
  const L = lag || 0, t = type || 'FS';
  if (t === 'SS') return cpm.ES[succId] - cpm.ES[predId] - L;
  if (t === 'FF') return (cpm.EF[succId] ?? cpm.ES[succId]) - (cpm.EF[predId] ?? cpm.ES[predId]) - L;
  if (t === 'SF') return (cpm.EF[succId] ?? cpm.ES[succId]) - cpm.ES[predId] - L;
  return cpm.ES[succId] - (cpm.EF[predId] ?? cpm.ES[predId]) - L;
}

function shape(project: Record<string, any>, other: Record<string, any> | undefined, rel: { pred: string; succ: string; type?: string; lag?: number }, side: string, flags: LinkFlags): LinkRow {
  const cpm = flags.cpm, key = rel.pred + '>' + rel.succ;
  const a = other;
  return {
    pred: rel.pred, succ: rel.succ, actId: a ? a.id : (side === 'pred' ? rel.pred : rel.succ),
    actName: a ? (a.name || a.id) : '',
    type: rel.type || 'FS', lag: rel.lag || 0,
    status: p6Status(project, a),
    primaryRes: resourceLabel(project, a, { elseFirst: false }),
    resName: resourceLabel(project, a, { elseFirst: true }),
    projId: project.key || project.name || '',
    wbs: a ? (a.wbs || '') : '',
    start: cpm && a && cpm.ES ? cpm.ES[a.id] : null,
    finish: cpm && a && cpm.EF ? cpm.EF[a.id] : null,
    float: cpm && a && cpm.TF ? cpm.TF[a.id] : null,
    freeFloat: cpm ? relFreeFloat(cpm, rel.pred, rel.succ, rel.type, rel.lag) : null,
    driving: flags.driving.has(key),
    critical: flags.critical.has(key),
    pct: a ? pctOf(a) : 0,
    origDur: a ? (a.dur || 0) : 0,
    remDur: a ? (a.remain != null ? a.remain : a.dur || 0) : 0,
  };
}

export function linkRows(project: Record<string, any>, actId: string, side: 'pred' | 'succ', cpm?: Record<string, any> | null): LinkRow[] {
  const by = new Map<string, any>((project.activities || []).map((a: any) => [a.id, a]));
  const me = by.get(actId);
  if (!me) return [];
  const flags = linkFlags(project, cpm);
  const out: LinkRow[] = [];
  if (side === 'succ') {
    for (const a of project.activities) for (const p of a.preds || []) if (p.id === actId) out.push(shape(project, a, { pred: actId, succ: a.id, type: p.type, lag: p.lag }, 'succ', flags));
  } else {
    for (const p of me.preds || []) out.push(shape(project, by.get(p.id), { pred: p.id, succ: actId, type: p.type, lag: p.lag }, 'pred', flags));
  }
  out.sort((x, y) => String(x.actId).localeCompare(String(y.actId)) || String(x.type).localeCompare(String(y.type)));
  return out;
}

export function editRelation(project: Record<string, any>, pred: string, succ: string, type: string, patch?: { type?: string; lag?: number }) {
  const to = patch && patch.type != null ? patch.type : type;
  const lag = patch && patch.lag != null ? patch.lag : undefined;
  if (project.spiderSource) {
    const body: Record<string, any> = {};
    if (patch && patch.type != null) body.type = patch.type;
    if (lag !== undefined) { body.lagVal = lag; body.lagUnit = 'Day'; }
    return updateLink(project, keyOf(pred, succ, type), body);
  }
  return setSuccLink(project, pred, succ, type, { ...(patch && patch.type != null ? { type: to } : {}), ...(lag !== undefined ? { lag } : {}) });
}
export function assignRelation(project: Record<string, any>, pred: string, succ: string) {
  return (addLink as any)(project, { pred, succ, type: 'FS', lagVal: 0, lagUnit: 'Day' });
}
export function removeRelation(project: Record<string, any>, pred: string, succ: string, type?: string) {
  return removeLink(project, keyOf(pred, succ, type || 'FS'));
}

export function assignGroups(project: Record<string, any>, { q = '', skip = '' } = {}): AssignGroup[] {
  const query = String(q || '').trim().toLowerCase();
  const groups: AssignGroup[] = [], by = new Map<string, AssignGroup>();
  for (const a of project.activities || []) {
    if (a.id === skip) continue;
    if (query && !String(a.id).toLowerCase().includes(query) && !String(a.name || '').toLowerCase().includes(query)) continue;
    const w: string = a.wbs || '';
    if (!by.has(w)) { const g: AssignGroup = { wbs: w, rows: [] }; by.set(w, g); groups.push(g); }
    by.get(w)!.rows.push({ id: a.id, name: a.name || '' });
  }
  for (const g of groups) g.rows.sort((a, b) => String(a.id).localeCompare(String(b.id)));
  groups.sort((a, b) => String(a.wbs).localeCompare(String(b.wbs)));
  return groups;
}

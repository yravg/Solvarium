// Logic generation for schedules that have no usable network (e.g. an Excel export whose only linkage is
// shared resources). Pure functions: nothing here mutates the project or touches the UI.
//   detectNoLogic  -> does this schedule need generated logic?
//   generateLogic  -> candidate links {from,to,type,lag,rule,confidence}; real links are never changed
//   applyLogic     -> a copy of the project with the candidates added as predecessors (ai:true)
//   scoreLogic     -> open ends, loops and the longest path after CPM (P6 style: total float <= 0)
// Depth: 1 resource chain + open-end closure; 2 adds WBS and date sequencing; 3 adds loop / date-conflict checks.
import * as E from '../../engine/engine.js';

export interface LogicPred {
  id: string;
  type?: string;
  lag?: number;
  ai?: boolean;
  rule?: string;
}

export interface LogicActivity {
  id: string;
  dur?: number;
  kind?: string;
  status?: string;
  wbs?: string;
  preds?: LogicPred[];
  req?: Record<string, number>;
  [key: string]: unknown;
}

export interface LogicProject {
  activities: LogicActivity[];
  resources?: Array<{ id: string; [key: string]: unknown }>;
  [key: string]: unknown;
}

export interface OpenCountsResult {
  openStarts: number;
  openEnds: number;
  total: number;
}

export interface ScoreLogicResult {
  ok: boolean;
  openStarts: number;
  openEnds: number;
  loops: number;
  longestPath: string[];
  continuousLongestPath: boolean;
  finish: number | null;
  score: number;
  [key: string]: unknown;
}

export interface DetectNoLogicResult {
  needed: boolean;
  openEnds: number;
  openStarts: number;
  openFinishes: number;
  total: number;
  hasLongestPath: boolean;
}

export interface GeneratedLink {
  from: string;
  to: string;
  type?: 'FS' | 'SS' | 'FF' | string;
  lag?: number;
  rule?: string;
  confidence?: number;
}

export interface GenerateLogicOptions {
  depth?: number;
  dates?: Record<string, { start: number; finish: number }> | null;
  pass?: number;
}

export interface GenerateLogicChecks {
  loops: number;
  dateConflicts: Array<{ from: string; to: string }>;
}

export interface GenerateLogicResult {
  links: GeneratedLink[];
  checks: GenerateLogicChecks | null;
}

const skip = (a: LogicActivity): boolean => a.kind === 'LOE' || a.status === 'Complete';
const idKey = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function adjacency(acts: LogicActivity[]): Map<string, Set<string>> {
  const succ = new Map<string, Set<string>>(acts.map(a => [a.id, new Set<string>()]));
  for (const a of acts) for (const p of a.preds || []) if (succ.has(p.id)) succ.get(p.id)!.add(a.id);
  return succ;
}
function reaches(succ: Map<string, Set<string>>, from: string, to: string): boolean {
  if (from === to) return true;
  const seen = new Set<string>([from]), st = [from];
  while (st.length) for (const n of succ.get(st.pop()!) || []) { if (n === to) return true; if (!seen.has(n)) { seen.add(n); st.push(n); } }
  return false;
}

export function openCounts(project: LogicProject): OpenCountsResult {
  const acts = (project.activities || []).filter(a => !skip(a));
  // a link to or from a completed activity is still logic (a progressed schedule's next activities follow finished work), so it counts here
  const all = (project.activities || []).filter(a => a.kind !== 'LOE'), ids = new Set(all.map(a => a.id)), hasSucc = new Set<string>();
  for (const a of all) for (const p of a.preds || []) if (ids.has(p.id)) hasSucc.add(p.id);
  const noPred = acts.filter(a => !(a.preds || []).some(p => ids.has(p.id)));
  const noSucc = acts.filter(a => !hasSucc.has(a.id));
  return { openStarts: Math.max(0, noPred.length - 1), openEnds: Math.max(0, noSucc.length - 1), total: acts.length };
}

export function scoreLogic(project: LogicProject): ScoreLogicResult {
  const c = openCounts(project), cpm = E.solveCPM(project) as { ok: boolean; EF: Record<string, number>; TF: Record<string, number> };
  if (!cpm.ok) return { ok: false, openStarts: c.openStarts, openEnds: c.openEnds, loops: 1, longestPath: [], continuousLongestPath: false, finish: null, score: Infinity };
  const acts = project.activities.filter(a => !skip(a)), byId = new Map(acts.map(a => [a.id, a]));
  const last = acts.reduce<LogicActivity | null>((m, a) => (!m || cpm.EF[a.id] > cpm.EF[m.id] || (cpm.EF[a.id] === cpm.EF[m.id] && idKey(a.id, m.id) > 0) ? a : m), null);
  const path: string[] = [];
  let cur: LogicActivity | undefined | null = last;
  while (cur && cpm.TF[cur.id] <= 0) {
    path.unshift(cur.id);
    const ps: LogicActivity[] = (cur.preds || []).map(p => byId.get(p.id)).filter((p): p is LogicActivity => Boolean(p && cpm.TF[p.id] <= 0));
    cur = ps.sort((x: LogicActivity, y: LogicActivity) => cpm.EF[y.id] - cpm.EF[x.id] || idKey(x.id, y.id))[0];
  }
  const first = byId.get(path[0]);
  const continuousLongestPath = !!first && !(first.preds || []).some(p => byId.has(p.id));
  return { ok: true, openStarts: c.openStarts, openEnds: c.openEnds, loops: 0, longestPath: path, continuousLongestPath, finish: last ? cpm.EF[last.id] : null, score: c.openStarts + c.openEnds + (continuousLongestPath ? 0 : 5) };
}

export function detectNoLogic(project: LogicProject, { threshold = 0.1 }: { threshold?: number } = {}): DetectNoLogicResult {
  const c = openCounts(project);
  const openEnds = c.openStarts + c.openEnds;
  const hasLongestPath = E.solveCPM(project).ok ? scoreLogic(project).continuousLongestPath : false;
  return { needed: c.total > 1 && (openEnds / c.total > threshold || !hasLongestPath), openEnds, openStarts: c.openStarts, openFinishes: c.openEnds, total: c.total, hasLongestPath };
}

export function applyLogic<T extends LogicProject>(project: T, links: GeneratedLink[]): T {
  const add = new Map<string, LogicPred[]>();
  for (const l of links) { if (!add.has(l.to)) add.set(l.to, []); add.get(l.to)!.push({ id: l.from, type: l.type || 'FS', lag: l.lag || 0, ai: true, rule: l.rule }); }
  return { ...project, activities: project.activities.map(a => ({ ...a, preds: [...(a.preds || []), ...(add.get(a.id) || [])] })) };
}

function rng(seed: number): () => number { let s = (seed + 1) * 2654435761 >>> 0; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) >>> 0) / 4294967296); }

export function generateLogic(project: LogicProject, { depth = 1, dates = null, pass = 0 }: GenerateLogicOptions = {}): GenerateLogicResult {
  const acts = project.activities.filter(a => !skip(a));
  const cpm0 = dates ? null : E.solveCPM(project) as { ok: boolean; ES: Record<string, number>; EF: Record<string, number> };
  const D = (a: LogicActivity): { start: number; finish: number } => (dates && dates[a.id]) || { start: cpm0 && cpm0.ok ? cpm0.ES[a.id] : 0, finish: cpm0 && cpm0.ok ? cpm0.EF[a.id] : (a.dur || 0) };
  const strat = pass % 3, rnd = pass >= 3 ? rng(pass) : null, jitter = new Map<string, number>(acts.map(a => [a.id, rnd ? rnd() : 0]));
  const cmp = (x: LogicActivity, y: LogicActivity): number => {
    const dx = D(x), dy = D(y);
    const p = strat === 1 ? [dx.finish - dy.finish, dx.start - dy.start] : strat === 2 ? [dx.start - dy.start, Object.keys(y.req || {}).length - Object.keys(x.req || {}).length] : [dx.start - dy.start, dx.finish - dy.finish];
    return p[0] || p[1] || (jitter.get(x.id) ?? 0) - (jitter.get(y.id) ?? 0) || idKey(x.id, y.id);
  };
  const succ = adjacency(project.activities), links: GeneratedLink[] = [], have = new Set<string>();
  const add = (from: LogicActivity, to: LogicActivity, type: 'FS' | 'SS' | 'FF', lag: number, rule: string, confidence: number): boolean => {
    if (from.id === to.id || have.has(from.id + '>' + to.id)) return false;
    if (type === 'FS' && reaches(succ, from.id, to.id)) return false; // already ordered
    if (reaches(succ, to.id, from.id)) return false; // would close a loop
    succ.get(from.id)!.add(to.id); have.add(from.id + '>' + to.id);
    links.push({ from: from.id, to: to.id, type, lag, rule, confidence }); return true;
  };
  const chain = (list: LogicActivity[], rule: string, conf: number, useSS: boolean): void => {
    const s = [...list].sort(cmp);
    for (let i = 1; i < s.length; i++) {
      const p = s[i - 1], q = s[i], dp = D(p), dq = D(q);
      if (useSS && dp.finish > dq.start) add(p, q, 'SS', Math.max(0, dq.start - dp.start), rule, conf * 0.8);
      else add(p, q, 'FS', 0, rule, conf);
    }
  };
  for (const r of project.resources || []) chain(acts.filter(a => ((a.req || {})[r.id] ?? 0) > 0), 'resource', 0.7, strat === 1);
  if (depth >= 2) {
    const groups = new Map<string, LogicActivity[]>();
    for (const a of acts) if (a.wbs) { if (!groups.has(a.wbs)) groups.set(a.wbs, []); groups.get(a.wbs)!.push(a); }
    for (const g of groups.values()) {
      const s = [...g].sort(cmp);
      for (let i = 1; i < s.length; i++) if (D(s[i - 1]).finish <= D(s[i]).start) add(s[i - 1], s[i], 'FS', 0, 'wbs', 0.5);
    }
    const hasPred = (a: LogicActivity): boolean => Boolean((a.preds || []).length || links.some(l => l.to === a.id));
    const sorted = [...acts].sort(cmp);
    for (const a of sorted) if (!hasPred(a)) {
      const best = sorted.filter(p => p.id !== a.id && D(p).finish <= D(a).start).sort((x, y) => D(y).finish - D(x).finish || idKey(x.id, y.id))[0];
      if (best) add(best, a, 'FS', 0, 'date', 0.4);
    }
  }
  // open-end closure: SS from the project start, FF to the project finish (no delay added)
  const withLinks = (): LogicProject => applyLogic(project, links);
  const live = (): LogicActivity[] => withLinks().activities.filter(a => !skip(a));
  {
    const qa = live(), ids = new Set(qa.map(a => a.id));
    const open = qa.filter(a => !(a.preds || []).some(p => ids.has(p.id))).sort(cmp);
    for (const a of open.slice(1)) add(open[0], a, 'SS', 0, 'closure', 0.6);
  }
  {
    const qa = live(), hs = new Set<string>();
    for (const a of qa) for (const p of a.preds || []) hs.add(p.id);
    const ends = qa.filter(a => !hs.has(a.id)).sort((x, y) => D(y).finish - D(x).finish || idKey(y.id, x.id));
    for (const a of ends.slice(1)) add(a, ends[0], 'FF', 0, 'closure', 0.6);
  }
  const out: GenerateLogicResult = { links, checks: null };
  if (depth >= 3) {
    const byId = new Map(acts.map(a => [a.id, a]));
    const dateConflicts = links.filter(l => l.type === 'FS' && byId.has(l.from) && byId.has(l.to) && D(byId.get(l.from)!).finish > D(byId.get(l.to)!).start).map(l => ({ from: l.from, to: l.to }));
    out.checks = { loops: E.solveCPM(withLinks()).ok ? 0 : 1, dateConflicts };
  }
  return out;
}

// P6BP-220 alias reader: single-pass topological Expected Finish remaining-duration derivation.
import { addWork, snapStart, advanceWork, wdBetween } from '../engine/engine.js';

export interface P6AliasPredecessor {
  id: string;
  type?: 'FS' | 'SS' | 'FF' | 'SF' | string;
  lag?: number;
}

export interface P6AliasConstraint {
  type: string;
  day: number;
}

export interface P6AliasActivity {
  id: string;
  dur: number;
  remain?: number;
  status?: 'NotStart' | 'Active' | 'Complete' | string;
  kind?: string;
  msKind?: string | null;
  cal?: string;
  preds?: ReadonlyArray<P6AliasPredecessor>;
  cstr?: P6AliasConstraint | null;
  actStart?: number;
  actFinish?: number;
  expFinish?: number | null;
  resumeDay?: number | null;
  [key: string]: unknown;
}

export interface P6AliasSchedOptions {
  useExpectEnd?: boolean;
  progress?: string;
  [key: string]: unknown;
}

export interface P6AliasProject {
  activities?: P6AliasActivity[];
  calendars: Record<string, unknown>;
  defaultCal: string;
  dataDate?: number;
  schedOptions?: P6AliasSchedOptions | null;
  [key: string]: unknown;
}

export function applyP6Aliases<T extends P6AliasProject>(project: T): T {
  if (!(project.schedOptions && project.schedOptions.useExpectEnd)) return project;
  const acts = project.activities || [], n = acts.length;
  const due = (a: P6AliasActivity): boolean => a.expFinish != null && a.kind !== 'LOE' && !a.msKind && (a.status === 'Active' || ((a.status || 'NotStart') === 'NotStart' && a.dur > 0));
  if (!acts.some(due)) return project;
  const byId = new Map<string, number>(acts.map((a, i) => [a.id, i]));
  const indeg = new Int32Array(n), succ: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) {
    for (const l of acts[i].preds || []) {
      const p = byId.get(l.id);
      if (p != null) { succ[p].push(i); indeg[i]++; }
    }
  }
  const q: number[] = [], order: number[] = [];
  for (let i = 0; i < n; i++) if (!indeg[i]) q.push(i);
  for (let h = 0; h < q.length; h++) {
    const u = q[h]; order.push(u);
    for (const v of succ[u]) if (--indeg[v] === 0) q.push(v);
  }
  if (order.length !== n) return project;
  const dd = project.dataDate || 0, oos = project.schedOptions && project.schedOptions.progress === 'Progress override';
  const S: number[] = new Array(n).fill(0), F: number[] = new Array(n).fill(0), RS: number[] = new Array(n).fill(0);
  const out = acts.slice();
  let moved = false;
  for (const i of order) {
    const a = acts[i], cal = project.calendars[a.cal || project.defaultCal];
    if (!cal) continue;
    const st = a.status || 'NotStart';
    if (st === 'Complete') { S[i] = a.actStart ?? 0; F[i] = a.actFinish ?? S[i]; RS[i] = S[i]; continue; }
    const d0 = st === 'Active' ? (a.remain ?? a.dur) : a.dur;
    let es = snapStart(cal, st === 'Active' ? dd : Math.max(dd, 0), d0);
    const isDue = due(a);
    if (!(st === 'Active' && oos)) {
      for (const l of a.preds || []) {
        const p = byId.get(l.id);
        if (p == null) continue;
        const type = l.type || 'FS', lag = l.lag || 0;
        if (isDue && (type === 'FF' || type === 'SF')) continue;
        const pCal = project.calendars[acts[p].cal || project.defaultCal] || cal;
        const base = type === 'SS' || type === 'SF' ? S[p] : F[p];
        const raw = lag ? advanceWork(pCal, base, lag) : base;
        if (type === 'FS' || type === 'SS') es = Math.max(es, snapStart(cal, raw, d0));
      }
    }
    if (a.cstr && (a.cstr.type === 'SNET' || a.cstr.type === 'SO' || a.cstr.type === 'MSO')) es = Math.max(es, snapStart(cal, a.cstr.day, d0));
    if (st === 'Active' && a.resumeDay != null) es = Math.max(es, snapStart(cal, a.resumeDay, d0));
    const rem = isDue ? Math.max(0, wdBetween(cal, es, (a.expFinish as number) + 1)) : d0;
    if (isDue && rem !== d0) {
      moved = true;
      out[i] = st === 'Active' ? { ...a, remain: rem } : { ...a, dur: rem };
    }
    if (st === 'Active') { S[i] = a.actStart ?? es; RS[i] = es; F[i] = addWork(cal, es, rem); }
    else { S[i] = es; RS[i] = es; F[i] = addWork(cal, es, rem); }
  }
  return moved ? { ...project, activities: out } : project;
}

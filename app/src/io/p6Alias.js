// P6BP-220 alias reader: single-pass topological Expected Finish remaining-duration derivation.
import { addWork, snapStart, advanceWork, wdBetween } from '../engine/engine.js';

export function applyP6Aliases(project) {
  if (!(project.schedOptions && project.schedOptions.useExpectEnd)) return project;
  const acts = project.activities || [], n = acts.length;
  const due = (a) => a.expFinish != null && a.kind !== 'LOE' && !a.msKind && (a.status === 'Active' || ((a.status || 'NotStart') === 'NotStart' && a.dur > 0));
  if (!acts.some(due)) return project;
  const byId = new Map(acts.map((a, i) => [a.id, i]));
  const indeg = new Int32Array(n), succ = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) {
    for (const l of acts[i].preds || []) {
      const p = byId.get(l.id);
      if (p != null) { succ[p].push(i); indeg[i]++; }
    }
  }
  const q = [], order = [];
  for (let i = 0; i < n; i++) if (!indeg[i]) q.push(i);
  for (let h = 0; h < q.length; h++) {
    const u = q[h]; order.push(u);
    for (const v of succ[u]) if (--indeg[v] === 0) q.push(v);
  }
  if (order.length !== n) return project;
  const dd = project.dataDate || 0, oos = project.schedOptions && project.schedOptions.progress === 'Progress override';
  const S = new Array(n).fill(0), F = new Array(n).fill(0), RS = new Array(n).fill(0);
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
    const rem = isDue ? Math.max(0, wdBetween(cal, es, a.expFinish + 1)) : d0;
    if (isDue && rem !== d0) {
      moved = true;
      out[i] = st === 'Active' ? { ...a, remain: rem } : { ...a, dur: rem };
    }
    if (st === 'Active') { S[i] = a.actStart ?? es; RS[i] = es; F[i] = addWork(cal, es, rem); }
    else { S[i] = es; RS[i] = es; F[i] = addWork(cal, es, rem); }
  }
  return moved ? { ...project, activities: out } : project;
}

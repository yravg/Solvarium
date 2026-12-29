// F05 logic integrity guards: loops, reverse logic, redundant links, out-of-sequence progress, open ends.
// Runs on the raw project (no CPM needed except for open-end ranking), so a looped network is still reported.
import { outOfSequence } from '../forensics/oos.ts';
import { wasmRunGuards } from '../../engine/analysisWasmBridge.ts';

function succMap(project: any = undefined) {
  const ids = new Set(project.activities.map((a: any = undefined) => a.id));
  const m = new Map<any, any[]>(project.activities.map((a: any = undefined) => [a.id, []]));
  for (const a of project.activities) for (const p of a.preds || []) if (ids.has(p.id)) (m.get(p.id) as any[]).push({ to: a.id, type: p.type || 'FS', lag: p.lag || 0 });
  return m;
}

/** Strongly connected components with more than one member (or a self-link) = loops. Iterative Tarjan. */
export function findLoops(project: any = undefined): any {
  const succ = succMap(project);
  const idx = new Map(), low = new Map(), on = new Set(), stack = [], loops = [];
  let n = 0;
  for (const root of succ.keys()) {
    if (idx.has(root)) continue;
    const work = [[root, 0]];
    idx.set(root, n); low.set(root, n); n++; stack.push(root); on.add(root);
    while (work.length) {
      const top = work[work.length - 1];
      const [v, i] = top;
      const out: any = succ.get(v);
      if (i < out.length) {
        top[1]++;
        const w = out[i].to;
        if (!idx.has(w)) { idx.set(w, n); low.set(w, n); n++; stack.push(w); on.add(w); work.push([w, 0]); }
        else if (on.has(w)) low.set(v, Math.min(low.get(v), idx.get(w)));
        continue;
      }
      work.pop();
      if (work.length) { const u = work[work.length - 1][0]; low.set(u, Math.min(low.get(u), low.get(v))); }
      if (low.get(v) === idx.get(v)) {
        const comp: any[] = [];
        let w;
        do { w = stack.pop(); on.delete(w); comp.push(w); } while (w !== v);
        if (comp.length > 1 || out.some((e: any = undefined) => e.to === v)) loops.push(orderLoop(comp, succ));
      }
    }
  }
  return loops;
}

// Walk the component so the loop reads A → B → C → A.
function orderLoop(comp: any = undefined, succ: any = undefined) {
  const inC = new Set(comp);
  const start = comp.slice().sort()[0];
  const path = [start], seen = new Set([start]);
  let cur = start;
  for (;;) {
    const nx = succ.get(cur).map((e: any = undefined) => e.to).filter((t: any = undefined) => inC.has(t));
    const next = nx.find((t: any = undefined) => !seen.has(t));
    if (!next) break;
    path.push(next); seen.add(next); cur = next;
  }
  return path;
}

/** Reverse logic: both ends have actual dates and the successor's actual violates the link type. */
export function findReverse(project: any = undefined): any {
  const by = new Map(project.activities.map((a: any = undefined) => [a.id, a]));
  const out: any[] = [];
  for (const b of project.activities) for (const p of b.preds || []) {
    const a: any = by.get(p.id); if (!a) continue;
    const t = p.type || 'FS';
    const [pa, pb, lblA, lblB] = t === 'FS' ? [a.actFinish, b.actStart, 'AF', 'AS'] : t === 'SS' ? [a.actStart, b.actStart, 'AS', 'AS']
      : t === 'FF' ? [a.actFinish, b.actFinish, 'AF', 'AF'] : [a.actStart, b.actFinish, 'AS', 'AF'];
    if (pa != null && pb != null && pb < pa) out.push({ from: a.id, to: b.id, type: t, note: `${a.id} ${lblA} after ${b.id} ${lblB} · ${t}` });
  }
  return out;
}

/** Redundant FS-0 links: to is still reached from `from` through another FS-0 path of 2+ links. */
export function findRedundant(project: any = undefined, cap: any = 20000): any {
  const succ = succMap(project);
  const fs0 = new Map([...succ].map(([k, v]: any = undefined) => [k, v.filter((e: any = undefined) => e.type === 'FS' && !e.lag).map((e: any = undefined) => e.to)]));
  const out: any[] = [];
  let budget = cap;
  for (const [from, outs] of fs0) for (const to of outs) {
    // BFS from from's other FS-0 successors, remembering parents to name the path.
    const parent = new Map(); const q: any[] = [];
    for (const s of outs) if (s !== to) { parent.set(s, from); q.push(s); }
    let hit = false;
    while (q.length && budget-- > 0) {
      const v = q.shift();
      if (v === to) { hit = true; break; }
      for (const w of fs0.get(v) || []) if (!parent.has(w) && w !== from) { parent.set(w, v); q.push(w); }
    }
    if (hit) {
      const path = [to]; let v = to;
      while (parent.get(v) !== from) { v = parent.get(v); path.unshift(v); }
      out.push({ from, to, via: path.slice(0, -1), note: `${from}→${to} via ${path.slice(0, -1).join(' → ')}` });
    }
  }
  return out;
}

/** The same links as the Out-of-sequence view (forensics/oos.ts). Health PR4 counts the successors. */
export function findOutOfSequence(project: any = undefined): any {
  return outOfSequence(project).map((r: any = undefined) => {
    const verb = r.type === 'FF' || r.type === 'SF' ? 'finished' : 'began';
    return {
      from: r.from, to: r.to, type: r.type,
      note: r.reason === 'notFinished' ? `${r.to} ${verb} before ${r.from} done`
        : r.reason === 'notStarted' ? `${r.to} ${verb} before ${r.from} started`
        : `${r.to} is ${r.early == null ? '' : r.early + ' wd '}early on ${r.type} from ${r.from}`,
    };
  });
}

/** Open ends. The project start (a zero-duration no-predecessor activity, else the first in file order) and the
 * project finish (a zero-duration no-successor activity, else the last) are exempt; every other one is listed. */
export function findOpenEnds(project: any = undefined): any {
  const acts = project.activities, hasSucc = new Set();
  for (const a of acts) for (const p of a.preds || []) hasSucc.add(p.id);
  const starts = acts.filter((a: any = undefined) => !(a.preds || []).length), ends = acts.filter((a: any = undefined) => !hasSucc.has(a.id));
  const start = (starts.find((a: any = undefined) => !a.dur) || starts[0] || {}).id || null;
  const finish = (ends.find((a: any = undefined) => !a.dur) || ends[ends.length - 1] || {}).id || null;
  const noPred = starts.map((a: any = undefined) => a.id).filter((id: any = undefined) => id !== start), noSucc = ends.map((a: any = undefined) => a.id).filter((id: any = undefined) => id !== finish);
  return { noPred, noSucc, start, finish, n: noPred.length + noSucc.length };
}

const blockOf = (loops: any) => (loops.length ? { reason: 'circular logic', ids: loops[0], text: 'Circular logic ' + [...loops[0], loops[0][0]].join(' → ') } : null);

/** Loop check alone, for callers that must refuse to run (DCMA chat command, report export). */
export const loopBlock = (project: any = undefined) => blockOf(findLoops(project));
// copy of the project without the link that closes each loop (last → first), so the rest of the network still solves
export function breakLoops(project: any = undefined): any {
  const cut = new Set(findLoops(project).map((l: any = undefined) => l[l.length - 1] + '>' + l[0]));
  return { ...project, activities: project.activities.map((a: any = undefined) => ({ ...a, preds: (a.preds || []).filter((p: any = undefined) => !cut.has(p.id + '>' + a.id)) })) };
}

/** "## Logic integrity" Markdown section from runGuards output: one line per guard, then each finding. */
export function logicIntegrityMd(g: any = undefined): any {
  const oe = g.openEnds;
  const block = (title: any = undefined, rows: any = undefined) => [`- ${title}: ${rows.length}`, ...rows.slice(0, 50).map((r: any = undefined) => `  - ${r}`), ...(rows.length > 50 ? [`  - and ${rows.length - 50} more`] : [])];
  return ['## Logic integrity', '',
    ...(g.blocked ? [`**Not scored: ${g.blocked.text}.**`, ''] : []),
    ...block('Loops', g.loops.map((l: any = undefined) => [...l, l[0]].join(' → '))),
    ...block('Reverse logic', g.reverse.map((r: any = undefined) => r.note)),
    ...block('Redundant links', g.redundant.map((r: any = undefined) => r.note)),
    ...block('Out-of-sequence progress', g.oos.map((r: any = undefined) => r.note)),
    ...block(`Open ends (start ${oe.start || '—'} and finish ${oe.finish || '—'} exempt)`, [...oe.noPred.map((id: any = undefined) => `${id} has no predecessor`), ...oe.noSucc.map((id: any = undefined) => `${id} has no successor`)]),
    ''].join('\n');
}

/** Run every guard. `blocked` is set when a loop exists: scoring must not run. */
export function runGuards(project: any = undefined): any {
  const wasmRes = project && Array.isArray(project.activities) ? wasmRunGuards(project) : null;
  if (wasmRes) {
    return {
      loops: wasmRes.loops,
      reverse: wasmRes.reverse,
      redundant: wasmRes.redundant,
      oos: wasmRes.oos,
      openEnds: wasmRes.openEnds,
      blocked: wasmRes.blocked,
    };
  }
  const loops = findLoops(project);
  return {
    loops, reverse: findReverse(project), redundant: findRedundant(project),
    oos: findOutOfSequence(project), openEnds: findOpenEnds(project),
    blocked: blockOf(loops),
  };
}

/** One finding format for every guard: { guard, status: 'Blocked' | 'Warning', ids (activities involved, in order), text }.
 * A loop is Blocked (scoring must not run); every other issue is a Warning. A guard with no findings passes. */
export const GUARDS = ['loops', 'reverse', 'redundant', 'oos', 'openEnds'];
export function guardFindings(g: any = undefined): any {
  const oe = g.openEnds;
  return [
    ...g.loops.map((l: any = undefined) => ({ guard: 'loops', status: 'Blocked', ids: l, text: [...l, l[0]].join(' → ') })),
    ...g.reverse.map((r: any = undefined) => ({ guard: 'reverse', status: 'Warning', ids: [r.from, r.to], text: r.note })),
    ...g.redundant.map((r: any = undefined) => ({ guard: 'redundant', status: 'Warning', ids: [r.from, ...r.via, r.to], text: r.note })),
    ...g.oos.map((r: any = undefined) => ({ guard: 'oos', status: 'Warning', ids: [r.from, r.to], text: r.note })),
    ...oe.noPred.map((id: any = undefined) => ({ guard: 'openEnds', status: 'Warning', ids: [id], text: `${id} has no predecessor` })),
    ...oe.noSucc.map((id: any = undefined) => ({ guard: 'openEnds', status: 'Warning', ids: [id], text: `${id} has no successor` })),
  ];
}

/** Per-guard row for the Logic integrity panel: { guard, n, status: 'Pass' | 'Warning' | 'Blocked' }. */
export const guardRows = (findings: any = undefined) => GUARDS.map((guard: any = undefined) => {
  const f = findings.filter((x: any = undefined) => x.guard === guard);
  return { guard, n: f.length, status: f.some((x: any = undefined) => x.status === 'Blocked') ? 'Blocked' : f.length ? 'Warning' : 'Pass' };
});

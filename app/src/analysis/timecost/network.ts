// Logic network models (F22): time-scaled activity-on-node, and the activity-on-arrow event graph derived from it.
// AOA rules: one arrow per activity (start event → finish event); a zero-lag FS link is a dummy from the
// predecessor's finish event to the successor's start event, contracted away when that cannot merge two
// independent dependencies or create parallel arrows; what is left is drawn as a dashed dummy. Non-FS links and
// lagged links stay dummies with their type/lag label (leads and lags dashed). Events are numbered in
// topological order; event 1 is the data date (every activity with no predecessor starts there).

import { wasmAonPackLanes, wasmFindLoop } from '../../engine/analysisWasmBridge.ts';

export interface AonNode {
  id: string;
  name: string;
  x0: number;
  x1: number;
  lane: number;
  crit: boolean;
  done: boolean;
  ms: boolean;
}

export interface AonLink {
  from: string;
  to: string;
  type: string;
  lag: number;
  crit: boolean;
}

export interface AonWbsBand {
  wbs: string;
  lane0: number;
  lanes: number;
}

export interface AonResult {
  nodes: AonNode[];
  links: AonLink[];
  lanes: number;
  bands: AonWbsBand[];
}

export interface AoaEvent {
  key: string;
  n: number;
  t: number;
}

export interface AoaArrow {
  id: string;
  name: string;
  from: number;
  to: number;
  crit: boolean;
  done: boolean;
  t0: number;
  t1: number;
}

export interface AoaDummy {
  from: number;
  to: number;
  label: string;
}

export interface AoaResult {
  events: AoaEvent[];
  arrows: AoaArrow[];
  dummies: AoaDummy[];
  dataDateEvent: number;
}

export interface ViewRect {
  l: number;
  t: number;
  w: number;
  h: number;
}

export interface NetViewPrefs {
  mode: 'aon' | 'aoa';
  style: 'diagram' | 'timeline';
}

const tightOf = (res: any, a: any, p: any): boolean => res.TF[a.id] <= 0 && res.TF[p.id] <= 0;

/** AON: nodes {id, name, x0, x1, lane, crit, done}; links {from, to, type, lag, crit}. x in day indices.
 *  byWbs (T-43-02): each WBS code gets its own block of lanes, in order of first start → bands [{ wbs, lane0, lanes }]. */
export function aon(project: any, res: any, critSet?: Set<string> | null, minSpan = 0, byWbs = false): AonResult {
  const acts: any[] = project.activities.filter((a: any) => a.kind !== 'LOE');
  const byId = new Map<string, any>(acts.map(a => [a.id, a]));
  const nodes: AonNode[] = acts.map(a => ({ id: a.id, name: a.name, x0: res.S[a.id], x1: Math.max(res.F[a.id], res.S[a.id]), lane: 0, crit: (critSet ? critSet.has(a.id) : res.TF[a.id] <= 0) && a.status !== 'Complete', done: a.status === 'Complete', ms: a.dur === 0 }))
    .sort((p, q) => p.x0 - q.x0 || p.x1 - q.x1 || String(p.id).localeCompare(String(q.id)));
  const links: AonLink[] = [];
  for (const a of acts) for (const p of a.preds || []) if (byId.has(p.id)) links.push({ from: p.id, to: a.id, type: p.type || 'FS', lag: p.lag || 0, crit: (critSet ? critSet.has(a.id) && critSet.has(p.id) : tightOf(res, a, byId.get(p.id))) && a.status !== 'Complete' });
  const nLen = nodes.length;
  if (nLen > 0) {
    const x0Arr = new Int32Array(nLen);
    const x1Arr = new Int32Array(nLen);
    const critArr = new Uint8Array(nLen);
    const grpArr = new Int32Array(nLen);
    const wbsList: string[] = [];
    const wbsIdx = new Map<string, number>();
    for (let i = 0; i < nLen; i++) {
      const nd = nodes[i];
      x0Arr[i] = nd.x0 | 0;
      x1Arr[i] = nd.x1 | 0;
      critArr[i] = nd.crit ? 1 : 0;
      if (byWbs) {
        const w = byId.get(nd.id).wbs || '';
        let gi = wbsIdx.get(w);
        if (gi === undefined) { gi = wbsList.length; wbsIdx.set(w, gi); wbsList.push(w); }
        grpArr[i] = gi;
      }
    }
    const raw = wasmAonPackLanes(x0Arr, x1Arr, critArr, grpArr, byWbs ? wbsList.length : 1, minSpan, byWbs);
    if (raw) {
      const totalLanes = raw[0];
      for (let i = 0; i < nLen; i++) nodes[i].lane = raw[1 + i];
      const wBands: AonWbsBand[] = [];
      if (byWbs) {
        const bOff = 1 + nLen;
        for (let g = 0; g < wbsList.length; g++) {
          wBands.push({ wbs: wbsList[g], lane0: raw[bOff + g * 2], lanes: raw[bOff + g * 2 + 1] });
        }
      }
      return { nodes, links, lanes: totalLanes, bands: wBands };
    }
  }
  // critical chain first on lane 0, then greedy first-fit lanes (min gap so labels fit)
  const lanes: AonNode[][] = [], bands: AonWbsBand[] = [];
  const e = (q: AonNode): number => Math.max(q.x1, q.x0 + minSpan); // a label needs minSpan days of room
  const place = (n: AonNode, l: number): void => { for (;; l++) { const L = lanes[l] || (lanes[l] = []); if (L.every(m => n.x0 >= e(m) || e(n) <= m.x0)) { L.push(n); n.lane = l; return; } } };
  if (byWbs) {
    const groups = new Map<string, AonNode[]>();
    for (const n of nodes) { const w = byId.get(n.id).wbs || ''; if (!groups.has(w)) groups.set(w, []); groups.get(w)!.push(n); }
    for (const [wbs, list] of groups) {
      const lane0 = lanes.length;
      for (const n of [...list.filter(q => q.crit), ...list.filter(q => !q.crit)]) place(n, lane0);
      bands.push({ wbs, lane0, lanes: lanes.length - lane0 });
    }
  } else for (const n of [...nodes.filter(q => q.crit), ...nodes.filter(q => !q.crit)]) place(n, n.crit ? 0 : 1);
  return { nodes, links, lanes: lanes.length, bands };
}

/** AOA: events [{n, t}], arrows [{id, from, to, crit}] one per activity, dummies [{from, to, label}]. */
export function aoa(project: any, res: any, critSet?: Set<string> | null): AoaResult {
  const acts: any[] = project.activities.filter((a: any) => a.kind !== 'LOE');
  const ids = new Set<string>(acts.map(a => a.id));
  const parent = new Map<string, string>();
  const find = (x: string): string => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x)!)!); x = parent.get(x)!; } return x; };
  const union = (a: string, b: string): void => { parent.set(find(a), find(b)); };
  for (const a of acts) { parent.set('s:' + a.id, 's:' + a.id); parent.set('f:' + a.id, 'f:' + a.id); }
  parent.set('DD', 'DD');
  const dums: Array<{ from: string; to: string; pure: boolean; label: string }> = [];
  for (const a of acts) {
    const ps = (a.preds || []).filter((p: any) => ids.has(p.id));
    if (!ps.length) union('s:' + a.id, 'DD');
    for (const p of ps) {
      const type = p.type || 'FS', lag = p.lag || 0;
      const from = (type[0] === 'S' ? 's:' : 'f:') + p.id, to = (type[1] === 'S' ? 's:' : 'f:') + a.id;
      dums.push({ from, to, pure: type === 'FS' && lag === 0, label: type === 'FS' && lag === 0 ? '' : type + (lag ? (lag > 0 ? '+' : '') + lag : '') });
    }
  }
  // contract pure dummies f:p → s:a where s:a has only that incoming dependency (all of a's preds = {p}),
  // or the preds sets are identical (activities sharing exactly the same predecessors share a start event)
  const predSet = new Map<string, string>(acts.map(a => [a.id, (a.preds || []).filter((p: any) => ids.has(p.id) && (p.type || 'FS') === 'FS' && !p.lag).map((p: any) => p.id).sort().join('|')]));
  const allPure = (a: any): boolean => (a.preds || []).filter((p: any) => ids.has(p.id)).every((p: any) => (p.type || 'FS') === 'FS' && !p.lag);
  const bySet = new Map<string, string>();
  for (const a of acts) if (predSet.get(a.id) && allPure(a)) { const k = predSet.get(a.id)!; if (bySet.has(k)) union('s:' + a.id, 's:' + bySet.get(k)!); else bySet.set(k, a.id); }
  // a finish event can absorb the successors' shared start event when it feeds only that set
  const succSets = new Map<string, string[]>();
  const groupOf = new Map<string, string | null>(acts.map(a => [a.id, allPure(a) ? (predSet.get(a.id) ?? null) : null]));
  const hasOtherSucc = (p: string, k: string): boolean => acts.some(a => (a.preds || []).some((x: any) => x.id === p) && groupOf.get(a.id) !== k);
  for (const [k, first] of bySet) for (const p of k.split('|')) { let list = succSets.get(p); if (!list) { list = []; succSets.set(p, list); } list.push(first); }
  // (a lone predecessor always; else one that feeds only this group, critical first; the others keep their dummies)
  const nonPureFrom = new Set(dums.filter(d => !d.pure).map(d => d.from));
  for (const [k, first] of bySet) {
    const all = k.split('|'), ps = all.filter(p => !nonPureFrom.has('f:' + p) && (all.length === 1 || ((succSets.get(p) || []).length === 1 && !hasOtherSucc(p, k))))
      .sort((x, y) => (res.TF[x] ?? 0) - (res.TF[y] ?? 0));
    if (ps.length) union('f:' + ps[0], 's:' + first);
  }
  // an end activity (no successors) finishes on the project end event
  const hasSucc = new Set<string>(); for (const a of acts) for (const p of a.preds || []) hasSucc.add(p.id);
  const ends = acts.filter(a => !hasSucc.has(a.id));
  for (const a of ends.slice(1)) union('f:' + a.id, 'f:' + ends[0].id);
  // parallel arrows (same start and finish event): split the later one's finish with a dummy
  const seen = new Map<string, string>(), extra: Array<{ from: string; to: string; label: string }> = [], splitF = new Map<string, string>();
  for (const a of acts) {
    const k = find('s:' + a.id) + '>' + find('f:' + a.id);
    if (seen.has(k)) { parent.set('f*:' + a.id, 'f*:' + a.id); extra.push({ from: 'f*:' + a.id, to: find('f:' + a.id), label: '' }); splitF.set(a.id, 'f*:' + a.id); } else seen.set(k, a.id);
  }
  const fin = (a: any): string => splitF.get(a.id) || 'f:' + a.id;
  const arrows = acts.map(a => ({ id: a.id, name: a.name, from: find('s:' + a.id), to: find(fin(a)), crit: (critSet ? critSet.has(a.id) : res.TF[a.id] <= 0) && a.status !== 'Complete', done: a.status === 'Complete', t0: res.S[a.id], t1: res.F[a.id] }));
  const dummies = [...dums.map(d => ({ from: find(d.from), to: find(d.to), label: d.label })), ...extra.map(d => ({ from: find(d.from), to: find(d.to), label: '' }))]
    .filter(d => d.from !== d.to)
    .filter((d, i, arr) => arr.findIndex(e => e.from === d.from && e.to === d.to && e.label === d.label) === i);
  // event times: start events at their arrows' start, finish events at the latest arrow finish
  const t = new Map<string, number>();
  const at = (e: string, v: number): void => { t.set(e, Math.max(t.has(e) ? t.get(e)! : -Infinity, v)); };
  at(find('DD'), project.dataDate | 0);
  for (const a of arrows) { at(a.from, a.done ? a.t0 : Math.max(a.t0, project.dataDate | 0)); at(a.to, a.t1); }
  // topological numbering over arrows + dummies
  const nodes = [...new Set([...arrows.flatMap(a => [a.from, a.to]), ...dummies.flatMap(d => [d.from, d.to]), find('DD')])];
  const indeg = new Map<string, number>(nodes.map(n => [n, 0])), out = new Map<string, string[]>(nodes.map(n => [n, []]));
  for (const e of [...arrows, ...dummies]) { indeg.set(e.to, indeg.get(e.to)! + 1); out.get(e.from)!.push(e.to); }
  const q = nodes.filter(n => !indeg.get(n)).sort((x, y) => (x === find('DD') ? -1 : y === find('DD') ? 1 : (t.get(x) ?? 0) - (t.get(y) ?? 0)));
  const num = new Map<string, number>();
  while (q.length) {
    q.sort((x, y) => (x === find('DD') ? -1 : y === find('DD') ? 1 : (t.get(x) ?? 0) - (t.get(y) ?? 0)));
    const n = q.shift()!; num.set(n, num.size + 1);
    for (const m of out.get(n)!) { indeg.set(m, indeg.get(m)! - 1); if (!indeg.get(m)) q.push(m); }
  }
  const events: AoaEvent[] = nodes.map(n => ({ key: n, n: num.get(n)!, t: t.get(n) ?? 0 })).sort((a, b) => a.n - b.n);
  const N = (k: string): number => num.get(k)!;
  return {
    events,
    arrows: arrows.map(a => ({ ...a, from: N(a.from), to: N(a.to) })),
    dummies: dummies.map(d => ({ ...d, from: N(d.from), to: N(d.to) })),
    dataDateEvent: N(find('DD')),
  };
}

/** T-43-07 · First logic loop found, as the activity ids around it in link order (['A', 'B', 'C'] = A→B→C→A), or null. */
export function findLoop(project: any): string[] | null {
  const acts: any[] = project.activities;
  const actIds: string[] = [];
  const idToIdx = new Map<string, number>();
  for (const a of acts) {
    if (!idToIdx.has(a.id)) {
      idToIdx.set(a.id, actIds.length);
      actIds.push(a.id);
    }
  }
  const n = actIds.length;
  if (n > 0) {
    const deg = new Uint32Array(n);
    let edgeCount = 0;
    for (const a of acts) {
      for (const p of a.preds || []) {
        const pi = idToIdx.get(p.id);
        if (pi !== undefined) { deg[pi]++; edgeCount++; }
      }
    }
    const adjOff = new Uint32Array(n + 1);
    for (let i = 0; i < n; i++) adjOff[i + 1] = adjOff[i] + deg[i];
    const adjDst = new Uint32Array(edgeCount);
    const cur = adjOff.slice(0, n);
    for (const a of acts) {
      const ai = idToIdx.get(a.id)!;
      for (const p of a.preds || []) {
        const pi = idToIdx.get(p.id);
        if (pi !== undefined) adjDst[cur[pi]++] = ai;
      }
    }
    const raw = wasmFindLoop(n, adjOff, adjDst);
    if (raw) {
      return raw.length ? Array.from(raw, idx => actIds[idx]) : null;
    }
  }
  const ids = new Set<string>(acts.map(a => a.id)), succ = new Map<string, string[]>(acts.map(a => [a.id, []]));
  for (const a of acts) for (const p of a.preds || []) if (ids.has(p.id)) succ.get(p.id)!.push(a.id);
  const state = new Map<string, number>(), path: string[] = []; // 1 = on the current path, 2 = finished
  for (const root of ids) {
    if (state.get(root)) continue;
    const stack: Array<[string, number]> = [[root, 0]]; state.set(root, 1); path.push(root);
    while (stack.length) { // iterative DFS: 5,000-activity chains would overflow a recursive one
      const top = stack[stack.length - 1], next = succ.get(top[0])![top[1]++];
      if (next === undefined) { state.set(top[0], 2); path.pop(); stack.pop(); continue; }
      if (state.get(next) === 1) return path.slice(path.indexOf(next));
      if (!state.get(next)) { state.set(next, 1); path.push(next); stack.push([next, 0]); }
    }
  }
  return null;
}

/** T-43-04 · Trace: the activity plus every activity it reaches through links, backward and forward. */
export function traceSet(project: any, id: string): Set<string> {
  const acts: any[] = project.activities, preds = new Map<string, string[]>(acts.map(a => [a.id, (a.preds || []).map((p: any) => p.id)])), succs = new Map<string, string[]>(acts.map(a => [a.id, []]));
  for (const a of acts) for (const p of a.preds || []) if (succs.has(p.id)) succs.get(p.id)!.push(a.id);
  const out = new Set<string>([id]);
  for (const next of [preds, succs]) {
    const seen = new Set<string>([id]), todo: string[] = [id];
    while (todo.length) for (const q of next.get(todo.pop()!) || []) if (!seen.has(q)) { seen.add(q); out.add(q); todo.push(q); }
  }
  return out;
}

/** T-43-04 · Search: exact Activity ID first, then the first ID or name containing the text (any case). */
export function findAct<T extends { id: string; name?: string }>(activities: T[], q: unknown): T | null {
  const s = String(q || '').trim().toLowerCase();
  if (!s) return null;
  return activities.find(a => String(a.id).toLowerCase() === s)
    || activities.find(a => String(a.id).toLowerCase().includes(s) || String(a.name || '').toLowerCase().includes(s)) || null;
}

/** T-43-04 · Zoom steps; Fit picks the zoom that shows the whole time span in the given width. */
export const ZOOM_MIN = 0.25, ZOOM_MAX = 4;
export const zoomStep = (z: number, dir: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round((z || 1) * (dir > 0 ? 1.25 : 0.8) * 100) / 100));
export const fitZoom = (width: number, days: number, px: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.floor(((width - 40) / (days * px)) * 100) / 100));

/** T-43-10 · Windowed rendering: large drawings draw only what touches the scrolled window (plus a margin).
 *  view = { l, t, w, h } in drawing pixels; a box is [x0, x1] × [y0, y1]. */
export const WINDOW_AT = 300;
export const boxInView = (x0: number, x1: number, y0: number, y1: number, view: ViewRect, margin = 200): boolean =>
  Math.max(x0, x1) >= view.l - margin && Math.min(x0, x1) <= view.l + view.w + margin && Math.max(y0, y1) >= view.t - margin && Math.min(y0, y1) <= view.t + view.h + margin;

/** T-43-10 · Critical-only: the critical, not complete activities and the links between them. */
export function criticalOnly(project: any, crit: Set<string>): any {
  const keep = new Set<string>(project.activities.filter((a: any) => crit.has(a.id) && a.status !== 'Complete').map((a: any) => a.id));
  return { ...project, activities: project.activities.filter((a: any) => keep.has(a.id)).map((a: any) => ({ ...a, preds: (a.preds || []).filter((q: any) => keep.has(q.id)) })) };
}

// ---- Diagram style (NetworkAON / NetworkAOA boards): fixed-size cards and numbered event circles, same data as above.
export const DG = { X0: 40, TOP: 34, PXWD: 22, CARD_W: 128, CARD_H: 50, ROW: 84, EV_R: 16, EV_ROW: 110, EV_GAP: 140 };

/** AON diagram: one 128×50 card per activity at its early start on a "wd" axis; the critical chain sits on the middle row,
 *  other rows alternate above and below it so no two cards overlap. Links leave the right edge (or the left for S-) and enter the left edge (or the right for -F). */
export function diagramAON(project: any, res: any, critSet?: Set<string> | null): any {
  const { X0, TOP, PXWD, CARD_W, CARD_H, ROW } = DG;
  const base = aon(project, res, critSet, Math.ceil((CARD_W + 16) / PXWD), false);
  const L = Math.max(base.lanes, 1), up = Math.ceil((L - 1) / 2);
  const rowOf = (l: number): number => up + (l === 0 ? 0 : l % 2 ? -((l + 1) >> 1) : l >> 1);
  const rows = Math.max(...base.nodes.map(n => rowOf(n.lane)), 0) + 1;
  const t0 = base.nodes.length ? Math.min(...base.nodes.map(n => n.x0)) : 0, g0 = Math.floor(t0 / 5) * 5;
  const tfOf = (id: string): number => res.TF[id];
  const byId = new Map<string, any>(project.activities.map((a: any) => [a.id, a]));
  const cards = base.nodes.map(n => ({ id: n.id, name: n.name, dur: byId.get(n.id).dur, tf: tfOf(n.id), crit: n.crit, done: n.done, ms: n.ms, t0: n.x0, t1: n.x1, x: X0 + (n.x0 - g0) * PXWD, y: TOP + rowOf(n.lane) * ROW, w: CARD_W, h: CARD_H }));
  const last = base.nodes.length ? Math.max(...base.nodes.map(n => n.x1)) : g0;
  const ticks: Array<{ t: number; x: number }> = []; for (let t = g0; t <= last + 5; t += 5) ticks.push({ t, x: X0 + (t - g0) * PXWD });
  const W = Math.round(Math.max(...cards.map(c => c.x + c.w), ...ticks.map(k => k.x)) + 40);
  return { cards, links: base.links, ticks, g0, W, H: TOP + rows * ROW + 24, rows };
}

/** AOA diagram: events are circles in columns (longest path from the data-date event), activities are straight arrows labelled "ID · dur",
 *  dummies and leads dashed. The critical events share the middle line; the rest sit above and below, ordered by their neighbours. */
export function diagramAOA(project: any, res: any, critSet?: Set<string> | null): any {
  const { X0, TOP, EV_R, EV_ROW, EV_GAP } = DG;
  const oa = aoa(project, res, critSet);
  const byId = new Map<string, any>(project.activities.map((a: any) => [a.id, a]));
  const edges: Array<{ kind: 'arrow' | 'dummy'; id?: string; name?: string; from: number; to: number; crit: boolean; done?: boolean; dur?: number; label?: string }> = [
    ...oa.arrows.map(a => ({ kind: 'arrow' as const, id: a.id, name: a.name, from: a.from, to: a.to, crit: a.crit, done: a.done, dur: byId.get(a.id).dur })),
    ...oa.dummies.map(d => ({ kind: 'dummy' as const, from: d.from, to: d.to, crit: false, label: d.label })),
  ];
  const ev = oa.events.map(e => e.n), into = new Map<number, typeof edges>(ev.map(n => [n, []])), outOf = new Map<number, typeof edges>(ev.map(n => [n, []]));
  for (const e of edges) { if (!into.has(e.to) || !outOf.has(e.from)) continue; into.get(e.to)!.push(e); outOf.get(e.from)!.push(e); }
  const rank = new Map<number, number>();
  for (const n of ev) rank.set(n, into.get(n)!.reduce((r, e) => Math.max(r, (rank.get(e.from) ?? 0) + 1), 0)); // events are numbered in topological order
  const critEv = new Set<number>(); for (const e of edges) if (e.crit) { critEv.add(e.from); critEv.add(e.to); }
  const layers: number[][] = []; for (const n of ev) (layers[rank.get(n)!] || (layers[rank.get(n)!] = [])).push(n);
  const row = new Map<number, number>();
  for (const layer of layers) {
    if (!layer) continue;
    const want = new Map<number, number>(layer.map(n => { const ps = into.get(n)!.filter(e => row.has(e.from)); return [n, critEv.has(n) ? 0 : ps.length ? ps.reduce((s, e) => s + row.get(e.from)!, 0) / ps.length : 0]; }));
    const order = [...layer].sort((a, b) => (Number(critEv.has(b)) - Number(critEv.has(a))) || (want.get(a)! - want.get(b)!) || (a - b)), used = new Set<number>();
    for (const n of order) {
      const w = Math.round(want.get(n)!);
      let r = w; for (let d = 0; used.has(r); d++) r = w + (d % 2 ? -((d + 1) >> 1) : (d >> 1) + 1);
      used.add(r); row.set(n, r);
    }
  }
  const minRow = Math.min(0, ...row.values()), maxRow = Math.max(0, ...row.values());
  const pos = new Map<number, { x: number; y: number }>(ev.map(n => [n, { x: X0 + (rank.get(n) ?? 0) * EV_GAP, y: TOP + EV_R + 8 + ((row.get(n) ?? 0) - minRow) * EV_ROW }]));
  return {
    events: ev.map(n => ({ n, ...pos.get(n)!, dd: n === oa.dataDateEvent, crit: critEv.has(n) })), edges, pos,
    W: Math.round(X0 + Math.max(0, ...layers.map((_, i) => i)) * EV_GAP + EV_R + 60), H: TOP + EV_R * 2 + 24 + (maxRow - minRow) * EV_ROW, dataDateEvent: oa.dataDateEvent,
  };
}

// Per-project remembered view settings (T-43-11): AON/AOA mode and the drawing style (diagram | time-scaled) survive a reload, per viewer in localStorage.
// An unreadable or blocked store gives the defaults; a refused write changes nothing.
export const NET_VIEW_KEY = 'airl.network.view.v1';
const lsNet = (): Storage | null => { try { return globalThis.localStorage || null; } catch { return null; } };
const readAll = (store: any): Record<string, any> => { try { return JSON.parse(store.getItem(NET_VIEW_KEY)) || {}; } catch { return {}; } };
export function loadNetView(pkey: string, store: any = lsNet()): NetViewPrefs {
  const v = readAll(store)[pkey] || {};
  return { mode: v.mode === 'aoa' ? 'aoa' : 'aon', style: v.style === 'timeline' ? 'timeline' : 'diagram' };
}
export function saveNetView(pkey: string, patch: Partial<NetViewPrefs>, store: any = lsNet()): boolean {
  try { const all = readAll(store); all[pkey] = { ...loadNetView(pkey, store), ...patch }; store.setItem(NET_VIEW_KEY, JSON.stringify(all)); return true; } catch { return false; }
}

// standalone SVG file text from the drawn network's markup (xmlns added, white page behind it)
export function svgFile(markup: string): string {
  let s = String(markup);
  if (!/xmlns=/.test(s.slice(0, s.indexOf('>')))) s = s.replace(/^<svg/, '<svg xmlns="http://www.w3.org/2000/svg"');
  s = s.replace(/^(<svg[^>]*>)/, '$1<rect width="100%" height="100%" fill="#FFFFFF"/>');
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + s;
}

// Logic network models (F22): time-scaled activity-on-node, and the activity-on-arrow event graph derived from it.
// AOA rules: one arrow per activity (start event → finish event); a zero-lag FS link is a dummy from the
// predecessor's finish event to the successor's start event, contracted away when that cannot merge two
// independent dependencies or create parallel arrows; what is left is drawn as a dashed dummy. Non-FS links and
// lagged links stay dummies with their type/lag label (leads and lags dashed). Events are numbered in
// topological order; event 1 is the data date (every activity with no predecessor starts there).

const tightOf = (res, a, p) => res.TF[a.id] <= 0 && res.TF[p.id] <= 0;

/** AON: nodes {id, name, x0, x1, lane, crit, done}; links {from, to, type, lag, crit}. x in day indices.
 *  byWbs (T-43-02): each WBS code gets its own block of lanes, in order of first start → bands [{ wbs, lane0, lanes }]. */
export function aon(project, res, critSet, minSpan = 0, byWbs = false) {
  const acts = project.activities.filter(a => a.kind !== 'LOE');
  const byId = new Map(acts.map(a => [a.id, a]));
  const nodes = acts.map(a => ({ id: a.id, name: a.name, x0: res.S[a.id], x1: Math.max(res.F[a.id], res.S[a.id]), crit: (critSet ? critSet.has(a.id) : res.TF[a.id] <= 0) && a.status !== 'Complete', done: a.status === 'Complete', ms: a.dur === 0 }))
    .sort((p, q) => p.x0 - q.x0 || p.x1 - q.x1 || String(p.id).localeCompare(String(q.id)));
  // critical chain first on lane 0, then greedy first-fit lanes (min gap so labels fit)
  const lanes = [], bands = [];
  const e = (q) => Math.max(q.x1, q.x0 + minSpan); // a label needs minSpan days of room
  const place = (n, l) => { for (;; l++) { const L = lanes[l] || (lanes[l] = []); if (L.every(m => n.x0 >= e(m) || e(n) <= m.x0)) { L.push(n); n.lane = l; return; } } };
  if (byWbs) {
    const groups = new Map();
    for (const n of nodes) { const w = byId.get(n.id).wbs || ''; if (!groups.has(w)) groups.set(w, []); groups.get(w).push(n); }
    for (const [wbs, list] of groups) {
      const lane0 = lanes.length;
      for (const n of [...list.filter(q => q.crit), ...list.filter(q => !q.crit)]) place(n, lane0);
      bands.push({ wbs, lane0, lanes: lanes.length - lane0 });
    }
  } else for (const n of [...nodes.filter(q => q.crit), ...nodes.filter(q => !q.crit)]) place(n, n.crit ? 0 : 1);
  const links = [];
  for (const a of acts) for (const p of a.preds || []) if (byId.has(p.id)) links.push({ from: p.id, to: a.id, type: p.type || 'FS', lag: p.lag || 0, crit: (critSet ? critSet.has(a.id) && critSet.has(p.id) : tightOf(res, a, byId.get(p.id))) && a.status !== 'Complete' });
  return { nodes, links, lanes: lanes.length, bands };
}

/** AOA: events [{n, t}], arrows [{id, from, to, crit}] one per activity, dummies [{from, to, label}]. */
export function aoa(project, res, critSet) {
  const acts = project.activities.filter(a => a.kind !== 'LOE');
  const ids = new Set(acts.map(a => a.id));
  const parent = new Map();
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  const union = (a, b) => parent.set(find(a), find(b));
  for (const a of acts) { parent.set('s:' + a.id, 's:' + a.id); parent.set('f:' + a.id, 'f:' + a.id); }
  parent.set('DD', 'DD');
  const dums = [];
  for (const a of acts) {
    const ps = (a.preds || []).filter(p => ids.has(p.id));
    if (!ps.length) union('s:' + a.id, 'DD');
    for (const p of ps) {
      const type = p.type || 'FS', lag = p.lag || 0;
      const from = (type[0] === 'S' ? 's:' : 'f:') + p.id, to = (type[1] === 'S' ? 's:' : 'f:') + a.id;
      dums.push({ from, to, pure: type === 'FS' && lag === 0, label: type === 'FS' && lag === 0 ? '' : type + (lag ? (lag > 0 ? '+' : '') + lag : '') });
    }
  }
  // contract pure dummies f:p → s:a where s:a has only that incoming dependency (all of a's preds = {p}),
  // or the preds sets are identical (activities sharing exactly the same predecessors share a start event)
  const predSet = new Map(acts.map(a => [a.id, (a.preds || []).filter(p => ids.has(p.id) && (p.type || 'FS') === 'FS' && !p.lag).map(p => p.id).sort().join('|')]));
  const allPure = (a) => (a.preds || []).filter(p => ids.has(p.id)).every(p => (p.type || 'FS') === 'FS' && !p.lag);
  const bySet = new Map();
  for (const a of acts) if (predSet.get(a.id) && allPure(a)) { const k = predSet.get(a.id); if (bySet.has(k)) union('s:' + a.id, 's:' + bySet.get(k)); else bySet.set(k, a.id); }
  // a finish event can absorb the successors' shared start event when it feeds only that set
  const succSets = new Map();
  const groupOf = new Map(acts.map(a => [a.id, allPure(a) ? predSet.get(a.id) : null]));
  const hasOtherSucc = (p, k) => acts.some(a => (a.preds || []).some(x => x.id === p) && groupOf.get(a.id) !== k);
  for (const [k, first] of bySet) for (const p of k.split('|')) (succSets.get(p) || succSets.set(p, []).get(p)).push(first);
  // (a lone predecessor always; else one that feeds only this group, critical first; the others keep their dummies)
  const nonPureFrom = new Set(dums.filter(d => !d.pure).map(d => d.from));
  for (const [k, first] of bySet) {
    const all = k.split('|'), ps = all.filter(p => !nonPureFrom.has('f:' + p) && (all.length === 1 || (succSets.get(p).length === 1 && !hasOtherSucc(p, k))))
      .sort((x, y) => (res.TF[x] ?? 0) - (res.TF[y] ?? 0));
    if (ps.length) union('f:' + ps[0], 's:' + first);
  }
  // an end activity (no successors) finishes on the project end event
  const hasSucc = new Set(); for (const a of acts) for (const p of a.preds || []) hasSucc.add(p.id);
  const ends = acts.filter(a => !hasSucc.has(a.id));
  for (const a of ends.slice(1)) union('f:' + a.id, 'f:' + ends[0].id);
  // parallel arrows (same start and finish event): split the later one's finish with a dummy
  const seen = new Map(), extra = [], splitF = new Map();
  for (const a of acts) {
    const k = find('s:' + a.id) + '>' + find('f:' + a.id);
    if (seen.has(k)) { parent.set('f*:' + a.id, 'f*:' + a.id); extra.push({ from: 'f*:' + a.id, to: find('f:' + a.id), label: '' }); splitF.set(a.id, 'f*:' + a.id); } else seen.set(k, a.id);
  }
  const fin = (a) => splitF.get(a.id) || 'f:' + a.id;
  const arrows = acts.map(a => ({ id: a.id, name: a.name, from: find('s:' + a.id), to: find(fin(a)), crit: (critSet ? critSet.has(a.id) : res.TF[a.id] <= 0) && a.status !== 'Complete', done: a.status === 'Complete', t0: res.S[a.id], t1: res.F[a.id] }));
  const dummies = [...dums.map(d => ({ from: find(d.from), to: find(d.to), label: d.label })), ...extra.map(d => ({ from: find(d.from), to: find(d.to), label: '' }))]
    .filter(d => d.from !== d.to)
    .filter((d, i, arr) => arr.findIndex(e => e.from === d.from && e.to === d.to && e.label === d.label) === i);
  // event times: start events at their arrows' start, finish events at the latest arrow finish
  const t = new Map();
  const at = (e, v) => t.set(e, Math.max(t.has(e) ? t.get(e) : -Infinity, v));
  at(find('DD'), project.dataDate | 0);
  for (const a of arrows) { at(a.from, a.done ? a.t0 : Math.max(a.t0, project.dataDate | 0)); at(a.to, a.t1); }
  // topological numbering over arrows + dummies
  const nodes = [...new Set([...arrows.flatMap(a => [a.from, a.to]), ...dummies.flatMap(d => [d.from, d.to]), find('DD')])];
  const indeg = new Map(nodes.map(n => [n, 0])), out = new Map(nodes.map(n => [n, []]));
  for (const e of [...arrows, ...dummies]) { indeg.set(e.to, indeg.get(e.to) + 1); out.get(e.from).push(e.to); }
  const q = nodes.filter(n => !indeg.get(n)).sort((x, y) => (x === find('DD') ? -1 : y === find('DD') ? 1 : t.get(x) - t.get(y)));
  const num = new Map();
  while (q.length) {
    q.sort((x, y) => (x === find('DD') ? -1 : y === find('DD') ? 1 : (t.get(x) ?? 0) - (t.get(y) ?? 0)));
    const n = q.shift(); num.set(n, num.size + 1);
    for (const m of out.get(n)) { indeg.set(m, indeg.get(m) - 1); if (!indeg.get(m)) q.push(m); }
  }
  const events = nodes.map(n => ({ key: n, n: num.get(n), t: t.get(n) ?? 0 })).sort((a, b) => a.n - b.n);
  const N = (k) => num.get(k);
  return {
    events,
    arrows: arrows.map(a => ({ ...a, from: N(a.from), to: N(a.to) })),
    dummies: dummies.map(d => ({ ...d, from: N(d.from), to: N(d.to) })),
    dataDateEvent: N(find('DD')),
  };
}

/** T-43-07 · First logic loop found, as the activity ids around it in link order (['A', 'B', 'C'] = A→B→C→A), or null. */
export function findLoop(project) {
  const acts = project.activities, ids = new Set(acts.map(a => a.id)), succ = new Map(acts.map(a => [a.id, []]));
  for (const a of acts) for (const p of a.preds || []) if (ids.has(p.id)) succ.get(p.id).push(a.id);
  const state = new Map(), path = []; // 1 = on the current path, 2 = finished
  for (const root of ids) {
    if (state.get(root)) continue;
    const stack = [[root, 0]]; state.set(root, 1); path.push(root);
    while (stack.length) { // iterative DFS: 5,000-activity chains would overflow a recursive one
      const top = stack[stack.length - 1], next = succ.get(top[0])[top[1]++];
      if (next === undefined) { state.set(top[0], 2); path.pop(); stack.pop(); continue; }
      if (state.get(next) === 1) return path.slice(path.indexOf(next));
      if (!state.get(next)) { state.set(next, 1); path.push(next); stack.push([next, 0]); }
    }
  }
  return null;
}

/** T-43-04 · Trace: the activity plus every activity it reaches through links, backward and forward. */
export function traceSet(project, id) {
  const acts = project.activities, preds = new Map(acts.map(a => [a.id, (a.preds || []).map(p => p.id)])), succs = new Map(acts.map(a => [a.id, []]));
  for (const a of acts) for (const p of a.preds || []) if (succs.has(p.id)) succs.get(p.id).push(a.id);
  const out = new Set([id]);
  for (const next of [preds, succs]) {
    const seen = new Set([id]), todo = [id];
    while (todo.length) for (const q of next.get(todo.pop()) || []) if (!seen.has(q)) { seen.add(q); out.add(q); todo.push(q); }
  }
  return out;
}

/** T-43-04 · Search: exact Activity ID first, then the first ID or name containing the text (any case). */
export function findAct(activities, q) {
  const s = String(q || '').trim().toLowerCase();
  if (!s) return null;
  return activities.find(a => String(a.id).toLowerCase() === s)
    || activities.find(a => String(a.id).toLowerCase().includes(s) || String(a.name || '').toLowerCase().includes(s)) || null;
}

/** T-43-04 · Zoom steps; Fit picks the zoom that shows the whole time span in the given width. */
export const ZOOM_MIN = 0.25, ZOOM_MAX = 4;
export const zoomStep = (z, dir) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round((z || 1) * (dir > 0 ? 1.25 : 0.8) * 100) / 100));
export const fitZoom = (width, days, px) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.floor(((width - 40) / (days * px)) * 100) / 100));

/** T-43-10 · Windowed rendering: large drawings draw only what touches the scrolled window (plus a margin).
 *  view = { l, t, w, h } in drawing pixels; a box is [x0, x1] × [y0, y1]. */
export const WINDOW_AT = 300;
export const boxInView = (x0, x1, y0, y1, view, margin = 200) =>
  Math.max(x0, x1) >= view.l - margin && Math.min(x0, x1) <= view.l + view.w + margin && Math.max(y0, y1) >= view.t - margin && Math.min(y0, y1) <= view.t + view.h + margin;

/** T-43-10 · Critical-only: the critical, not complete activities and the links between them. */
export function criticalOnly(project, crit) {
  const keep = new Set(project.activities.filter(a => crit.has(a.id) && a.status !== 'Complete').map(a => a.id));
  return { ...project, activities: project.activities.filter(a => keep.has(a.id)).map(a => ({ ...a, preds: (a.preds || []).filter(q => keep.has(q.id)) })) };
}

// Per-project remembered view settings (T-43-11): AON/AOA mode survives a reload, per viewer in localStorage.
// An unreadable or blocked store gives the defaults; a refused write changes nothing.
export const NET_VIEW_KEY = 'airl.network.view.v1';
const lsNet = () => { try { return globalThis.localStorage || null; } catch { return null; } };
const readAll = (store) => { try { return JSON.parse(store.getItem(NET_VIEW_KEY)) || {}; } catch { return {}; } };
export function loadNetView(pkey, store = lsNet()) {
  const v = readAll(store)[pkey] || {};
  return { mode: v.mode === 'aoa' ? 'aoa' : 'aon' };
}
export function saveNetView(pkey, patch, store = lsNet()) {
  try { const all = readAll(store); all[pkey] = { ...loadNetView(pkey, store), ...patch }; store.setItem(NET_VIEW_KEY, JSON.stringify(all)); return true; } catch { return false; }
}

// standalone SVG file text from the drawn network's markup (xmlns added, white page behind it)
export function svgFile(markup) {
  let s = String(markup);
  if (!/xmlns=/.test(s.slice(0, s.indexOf('>')))) s = s.replace(/^<svg/, '<svg xmlns="http://www.w3.org/2000/svg"');
  s = s.replace(/^(<svg[^>]*>)/, '$1<rect width="100%" height="100%" fill="#FFFFFF"/>');
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + s;
}

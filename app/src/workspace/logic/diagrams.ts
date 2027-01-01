// F55 Diagrams hub: the pure part. Every diagram is a SCENE (boxes, paths, texts) built from the project and its CPM; the window draws the scene as SVG and
// the Export button writes the same scene, so what you see is what you export. Nothing here edits a project except through proposeLink, which only
// builds an edited copy for the Accept / Reject card (the window commits it through api.commit).
//
//   layeredLayout(project, { cpm, critical, criticalOnly, fmt })   activity network, rank = longest predecessor chain, barycentre ordering within a rank
//   neighbourhood(project, cpm, id, { fmt, critical })             predecessors / selected / successors of one activity
//   wbsTree(project, cpm, { fmt, collapsed, selected, critical })   WBS org chart: dates, duration, cost roll-up, critical count per node
//   obsTree(project, cpm, obs, { fmt, collapsed, selected, critical })  OBS org chart from ext.F55.obs (or one node per resource), responsible person per node
//   defaultObs(project)                                             the OBS the resources imply: a root and one node per resource
//   proposeLink(project, from, to, type, { role })                  { ok, reason, path, edited, label, before, after } through planLink + a CPM before / after
//   sceneSvg(scene)                                                 the SVG text of a scene (export)
//   DIAGRAMS                                                        the list of the View > Diagrams menu with what each entry opens
import * as E from '../../engine/engine.js';
import { drivingPreds } from '../../analysis/forensics/windows.ts';
import { activityBac } from '../../analysis/gantt/progress.ts';
import { planLink } from './ganttEdit.ts';
import { reparent } from './navTree.ts';
import { applyStructural, nextActivityId } from '../../agent/agent.ts';
import { moneyAbbrev } from '../../util/money.ts';

export const NODE = { w: 172, h: 46, gx: 64, gy: 14 };
const BOX = { w: 196, h: 62, gx: 14, gy: 36 };
const esc = (s?: any) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// MONEY-01: the node labels print the one canonical abbreviated notation (code labelled with a space, symbol concatenated, true minus first).
const money = (v?: any, cur = '') => moneyAbbrev(v == null ? NaN : +v, cur || '');
const byIdOf = (p?: any) => new Map(p.activities.map((a?: any) => [a.id, a]));
export const wdOf = (p?: any, S?: any, F?: any) => { const c = p.calendars[p.defaultCal]; return c ? E.wdBefore(c, F) - E.wdBefore(c, S) : F - S; };

/** The View > Diagrams menu: what each entry opens. built: true opens a screen that exists; gated entries need a model SchedMate does not have. */
export const DIAGRAMS = [
  { id: 'gantt', built: true, opens: 'tab:gantt' },
  { id: 'resgantt', built: true, opens: 'gantt:res' },
  { id: 'material', built: false, gated: 'materials', story: 'SP-AA-17' },
  { sep: true },
  { id: 'wbs', built: true, opens: 'F55:wbs' },
  { id: 'obs', built: true, opens: 'F55:obs' },
  { id: 'network', built: true, opens: 'F55:network' },
  { id: 'timeloc', built: true, opens: 'F72' },
  { id: 'model2d', built: true, opens: 'F72:2d' },
  { sep: true },
  { id: 'dashboard', built: true, opens: 'tab:dash' },
];

// ------------------------------------------------------------------------------------------------------------------ the activity network
/** rank = longest chain of links back to a start; cyclic = the links contain a loop (those nodes get rank 0) */
export function ranksOf(ids?: any, predsOf?: any) {
  const rank = new Map<any, any>(), indeg = new Map<any, any>(), succ = new Map(ids.map((i?: any) => [i, []]));
  for (const id of ids) { const ps = predsOf(id); indeg.set(id, ps.length); for (const p of ps) (succ as any).get(p.id).push(id); }
  const q = ids.filter((i?: any) => indeg.get(i) === 0);
  q.forEach((i?: any) => rank.set(i, 0));
  let head = 0;
  while (head < q.length) {
    const u = q[head++];
    for (const v of (succ as any).get(u)) {
      rank.set(v, Math.max(rank.get(v) || 0, rank.get(u) + 1));
      indeg.set(v, indeg.get(v) - 1);
      if (indeg.get(v) === 0) q.push(v);
    }
  }
  const cyclic = ids.some((i?: any) => !rank.has(i));
  for (const i of ids) if (!rank.has(i)) rank.set(i, 0);
  return { rank, cyclic };
}

/** barycentre ordering of the columns of a layered layout (4 down / up sweeps); returns the position of every id inside its column */
function orderColumns(cols?: any, predIds?: any, succIds?: any) {
  const pos = new Map<any, any>(); cols.forEach((c?: any) => c.forEach((id?: any, i?: any) => pos.set(id, i)));
  const sweep = (order?: any, nbrs?: any) => {
    for (const c of order) {
      const key = new Map(c.map((id?: any) => { const n = nbrs(id); return [id, n.length ? n.reduce((t?: any, x?: any) => t + pos.get(x), 0) / n.length : pos.get(id)]; }));
      c.sort((a?: any, b?: any) => ((key as any).get(a) - (key as any).get(b)) || (pos.get(a) - pos.get(b)));
      c.forEach((id?: any, i?: any) => pos.set(id, i));
    }
  };
  for (let k = 0; k < 4; k++) { sweep(cols.slice(1), predIds); sweep(cols.slice(0, -1).reverse(), succIds); }
  return pos;
}

const box = (b?: any) => ({ w: BOX.w, h: BOX.h, ...b });

/** Activity network with a layered layout. The result is a scene plus the node table the window needs (rank, row). */
export function layeredLayout(project?: any, { cpm, critical = null, criticalOnly = false, fmt = (d?: any) => 'd' + d, selected = null, trace = null, byPhase = false }: any = {}) {
  const tr = trace || [];
  const all = project.activities, byId = byIdOf(project);
  const crit = critical || new Set<any>();
  const shown = all.filter((a?: any) => (!criticalOnly || crit.has(a.id)));
  const ids = shown.map((a?: any) => a.id), idSet = new Set(ids);
  const predsOf = (id?: any) => ((byId as any).get(id).preds || []).filter((l?: any) => idSet.has(l.id) && l.id !== id);
  const { rank, cyclic } = ranksOf(ids, predsOf);
  const nRanks = ids.length ? Math.max(...ids.map((i?: any) => rank.get(i))) + 1 : 0;
  const cols: any[][] = Array.from({ length: nRanks }, () => []);
  for (const id of ids) cols[rank.get(id)].push(id);
  const succsOf = new Map<any, any[]>(ids.map((i?: any) => [i, []]));
  for (const id of ids) for (const p of predsOf(id)) (succsOf as any).get(p.id).push(id);
  const pos = orderColumns(cols, (id?: any) => predsOf(id).map((p?: any) => p.id), (id?: any) => succsOf.get(id));
  const drv = new Map<any, any>();
  const drivesTo = (id?: any) => { if (!drv.has(id)) { let d: any[] = []; try { d = cpm ? drivingPreds({ project, cpm, byId }, id) : []; } catch { d = []; } drv.set(id, new Set(d)); } return drv.get(id); };
  // Show WBS (help IDH_MoveOperInPert): the activities are laid out in one frame per phase, the frames stacked; a frame is a box 'wbs:<path>' behind its activities
  const PAD = byPhase ? 10 : 0, HEAD = 22, yOf = new Map<any, any>(), frames: any[] = [];
  let bottom = 0;
  if (byPhase) {
    const phases: any[] = [];
    for (const c of cols) for (const id of c) { const ph = (byId as any).get(id).wbs || ''; if (!phases.includes(ph)) phases.push(ph); }
    for (const ph of phases) {
      const per = cols.map((c?: any) => c.filter((id?: any) => ((byId as any).get(id).wbs || '') === ph)), used = per.map((c?: any, r?: any) => (c.length ? r : -1)).filter((r?: any) => r >= 0);
      per.forEach((c?: any) => c.forEach((id?: any, i?: any) => yOf.set(id, bottom + HEAD + i * (NODE.h + NODE.gy))));
      const rows = Math.max(...per.map((c?: any) => c.length)), h = HEAD + rows * (NODE.h + NODE.gy) - NODE.gy + PAD;
      const r0 = Math.min(...used), r1 = Math.max(...used);
      frames.push({ id: 'wbs:' + ph, x: r0 * (NODE.w + NODE.gx), y: bottom, w: (r1 - r0 + 1) * (NODE.w + NODE.gx) - NODE.gx + 2 * PAD, h, title: ph || '·', right: per.reduce((t?: any, c?: any) => t + c.length, 0) + ' act', tone: 'muted', frame: true });
      bottom += h + NODE.gy;
    }
  }
  const nodes: any[] = [], at = new Map<any, any>();
  cols.forEach((c?: any, r?: any) => c.forEach((id?: any, i?: any) => {
    const a = byId.get(id), x = r * (NODE.w + NODE.gx) + PAD, y = byPhase ? yOf.get(id) : i * (NODE.h + NODE.gy);
    const S = cpm && cpm.S[id] !== undefined ? cpm.S[id] : null, F = cpm && cpm.F[id] !== undefined ? cpm.F[id] : null;
    const n = { id, name: (a as any).name, dur: (a as any).dur, rank: r, row: i, x, y, w: NODE.w, h: NODE.h, critical: crit.has(id), selected: selected === id, traced: tr.includes(id),
      sub: (a as any).dur + ' wd' + (S != null ? ' · ' + fmt(S) : ''), tf: cpm && cpm.TF ? cpm.TF[id] : null };
    nodes.push(n); at.set(id, n);
  }));
  const edges: any[] = [];
  for (const id of ids) for (const l of predsOf(id)) {
    const s = at.get(l.id), t = at.get(id);
    const crit2 = s.critical && t.critical && drivesTo(id).has(l.id);
    const x1 = s.x + s.w, y1 = s.y + s.h / 2, x2 = t.x, y2 = t.y + t.h / 2, dx = Math.max(24, Math.min(NODE.gx, (x2 - x1) / 2));
    edges.push({ from: l.id, to: id, type: l.type || 'FS', lag: l.lag || 0, critical: crit2, traced: tr.length > 1 && tr.indexOf(id) > 0 && tr.indexOf(l.id) === tr.indexOf(id) - 1, driving: drivesTo(id).has(l.id), x1, y1, x2, y2, d: 'M' + x1 + ',' + y1 + ' C' + (x1 + dx) + ',' + y1 + ' ' + (x2 - dx) + ',' + y2 + ' ' + x2 + ',' + y2 });
  }
  const width = (nRanks ? nRanks * (NODE.w + NODE.gx) - NODE.gx : 0) + 2 * PAD, height = byPhase ? Math.max(0, bottom - NODE.gy) : Math.max(0, ...cols.map((c?: any) => c.length)) * (NODE.h + NODE.gy) - NODE.gy;
  return { kind: 'network', nodes, edges, width: Math.max(width, 0), height: Math.max(height, 0), ranks: nRanks, shown: ids.length, total: all.length, cyclic, scene: networkScene({ nodes, edges, width, height, frames }) };
}

/** Shift-drag on the Activity Network with Show WBS: the activity `from` moves to the phase of the box `to` (a phase frame 'wbs:<path>' or an activity of that phase) */
export function phaseMove(project?: any, from?: any, to?: any) {
  const byId = byIdOf(project), a = byId.get(from);
  if (!a) return { ok: false, reason: 'unknown' };
  const path = String(to).startsWith('wbs:') ? String(to).slice(4) : byId.has(to) ? ((byId as any).get(to).wbs || '') : null;
  if (path == null) return { ok: false, reason: 'unknown' };
  const r = ((a as any).wbs || '') === path ? null : reparent(project, [from], path);
  return r ? { ok: true, project: r.project, phase: path, from, label: 'Move ' + from + ' to phase ' + (path || '·') } : { ok: false, reason: 'same' };
}

/** Preceding and succeeding activities diagram, empty-space menu: a new activity before ('pred') or after ('succ') the current one, joined by a Finish-Start link */
export function planNeighbour(project?: any, id?: any, side?: any, { role }: any = {}) {
  if (role === 'viewer') return { ok: false, reason: 'viewer' };
  if (!byIdOf(project).has(id)) return { ok: false, reason: 'missing' };
  const newId = nextActivityId(project);
  return { ok: true, id: newId, edited: applyStructural(project, { mode: side === 'pred' ? 'before' : 'after', aId: id, newId, name: 'New activity', dur: 1, req: {} }), label: 'New ' + newId + (side === 'pred' ? ' before ' : ' after ') + id };
}

function networkScene({ nodes, edges, width, height, frames = [] }: any) {
  return {
    kind: 'network', width, height,
    paths: edges.map((e?: any) => ({ id: e.from + '>' + e.to, d: e.d, crit: e.critical, traced: e.traced, dash: e.type !== 'FS', label: e.type !== 'FS' || e.lag ? e.type + (e.lag ? (e.lag > 0 ? ' +' : ' ') + e.lag : '') : '', lx: (e.x1 + e.x2) / 2, ly: (e.y1 + e.y2) / 2 - 3, arrow: true })),
    boxes: frames.concat(nodes.map((n?: any) => ({ id: n.id, x: n.x, y: n.y, w: n.w, h: n.h, title: n.id, right: n.dur + ' wd', sub: n.name, lines: [n.sub], tone: n.critical ? 'crit' : 'normal', selected: n.selected, traced: n.traced }))),
    texts: [],
  };
}

// ------------------------------------------------------------------------------------------------------------------ the activity network, activity on arrow (AOA)
const EV = { w: 76, h: 40, gx: 120, gy: 34 };
/**
 * The same network with the activities on the arrows and the events as nodes. Every activity is one arrow from its start event to its finish event. Events are shared
 * where the logic allows it: activities with the same predecessors (all finish-to-start, no lag) start at the same event, which is the finish event of a single
 * predecessor or of every predecessor that has no other successor. Every other link is a dummy arrow (dashed, 0 duration, labelled with its type and lag); two
 * activities that would join the same two events get a dummy so that every arrow is told apart. Start-to-start links join the two start events, finish-to-finish the two finish
 * events, start-to-finish the start of one to the finish of the other. Event times are the engine's dates for finish-to-start and start-to-start logic; with a finish-to-finish
 * or start-to-finish link the arrow shows the logic, and the date of the event is indicative. -> { kind: 'aoa', events, arrows, dummies, cyclic, scene, shown, total }
 */
export function aoaLayout(project?: any, { cpm = null, critical = null, fmt = (d?: any) => 'd' + d, selected = null }: any = {}) {
  const acts = project.activities, byId = byIdOf(project), crit = critical || new Set<any>();
  const idSet = new Set(acts.map((a?: any) => a.id));
  const links: any[] = [], into = new Map(acts.map((a?: any) => [a.id, []])), out = new Map(acts.map((a?: any) => [a.id, []]));
  for (const a of acts) for (const l of a.preds || []) if (idSet.has(l.id) && l.id !== a.id) { const k = { from: l.id, to: a.id, type: l.type || 'FS', lag: l.lag || 0 }; links.push(k); (into as any).get(a.id).push(k); (out as any).get(l.id).push(k); }
  // union-find over the start / finish event of every activity
  const up = new Map<any, any>();
  const find = (x?: any) => { if (!up.has(x)) up.set(x, x); while (up.get(x) !== x) { up.set(x, up.get(up.get(x))); x = up.get(x); } return x; };
  const join = (a?: any, b?: any) => { const x = find(a), y = find(b); if (x !== y) up.set(y, x); };
  const S = (id?: any) => 'S:' + id, F = (id?: any) => 'F:' + id;
  for (const a of acts) { find(S(a.id)); find(F(a.id)); if (!(into as any).get(a.id).length) join(S(a.id), 'START'); if (!(out as any).get(a.id).length) join(F(a.id), 'END'); }
  const plain = (id?: any) => (into as any).get(id).length > 0 && (into as any).get(id).every((l?: any) => l.type === 'FS' && l.lag === 0);
  const groups = new Map<any, any>();
  for (const a of acts) if (plain(a.id)) { const key = [...new Set((into as any).get(a.id).map((l?: any) => l.from))].sort().join('\u0001'); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(a.id); }
  for (const [key, members] of groups) {
    const P = key.split('\u0001');
    if (P.length === 1) { for (const g of members) join(F(P[0]), S(g)); continue; }
    for (const g of members.slice(1)) join(S(members[0]), S(g));
    const set = new Set(members);
    for (const p of P) if ((out as any).get(p).every((l?: any) => set.has(l.to))) join(F(p), S(members[0]));
  }
  let nEv = 0; const evOf = new Map<any, any>(), ev = (k?: any) => { const r = find(k); if (!evOf.has(r)) evOf.set(r, { id: 'e' + (++nEv), key: r }); return evOf.get(r); };
  const arrows: any[] = [];
  for (const a of acts) {
    let from = ev(S(a.id)), to = ev(F(a.id));
    if (from === to) { to = { id: 'e' + (++nEv), key: 'X:' + a.id }; }
    if (arrows.some((q?: any) => !q.dummy && q.from === from.id && q.to === to.id)) { const nf = { id: 'e' + (++nEv), key: 'N:' + a.id }; arrows.push({ id: a.id, activity: a.id, from: from.id, to: nf.id, dur: a.dur, dummy: false, lag: 0 }, { id: a.id + '~', from: nf.id, to: to.id, dummy: true, lag: 0, type: 'FS', label: '' }); continue; }
    arrows.push({ id: a.id, activity: a.id, from: from.id, to: to.id, dur: a.dur, dummy: false, lag: 0 });
  }
  for (const l of links) {
    const f = l.type === 'SS' || l.type === 'SF' ? ev(S(l.from)) : ev(F(l.from)), t = l.type === 'FF' || l.type === 'SF' ? ev(F(l.to)) : ev(S(l.to));
    if (f.id === t.id) continue;
    const label = l.type + (l.lag ? (l.lag > 0 ? ' +' : ' ') + l.lag : '');
    const dup = arrows.find((q?: any) => q.dummy && q.from === f.id && q.to === t.id);
    if (dup) { if (l.lag > dup.lag) { dup.lag = l.lag; dup.label = label; dup.type = l.type; } continue; }
    arrows.push({ id: l.from + '>' + l.to, from: f.id, to: t.id, dummy: true, lag: l.lag, type: l.type, label });
  }
  // events: referenced ones only, in layered order
  const used = new Set(arrows.flatMap((q?: any) => [q.from, q.to]));
  const eids = [...new Set([...evOf.values()].map((e?: any) => e.id).concat(arrows.flatMap((q?: any) => [q.from, q.to])))].filter((id?: any) => used.has(id));
  const predsOf = (id?: any) => arrows.filter((q?: any) => q.to === id).map((q?: any) => ({ id: q.from }));
  const { rank, cyclic } = ranksOf(eids, predsOf);
  const nRanks = eids.length ? Math.max(...eids.map((i?: any) => rank.get(i))) + 1 : 0;
  const cols: any[][] = Array.from({ length: nRanks }, () => []);
  for (const id of eids) cols[rank.get(id)].push(id);
  const succsOf = new Map<any, any[]>(eids.map((i?: any) => [i, []]));
  for (const q of arrows) (succsOf.get(q.from) as any[]).push(q.to);
  const pos = orderColumns(cols, (id?: any) => predsOf(id).map((p?: any) => p.id), (id?: any) => succsOf.get(id));
  const numberOf = new Map<any, any>(); let k = 0; cols.forEach((c?: any) => c.slice().sort((a?: any, b?: any) => pos.get(a) - pos.get(b)).forEach((id?: any) => numberOf.set(id, ++k)));
  const events = eids.map((id?: any) => {
    const r = rank.get(id), row = pos.get(id), ins = arrows.filter((q?: any) => q.to === id && !q.dummy), outs = arrows.filter((q?: any) => q.from === id && !q.dummy);
    const day = ins.length && cpm ? Math.max(...ins.map((q?: any) => (cpm.F[q.activity] != null ? cpm.F[q.activity] : 0))) : outs.length && cpm ? Math.min(...outs.map((q?: any) => (cpm.S[q.activity] != null ? cpm.S[q.activity] : 0))) : null;
    return { id, no: numberOf.get(id), rank: r, row, x: r * (EV.w + EV.gx), y: row * (EV.h + EV.gy), w: EV.w, h: EV.h, time: day, critical: [...ins, ...outs].some((q?: any) => crit.has(q.activity)) };
  });
  const at = new Map(events.map((e?: any) => [e.id, e]));
  for (const q of arrows) {
    const s = at.get(q.from), t = at.get(q.to), x1 = s.x + s.w, y1 = s.y + s.h / 2, x2 = t.x, y2 = t.y + t.h / 2, dx = Math.max(24, (x2 - x1) / 2);
    const a = q.dummy ? null : byId.get(q.activity);
    Object.assign(q, { x1, y1, x2, y2, d: 'M' + x1 + ',' + y1 + ' C' + (x1 + dx) + ',' + y1 + ' ' + (x2 - dx) + ',' + y2 + ' ' + x2 + ',' + y2, critical: !q.dummy && crit.has(q.activity), text: q.dummy ? q.label : q.activity + ' · ' + (a as any).dur });
  }
  const width = nRanks ? nRanks * (EV.w + EV.gx) - EV.gx : 0, height = Math.max(0, ...cols.map((c?: any) => c.length)) * (EV.h + EV.gy) - EV.gy;
  const scene = {
    kind: 'aoa', width: Math.max(0, width), height: Math.max(0, height),
    paths: arrows.map((q?: any) => ({ id: q.id, d: q.d, crit: q.critical, traced: !q.dummy && selected === q.activity, dash: q.dummy, label: q.text, lx: (q.x1 + q.x2) / 2, ly: (q.y1 + q.y2) / 2 - 4, arrow: true })),
    boxes: events.map((e?: any) => ({ id: e.id, x: e.x, y: e.y, w: e.w, h: e.h, title: String(e.no), right: '', sub: '', lines: [e.time != null ? fmt(e.time) : ''], tone: e.critical ? 'crit' : 'normal' })),
    texts: [],
  };
  return { kind: 'aoa', events, arrows, dummies: arrows.filter((q?: any) => q.dummy).length, cyclic, scene, shown: acts.length, total: acts.length, ranks: nRanks };
}

// ------------------------------------------------------------------------------------------------------------------ predecessors / successors of one activity
export function neighbourhood(project?: any, cpm?: any, id?: any, { fmt = (d?: any) => 'd' + d, critical = null }: any = {}) {
  const byId = byIdOf(project), a = byId.get(id);
  if (!a) return null;
  const crit = critical || new Set<any>();
  let drivers = new Set<any>();
  try { drivers = new Set(cpm ? drivingPreds({ project, cpm, byId }, id) : []); } catch { /* no CPM: no driving marks */ }
  const preds = ((a as any).preds || []).filter((l?: any) => byId.has(l.id)).map((l?: any) => ({ id: l.id, type: l.type || 'FS', lag: l.lag || 0, driving: drivers.has(l.id) }));
  const succs = project.activities.filter((x?: any) => (x.preds || []).some((l?: any) => l.id === id)).map((x?: any) => { const l = x.preds.find((q?: any) => q.id === id); return { id: x.id, type: l.type || 'FS', lag: l.lag || 0, driving: (() => { try { return drivingPreds({ project, cpm, byId }, x.id).includes(id); } catch { return false; } })() }; });
  const info = (x?: any) => { const b = byId.get(x), S = cpm && cpm.S[x] !== undefined ? cpm.S[x] : null, F = cpm && cpm.F[x] !== undefined ? cpm.F[x] : null; return { id: x, name: (b as any).name, dur: (b as any).dur, S, F, tf: cpm && cpm.TF ? cpm.TF[x] : null, critical: crit.has(x) }; };
  const colW = BOX.w, gap = 90, rowH = BOX.h + 14;
  const left = preds.map((p?: any) => ({ ...info(p.id), link: p })), right = succs.map((s?: any) => ({ ...info(s.id), link: s })), me = info(id);
  const rows = Math.max(left.length, right.length, 1), height = rows * rowH - 14;
  const cy = height / 2 - BOX.h / 2;
  const boxes: any[] = [], paths: any[] = [];
  const lines = (n?: any) => [(n.S != null ? fmt(n.S) : '') + (n.F != null ? ' → ' + fmt(Math.max(n.S, n.F - 1)) : ''), n.tf != null ? 'TF ' + n.tf : ''].filter(Boolean);
  const place = (list?: any, x?: any, offset?: any) => list.forEach((n?: any, i?: any) => { const y = (height - list.length * rowH + 14) / 2 + i * rowH; boxes.push({ id: n.id, x, y, w: colW, h: BOX.h, title: n.id, right: n.dur + ' wd', sub: n.name, lines: lines(n), tone: n.critical ? 'crit' : 'normal', role: offset }); });
  place(left, 0, 'pred'); place(right, 2 * (colW + gap), 'succ');
  boxes.push({ id, x: colW + gap, y: cy, w: colW, h: BOX.h, title: id, right: me.dur + ' wd', sub: me.name, lines: lines(me), tone: me.critical ? 'crit' : 'normal', selected: true, role: 'selected' });
  const bx = new Map(boxes.map((b?: any) => [b.id + ':' + b.role, b]));
  for (const n of left) { const b = bx.get(n.id + ':pred'), s = bx.get(id + ':selected'); const x1 = b.x + b.w, y1 = b.y + b.h / 2, x2 = s.x, y2 = s.y + s.h / 2; paths.push({ id: n.id + '>' + id, d: 'M' + x1 + ',' + y1 + ' C' + (x1 + 40) + ',' + y1 + ' ' + (x2 - 40) + ',' + y2 + ' ' + x2 + ',' + y2, crit: n.link.driving, dash: n.link.type !== 'FS', arrow: true, label: n.link.type + (n.link.lag ? (n.link.lag > 0 ? ' +' : ' ') + n.link.lag : ''), lx: (x1 + x2) / 2, ly: (y1 + y2) / 2 - 3 }); }
  for (const n of right) { const b = bx.get(n.id + ':succ'), s = bx.get(id + ':selected'); const x1 = s.x + s.w, y1 = s.y + s.h / 2, x2 = b.x, y2 = b.y + b.h / 2; paths.push({ id: id + '>' + n.id, d: 'M' + x1 + ',' + y1 + ' C' + (x1 + 40) + ',' + y1 + ' ' + (x2 - 40) + ',' + y2 + ' ' + x2 + ',' + y2, crit: n.link.driving, dash: n.link.type !== 'FS', arrow: true, label: n.link.type + (n.link.lag ? (n.link.lag > 0 ? ' +' : ' ') + n.link.lag : ''), lx: (x1 + x2) / 2, ly: (y1 + y2) / 2 - 3 }); }
  const texts = [{ x: 0, y: -8, s: 'PREDECESSORS', size: 9, color: '#6B6B6B' }, { x: colW + gap, y: -8, s: 'SELECTED', size: 9, color: '#6B6B6B' }, { x: 2 * (colW + gap), y: -8, s: 'SUCCESSORS', size: 9, color: '#6B6B6B' }];
  const notes: any[] = [];
  for (const p of preds) { const pi = info(p.id); notes.push(p.id + ' → ' + id + (p.driving ? ' driving' : pi.tf != null ? ' ' + pi.tf + ' wd float' : '')); }
  for (const s of succs) { const sa = info(s.id); notes.push(id + ' → ' + s.id + (s.driving ? ' driving' : ' ' + (sa.tf != null ? sa.tf + ' wd float' : ''))); }
  return { kind: 'neighbours', id, preds: left, succs: right, notes, scene: { kind: 'neighbours', width: 3 * colW + 2 * gap, height, boxes, paths, texts } };
}

// ------------------------------------------------------------------------------------------------------------------ org charts (WBS, OBS)
/** place a tree: leaves take consecutive slots left to right, a parent sits over the middle of its visible children */
function placeTree(root?: any, isOpen?: any) {
  let slot = 0, maxDepth = 0;
  const walk = (n?: any, depth?: any) => {
    n.depth = depth; maxDepth = Math.max(maxDepth, depth);
    const kids = isOpen(n) ? n.children : [];
    if (!kids.length) { n.cx = slot * (BOX.w + BOX.gx) + BOX.w / 2; slot++; } else { kids.forEach((k?: any) => walk(k, depth + 1)); n.cx = (kids[0].cx + kids[kids.length - 1].cx) / 2; }
    n.shownKids = kids;
  };
  walk(root, 0);
  return { slots: Math.max(1, slot), depth: maxDepth };
}

function treeScene(kind: any, root: any, { collapsed, selected, line, tone }: any) {
  const open = (n?: any) => n.children.length > 0 && !collapsed.has(n.id);
  const dims = placeTree(root, open);
  const boxes: any[] = [], paths: any[] = [];
  const walk = (n?: any) => {
    const x = n.cx - BOX.w / 2, y = n.depth * (BOX.h + BOX.gy);
    boxes.push({ id: n.id, x, y, w: BOX.w, h: BOX.h, title: n.name, fold: n.children.length ? (open(n) ? 'open' : 'closed') : null, right: n.chip || '', sub: line(n)[0], lines: line(n).slice(1), tone: tone(n), selected: !!(selected && n.contains && n.contains.has(selected)), meta: n });
    for (const k of n.shownKids) {
      const kx = k.cx, ky = k.depth * (BOX.h + BOX.gy), x1 = n.cx, y1 = y + BOX.h, midY = y1 + BOX.gy / 2;
      paths.push({ id: n.id + '>' + k.id, d: 'M' + x1 + ',' + y1 + ' L' + x1 + ',' + midY + ' L' + kx + ',' + midY + ' L' + kx + ',' + ky, crit: false, dash: false, arrow: false });
      walk(k);
    }
  };
  walk(root);
  return { kind, width: dims.slots * (BOX.w + BOX.gx) - BOX.gx, height: (dims.depth + 1) * (BOX.h + BOX.gy) - BOX.gy, boxes, paths, texts: [] };
}

function rollup(project?: any, cpm?: any, ids?: any, rates?: any, crit?: any) {
  const byId = byIdOf(project);
  let S = Infinity, F = -Infinity, cost = 0, nCrit = 0, tfMin = Infinity, n = 0;
  for (const id of ids) {
    const a = byId.get(id); if (!a || (a as any).kind === 'LOE' || !cpm || cpm.S[id] === undefined) continue;
    n++; S = Math.min(S, cpm.S[id]); F = Math.max(F, cpm.F[id]); cost += activityBac(a, rates);
    if (crit.has(id)) nCrit++;
    if (cpm.TF && cpm.TF[id] != null) tfMin = Math.min(tfMin, cpm.TF[id]);
  }
  return n ? { S, F, wd: wdOf(project, S, F), cost, nCrit, tf: tfMin === Infinity ? null : tfMin, n } : { S: null, F: null, wd: 0, cost: 0, nCrit: 0, tf: null, n: 0 };
}

const ratesOf = (project?: any) => Object.fromEntries((project.resources || []).map((r?: any) => [r.id, +r.rate || 0]));
const rollLines = (fmt?: any, cur?: any) => (n?: any) => {
  const r = n.roll;
  if (!r || r.S == null) return [n.note || '', ''];
  return [fmt(r.S) + ' → ' + fmt(Math.max(r.S, r.F - 1)) + ' · ' + r.wd + ' wd', r.cost > 0 ? money(r.cost, cur) : '', n.person ? n.person : ''].filter((x?: any, i?: any) => i === 0 || x);
};

/** WBS org chart. A node per distinct WBS path prefix ("A / B / C"), the project as the root; activities without a WBS hang off a "(no WBS)" node. */
export function wbsTree(project?: any, cpm?: any, { fmt = (d?: any) => 'd' + d, collapsed = new Set<any>(), selected = null, critical = null }: any = {}) {
  const crit = critical || new Set<any>(), rates = ratesOf(project), cur = project.currency || '';
  const root = { id: 'wbs:root', name: project.name || 'Project', children: [], acts: [], contains: new Set<any>() };
  const nodes = new Map([['', root]]);
  const ensure = (path?: any) => {
    if (nodes.has(path)) return nodes.get(path);
    const parts = path.split(' / '), parent = ensure(parts.slice(0, -1).join(' / '));
    const n = { id: 'wbs:' + path, name: parts[parts.length - 1], children: [], acts: [], contains: new Set<any>(), path };
    (parent as any).children.push(n); nodes.set(path, n); return n;
  };
  for (const a of project.activities) {
    const path = a.wbs ? String(a.wbs) : '(no WBS)';
    const n = ensure(path);
    (n as any).acts.push(a.id);
  }
  const all = (n?: any) => [...n.acts, ...n.children.flatMap(all)];
  const fill = (n?: any) => { n.ids = all(n); n.contains = new Set(n.ids); n.roll = rollup(project, cpm, n.ids, rates, crit); n.chip = n.roll.nCrit ? 'critical ' + n.roll.nCrit : n.roll.tf != null && n.roll.n ? 'TF ' + n.roll.tf + ' wd' : ''; n.children.forEach(fill); };
  fill(root);
  const scene = treeScene('wbs', root, { collapsed, selected, line: (n?: any) => rollLines(fmt, cur)(n), tone: (n?: any) => (n.roll.nCrit ? 'crit' : 'normal') });
  return { kind: 'wbs', root, nodes: [...nodes.values()], scene, phases: root.children.length };
}

/** The OBS the resources imply: a root and one node per resource (no person named: that is for the user to enter). */
export function defaultObs(project?: any) {
  return { nodes: [{ id: 'obs-root', name: (project.name || 'Project') + ' team', parent: null, person: '', resources: [] }, ...(project.resources || []).map((r?: any) => ({ id: 'obs-' + r.id, name: r.id + ' · ' + (r.name || r.id), parent: 'obs-root', person: '', resources: [r.id] }))] };
}

/** OBS org chart from ext.F55.obs ({ nodes: [{ id, name, parent, person, resources }] }); a node rolls up the resources of its descendants. */
export function obsTree(project?: any, cpm?: any, obs?: any, { fmt = (d?: any) => 'd' + d, collapsed = new Set<any>(), selected = null, critical = null }: any = {}) {
  const crit = critical || new Set<any>(), cur = project.currency || '';
  const def = obs && Array.isArray(obs.nodes) && obs.nodes.length ? obs : defaultObs(project);
  const list = def.nodes.filter((n?: any) => n && typeof n.id === 'string');
  const ids = new Set(list.map((n?: any) => n.id));
  const rootId = (list.find((n?: any) => !n.parent || !ids.has(n.parent)) || list[0]).id;
  const map = new Map(list.map((n?: any) => [n.id, { ...n, children: [], contains: new Set<any>() }]));
  for (const n of map.values()) { if ((n as any).id === rootId) continue; const p = map.get((n as any).parent && ids.has((n as any).parent) ? (n as any).parent : rootId); if (p && p !== n) (p as any).children.push(n); }
  const root = map.get(rootId);
  // activities by resource, cost by resource (units x duration x rate)
  const byRes = new Map<any, any>();
  for (const a of project.activities) for (const [rid, u] of (Object.entries(a.req || {}) as [string, any][])) if (+u > 0) { if (!byRes.has(rid)) byRes.set(rid, []); byRes.get(rid).push(a); }
  const rate = ratesOf(project);
  const fill = (n?: any, trail?: any) => {
    if (trail.has(n.id)) { n.children = []; return; }
    const t = new Set(trail); t.add(n.id);
    n.children.forEach((k?: any) => fill(k, t));
    const own = new Set<any>(); let cost = 0;
    for (const rid of n.resources || []) for (const a of byRes.get(rid) || []) { own.add(a.id); cost += (+a.req[rid]) * (rate[rid] || 0) * a.dur; }
    for (const k of n.children) { k.ownIds.forEach((i?: any) => own.add(i)); cost += k.ownCost; }
    n.ownIds = own; n.ownCost = cost;
    n.contains = own; n.ids = [...own];
    const r = rollup(project, cpm, [...own], rate, crit);
    n.roll = { ...r, cost };
    n.chip = r.nCrit ? 'critical ' + r.nCrit : '';
    n.note = (n.resources || []).length || n.children.length ? '' : 'no resources';
  };
  fill(root, new Set<any>());
  const scene = treeScene('obs', root, { collapsed, selected, line: (n?: any) => rollLines(fmt, cur)(n), tone: (n?: any) => (n.roll && n.roll.nCrit ? 'crit' : 'normal') });
  return { kind: 'obs', root, nodes: [...map.values()], scene, resourcesCovered: new Set(list.flatMap((n?: any) => n.resources || [])).size, orphans: (project.resources || []).filter((r?: any) => !list.some((n?: any) => (n.resources || []).includes(r.id))).map((r?: any) => r.id) };
}

// ------------------------------------------------------------------------------------------------------------------ drag-to-link proposal
/**
 * What drawing a link from -> to would do, WITHOUT doing it: the edited copy and the numbers before and after (the target's start and total float,
 * the project finish) from the same engine CPM. ok: false names why (self, exists, loop with its path, viewer, missing).
 */
export function proposeLink(project?: any, from?: any, to?: any, type = 'FS', o: any = {}) {
  const plan = planLink(project, from, to, type, o);
  if (!plan.ok) return plan;
  const before = E.solveCPM(project), after = E.solveCPM(plan.edited);
  if (!before.ok || !after.ok) return { ok: false, reason: 'cpm', error: (after.error || before.error || '') };
  const pick = (c?: any) => ({ start: c.S[to], tf: c.TF ? c.TF[to] : null, finish: c.makespan, finishWd: c.makespanWd });
  return { ok: true, from, to, type, changed: plan.changed, edited: plan.edited, label: plan.label, before: pick(before), after: pick(after), delta: { start: after.S[to] - before.S[to], finishWd: after.makespanWd - before.makespanWd } };
}

// ------------------------------------------------------------------------------------------------------------------ SVG of a scene
const TONES = { crit: ['#FBEDE8', '#C2410C', '#B4451F'], normal: ['#FFFFFF', '#C4C4C4', '#171717'], muted: ['#F7F7F7', '#E5E5E5', '#6B6B6B'] };
const clip = (s?: any, n?: any) => { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

/** The SVG text of a scene: the same boxes and paths the window draws. */
export function sceneSvg(scene?: any, { title = '', margin = 20, font = "'IBM Plex Mono', monospace" }: any = {}) {
  const W = Math.ceil(scene.width + margin * 2), H = Math.ceil(scene.height + margin * 2 + (title ? 22 : 0)), oy = margin + (title ? 22 : 0);
  const out: any[] = [];
  out.push('<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" font-family="' + esc(font) + '">');
  out.push('<defs><marker id="ar" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#8F8F8F"/></marker><marker id="arc" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#C2410C"/></marker></defs>');
  out.push('<rect width="' + W + '" height="' + H + '" fill="#FFFFFF"/>');
  if (title) out.push('<text x="' + margin + '" y="' + (margin + 6) + '" font-size="13" font-weight="700" fill="#171717">' + esc(title) + '</text>');
  out.push('<g transform="translate(' + margin + ',' + oy + ')">');
  for (const p of scene.paths || []) {
    out.push('<path d="' + esc(p.d) + '" fill="none" stroke="' + (p.traced ? '#171717' : p.crit ? '#C2410C' : '#8F8F8F') + '" stroke-width="' + (p.traced ? 2.6 : p.crit ? 1.6 : 1.1) + '"' + (p.dash ? ' stroke-dasharray="4 3"' : '') + (p.arrow ? ' marker-end="url(#' + (p.crit ? 'arc' : 'ar') + ')"' : '') + '/>');
    if (p.label) out.push('<text x="' + p.lx + '" y="' + p.ly + '" font-size="9" fill="#636363" text-anchor="middle">' + esc(p.label) + '</text>');
  }
  for (const b of scene.boxes || []) {
    const t = (TONES as Record<string, any>)[b.tone] || TONES.normal;
    out.push('<g data-id="' + esc(b.id) + '"><rect x="' + b.x + '" y="' + b.y + '" width="' + b.w + '" height="' + b.h + '" rx="6" fill="' + (b.frame ? 'none' : t[0]) + '" stroke="' + (b.selected ? '#171717' : b.traced ? '#2F6B4F' : t[1]) + '" stroke-width="' + (b.selected ? 2.2 : b.traced ? 1.8 : 1.2) + '"/>');
    out.push('<text x="' + (b.x + 8) + '" y="' + (b.y + 16) + '" font-size="11" font-weight="700" fill="' + t[2] + '">' + (b.fold ? (b.fold === 'open' ? '▾ ' : '▸ ') : '') + esc(clip(b.title, Math.max(8, Math.floor((b.w - 16 - (b.right ? String(b.right).length * 6 + 10 : 0)) / 6.7)))) + '</text>');
    if (b.right) out.push('<text x="' + (b.x + b.w - 8) + '" y="' + (b.y + 16) + '" font-size="10" fill="#636363" text-anchor="end">' + esc(clip(b.right, 14)) + '</text>');
    if (b.sub) out.push('<text x="' + (b.x + 8) + '" y="' + (b.y + 30) + '" font-size="10" fill="#404040">' + esc(clip(b.sub, 30)) + '</text>');
    (b.lines || []).slice(0, 2).forEach((l?: any, i?: any) => { if (l) out.push('<text x="' + (b.x + 8) + '" y="' + (b.y + 42 + i * 12) + '" font-size="9.5" fill="#636363">' + esc(clip(l, 34)) + '</text>'); });
    out.push('</g>');
  }
  for (const t of scene.texts || []) out.push('<text x="' + t.x + '" y="' + t.y + '" font-size="' + (t.size || 10) + '" fill="' + (t.color || '#636363') + '"' + (t.anchor ? ' text-anchor="' + t.anchor + '"' : '') + '>' + esc(t.s) + '</text>');
  out.push('</g></svg>');
  return out.join('\n');
}

// G37 logic tools. Pure over an engine project. One returned project is one undo.
//
//   reviewLinks(project, ids) -> { contained, uncontained }
//     contained: both ends in the selection. uncontained: exactly one end in it.
//     A row is { pred, succ, type, lag, soft, run, off }.
//   removeLinks(project, rows) -> { project, changed }
//   addChain(project, ids) -> { project } | { error: 'need-two' | 'loop' | 'none', project, path? }
//     FS links in the given order. A loop refuses the whole chain.
//   setSoft(project, rows, soft) -> { project, changed }
//     Imported links have no soft flag (hard). soft true is what the generator and optimiser already read.
//   suggestSoftLinks(project, cpm) -> rows (soft false, reason)
//     The links M06 (Preferential logic, ASSUMED rule in analysis/quality/metrics.js) flags, whatever the M06 band. No second rule here.
//   drivingPath(project, id, cpm, { successors }) -> ids
//     Driving predecessors back to the start, plus the activity. successors adds activities it drives.
//   ganttLinkPaint(link, { critical, longest, driving }) -> { stroke, op, w, dash }
//     A soft link is dashed #CA8A04. The dark theme inverts the page, so the dash stays visible there too.
import { reaches, addLink } from './selectionOps.js';
import { drivingPreds } from '../../analysis/forensics/windows.js';
import { scheduleOf } from '../../analysis/quality/schedule.js';
import { preferentialLinks } from '../../analysis/quality/metrics.js';

const keyOf = (pred, succ, type) => pred + '>' + succ + ':' + (type || 'FS');
const rowOf = (pred, succ, l, off) => ({ pred, succ, type: l.type || 'FS', lag: l.lag || 0, soft: !!l.soft, run: l.run || '', off });

export function reviewLinks(project, ids) {
  const s = new Set(ids || []);
  const contained = [], uncontained = [];
  for (const a of (project && project.activities) || []) {
    for (const [field, off] of [['preds', false], ['predsOff', true]]) {
      for (const l of a[field] || []) {
        const inn = s.has(l.id), here = s.has(a.id);
        if (!inn && !here) continue;
        const row = rowOf(l.id, a.id, l, off);
        if (inn && here) contained.push(row); else uncontained.push(row);
      }
    }
  }
  return { contained, uncontained };
}

export function removeLinks(project, rows) {
  const drop = new Set((rows || []).map(r => keyOf(r.pred, r.succ, r.type)));
  let changed = 0;
  const activities = project.activities.map(a => {
    let hit = false;
    const next = (list) => (list || []).filter(l => {
      const gone = drop.has(keyOf(l.id, a.id, l.type));
      if (gone) { hit = true; changed++; }
      return !gone;
    });
    if (![...(a.preds || []), ...(a.predsOff || [])].some(l => drop.has(keyOf(l.id, a.id, l.type)))) return a;
    const preds = next(a.preds);
    const off = next(a.predsOff);
    const o = { ...a, preds };
    if (off.length) o.predsOff = off; else delete o.predsOff;
    return hit ? o : a;
  });
  return { project: { ...project, activities }, changed };
}

export function addChain(project, ids) {
  const known = new Set((project.activities || []).map(a => a.id));
  const order = [];
  for (const id of ids || []) if (known.has(id) && !order.includes(id)) order.push(id);
  if (order.length < 2) return { error: 'need-two', project };
  let p = project;
  for (let i = 0; i + 1 < order.length; i++) {
    const from = order[i], to = order[i + 1];
    if (reaches(p, to, from)) return { error: 'loop', path: [from, to], project };
    const r = addLink(p, from, to, 'FS', 0);
    if (r.reason === 'loop' || r.reason === 'same') return { error: 'loop', path: [from, to], project };
    if (r.ok) p = r.project;
  }
  if (p === project) return { error: 'none', project };
  return { project: p, changed: 1 };
}

export function setSoft(project, rows, soft) {
  const want = new Set((rows || []).map(r => keyOf(r.pred, r.succ, r.type)));
  let changed = 0;
  const mapList = (a, list) => (list || []).map(l => {
    if (!want.has(keyOf(l.id, a.id, l.type)) || !!l.soft === !!soft) return l;
    changed++;
    if (soft) return { ...l, soft: true };
    const rest = { ...l };
    delete rest.soft; delete rest.run;
    return rest;
  });
  const activities = project.activities.map(a => {
    const before = changed;
    const preds = mapList(a, a.preds);
    const off = a.predsOff ? mapList(a, a.predsOff) : null;
    if (changed === before) return a;
    const o = { ...a, preds };
    if (off) o.predsOff = off;
    return o;
  });
  return { project: { ...project, activities }, changed };
}

export function suggestSoftLinks(project, cpm) {
  if (!project || !cpm) return [];
  let hits;
  try { hits = preferentialLinks(scheduleOf(project, cpm)); } catch { return []; }
  const byId = new Map(project.activities.map(a => [a.id, a]));
  const rows = [];
  for (const h of hits) {
    const l = ((byId.get(h.to) || {}).preds || []).find(x => x.id === h.from && (x.type || 'FS') === 'FS' && !x.lag);
    if (l && !l.soft) rows.push({ ...rowOf(h.from, h.to, l, false), reason: 'M06' });
  }
  return rows;
}

export function drivingPath(project, id, cpm, { successors = false } = {}) {
  if (!project || !id) return [];
  const byId = new Map(project.activities.map(a => [a.id, a]));
  const rev = { project, cpm, byId };
  const predsOf = (u) => { try { return drivingPreds(rev, u); } catch { return []; } };
  const keep = new Set();
  const back = [id];
  while (back.length) {
    const u = back.pop();
    if (!u || keep.has(u)) continue;
    keep.add(u);
    for (const p of predsOf(u)) back.push(p);
  }
  if (successors) {
    const succ = new Map();
    for (const a of project.activities) for (const p of predsOf(a.id)) {
      if (!succ.has(p)) succ.set(p, []);
      succ.get(p).push(a.id);
    }
    const fw = [id];
    const seen = new Set([id]);
    while (fw.length) {
      const u = fw.pop();
      for (const v of succ.get(u) || []) if (!seen.has(v)) { seen.add(v); keep.add(v); fw.push(v); }
    }
  }
  return [...keep];
}

// The Gantt uses these numbers. Soft is a dash; critical and longest-path colours still win.
const SOFT_STROKE = '#CA8A04';
export function ganttLinkPaint(link, { critical = false, longest = false, driving = false } = {}) {
  const soft = !!(link && link.soft);
  return {
    stroke: longest ? '#7D5BA6' : critical ? '#C2410C' : soft ? SOFT_STROKE : '#8F8F8F',
    op: driving || longest ? 0.95 : critical ? 0.8 : 0.5,
    w: longest ? 2.6 : driving ? 2.2 : 1.1,
    dash: soft,
  };
}

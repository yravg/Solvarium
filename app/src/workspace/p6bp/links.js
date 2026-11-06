// P6BP W3 predecessors, successors and the driving / critical flags (computed, not stored).
// Type and lag go through linkEdit.js. Assign and remove go through the links editor, which refuses a loop.
import { addLink, removeLink, updateLink, keyOf } from '../logic/links.js';
import { setSuccLink } from '../logic/linkEdit.js';
import { drivingLinkSet, longestPathLinks } from '../../analysis/gantt/layers.js';
import { solveCPM } from '../../engine/engine.js';

// Same states as activityState (activityProps.js): completed, in progress / interrupted, otherwise not started. P6's three words.
export function p6Status(project, a) {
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
function pctOf(a) {
  const p = a && a.p6 && a.p6.phys != null ? +a.p6.phys : a ? +a.pct : NaN;
  if (Number.isFinite(p)) return Math.max(0, Math.min(100, Math.round(p)));
  return a && a.status === 'Complete' ? 100 : 0;
}
function resOf(project, id) {
  if (!id) return null;
  return (project.resources || []).find(r => r.id === id) || null;
}
/** Primary resource name, or the first assigned resource when elseFirst (the Successors column). */
export function resourceLabel(project, a, { elseFirst = false } = {}) {
  if (!a) return '';
  let id = a.primary || '';
  if (!id && elseFirst) id = Object.keys(a.req || {}).find(k => a.req[k] > 0) || '';
  if (!id) return '';
  const r = resOf(project, id);
  return r ? (r.name || r.id) : id;
}

export function linkFlags(project, cpm) {
  let c = cpm && cpm.ES ? cpm : null;
  if (!c) { try { c = solveCPM(project); } catch { c = null; } }
  if (!c || !c.ES) return { driving: new Set(), critical: new Set(), cpm: c };
  const driving = drivingLinkSet(project, c);
  let onPath = new Set();
  try { onPath = longestPathLinks(project, c).links; } catch { onPath = new Set(); }
  const crit = c.critical instanceof Set ? c.critical : new Set(c.critical || []);
  const critical = new Set();
  for (const key of onPath) {
    const [p, s] = String(key).split('>');
    if (crit.has(p) && crit.has(s)) critical.add(p + '>' + s);
  }
  return { driving, critical, cpm: c };
}
/** Working days the predecessor can slip before this link moves the successor. Driving links are 0. */
export function relFreeFloat(cpm, predId, succId, type, lag) {
  if (!cpm || cpm.ES == null || cpm.ES[predId] == null || cpm.ES[succId] == null) return null;
  const L = lag || 0, t = type || 'FS';
  if (t === 'SS') return cpm.ES[succId] - cpm.ES[predId] - L;
  if (t === 'FF') return (cpm.EF[succId] ?? cpm.ES[succId]) - (cpm.EF[predId] ?? cpm.ES[predId]) - L;
  if (t === 'SF') return (cpm.EF[succId] ?? cpm.ES[succId]) - cpm.ES[predId] - L;
  return cpm.ES[succId] - (cpm.EF[predId] ?? cpm.ES[predId]) - L;
}

function shape(project, other, rel, side, flags) {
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

/** side 'pred' lists the activity's predecessors; 'succ' lists its successors. Sorted by activity id. */
export function linkRows(project, actId, side, cpm) {
  const by = new Map((project.activities || []).map(a => [a.id, a]));
  const me = by.get(actId);
  if (!me) return [];
  const flags = linkFlags(project, cpm);
  const out = [];
  if (side === 'succ') {
    for (const a of project.activities) for (const p of a.preds || []) if (p.id === actId) out.push(shape(project, a, { pred: actId, succ: a.id, type: p.type, lag: p.lag }, 'succ', flags));
  } else {
    for (const p of me.preds || []) out.push(shape(project, by.get(p.id), { pred: p.id, succ: actId, type: p.type, lag: p.lag }, 'pred', flags));
  }
  out.sort((x, y) => String(x.actId).localeCompare(String(y.actId)) || String(x.type).localeCompare(String(y.type)));
  return out;
}

export function editRelation(project, pred, succ, type, patch) {
  const to = patch && patch.type != null ? patch.type : type;
  const lag = patch && patch.lag != null ? patch.lag : undefined;
  if (project.spiderSource) {
    const body = {};
    if (patch && patch.type != null) body.type = patch.type;
    if (lag !== undefined) { body.lagVal = lag; body.lagUnit = 'Day'; }
    return updateLink(project, keyOf(pred, succ, type), body);
  }
  return setSuccLink(project, pred, succ, type, { ...(patch && patch.type != null ? { type: to } : {}), ...(lag !== undefined ? { lag } : {}) });
}
export function assignRelation(project, pred, succ) {
  return addLink(project, { pred, succ, type: 'FS', lagVal: 0, lagUnit: 'Day' });
}
export function removeRelation(project, pred, succ, type) {
  return removeLink(project, keyOf(pred, succ, type || 'FS'));
}

/** Activities for the Assign window, grouped by WBS, filtered by id and name. The current activity is left out. */
export function assignGroups(project, { q = '', skip = '' } = {}) {
  const query = String(q || '').trim().toLowerCase();
  const groups = [], by = new Map();
  for (const a of project.activities || []) {
    if (a.id === skip) continue;
    if (query && !String(a.id).toLowerCase().includes(query) && !String(a.name || '').toLowerCase().includes(query)) continue;
    const w = a.wbs || '';
    if (!by.has(w)) { const g = { wbs: w, rows: [] }; by.set(w, g); groups.push(g); }
    by.get(w).rows.push({ id: a.id, name: a.name || '' });
  }
  for (const g of groups) g.rows.sort((a, b) => String(a.id).localeCompare(String(b.id)));
  groups.sort((a, b) => String(a.wbs).localeCompare(String(b.wbs)));
  return groups;
}

// Edits on a selection of activities (U06 mini toolbar, context menu, Spider keys Ins / Del / Ctrl+C / Ctrl+X / Ctrl+V / Ctrl+D):
// each takes the project and returns { project, changed, note } where `project` is a new object (never mutated) the caller hands to
// api.commit. The maths is the agent's (agent/agent.js buildEdits / applyEdits / applyStructural): a duration set, a delay as extra lag
// on every incoming link, a resource demand, a removal that bridges the successors. Nothing here solves the schedule.
import { buildEdits, applyEdits, applyStructural, nextActivityId } from '../../agent/agent.js';

const byId = (p) => new Map(p.activities.map(a => [a.id, a]));
const inOrder = (p, ids) => { const s = new Set(ids); return p.activities.filter(a => s.has(a.id)); };
const unchanged = (project, note) => ({ project, changed: 0, note });

// Is `to` reachable from `from` along successor links? (a new link from -> to would not close a loop when `to` cannot reach `from`)
export function reaches(project, from, to) {
  const succ = new Map(project.activities.map(a => [a.id, []]));
  for (const a of project.activities) for (const l of a.preds || []) if (succ.has(l.id)) succ.get(l.id).push(a.id);
  const seen = new Set([from]), st = [from];
  while (st.length) {
    const x = st.pop();
    if (x === to) return true;
    for (const y of succ.get(x) || []) if (!seen.has(y)) { seen.add(y); st.push(y); }
  }
  return false;
}
const linked = (p, a, b) => (byId(p).get(b).preds || []).some(l => l.id === a) || (byId(p).get(a).preds || []).some(l => l.id === b);

// One link a -> b (FS, lag 0 unless given). Refused with a reason when it exists, would close a loop, or joins an activity to itself.
export function addLink(project, a, b, type = 'FS', lag = 0) {
  if (a === b) return { ...unchanged(project, 'same'), ok: false, reason: 'same' };
  const m = byId(project);
  if (!m.has(a) || !m.has(b)) return { ...unchanged(project, 'missing'), ok: false, reason: 'missing' };
  if (linked(project, a, b)) return { ...unchanged(project, 'exists'), ok: false, reason: 'exists' };
  if (reaches(project, b, a)) return { ...unchanged(project, 'loop'), ok: false, reason: 'loop' };
  const acts = project.activities.map(x => (x.id === b ? { ...x, preds: [...(x.preds || []), { id: a, type, lag }] } : x));
  return { project: { ...project, activities: acts }, changed: 1, ok: true, reason: '' };
}

// Link selected: a finish-to-start chain through the selection in the order given (callers pass it by early start, then row).
export function linkSelected(project, ids) {
  const order = ids.filter(id => byId(project).has(id));
  if (order.length < 2) return unchanged(project, 'needs2');
  let p = project, added = 0;
  const skipped = [];
  for (let i = 0; i + 1 < order.length; i++) {
    const r = addLink(p, order[i], order[i + 1]);
    if (r.ok) { p = r.project; added++; } else skipped.push({ from: order[i], to: order[i + 1], reason: r.reason });
  }
  return { project: p, changed: added, skipped, note: added ? '' : (skipped[0] ? skipped[0].reason : 'none') };
}

// Unlink: every link whose two ends are both selected.
export function unlinkSelected(project, ids) {
  const s = new Set(ids);
  let n = 0;
  const acts = project.activities.map(a => {
    if (!s.has(a.id) || !(a.preds || []).some(l => s.has(l.id))) return a;
    const keep = a.preds.filter(l => !s.has(l.id));
    n += a.preds.length - keep.length;
    return { ...a, preds: keep };
  });
  return n ? { project: { ...project, activities: acts }, changed: n, note: '' } : unchanged(project, 'nolinks');
}

// Remove one specific link a -> b (Del on a link, undo of a link drag).
export function removeLink(project, a, b) {
  const t = byId(project).get(b);
  if (!t || !(t.preds || []).some(l => l.id === a)) return unchanged(project, 'nolink');
  return { project: { ...project, activities: project.activities.map(x => (x.id === b ? { ...x, preds: x.preds.filter(l => l.id !== a) } : x)) }, changed: 1, note: '' };
}

export function setDuration(project, ids, dur) {
  const d = Math.round(Number(dur));
  if (!Number.isFinite(d) || d < 0) return unchanged(project, 'baddur');
  const edits = buildEdits(project, inOrder(project, ids), { kind: 'set_duration', value: d });
  return edits.length ? { project: applyEdits(project, edits), changed: edits.length, note: '' } : unchanged(project, 'same');
}

// Delay: extra lag on every incoming link of the selection (the day-grid engine carries no start constraint for it).
export function delaySelected(project, ids, days) {
  const d = Math.round(Number(days));
  if (!Number.isFinite(d) || d === 0) return unchanged(project, 'baddelay');
  const edits = buildEdits(project, inOrder(project, ids), { kind: 'delay_start', value: d });
  return edits.length ? { project: applyEdits(project, edits), changed: edits.length, note: '' } : unchanged(project, 'nolinks');
}

// Assign: resource demand `units` per day on every selected activity (0 removes it); milestones carry no crew.
export function assignResource(project, ids, resId, units) {
  const res = (project.resources || []).find(r => r.id === resId);
  const u = Math.round(Number(units));
  if (!res || !Number.isFinite(u) || u < 0) return unchanged(project, 'badres');
  const edits = buildEdits(project, inOrder(project, ids), { kind: 'set_resource', resourceId: res.id, resourceName: res.name, value: u });
  return edits.length ? { project: applyEdits(project, edits), changed: edits.length, note: '' } : unchanged(project, 'same');
}

// Peak of one resource after an assignment, from the engine's CPM (earliest dates): the preview "PIL 1, new peak 2 of 1".
// Counts the demand per grid day of every activity whose [ES, EF) covers the day (CPM maps are keyed by activity id); calendars are ignored (CPM is capacity-blind).
export function peakOf(project, cpm, resId) {
  if (!cpm || !cpm.ES) return { peak: 0, cap: 0 };
  const use = new Map();
  for (const a of project.activities) {
    const need = (a.req || {})[resId] || 0;
    if (!need || !(a.dur > 0) || cpm.ES[a.id] == null) continue;
    for (let d = cpm.ES[a.id]; d < cpm.EF[a.id]; d++) use.set(d, (use.get(d) || 0) + need);
  }
  let peak = 0;
  for (const v of use.values()) if (v > peak) peak = v;
  const r = (project.resources || []).find(x => x.id === resId);
  return { peak, cap: r ? r.cap : 0 };
}

// What an assignment would do before it is made (the mini toolbar and the resource-chip drag show it): the peak of the resource on the
// CPM dates now and after, against its capacity. `E` = the engine module (solveCPM). { ok:false } when the assignment is refused.
export function assignPreview(project, E, ids, resId, units) {
  const r = assignResource(project, ids, resId, units);
  if (!r.changed) return { ok: false, note: r.note, before: peakOf(project, E.solveCPM(project), resId), after: null, over: false };
  const before = peakOf(project, E.solveCPM(project), resId), after = peakOf(r.project, E.solveCPM(r.project), resId);
  return { ok: true, note: '', before, after, over: after.cap > 0 && after.peak > after.cap, changed: r.changed };
}

// Insert: a new 1-day activity after `afterId` (FS from it), same calendar and WBS; returns the new id.
export function insertAfter(project, afterId, name = 'New activity', dur = 1) {
  if (!byId(project).has(afterId)) return { ...unchanged(project, 'missing'), id: null };
  const id = nextActivityId(project);
  const p = applyStructural(project, { mode: 'after', aId: afterId, newId: id, name, dur });
  return { project: p, changed: 1, id, note: '' };
}

// Delete: remove the activities; each removal bridges its predecessors to its successors (the agent's removal).
export function removeSelected(project, ids) {
  let p = project, n = 0, blockedLast = false;
  for (const id of ids) {
    if (!byId(p).has(id)) continue;
    if (p.activities.length <= 1) { blockedLast = true; continue; }
    p = applyStructural(p, { type: 'remove', id }); n++;
  }
  return n ? { project: p, changed: n, note: '' } : unchanged(project, blockedLast ? 'last' : 'none');
}

// Duplicate / paste: a copy of each activity right after the original (same predecessors, demand, calendar, WBS).
export function duplicateActivities(project, ids, suffix = ' (copy)') {
  const src = inOrder(project, ids);
  if (!src.length) return { ...unchanged(project, 'none'), ids: [] };
  let acts = project.activities.slice();
  const made = [];
  for (const a of src) {
    const id = nextActivityId({ ...project, activities: acts });
    const copy = { ...a, id, name: a.name + suffix, preds: (a.preds || []).map(l => ({ ...l })), req: { ...(a.req || {}) }, codes: a.codes ? [...a.codes] : undefined };
    const at = acts.findIndex(x => x.id === (made.length ? made[made.length - 1] : a.id));
    acts = [...acts.slice(0, at + 1), copy, ...acts.slice(at + 1)];
    made.push(id);
  }
  return { project: { ...project, activities: acts }, changed: made.length, ids: made, note: '' };
}

// Paste: clones of copied rows (snapshots, so a cut row can come back) after `afterId`, or at the end. A copy keeps only the
// predecessors that still exist in the project; ids are new, names are kept.
export function pasteRows(project, rows, afterId) {
  if (!rows || !rows.length) return { ...unchanged(project, 'clipempty'), ids: [] };
  let acts = project.activities.slice();
  const made = [];
  const anchor = afterId ? acts.find(x => x.id === afterId) : null;
  let at = afterId ? acts.findIndex(x => x.id === afterId) : acts.length - 1;
  if (at < 0) at = acts.length - 1;
  for (const r of rows) {
    const id = nextActivityId({ ...project, activities: acts });
    const have = new Set(acts.map(x => x.id));
    const copy = { ...r, id, preds: (r.preds || []).filter(l => have.has(l.id)).map(l => ({ ...l })), req: { ...(r.req || {}) }, codes: r.codes ? [...r.codes] : undefined, ...(anchor ? { wbs: anchor.wbs } : {}) };
    acts = [...acts.slice(0, at + 1), copy, ...acts.slice(at + 1)];
    at++; made.push(id);
  }
  return { project: { ...project, activities: acts }, changed: made.length, ids: made, note: '' };
}

// Sum chip: "3 rows, 27 wd".
export function sumDuration(project, ids) {
  const s = new Set(ids);
  let n = 0, wd = 0;
  for (const a of project.activities) if (s.has(a.id)) { n++; wd += a.dur || 0; }
  return { n, wd };
}

// Rows as tab-separated text (Ctrl+C): id, name, duration, start, finish.
export function rowsToTsv(project, ids, fmtRow) {
  return inOrder(project, ids).map(a => [a.id, a.name, a.dur, ...(fmtRow ? fmtRow(a) : [])].join('\t')).join('\n');
}

// ---------- find / replace / go to ----------
const fold = (s) => String(s == null ? '' : s).toLowerCase();
// Spider "Search / replace" window. opts.restrict: 'none' (the text anywhere in the cell) | 'begin' (Cell beginning only) | 'word' (Whole word only: set
// off by spaces from the rest of the cell); opts.caseSensitive = Case sensible. Scope: names, ids or both (a column, or the whole table).
const searchRe = (q, o = {}, g = '') => {
  const e = String(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(o.restrict === 'begin' ? '^' + e : o.restrict === 'word' ? '(?<=^|\\s)' + e + '(?=\\s|$)' : e, g + (o.caseSensitive ? '' : 'i'));
};
const FIND_SCOPES = {
  both: ['id', 'name'],
  names: ['name'],
  ids: ['id'],
  wbs: ['wbs'],
  dur: ['dur'],
  code: ['code'],
  cal: ['cal'],
  notes: ['notes'],
  all: ['id', 'name', 'wbs', 'dur', 'code', 'cal', 'notes'],
};
function activityFieldVal(project, a, field) {
  if (field === 'id') return String(a.id == null ? '' : a.id);
  if (field === 'name') return String(a.name == null ? '' : a.name);
  if (field === 'wbs') return String(a.wbs == null ? '' : a.wbs);
  if (field === 'dur') return a.dur == null ? '' : String(a.dur);
  if (field === 'code') return Array.isArray(a.codes) ? a.codes.join(', ') : String(a.code == null ? '' : a.code);
  if (field === 'cal') {
    const cid = a.cal || (project && project.defaultCal) || '';
    const cname = project && project.calendars && project.calendars[cid] && project.calendars[cid].name;
    return cname && cname !== cid ? cid + ' ' + cname : String(cid);
  }
  if (field === 'notes') return String(a.notes ?? a.note ?? a.comments ?? '');
  return '';
}
export function findMatchDetails(project, query, scope = 'both', opts = {}) {
  const q = String(query == null ? '' : query).trim();
  if (!q || !project || !Array.isArray(project.activities)) return [];
  const re = searchRe(q, opts);
  const fields = FIND_SCOPES[scope] || FIND_SCOPES.both;
  const out = [];
  for (const a of project.activities) {
    for (const field of fields) {
      const value = activityFieldVal(project, a, field);
      if (value && re.test(value)) {
        out.push({ id: a.id, name: String(a.name == null ? '' : a.name), wbs: String(a.wbs == null ? '' : a.wbs), field, value });
        break;
      }
    }
  }
  return out;
}
// Activities whose id or name contains the text (Names, IDs or both); returns ids in row order.
export function findMatches(project, query, scope = 'both', opts = {}) {
  return findMatchDetails(project, query, scope, opts).map(m => m.id);
}
// Direction + start of the Search / replace window. order = row ids in table order; cursor = the row with the cursor (or null).
// 'all' starts at the top (Forward) / bottom (Backward); 'cursor' starts at the first match below (Forward) / above (Backward) the cursor row, and wraps.
export function findStart(matches, order, cursor, dir = 'fwd', from = 'all') {
  const n = matches.length, ci = from === 'cursor' && cursor != null ? order.indexOf(cursor) : -1;
  if (!n) return 0;
  if (ci < 0) return dir === 'back' ? n - 1 : 0;
  const pos = (id) => order.indexOf(id);
  if (dir === 'back') { for (let k = n - 1; k >= 0; k--) if (pos(matches[k]) < ci) return k; return n - 1; }
  for (let k = 0; k < n; k++) if (pos(matches[k]) > ci) return k;
  return 0;
}
/** Enter / F3 step: +1 forward, -1 back; Shift reverses; the Backward direction reverses too. */
export const findStepDir = (dir, shift) => (dir === 'back') !== !!shift ? -1 : 1;
export function replaceNames(project, query, replacement, ids, opts = {}) {
  const q = String(query || '');
  if (!q) return unchanged(project, 'empty');
  const s = ids ? new Set(ids) : null;
  const re = searchRe(q, opts, 'g');
  let n = 0;
  const acts = project.activities.map(a => {
    if ((s && !s.has(a.id)) || !re.test(a.name)) { re.lastIndex = 0; return a; }
    re.lastIndex = 0; n++;
    return { ...a, name: a.name.replace(re, () => String(replacement == null ? '' : replacement)) };
  });
  return n ? { project: { ...project, activities: acts }, changed: n, note: '' } : unchanged(project, 'nomatch');
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// '2024-08-15', '15-Aug-24', '15 Aug 2024', '15/08/2024' -> '2024-08-15' or null.
export function parseDateLoose(text) {
  const s = String(text || '').trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  let y, mo, d;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; } else if ((m = /^(\d{1,2})[-\s/]([A-Za-z]{3})[A-Za-z]*[-\s/](\d{2}|\d{4})$/.exec(s))) {
    d = +m[1]; mo = MONTHS.indexOf(m[2].toLowerCase()) + 1; y = +m[3]; if (y < 100) y += 2000;
  } else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s))) { d = +m[1]; mo = +m[2]; y = +m[3]; } else return null;
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null;
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCMonth() !== mo - 1) return null;
  return t.toISOString().slice(0, 10);
}
export const dateToDay = (iso, startIso) => Math.round((Date.parse(iso + 'T00:00:00Z') - Date.parse(startIso + 'T00:00:00Z')) / 86400000);

// Go to: ranked hits for what the user typed. kind: id (exact), idprefix, name, wbs, date (an activity running on that day).
// cpm.ES / cpm.EF are keyed by activity id (day grid); startIso = the project's day 0.
export function gotoSearch(project, query, cpm, startIso, limit = 12) {
  const q = fold(query).trim();
  if (!q) return [];
  const hits = [];
  const iso = parseDateLoose(query);
  const day = iso && startIso ? dateToDay(iso, startIso) : null;
  project.activities.forEach((a, i) => {
    const id = fold(a.id), name = fold(a.name);
    let score = 0, kind = '';
    if (id === q) { score = 100; kind = 'id'; } else if (id.startsWith(q)) { score = 80; kind = 'idprefix'; } else if (name.startsWith(q)) { score = 60; kind = 'name'; } else if (name.includes(q)) { score = 50; kind = 'name'; } else if (fold(a.wbs).includes(q)) { score = 30; kind = 'wbs'; }
    if (day != null && cpm && cpm.ES && cpm.ES[a.id] <= day && day < Math.max(cpm.EF[a.id], cpm.ES[a.id] + 1)) { score = Math.max(score, 40); kind = kind || 'date'; }
    if (score) hits.push({ id: a.id, name: a.name, wbs: a.wbs || '', score, kind, i });
  });
  return hits.sort((x, y) => y.score - x.score || x.i - y.i).slice(0, limit);
}

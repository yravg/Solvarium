// validateProject: the one pure check of a day-grid project before the engine sees it (D2). Reads only, never changes the project.
//   errors    the engine would crash, loop or compute a wrong plan silently: the edit / import must not go on as if all is well
//   warnings  the engine runs but part of the input is ignored or clipped (an unknown link, a demand above capacity, a horizon too short)
// Each issue is { code, id?, message }. `cpm` (optional) is a solveCPM result of the same project: it lets the horizon check see a plan that reaches the end of the grid.
// Entry points: state/commit.js (every edit), state/io.js (import summary), agent/scheduleApi.js + projects/planApi.js (plan API).
import { findCycle, cycleMessage } from './engine.js';

const LINK_TYPES = new Set(['FS', 'SS', 'FF', 'SF']);
const CAP = 200; // issues kept per list; a column of 100,000 bad cells must not become 100,000 messages
const bad = (n) => typeof n !== 'number' || !Number.isFinite(n) || n < 0;

export function validateProject(project, { cpm } = {}) {
  const errors = [], warnings = [];
  const count = { errors: 0, warnings: 0 };
  const add = (list, key, code, id, message) => { count[key]++; if (list.length < CAP) list.push(id == null ? { code, message } : { code, id, message }); };
  const err = (code, id, message) => add(errors, 'errors', code, id, message);
  const warn = (code, id, message) => add(warnings, 'warnings', code, id, message);
  const done = () => ({ ok: count.errors === 0, errors, warnings, nErrors: count.errors, nWarnings: count.warnings });

  if (!project || !Array.isArray(project.activities)) { err('project', null, 'The project has no activity list.'); return done(); }
  const H = project.horizon;
  if (!Number.isInteger(H) || H < 1) err('horizon', null, 'The horizon must be a whole number of days of at least 1 (found ' + H + ').');
  const cals = project.calendars || {};
  if (!cals[project.defaultCal]) err('calendar', null, 'The default calendar "' + project.defaultCal + '" does not exist.');
  const calUsed = new Set();

  const resCap = new Map();
  for (const r of project.resources || []) {
    if (!r || r.id == null || r.id === '') { err('resource-id', null, 'A resource has no id.'); continue; }
    if (resCap.has(r.id)) err('resource-dup', r.id, 'Resource ' + r.id + ' appears more than once.');
    if (bad(r.cap)) err('capacity', r.id, 'Resource ' + r.id + ' has capacity ' + r.cap + ': it must be a number of at least 0.');
    resCap.set(r.id, r.cap);
  }

  const ids = new Set();
  for (const a of project.activities) {
    if (!a || a.id == null || a.id === '') { err('id', null, 'An activity has no id' + (a && a.name ? ' (' + a.name + ')' : '') + '.'); continue; }
    if (ids.has(a.id)) err('id-dup', a.id, 'Activity id ' + a.id + ' appears more than once.');
    ids.add(a.id);
  }

  for (const a of project.activities) {
    if (!a || a.id == null || a.id === '') continue;
    const id = a.id;
    if (bad(a.dur)) err('duration', id, id + ': duration ' + a.dur + ' is not valid (a number of at least 0).');
    const calId = a.cal || project.defaultCal;
    if (!cals[calId]) err('calendar', id, id + ': calendar "' + calId + '" does not exist.');
    else if (a.dur > 0 && !calUsed.has(calId)) {
      calUsed.add(calId);
      const c = cals[calId];
      if (c.workList && c.workList.length === 0) err('calendar-empty', id, 'Calendar "' + calId + '" has no working day, so ' + id + ' can never be scheduled.');
      if (Number.isInteger(H) && c.horizon < H) warn('calendar-short', id, 'Calendar "' + calId + '" covers ' + c.horizon + ' days but the horizon is ' + H + ': work after day ' + c.horizon + ' is clipped.');
    }
    if (!Array.isArray(a.preds)) { err('preds', id, id + ': the predecessor list is missing.'); }
    else {
      const seen = new Set();
      for (const p of a.preds) {
        const t = p && p.type;
        if (!p || p.id == null) { err('link', id, id + ': a predecessor link has no id.'); continue; }
        if (t != null && !LINK_TYPES.has(t)) err('link-type', id, id + ': link from ' + p.id + ' has type ' + t + ' (use FS, SS, FF or SF).');
        if (p.lag != null && (typeof p.lag !== 'number' || !Number.isFinite(p.lag))) err('lag', id, id + ': link from ' + p.id + ' has lag ' + p.lag + ' (a number of days).');
        if (!ids.has(p.id)) warn('link-unknown', id, id + ': predecessor ' + p.id + ' is not in the project; the link is ignored.');
        const key = p.id + '|' + (t || 'FS');
        if (seen.has(key)) warn('link-dup', id, id + ': the ' + (t || 'FS') + ' link from ' + p.id + ' is listed more than once.');
        seen.add(key);
      }
    }
    for (const [rid, u] of Object.entries(a.req || {})) {
      if (bad(u)) { err('demand', id, id + ': demand ' + u + ' on ' + rid + ' is not valid (a number of at least 0).'); continue; }
      if (!resCap.has(rid)) { if (u > 0) warn('demand-unknown', id, id + ': needs ' + rid + ', which is not a resource of the project; the demand is ignored.'); continue; }
      if (u > resCap.get(rid)) warn('demand-over-cap', id, id + ' needs ' + u + ' ' + rid + ' but only ' + resCap.get(rid) + ' exist: it can never be levelled.');
    }
  }

  if (!(cpm && cpm.ok) && !errors.some(e => e.code === 'preds' || e.code === 'id' || e.code === 'id-dup')) { // (a solved CPM is the proof the links hold no cycle: its topological sort ran)
    const cyc = findCycle(project.activities);
    if (cyc) err('cycle', cyc[0], cycleMessage(cyc));
  }
  if (cpm && cpm.ok && Number.isInteger(H) && cpm.makespan >= H) {
    warn('horizon', null, 'The plan reaches day ' + cpm.makespan + ' of the ' + H + '-day horizon: dates past the end of the grid are clipped. Extend the horizon.');
  }
  return done();
}

/** First `n` messages of an issue list as one line, "(+k more)" when longer; `total` is the count before the CAP. */
export function issueText(list, n = 3, total = list.length) {
  const shown = list.slice(0, n).map(i => i.message);
  return shown.join(' ') + (total > shown.length ? ' (+' + (total - shown.length) + ' more)' : '');
}

/** One line per issue code, errors first ("Error: ..."), "(+k more)" for the rest of that code: the lines of the import summary. */
export function issueLines(v) {
  const lines = (list, prefix) => {
    const by = new Map();
    for (const i of list) by.set(i.code, [...(by.get(i.code) || []), i]);
    return [...by.values()].map(g => prefix + g[0].message + (g.length > 1 ? ' (+' + (g.length - 1) + ' more)' : ''));
  };
  return [...lines(v.errors, 'Error: '), ...lines(v.warnings, '')];
}

/** Issues of `after` (kind 'errors' | 'warnings') that `before` did not already have: an edit is judged by what it adds, not by what was there when it began. */
export function newIssues(before, after, kind = 'errors') {
  const had = new Set((before ? before[kind] : []).map(e => e.code + '|' + e.id));
  return after[kind].filter(e => !had.has(e.code + '|' + e.id));
}

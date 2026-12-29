// App-aware helpers of the quick-access layer: read the selection, run a selectionOps edit through the one commit path
// (api.commit -> app.wsCommit), explain a refusal in a toast. The App instance is duck-typed so node tests pass a stub.
import { actFinishDay } from '../../util/finishDay.js';
import { tr } from '../../i18n/index.ts';
import { askFirst, spiderOpt } from '../../util/userPrefs.ts';
import { getRole, canEdit, trialExpired } from '../../projects/role.ts';
import * as S from './selectionOps.js';
import { drivingPath } from './logicReview.js';
import './logicStrings.js';
import { stepRows } from './dnd.js';
import { pathChain, groupKeyOf, blockKeys } from '../../analysis/gantt/filters.ts';

export const canEditNow = (app) => canEdit(getRole()) && (app.wsRole ? app.wsRole() : 'planner') !== 'viewer';
/** why an edit is refused: the expired trial (T-15-03) when that is what made the app read-only, else the viewer role */
export const cannotEditReason = () => tr(trialExpired() ? 'trial.reason_expired' : 'ws.cmd.reason_viewer');

export function selIds(app) {
  const s = app.state && app.state.selection;
  return s == null || s === '' ? [] : Array.isArray(s) ? s : [s];
}
export const allIds = (app) => (app.project ? app.project.activities.map(a => a.id) : []);

// Selected ids by early start, then row: the order a "link selected" chain follows.
export function orderedSel(app, ids = selIds(app)) {
  const p = app.project, cpm = app.baseline;
  if (!p) return [];
  const want = new Set(ids);
  return p.activities.map((a, i) => ({ id: a.id, s: cpm && cpm.ES ? cpm.ES[a.id] || 0 : 0, i })).filter(x => want.has(x.id)).sort((a, b) => a.s - b.s || a.i - b.i).map(x => x.id);
}

export function setSel(app, ids) {
  const l = [...new Set(ids)];
  app.setState({ selection: l.length === 0 ? null : l.length === 1 ? l[0] : l });
}

const reasonText = (note) => tr('ws.op.note_' + (note || 'none'));

// fn(project) -> { project, changed, note }. Commits when something changed, else tells why. Returns { ok, result }.
export function runOp(app, label, fn, { keep } = {}) {
  if (!app.project) return { ok: false, result: null };
  if (!canEditNow(app)) { app.toastUndo(cannotEditReason()); return { ok: false, result: null }; }
  const result = fn(app.project);
  if (!result || !result.changed) { app.toastUndo(label + ': ' + reasonText(result && result.note)); return { ok: false, result }; }
  const c = app.wsCommit(result.project, label);
  if (!c.ok) { app.toastUndo(label + ': ' + (c.error || '')); return { ok: false, result }; }
  if (keep) setSel(app, keep.filter(id => result.project.activities.some(a => a.id === id)));
  return { ok: true, result };
}

// ---- the row clipboard (Ctrl+C / Ctrl+X / Ctrl+V) ----
// Rows are copied as snapshots, so a cut row can be pasted back after it was removed.
const clip = { rows: [], text: '' };
export const clipboardCount = () => clip.rows.length;
export function rowsText(app, ids) {
  const cpm = app.baseline, p = app.project, fmt = app.fmtDate ? app.fmtDate.bind(app) : null;
  return S.rowsToTsv(p, ids, fmt && cpm && cpm.ES ? (a) => [fmt(cpm.ES[a.id]), fmt(actFinishDay(a, cpm.EF[a.id]))] : null);
}
export function copyRows(app) {
  const ids = orderedSel(app);
  if (!ids.length) { app.toastUndo(tr('ws.op.note_none')); return false; }
  const want = new Set(ids);
  clip.rows = app.project.activities.filter(a => want.has(a.id)).map(a => JSON.parse(JSON.stringify(a)));
  clip.text = rowsText(app, ids);
  try { if (typeof navigator !== 'undefined' && navigator.clipboard) navigator.clipboard.writeText(clip.text).catch(() => {}); } catch { /* the in-app clipboard still works */ }
  app.toastUndo(tr('ws.op.copied', { n: ids.length }));
  return true;
}
export function cutRows(app) {
  if (!canEditNow(app)) { app.toastUndo(cannotEditReason()); return false; }
  const ids = selIds(app);
  if (!copyRows(app)) return false;
  return runOp(app, tr('ws.op.cut'), p => S.removeSelected(p, ids)).ok;
}
export function pasteRows(app) {
  if (!clip.rows.length) { app.toastUndo(tr('ws.op.clip_empty')); return false; }
  const ids = orderedSel(app), after = ids.length ? ids[ids.length - 1] : null;
  let made = [];
  const r = runOp(app, tr('ws.op.paste'), p => { const x = S.pasteRows(p, clip.rows, after); made = x.ids || []; return x; });
  if (r.ok) setSel(app, made);
  return r.ok;
}
export function duplicateRows(app) {
  const ids = orderedSel(app);
  let made = [];
  const r = runOp(app, tr('ws.op.duplicate'), p => { const x = S.duplicateActivities(p, ids); made = x.ids || []; return x; });
  if (r.ok) setSel(app, made);
  return r.ok;
}
export function insertRow(app) {
  const ids = orderedSel(app), p = app.project;
  const after = ids.length ? ids[ids.length - 1] : p && p.activities.length ? p.activities[p.activities.length - 1].id : null;
  if (!after) return false;
  let id = null;
  const r = runOp(app, tr('ws.op.insert'), q => { const x = S.insertAfter(q, after, tr('ws.op.new_activity'), 1); id = x.id; return x; });
  if (r.ok && id) setSel(app, [id]);
  return r.ok;
}
export function deleteRows(app) {
  const ids = selIds(app);
  if (!ids.length) { app.toastUndo(tr('ws.op.note_none')); return false; }
  const have = app.project ? app.project.activities.length : 0;
  const hit = app.project ? ids.filter(id => app.project.activities.some(a => a.id === id)).length : 0;
  const will = Math.min(hit, Math.max(0, have - 1));
  if (!will) { app.toastUndo(tr('ws.op.delete', { n: ids.length }) + ': ' + tr('ws.op.note_last')); return false; }
  const exec = () => runOp(app, tr('ws.op.delete', { n: will }), p => S.removeSelected(p, ids)).ok;
  if (!spiderOpt('confirmDelete', false)) return exec();
  askFirst('confirmDelete', false, tr('ws.e4.ask_delete', { n: will }), { title: tr('ws.dlg.delete_title'), confirmLabel: tr('ws.dlg.delete'), tone: 'danger', testid: 'op-delete-rows' }).then((yes) => { if (yes) exec(); });
  return true;
}
// The keyboard alternative of a row drag: the selected rows one row up (-1) or down (+1).
export function moveRowsBy(app, dir) { const ids = selIds(app); return runOp(app, tr('ws.dnd.move_label'), p => stepRows(p, ids, dir), { keep: ids }).ok; }
export function linkRows(app) { const ids = orderedSel(app); return runOp(app, tr('ws.op.link'), p => S.linkSelected(p, ids), { keep: ids }).ok; }
export function unlinkRows(app) { const ids = selIds(app); return runOp(app, tr('ws.op.unlink'), p => S.unlinkSelected(p, ids), { keep: ids }).ok; }
export function durationRows(app, dur) { const ids = selIds(app); return runOp(app, tr('ws.op.duration'), p => S.setDuration(p, ids, dur), { keep: ids }).ok; }
export function delayRows(app, days) { const ids = selIds(app); return runOp(app, tr('ws.op.delay'), p => S.delaySelected(p, ids, days), { keep: ids }).ok; }
export function assignRows(app, resId, units) { const ids = selIds(app); return runOp(app, tr('ws.op.assign'), p => S.assignResource(p, ids, resId, units), { keep: ids }).ok; }

// Rows -> Gantt filter ("Filter to selection" / Alt+S).
export function filterToSelection(app) {
  const ids = selIds(app);
  if (!ids.length) { app.toastUndo(tr('ws.op.note_none')); return false; }
  app.showInGantt(ids, tr('ws.op.filter_label', { n: ids.length }));
  return true;
}
export function clearFilter(app) {
  app.setState(s => ({ gantt: { ...(s.gantt || {}), focus: null } }));
  return true;
}
// G37: the Gantt focus filter (the same list showInGantt uses) limited to the driving path. Show all is clearFilter.
export function showDrivingPath(app) {
  const ids = selIds(app);
  if (ids.length !== 1 || !app.project || !app.showInGantt) return false;
  const cpm = app.cpmForView ? app.cpmForView() : app.baseline;
  app.showInGantt(drivingPath(app.project, ids[0], cpm), tr('ws.lr.driving'));
  return true;
}

let revealSeq = 0;

export function expandAncestorsPatch(project, ganttState, id) {
  if (!project || !Array.isArray(project.activities)) return null;
  const act = project.activities.find(a => a.id === id);
  if (!act) return null;
  const g = ganttState || {};
  const structure = g.structure || 'wbs';
  const keys = structure === 'wbs'
    ? pathChain(act.wbs || 'Other')
    : [groupKeyOf(structure, act, structure === 'block' ? blockKeys(project) : null)];
  const col = g.collapsed || {};
  const needCol = keys.some(k => !!col[k]);
  const needLevel = g.expandLevel != null && keys.length >= g.expandLevel;
  const needSum = !!g.summariesOnly;
  const needFocus = !!(g.focus && Array.isArray(g.focus.ids) && !g.focus.ids.includes(id));
  const needView = !!(g.view && g.view !== 'act');
  const needTl = !!g.timeline;
  if (!needCol && !needLevel && !needSum && !needFocus && !needView && !needTl) return null;
  const collapsed = { ...col };
  for (const k of keys) collapsed[k] = false;
  return {
    ...g,
    collapsed,
    ...(needLevel ? { expandLevel: null } : {}),
    ...(needSum ? { summariesOnly: false } : {}),
    ...(needFocus ? { focus: null } : {}),
    ...(needView ? { view: 'act' } : {}),
    ...(needTl ? { timeline: false } : {}),
  };
}

// Make an activity the current one: select it, show the Gantt and scroll its row into view.
export function revealActivity(app, id, { tab = 'gantt', flash = true, keepFocus = false } = {}) {
  const ganttPatch = app.project ? expandAncestorsPatch(app.project, (app.state && app.state.gantt) || {}, id) : null;
  const patch = { selection: id, gtReveal: { id, seq: ++revealSeq, flash: !!flash, keepFocus: !!keepFocus } };
  if (tab && (!app.state || app.state.tab !== tab)) patch.tab = tab;
  if (ganttPatch) patch.gantt = ganttPatch;
  app.setState(patch);
  if (tab === 'data' && typeof document !== 'undefined') {
    const sel = '[data-testid="dur-' + String(id).replace(/"/g, '\\"') + '"]';
    let tries = 0;
    const go = () => { const el = document.querySelector(sel); if (el) { el.scrollIntoView({ block: 'center', inline: 'nearest' }); return; } if (++tries < 8) setTimeout(go, 60); };
    setTimeout(go, 30);
  }
}

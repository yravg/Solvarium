// The one commit path of a schedule edit (CODE-03). Every editor of the open project (Data Apply, workspace wsCommit, AI logic Save,
// agent Accept, scenario restore) runs this sequence; what differs between them rides in `opts`, so a new invariant is added here once.
//   solve -> undo snapshot -> toast -> plan written (Spider source follows the edit) -> derived caches cleared -> animation stopped
//   -> view reset (CPM display, editRev / convRev bumped) -> parity marked stale -> a Spider RSC plan levelled again -> updates feed
// Returns { ok, cpm, project } or { ok: false, error } (then nothing has changed).

import { validateProject, issueText, newIssues } from '../engine/validate.js';
import { incrementalOf } from '../workspace/logic/calcState.js';
import { cpmWithCalc } from '../workspace/logic/calcEngine.js';
import { tr } from '../i18n/index.js';
import { editRefusal, noteCapRefusal } from '../workspace/logic/editions.js'; // W-58: the edition's cap / Free Viewer rule, off unless an edition is chosen

export interface ClearedOnEdit {
  _opt: null;
  conv: unknown[];
  log: unknown[];
  _dragCache: Record<string, unknown>;
  _critCache: null;
  _bk: null;
  _draft: null;
}

export interface EditedViewPatch {
  display: 'cpm';
  anim: Record<string, unknown>;
  draftErrors: unknown[];
  draft: null;
  editRev: number;
  selection: null;
  lastMove: null;
  dragLab: Record<string, unknown>;
  convRev: number;
}

export interface CommitPlan {
  project: any;
  leveled: null;
  levelEvents: null;
  baseline?: any;
  order?: unknown;
  orderRule?: string;
}

export interface CommitEditOpts {
  cpm?: any;
  undo?: string | false;
  sync?: boolean;
  order?: string | unknown[] | null;
  orderRule?: string;
  write?: (plan: CommitPlan) => void;
  toast?: string | ((cpm: any, before: unknown) => string) | false;
  relevel?: boolean;
  parity?: string | false;
  update?: [string, string, string] | ((cpm: any) => [string, string, string]) | false;
  view?: Record<string, unknown> | ((s: any) => Record<string, unknown>) | false;
}

export type CommitEditResult =
  | { ok: true; cpm: any; project: any }
  | { ok: false; error: string };

/** Fields of the App that every edit drops: derived caches and the Data tab working draft (a fresh object per call: the caches are mutated in place elsewhere). */
export const CLEARED_ON_EDIT = (): ClearedOnEdit => ({ _opt: null, conv: [], log: [], _dragCache: {}, _critCache: null, _bk: null, _draft: null });

/** The view after an edit: back to the CPM, animation idle, selection / draft / Drag Lab results cleared, revisions bumped. */
export const editedView = (s: { anim: Record<string, unknown>; editRev: number; dragLab: Record<string, unknown>; convRev: number }): EditedViewPatch => ({
  display: 'cpm', anim: { ...s.anim, phase: 'idle', playing: false, cursor: 0 },
  draftErrors: [], draft: null, editRev: s.editRev + 1, selection: null, lastMove: null,
  dragLab: { ...s.dragLab, zeroed: null, results: {} }, convRev: s.convRev + 1,
});

// SCH-014: the edit is solved from the schedule on screen (engine.js solveCPMFrom: the dirty set, byte-identical to a full solve), a full solve when the engine has none
// L-12: the project's Incremental CPM option (ext.F23.incremental, default on); off = every edit solves in full
// audit v2 D1: with the project's calculation options (calcEngine.js; none set = the same solve as before)
export const solveFrom = (E: any, base: any, project: any): any =>
  cpmWithCalc(project, (p: any, o: any) => (E.solveCPMFrom && base && incrementalOf(p) ? E.solveCPMFrom(base, p, o) : E.solveCPM(p, o)));
// the validation of a project this path already checked (without the horizon warning, which needs a CPM): the next edit compares with it instead of validating the open project again
const checked = new WeakMap<object, any>();
const validatedBefore = (p: object): any => { let v = checked.get(p); if (!v) { v = validateProject(p); checked.set(p, v); } return v; };
const call = <T>(v: T | ((...a: any[]) => T), ...a: any[]): T => (typeof v === 'function' ? (v as (...args: any[]) => T)(...a) : v);

/**
 * app: the App (or a stub with the same members). project: the edited project. label: the edit's name.
 * opts (every key optional):
 *   cpm      a CPM already solved for `project` (default: solved here); false = keep the baseline (its CPM comes later, wsCommitBig)
 *   undo     undo-step label (default `label`); false = no snapshot
 *   sync     pass the project through spiderSyncEdit (default true)
 *   order    'LST' (default: rebuilt by that rule) | an order array | null = keep the current order
 *   orderRule  the rule stored with an order array (default 'LST')
 *   write    (plan) => void, writes { project, baseline?, leveled, levelEvents, order?, orderRule? } (default Object.assign on app;
 *            the agent passes scheduleApi.commit so its writes stay gated, AGT-001)
 *   toast    text or (cpm, before) => text; false = none (default "label · before → after unit")
 *   relevel  level a Spider RSC plan on screen again (default true)
 *   parity   parityStale reason (default "label applied"); false = none
 *   update   [kind, title, detail] or (cpm) => that; false = none (default ['data', label, 'N activities'])
 *   view     extra state patch or (s) => patch merged into editedView; false = no setState (the caller sets the view itself)
 */
export function commitEdit(app: any, label: string, project: any, opts: CommitEditOpts = {}): CommitEditResult {
  if (!app || !project) return { ok: false, error: 'no project' };
  const why = editRefusal(app.project, project);
  if (why) { noteCapRefusal(app, app.project, why); return { ok: false, error: why }; }
  const E = app.E;
  let cpm = opts.cpm;
  if (cpm === undefined) cpm = solveFrom(E, app.baseline, project);
  if (cpm && !cpm.ok) return { ok: false, error: cpm.error || 'schedule cannot be solved' };
  // D2: an edit that adds an invalid value (NaN, negative, duplicate id ...) is refused with the reason; a problem the project already had does not block it
  const check = validateProject(project, { cpm: cpm || undefined }), was = app.project ? validatedBefore(app.project) : null;
  const added = newIssues(was, check);
  if (added.length) return { ok: false, error: issueText(added, 3, added.length) };
  const warned = newIssues(was, check, 'warnings').filter((w: { code: string }) => w.code === 'horizon' || w.code === 'link-unknown');
  const caution = warned.length ? ' · ' + issueText(warned, 1) : '';
  if (opts.undo !== false) app.snapUndo(opts.undo || label);
  const wd = project.defaultCal === 'wd5';
  const hadSpiderPlan = !!app.spiderRunOf(app.leveled);
  const dropped = // an AIRL levelled plan is not levelled again (a Spider RSC plan is, below): say it is gone, never drop it silently
    !hadSpiderPlan && !!(app.leveled && app.leveled.ok) ? ' · ' + tr('ws.sv.level_dropped') : '';
  if (opts.toast !== false && cpm) {
    const before = app._undo ? app._undo.before : '';
    app.toastUndo((opts.toast ? call(opts.toast, cpm, before) : label + ' · ' + before + ' → ' + (wd ? cpm.makespanWd : cpm.makespan) + ' ' + (wd ? 'working days' : 'calendar days')) + caution + dropped);
  }
  const plan: CommitPlan = { project: opts.sync === false ? project : app.spiderSyncEdit(project), leveled: null, levelEvents: null };
  const warnings = check.warnings.filter((w: { code: string }) => w.code !== 'horizon'), plain = { ...check, warnings, nWarnings: check.nWarnings - (check.warnings.length - warnings.length) };
  checked.set(project, plain); if (plan.project && plan.project !== project) checked.set(plan.project, plain); // (validation reads no Spider source field)
  if (cpm) plan.baseline = cpm;
  const order = opts.order === undefined ? 'LST' : opts.order;
  if (typeof order === 'string') { plan.order = E.makeOrder(project, order, 1, cpm || null); plan.orderRule = order; }
  else if (Array.isArray(order)) { plan.order = order; plan.orderRule = opts.orderRule || 'LST'; }
  if (opts.write) opts.write(plan); else Object.assign(app, plan);
  Object.assign(app, CLEARED_ON_EDIT());
  app.stopLoop();
  if (opts.view !== false) app.setState((s: any) => ({ ...editedView(s), ...(opts.view ? call(opts.view, s) : {}) }));
  if (opts.parity !== false) app.parityStale(opts.parity || label + ' applied');
  if (opts.relevel !== false && hadSpiderPlan && app.spiderOn()) app.spiderLevelRun({}, { silent: true });
  if (opts.update !== false) app.pushUpdate(...(opts.update ? call(opts.update, cpm) : ['data', label, project.activities.length + ' activities']));
  return { ok: true, cpm, project: app.project };
}

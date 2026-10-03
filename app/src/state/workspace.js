// Workspace actions mixed into App (state/mixin.js): the single commit path features use, and the project-attached feature data.
// Window state (open windows, docking, panels) is added by the workspace shell; the contract features rely on is workspace/api.js.

import { calcState } from '../workspace/logic/calcState.js';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
// "Recalculate diagrams automatically" (project properties, ext.F23.autoRecalc, default on)
export const autoRecalcOf = (project) => !(project && project.ext && project.ext.F23 && project.ext.F23.autoRecalc === false);

export const workspaceActions = {
  // The one way a feature changes the schedule. Mirrors DataTab Apply / agent Accept: undo snapshot, Spider source follows the edit,
  // CPM re-solved on the edited project, a levelled plan dropped (a Spider plan re-levelled), the updates feed and the toast.
  // Returns { ok, error?, cpm? }; when not ok nothing has changed.
  wsCommit(edited, label = 'Edit') {
    const E = this.E;
    if (!E || !edited) return { ok: false, error: 'no project' };
    const t0 = now();
    const cpm = E.solveCPM(edited);
    const ms = Math.round((now() - t0) * 10) / 10;
    if (!cpm.ok) return { ok: false, error: cpm.error || 'schedule cannot be solved' };
    this.snapUndo(label);
    // auto-recalc off: the diagrams (F55) keep showing the last calculation until the next one; the status bar says "edited"
    const auto = autoRecalcOf(edited);
    if (auto) this._calcSnap = null; else if (!this._calcSnap) this._calcSnap = { project: this.project, cpm: this.baseline };
    calcState.edited({ autoRecalc: auto, ms, n: edited.activities.length });
    const unit = edited.defaultCal === 'wd5' ? 'wd' : 'd', after = edited.defaultCal === 'wd5' ? cpm.makespanWd : cpm.makespan;
    this.toastUndo(label + ' · ' + this._undo.before + ' → ' + after + ' ' + unit);
    const hadSpiderPlan = !!this.spiderRunOf(this.leveled);
    this.project = this.spiderSyncEdit(edited); this.baseline = cpm;
    this.order = E.makeOrder(edited, 'LST'); this.orderRule = 'LST';
    this.leveled = null; this.levelEvents = null; this._opt = null; this.conv = []; this.log = []; this._dragCache = {}; this._critCache = null;
    this.stopLoop();
    this.setState(s => ({
      display: 'cpm', anim: { ...s.anim, phase: 'idle', playing: false, cursor: 0 },
      draftErrors: [], draft: null, editRev: s.editRev + 1, selection: null, lastMove: null,
      dragLab: { ...s.dragLab, zeroed: null, results: {} }, convRev: s.convRev + 1,
    }));
    this.parityStale(label + ' applied');
    if (hadSpiderPlan && this.spiderOn()) this.spiderLevelRun({}, { silent: true });
    this.pushUpdate('data', label, edited.activities.length + ' activities');
    return { ok: true, cpm };
  },
  // Data a feature keeps on the project (project.ext[featureId]); it is saved with every version because the store serialises the whole project.
  wsSetExt(featureId, data, label) {
    if (!this.project) return { ok: false, error: 'no project' };
    this.snapUndo(label || featureId);
    const ext = { ...(this.project.ext || {}) };
    if (data == null) delete ext[featureId]; else ext[featureId] = data;
    this.project = { ...this.project, ext };
    if (featureId === 'F23' && autoRecalcOf(this.project)) { this._calcSnap = null; calcState.calculated({ kind: 'cpm', ms: null, n: this.project.activities.length }); } // switching auto-recalc on brings the diagrams up to date
    this.setState(s => ({ editRev: s.editRev + 1 }));
    if (label) this.pushUpdate('data', label, featureId);
    return { ok: true };
  },
};

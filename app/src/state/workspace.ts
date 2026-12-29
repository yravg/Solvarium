// Workspace actions mixed into App (state/mixin.ts): the single commit path features use, and the project-attached feature data.
// Window state (open windows, docking, panels) is added by the workspace shell; the contract features rely on is workspace/api.js.

import { tr } from '../i18n/index.js';
import { calcState } from '../workspace/logic/calcState.ts';
import { LAZY } from '../analysis/gantt/rowWindow.ts';
import * as RV from '../workspace/logic/rightViews.ts';
import { commitEdit, solveFrom } from './commit.ts';
import { editRefusal, noteCapRefusal } from '../workspace/logic/editions.js';
import { autoRun } from '../workspace/logic/formulaTable.js';
import type { MethodGroup } from './mixin.ts';

export interface WsCommitResult {
  ok: boolean;
  error?: string;
  cpm?: any;
  pending?: Promise<any>;
}

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());
// "Recalculate diagrams automatically" (project properties, ext.F23.autoRecalc, default on)
const unsolved = new WeakSet<object>(); // projects put on screen before their CPM came back (wsCommitBig)
export const autoRecalcOf = (project: { ext?: { F23?: { autoRecalc?: boolean } } } | null | undefined): boolean =>
  !(project && project.ext && project.ext.F23 && project.ext.F23.autoRecalc === false);

export const workspaceActions: MethodGroup = {
  // UI-003 split view: the left (grid + Gantt) pane closes and reopens from state.panes (saved per browser); the right pane is the
  // workspace windows of workspace/logic/rightViews.js.
  panesNow(this: any): any { return this.state.panes || RV.readPanes(typeof localStorage !== 'undefined' ? localStorage : { getItem: () => null }); },
  panesSet(this: any, k: string, on: boolean): void {
    const p = RV.setPane(this.panesNow(), k, on);
    if (typeof localStorage !== 'undefined') RV.savePanes(localStorage, p);
    this.setState({ panes: p });
  },
  panesCloseRight(this: any): void { for (const k of RV.rightKeys(this.state.ws)) this.wsClose(k); },
  // The one way a feature changes the schedule. Mirrors DataTab Apply / agent Accept: undo snapshot, Spider source follows the edit,
  // CPM re-solved on the edited project, a levelled plan dropped (a Spider plan re-levelled), the updates feed and the toast.
  // Returns { ok, error?, cpm? }; when not ok nothing has changed.
  wsCommit(this: any, edited: any, label = 'Edit'): WsCommitResult {
    const E = this.E;
    if (!E || !edited) return { ok: false, error: 'no project' };
    if (this.simpleSampleRO && this.simpleSampleRO()) return { ok: false, error: tr('ws.simple.sample_ro') };
    const why = editRefusal(this.project, edited); // W-58: also ahead of the big-project path, which does not read commitEdit's refusal
    if (why) { noteCapRefusal(this, this.project, why); return { ok: false, error: why }; }
    if (edited.activities.length > LAZY.rows && edited.activities.length <= LAZY.worker && typeof Worker !== 'undefined') return this.wsCommitBig(edited, label);
    const t0 = now();
    const cpm = solveFrom(E, this.baseline, edited); // SCH-014: from the schedule on screen (the Incremental CPM option, L-12)
    const ms = Math.round((now() - t0) * 10) / 10;
    if (!cpm.ok) { calcState.fail({ kind: 'cpm', error: cpm.error || null }); return { ok: false, error: cpm.error || 'schedule cannot be solved' }; } // L-12: the status bar turns red with the reason (a link cycle); the last good stamp stays
    // auto-recalc off: the diagrams (F55) keep showing the last calculation until the next one; the status bar says "edited"
    const auto = autoRecalcOf(edited);
    if (auto) this._calcSnap = null; else if (!this._calcSnap) this._calcSnap = { project: this.project, cpm: this.baseline };
    (calcState as Record<string, any>).edited({ autoRecalc: auto, ms, n: edited.activities.length, mode: cpm.incremental ? 'incremental' : 'full', touched: cpm.touched });
    const r = commitEdit(this, label, edited, { cpm }); // the one commit path (state/commit.ts)
    if (r.ok && !this._fmBusy && this.project.ext && this.project.ext.F108) this.runAutoFormulas('sched', cpm);
    return r.ok ? { ok: true, cpm } : { ok: false, error: r.error };
  },
  // Formulas flagged "Execute automatically" (F108) run after scheduling (here), cost calculation and performance input; the values join the undo step of the edit that triggered them
  runAutoFormulas(this: any, trigger: string, cpm: any): any {
    this._fmBusy = true;
    try {
      const a = autoRun(this.project, trigger, { cpm });
      if (a.ok && a.changed) { this.project = a.project; this.setState((s: any) => ({ calcRev: (s.calcRev || 0) + 1 })); }
      return a;
    } finally { this._fmBusy = false; }
  },
  // IMP-007: above the lazy threshold (and up to LAZY.worker) the edit is on screen at once and its CPM comes back from a worker (workspace/logic/cpmBig.js), so the page
  // is never held by the solve. Until the answer the dates are the previous calculation; an answer for a project that is no longer the open one
  // is dropped; a schedule that cannot be solved is undone and the reason shown. Returns { ok, cpm: the previous result, pending: Promise }.
  wsCommitBig(this: any, edited: any, label: string): WsCommitResult {
    const n = edited.activities.length, auto = autoRecalcOf(edited), t0 = now(), hadSpiderPlan = !!this.spiderRunOf(this.leveled);
    if (auto) this._calcSnap = null; else if (!this._calcSnap) this._calcSnap = { project: this.project, cpm: this.baseline };
    // the one commit path with the CPM still to come: the baseline and order stay until the worker answers; toast, parity, re-level and feed follow then
    const c = commitEdit(this, label, edited, { cpm: false, order: null, toast: false, parity: false, relevel: false, update: false });
    if (!c.ok) return { ok: false, error: c.error }; // D2: refused before the worker (a link cycle, an invalid value): nothing changed
    const p = c.project;
    const before = this._undo.before;
    unsolved.add(p);
    (calcState as Record<string, any>).begin({ label: 'cpm', n, mode: 'full' }); // L-12: the status bar says a full CPM of n activities is running in the worker
    this.toastUndo(label + ' · calculating ' + n + ' activities…', 600000);
    const pending = this.wsSolveBig(label, (cpm: any) => {
      (calcState as Record<string, any>).edited({ autoRecalc: auto, ms: Math.round(now() - t0), n });
      this.toastUndo(label + ' · ' + before + ' → ' + (p.defaultCal === 'wd5' ? cpm.makespanWd + ' wd' : cpm.makespan + ' d'));
      this.parityStale(label + ' applied');
      if (hadSpiderPlan && this.spiderOn()) this.spiderLevelRun({}, { silent: true });
      this.pushUpdate('data', label, n + ' activities');
    });
    return { ok: true, cpm: this.baseline, pending };
  },
  // the CPM and the LST order of the open project from the worker; installed only while that project is still the open one
  wsSolveBig(this: any, label: string, done?: (cpm: any) => void): Promise<any> {
    const p = this._bigJob = this.project;
    return import('../workspace/logic/cpmBig.ts').then(m => m.cpmBigAsync(p, () => this.project === p, undefined, this.activeScheme ? this.activeScheme() : undefined)).then((r: any) => {
      if (this._bigJob === p) this._bigJob = null;
      if (calcState.get().mode) calcState.end(); // the worker run of wsCommitBig (F9 sets no mode)
      if (!r || this.project !== p) { this.wsBigCatchUp(); return null; }
      unsolved.delete(p);
      if (!r.cpm.ok) { calcState.fail({ kind: 'cpm', error: r.cpm.error || null }); this.undo(); this.toastUndo(label + ' undone: ' + (r.cpm.error || 'schedule cannot be solved')); return r.cpm; }
      this._bigHealth = r.findings && { cpm: r.cpm, findings: r.findings }; // read by shell/problemsFeed.js instead of a run on the page
      this.baseline = r.cpm; this.order = r.order; this.orderRule = 'LST'; this._dragCache = {}; this._critCache = null;
      if (done) done(r.cpm);
      this.setState((s: any) => ({ calcRev: (s.calcRev || 0) + 1 }));
      return r.cpm;
    });
  },
  // Undo / Redo (state/history.js histRestore) can bring back a project whose answer was dropped: its dates are calculated now
  wsBigCatchUp(this: any): void { if (unsolved.has(this.project) && this._bigJob !== this.project) this.wsSolveBig('Edit'); },
  // Data a feature keeps on the project (project.ext[featureId]); it is saved with every version because the store serialises the whole project.
  wsSetExt(this: any, featureId: string, data: unknown, label?: string): { ok: boolean; error?: string } {
    if (!this.project) return { ok: false, error: 'no project' };
    this.snapUndo(label || featureId);
    const ext = { ...(this.project.ext || {}) };
    if (data == null) delete ext[featureId]; else ext[featureId] = data;
    this.project = { ...this.project, ext };
    if (featureId === 'F23' && autoRecalcOf(this.project)) { this._calcSnap = null; calcState.calculated({ kind: 'cpm', ms: null, n: this.project.activities.length }); } // switching auto-recalc on brings the diagrams up to date
    this.setState((s: any) => ({ editRev: s.editRev + 1 }));
    if (label) this.pushUpdate('data', label, featureId);
    return { ok: true };
  },
};

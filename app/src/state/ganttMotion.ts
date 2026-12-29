// F39 Motion and feedback, the app side: the reduced-motion switch, the phase-tree keys, the "what changed" tracker behind the flash and
// the ghost bars, the calculation toast (success 3 s with the delta, error persistent) and the progress toast (only after 300 ms).
// Pure rules are in workspace/logic/motion.js; views/GanttTab.jsx draws. Mixed into App like the other state/*.ts groups.
import { normalizeSettings } from '../analysis/gantt/settings.js';
import { groupKeyOf, blockKeys } from '../analysis/gantt/filters.ts';
import { collapseCommand, changedCells, toastModel, createProgress, motionMode, reducedNow } from '../workspace/logic/motion.js';
import { finishDayOf } from '../util/finishDay.js';

export interface GanttChangeSnapshot {
  p: any;
  kind: unknown;
  res: unknown;
  crashed: boolean;
  at: number;
  data: {
    S: Record<string, number>;
    F: Record<string, number>;
    tf: Record<string, number>;
    dur: Record<string, number>;
  };
}

export interface GanttFlashState {
  rev: number;
  at: number;
  cells: Record<string, unknown>;
  ghosts: Record<string, unknown>;
  n: number;
}

export interface CalcToastInput {
  before?: { makespan: number; makespanWd: number } | null;
  after?: { makespan: number; makespanWd: number } | null;
  error?: string | null;
  label?: string;
}

export interface ProgressController {
  start: () => void;
  update: (pct?: number) => void;
  done: () => void;
  shown: () => boolean;
}

export interface GanttMotionHost {
  project?: { activities: Array<{ id: string; dur: number; [key: string]: unknown }>; [key: string]: any } | null;
  state: { gantt?: Record<string, any>; selection?: string | string[] | null; [key: string]: any };
  _gtKeys?: string[];
  _gtSnap?: GanttChangeSnapshot;
  _gtFlash?: GanttFlashState;
  _toastT?: ReturnType<typeof setTimeout>;
  setState: (patch: Record<string, any> | ((s: Record<string, any>) => Record<string, any>)) => void;
  forceUpdate: () => void;
  unit: () => string;
  fmtDate: (day: number) => string;
  toastUndo: (msg: string, ms?: number) => void;
  gtSelectedPhases: () => string[];
}

export const ganttMotionActions = {
  gtMotionMode(): string { return motionMode(); },
  /** reduced motion in effect: the user's switch (F39 window), else the system setting */
  gtReduced(): boolean { return reducedNow(); },

  /** the phase the keys act on: the last group row clicked, else the group of the selected activity */
  gtSelectedPhases(this: GanttMotionHost): string[] {
    const g = this.state.gantt || {};
    if (g.selGroup && (this._gtKeys || []).includes(g.selGroup)) return [g.selGroup];
    const sel = this.state.selection, id = Array.isArray(sel) ? sel[0] : sel;
    const a = id && this.project ? this.project.activities.find((x) => x.id === id) : null;
    if (!a) return [];
    const k = groupKeyOf(normalizeSettings(g).structure, a, blockKeys(this.project));
    return (this._gtKeys || []).includes(k) ? [k] : [];
  },
  /** Ctrl+ / Ctrl- / Ctrl+Shift+ / Ctrl* / Alt+N / Shift+Alt+N: see logic/motion.js collapseCommand */
  gtCollapseCmd(this: GanttMotionHost, cmd: string): { collapsed: Record<string, boolean>; expandLevel: number | null } {
    const g = this.state.gantt || {}, gs = normalizeSettings(g);
    // with an expand-to-level in force, the levels are what the user sees: start the command from that picture
    const r = collapseCommand(cmd, { keys: this._gtKeys || [], collapsed: gs.collapsed, selected: this.gtSelectedPhases() });
    this.setState((s) => ({ gantt: { ...(s.gantt || {}), collapsed: r.collapsed, expandLevel: r.expandLevel } }));
    return r;
  },

  /**
   * What the last calculation changed against the previous run (cells to flash, bars to ghost). Called from ganttVals on every render of
   * the Gantt; a change counts when it happened since the Gantt last rendered (a few seconds), so a tab switch never flashes old news.
   * -> { rev, cells, ghosts, n } or null
   */
  gtChangeTrack(this: GanttMotionHost, { p, dd, cpm }: { p: { activities: Array<{ id: string; dur: number }> }; dd: { kind: unknown; res: unknown; crashed?: boolean; S: Record<string, number>; F: Record<string, number> }; cpm?: { TF?: Record<string, number> } | null }): GanttFlashState | null {
    const now = Date.now(), snap = this._gtSnap;
    const cur = { p, kind: dd.kind, res: dd.res, crashed: !!dd.crashed };
    const same = snap && snap.p === cur.p && snap.kind === cur.kind && snap.res === cur.res && snap.crashed === cur.crashed;
    const mk = () => ({ S: { ...dd.S }, F: { ...dd.F }, tf: { ...(cpm && cpm.TF ? cpm.TF : {}) }, dur: Object.fromEntries(p.activities.map((a) => [a.id, a.dur])) });
    if (!snap) { this._gtSnap = { ...cur, at: now, data: mk() }; return null; }
    if (same) { snap.at = now; return this._gtFlash && now - this._gtFlash.at < 2000 ? this._gtFlash : null; }
    const fresh = mk(), recent = now - snap.at < 5000;
    const ch = (recent ? changedCells(snap.data, fresh) : { cells: {}, ghosts: {}, n: 0 }) as { cells: Record<string, unknown>; ghosts: Record<string, unknown>; n: number };
    this._gtSnap = { ...cur, at: now, data: fresh };
    if (!ch.n) return null;
    const flash: GanttFlashState = { rev: (this._gtFlash ? this._gtFlash.rev : 0) + 1, at: now, ...ch };
    this._gtFlash = flash;
    return flash;
  },
  /** replay the flash of the last change (the F39 window's preview) */
  gtReplayFlash(this: GanttMotionHost): boolean {
    if (this._gtFlash) {
      this._gtFlash = { ...this._gtFlash, rev: this._gtFlash.rev + 1, at: Date.now() };
      this.forceUpdate();
      return true;
    }
    return false;
  },

  /**
   * The calculation toast: "Finish 14-Mar-25, -3 wd", Undo and close, hides after 3 s; an error stays until dismissed.
   * o = { before, after (CPM results), error, label }
   */
  calcToast(this: GanttMotionHost, { before, after, error, label }: CalcToastInput = {}): any {
    const unit = this.unit();
    const span = (r: { makespan: number; makespanWd: number } | null | undefined): number | null => (r ? (unit === 'wd' ? r.makespanWd : r.makespan) : null);
    const m = toastModel({ finish: after ? this.fmtDate(finishDayOf(after.makespan)) : '', delta: before && after ? (span(after)! - span(before)!) : null, unit, error, label });
    this.toastUndo(m.text, m.ms || 24 * 3600 * 1000);
    return m;
  },
  /** a progress toast that appears only if the work lasts more than 300 ms: p = this.gtProgress('Levelling'); p.start(); p.update(40); p.done() */
  gtProgress(this: GanttMotionHost, label: string): ProgressController {
    const ctl = createProgress({
      show: (l: string, pct: number | null) => this.toastUndo(l + (pct == null ? '…' : ' ' + Math.round(pct) + ' %'), 24 * 3600 * 1000),
      hide: () => { clearTimeout(this._toastT); this.setState({ toast: null }); },
    });
    return { start: () => ctl.start(label), update: ctl.update, done: ctl.done, shown: ctl.shown };
  },
};

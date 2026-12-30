// F25 footer calculation indicator: what the calculation engine is doing now and when it last ran. A tiny store (no React) that the commands write to
// (calcCommand: begin / progress / end, wsCommit: edited, a finished run: calculated) and the status bar reads.
//
//   createCalcState({ now })   -> { get, begin, progress, end, fail, cancel, calculated, edited, subscribe }
//   indicatorModel(state, { autoRecalc, incremental, now })  -> { kind: 'idle' | 'calculating' | 'edited' | 'aborted', last, lastFull, label, n, mode ('incremental' | 'full' | null), touched, failed ({ kind, at, error }), elapsedS, pct, canCancel, dirty, incrOn, incrActive }
//   incrementalOf(project)     the Incremental CPM option (ext.F23.incremental, L-12): on unless stored false. Off = every edit solves in full.
//   last = { kind, ms, n, at, mode: 'incremental' | 'full', touched? (incremental), edit? (a full solve made by an edit, not by F9: with the option on that is a fall back) }; lastFull = the last run that was a full solve ({ ms, n, at }).
export type CalcMode = 'incremental' | 'full' | null;

export interface CalcLastRun {
  kind: string;
  ms: number | null;
  n: number | null;
  at: number;
  mode: CalcMode;
  touched?: number | null;
  edit?: boolean;
  finish?: unknown;
}

export interface CalcLastFull {
  ms: number | null;
  n: number | null;
  at: number;
}

export interface CalcFailure {
  kind: string;
  at: number;
  error: string | null;
}

export interface CalcStateSnapshot {
  status: 'idle' | 'calculating';
  label: string;
  n: number | null;
  mode: CalcMode;
  touched: number | null;
  pct: number;
  since: number;
  cancel: (() => void) | null;
  last: CalcLastRun | null;
  lastFull: CalcLastFull | null;
  dirty: boolean;
  failed: CalcFailure | null;
}

export interface CalcBeginInput {
  label: string;
  n?: number | null;
  cancel?: (() => void) | null;
  mode?: CalcMode;
  touched?: number | null;
}

export interface CalcFailInput {
  kind?: string;
  at?: number;
  error?: string | null;
}

export interface CalcCalculatedInput {
  kind: string;
  ms?: number | null;
  n?: number | null;
  at?: number;
  finish?: unknown;
}

export interface CalcEditedInput {
  autoRecalc: boolean;
  ms?: number | null;
  n?: number | null;
  at?: number;
  mode?: CalcMode;
  touched?: number | null;
}

export interface CalcStateStore {
  get: () => CalcStateSnapshot;
  begin: (input: CalcBeginInput) => void;
  progress: (pct: number) => void;
  end: () => void;
  fail: (input?: CalcFailInput) => void;
  cancel: () => void;
  calculated: (input: CalcCalculatedInput) => void;
  edited: (input: CalcEditedInput) => void;
  subscribe: (f: () => void) => () => boolean;
}

export interface IndicatorModelOptions {
  autoRecalc?: boolean;
  incremental?: boolean;
  now?: number;
}

export interface IndicatorModel {
  kind: 'idle' | 'calculating' | 'edited' | 'aborted';
  last: CalcLastRun | null;
  lastFull: CalcLastFull | null;
  incrOn: boolean;
  incrActive: boolean;
  label: string;
  n: number | null;
  mode: CalcMode;
  touched: number | null;
  pct: number;
  elapsedS: number;
  canCancel: boolean;
  dirty: boolean;
  failed: CalcFailure | null;
}

export const incrementalOf = (project: { ext?: { F23?: { incremental?: boolean } } } | null | undefined): boolean =>
  !(project && project.ext && project.ext.F23 && project.ext.F23.incremental === false);

export function createCalcState({ now = () => Date.now() }: { now?: () => number } = {}): CalcStateStore {
  let st: CalcStateSnapshot = { status: 'idle', label: '', n: null, mode: null, touched: null, pct: 0, since: 0, cancel: null, last: null, lastFull: null, dirty: false, failed: null };
  const subs = new Set<() => void>();
  const set = (patch: Partial<CalcStateSnapshot>): void => {
    st = { ...st, ...patch };
    subs.forEach(f => { try { f(); } catch { /* a bad listener never breaks the others */ } });
  };
  return {
    get: () => st,
    begin: ({ label, n = null, cancel = null, mode = null, touched = null }) => set({ status: 'calculating', label, n, mode, touched, pct: 0, since: now(), cancel }),
    progress: (pct) => set({ pct }),
    end: () => set({ status: 'idle', cancel: null, pct: 0, mode: null, touched: null }),
    /** a calculation aborted (or an edit was refused because its CPM cannot be solved, e.g. a link cycle): the footer says so (red, the reason in `error`) until the next one finishes or the project is edited; the last good stamp stays */
    fail: ({ kind = 'cpm', at = now(), error = null } = {}) => set({ failed: { kind, at, error } }),
    cancel: () => { const f = st.cancel; if (f) f(); },
    /** a calculation finished: the last-run stamp, and the schedule is up to date */
    calculated: ({ kind, ms = null, n = null, at = now(), finish = null }) => set({ last: { kind, ms, n, at, mode: 'full', ...(finish ? { finish } : {}) }, failed: null, ...(kind === 'cpm' ? { lastFull: { ms, n, at } } : {}), dirty: false }),
    /** the project was edited: with auto-recalc the CPM re-ran (stamp it), without it the footer says edited until the next calculation */
    edited: ({ autoRecalc, ms = null, n = null, at = now(), mode = 'full', touched = null }) => (autoRecalc
      ? set({ last: { kind: 'cpm', ms, n, at, mode, ...(mode === 'incremental' ? { touched } : { edit: true }) }, ...(mode === 'full' ? { lastFull: { ms, n, at } } : {}), dirty: false, failed: null }) : set({ dirty: true, failed: null })),
    subscribe: (f) => { subs.add(f); return () => subs.delete(f); },
  };
}

export function indicatorModel(st: CalcStateSnapshot, { autoRecalc = true, incremental = true, now = Date.now() }: IndicatorModelOptions = {}): IndicatorModel {
  const kind: IndicatorModel['kind'] = st.status === 'calculating' ? 'calculating' : st.failed ? 'aborted' : st.dirty && !autoRecalc ? 'edited' : 'idle';
  return { kind, last: st.last, lastFull: st.lastFull, incrOn: incremental, incrActive: incremental && autoRecalc, label: st.label, n: st.n, mode: st.mode, touched: st.touched, pct: st.pct, elapsedS: kind === 'calculating' ? Math.round((now - st.since) / 100) / 10 : 0, canCancel: kind === 'calculating' && !!st.cancel, dirty: !!st.dirty, failed: st.failed };
}

/** review stale-KPI: after an aborted calculation the KPIs keep the last good run; the note says so (null while nothing failed) */
export const staleNote = (st: CalcStateSnapshot | null | undefined, t: (key: string, params?: Record<string, unknown>) => string): string | null =>
  (st && st.failed ? t('ws.kpi.stale', { kind: (st.failed.kind || 'cpm').toUpperCase(), why: st.failed.error ? ': ' + st.failed.error : '' }) : null);

/** the app-wide instance the commands and the status bar share */
export const calcState: CalcStateStore = createCalcState();

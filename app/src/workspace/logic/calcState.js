// F25 footer calculation indicator: what the calculation engine is doing now and when it last ran. A tiny store (no React) that the commands write to
// (calcCommand: begin / progress / end, wsCommit: edited, a finished run: calculated) and the status bar reads.
//
//   createCalcState({ now })   -> { get, begin, progress, end, cancel, calculated, edited, subscribe }
//   indicatorModel(state, { autoRecalc, now })  -> { kind: 'idle' | 'calculating' | 'edited', last, label, n, elapsedS, pct, canCancel, dirty }
export function createCalcState({ now = () => Date.now() } = {}) {
  let st = { status: 'idle', label: '', n: null, pct: 0, since: 0, cancel: null, last: null, dirty: false };
  const subs = new Set();
  const set = (patch) => { st = { ...st, ...patch }; subs.forEach(f => { try { f(); } catch { /* a bad listener never breaks the others */ } }); };
  return {
    get: () => st,
    begin: ({ label, n = null, cancel = null }) => set({ status: 'calculating', label, n, pct: 0, since: now(), cancel }),
    progress: (pct) => set({ pct }),
    end: () => set({ status: 'idle', cancel: null, pct: 0 }),
    cancel: () => { const f = st.cancel; if (f) f(); },
    /** a calculation finished: the last-run stamp, and the schedule is up to date */
    calculated: ({ kind, ms = null, n = null, at = now() }) => set({ last: { kind, ms, n, at }, dirty: false }),
    /** the project was edited: with auto-recalc the CPM re-ran (stamp it), without it the footer says edited until the next calculation */
    edited: ({ autoRecalc, ms = null, n = null, at = now() }) => (autoRecalc ? set({ last: { kind: 'cpm', ms, n, at }, dirty: false }) : set({ dirty: true })),
    subscribe: (f) => { subs.add(f); return () => subs.delete(f); },
  };
}

export function indicatorModel(st, { autoRecalc = true, now = Date.now() } = {}) {
  const kind = st.status === 'calculating' ? 'calculating' : st.dirty && !autoRecalc ? 'edited' : 'idle';
  return { kind, last: st.last, label: st.label, n: st.n, pct: st.pct, elapsedS: kind === 'calculating' ? Math.round((now - st.since) / 100) / 10 : 0, canCancel: kind === 'calculating' && !!st.cancel, dirty: !!st.dirty };
}

/** the app-wide instance the commands and the status bar share */
export const calcState = createCalcState();

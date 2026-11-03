// Running jobs that are not tracked elsewhere (a levelling search, an import): a tiny store (no React) the activity centre's Running section,
// the status-bar bell and the progress toast read. A job with a cancel function gets a Cancel button; `at` is when it started, so the toast
// can wait 300 ms before it shows (U11 SP-UX-11-02). Pure JS, node-testable.
export function createJobs(clock = Date.now) {
  let list = [], ver = 0;
  const cancels = new Map(), subs = new Set();
  const emit = () => { ver++; subs.forEach(f => { try { f(); } catch { /* a bad listener never breaks the others */ } }); };
  return {
    list: () => list,
    start({ id, kind, label = '', cancel, session = null }) { // session: the Skedy session that started it (home-hub SES-007), else null
      if (cancel) cancels.set(id, cancel);
      list = [...list.filter(j => j.id !== id), { id, kind, label, pct: null, at: clock(), cancel: !!cancel, stopping: false, session }];
      emit();
    },
    update(id, patch) { if (list.some(j => j.id === id)) { list = list.map(j => (j.id === id ? { ...j, ...patch } : j)); emit(); } },
    done(id) { cancels.delete(id); if (list.some(j => j.id === id)) { list = list.filter(j => j.id !== id); emit(); } },
    cancel(id) {
      const f = cancels.get(id);
      if (!f) return false;
      list = list.map(j => (j.id === id ? { ...j, stopping: true } : j)); emit();
      try { f(); } catch { /* the job reports its own failure */ }
      return true;
    },
    subscribe(f) { subs.add(f); return () => subs.delete(f); },
    version: () => ver,
  };
}
export const jobs = createJobs();

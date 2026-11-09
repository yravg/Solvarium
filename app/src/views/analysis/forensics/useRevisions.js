import { useEffect, useMemo, useState } from 'react';
import { createStore } from '../../../projects/store.js';
import { prepChain, dataDateIso } from '../../../analysis/forensics/rev.js';
import { cache, loadRevisions, projectRevisions } from '../../../analysis/forensics/revisions.js';
export { loadRevisions };

// Revisions of the open project for the forensic screens: every saved version of the session
// project, oldest first, with the working state standing in for the open version.
// → { revs: [{ key, label, cutoff, file, project, startDate }], loading, open }
// project object → { cid, revs }: tab switches do not reload; a Save version (new open cutoff) does
// read-only: the saved versions of another project of the store (Compare's project select); null pid = none
export function useOtherProject(ctx, pid) {
  const [st, set] = useState({ revs: null, loading: false, projects: [], open: null });
  useEffect(() => {
    if (ctx.isDemo) return undefined;
    let dead = false;
    (async () => {
      try {
        const store = createStore({ E: ctx.E, fetchText: async () => '' });
        const projects = await store.projects();
        const ss = store.session(), open = ss ? ss.project_id : null;
        const p = pid != null && pid !== open && projects.find(x => x.id === pid);
        if (!dead) set({ revs: null, loading: !!p, projects, open });
        if (!p) return;
        const { revs, unreadable } = await projectRevisions(store, p, null, null, ctx.startDate);
        revs.unreadable = unreadable;
        if (!dead) set({ revs, loading: false, projects, open });
      } catch { if (!dead) set({ revs: null, loading: false, projects: [], open: null }); }
    })();
    return () => { dead = true; };
  }, [pid, ctx.isDemo]);
  return st;
}

export function useRevisions(ctx) {
  const [st, set] = useState(() => ({ revs: cache.get(ctx.project) || null, loading: !cache.has(ctx.project) }));
  useEffect(() => {
    if (ctx.isDemo || !ctx.project) return undefined;
    if (cache.has(ctx.project)) { set({ revs: cache.get(ctx.project), loading: false }); return undefined; }
    let dead = false;
    loadRevisions(ctx).then(revs => { if (!dead) set({ revs, loading: false }); });
    return () => { dead = true; };
  }, [ctx.project, ctx.isDemo, ctx.meta && ctx.meta.rev]); // a Save version while the screen is open changes meta.rev
  return st;
}

export const forgetRevisions = (project) => cache.delete(project);
export const primeRevisions = (project, revs) => cache.set(project, revs); // tests

export { tiaStoreFor, recordsFor, projectKey } from '../../../analysis/forensics/stores.js'; // the store lookups live there (CODE-09)

// solved revisions for the window screens; TIA proposals saved as versions are left out of the chain
export function usePrepped(ctx) {
  const { revs: raw, loading } = useRevisions(ctx);
  const { revs, skipped } = useMemo(() => { const c = prepChain((raw || []).filter(r => !r.tia)); return { revs: c.revs.map(p => ({ ...p, ddIso: dataDateIso(p) })), skipped: c.skipped }; }, [raw]);
  return { revs, raw: raw || [], loading, skipped };
}

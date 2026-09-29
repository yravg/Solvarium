import { useEffect, useMemo, useState } from 'react';
import { createStore } from '../../../projects/store.js';
import { prep, dataDateIso } from '../../../analysis/forensics/rev.js';
import { tr } from '../../../i18n/index.js';
import { tiaStore } from '../../../analysis/forensics/tia.js';

// Revisions of the open project for the forensic screens: every saved version of the session
// project, oldest first, with the working state standing in for the open version.
// → { revs: [{ key, label, cutoff, file, project, startDate }], loading, open }
const cache = new Map(); // project object → revs (tab switches do not reload)

// load (or reuse) the revisions of ctx.project; ctx needs { E, project, meta, startDate }. Also used by the main Agent tab.
export async function loadRevisions(ctx) {
  if (cache.has(ctx.project)) return cache.get(ctx.project);
  const current = { key: 'open', label: ctx.meta.rev && ctx.meta.rev !== '—' ? ctx.meta.rev : tr('forensics.open'), cutoff: null, file: ctx.meta.name, project: ctx.project, startDate: ctx.startDate };
  let revs = [current];
  const unreadable = []; // labels of saved versions whose data could not be loaded (screens say so instead of dropping them silently)
  try {
    const store = createStore({ E: ctx.E, fetchText: async () => '' });
    const s = store.session();
    const p = s && (await store.projects()).find(x => x.id === s.project_id);
    if (p) {
      const cuts = [...p.cutoffs].sort((a, b) => a.cutoff_date.localeCompare(b.cutoff_date) || a.ver - b.ver);
      revs = [];
      for (const c of cuts) {
        if (c.id === s.cutoff_id) { revs.push({ ...current, key: c.id, label: c.label, cutoff: c.cutoff_date, cid: c.id, pid: p.id }); continue; }
        try { const v = await store.loadVersion(c.id); revs.push({ key: c.id, label: c.label, cutoff: c.cutoff_date, cid: c.id, pid: p.id, tia: /^tia/.test(c.notes || ''), file: p.code + ' · ' + c.label, project: v.project, startDate: v.startDate || ctx.startDate }); } catch { unreadable.push(c.label); }
      }
      if (!revs.some(r => r.key === s.cutoff_id)) revs.push(current);
    }
  } catch { /* no store (private window): the open project alone */ }
  revs.unreadable = unreadable;
  cache.set(ctx.project, revs);
  return revs;
}

export function useRevisions(ctx) {
  const [st, set] = useState(() => ({ revs: cache.get(ctx.project) || null, loading: !cache.has(ctx.project) }));
  useEffect(() => {
    if (ctx.isDemo || !ctx.project) return undefined;
    if (cache.has(ctx.project)) { set({ revs: cache.get(ctx.project), loading: false }); return undefined; }
    let dead = false;
    loadRevisions(ctx).then(revs => { if (!dead) set({ revs, loading: false }); });
    return () => { dead = true; };
  }, [ctx.project, ctx.isDemo]);
  return st;
}

export const forgetRevisions = (project) => cache.delete(project);
export const primeRevisions = (project, revs) => cache.set(project, revs); // tests

// TIA events (with delay party tags) and analyses of the open project: records of the open store version
export function tiaStoreFor(ctx) {
  const key = projectKey(ctx);
  try { const s = createStore({ E: ctx.E, fetchText: async () => '' }), ss = s.session(); return tiaStore(key, { store: s, cid: ss && ss.cutoff_id }); } catch { return tiaStore(key); }
}

// key for per-project stores (EoT register, event library): the session project id, else the project name
export function projectKey(ctx) {
  if (ctx.isDemo) return 'demo';
  try { const s = createStore({ E: ctx.E, fetchText: async () => '' }).session(); if (s && s.project_id) return 'p' + s.project_id; } catch { /* no store */ }
  return 'n:' + (ctx.meta.name || 'project');
}

// solved revisions for the window screens; TIA proposals saved as versions are left out of the chain
export function usePrepped(ctx) {
  const { revs: raw, loading } = useRevisions(ctx);
  const revs = useMemo(() => (raw || []).filter(r => !r.tia).map(r => { try { const p = prep(r); return { ...p, ddIso: dataDateIso(p) }; } catch { return null; } }).filter(Boolean), [raw]);
  return { revs, raw: raw || [], loading };
}

import { useEffect, useMemo, useState } from 'react';
import { createStore } from '../../../projects/store.js';
import { prepChain, dataDateIso } from '../../../analysis/forensics/rev.js';
import { tr } from '../../../i18n/index.js';
import { tiaStore } from '../../../analysis/forensics/tia.js';

// Revisions of the open project for the forensic screens: every saved version of the session
// project, oldest first, with the working state standing in for the open version.
// → { revs: [{ key, label, cutoff, file, project, startDate }], loading, open }
// project object → { cid, revs }: tab switches do not reload; a Save version (new open cutoff) does
const entries = new Map();
const openCid = () => { try { const ss = createStore({ fetchText: async () => '' }).session(); return ss ? ss.cutoff_id : null; } catch { return null; } };
const cache = {
  has: (p) => entries.has(p) && entries.get(p).cid === openCid(),
  get: (p) => (cache.has(p) ? entries.get(p).revs : undefined),
  set: (p, revs) => entries.set(p, { cid: openCid(), revs }),
  delete: (p) => entries.delete(p),
};

// load (or reuse) the revisions of ctx.project; ctx needs { E, project, meta, startDate }. Also used by the main Agent tab.
export async function loadRevisions(ctx) {
  if (cache.has(ctx.project)) return cache.get(ctx.project);
  const current = { key: 'open', label: ctx.meta.rev && ctx.meta.rev !== '—' ? ctx.meta.rev : tr('forensics.open'), cutoff: null, file: ctx.meta.name, project: ctx.project, startDate: ctx.startDate };
  let revs = [current], unreadable = [];
  try {
    const store = createStore({ E: ctx.E, fetchText: async () => '' });
    const s = store.session();
    const p = s && (await store.projects()).find(x => x.id === s.project_id);
    if (p) {
      ({ revs, unreadable } = await projectRevisions(store, p, s.cutoff_id, current, ctx.startDate));
      if (!revs.some(r => r.key === s.cutoff_id)) revs.push(current);
    }
  } catch { /* no store (private window): the open project alone */ }
  revs.unreadable = unreadable;
  cache.set(ctx.project, revs);
  return revs;
}

// every saved version of project p, oldest first; the open cutoff (if any) is the working state `current`.
// unreadable = labels of versions whose data could not be loaded (screens say so instead of dropping them silently)
async function projectRevisions(store, p, openCid, current, startDate) {
  const cuts = [...p.cutoffs].sort((a, b) => a.cutoff_date.localeCompare(b.cutoff_date) || a.ver - b.ver);
  const revs = [], unreadable = [];
  for (const c of cuts) {
    if (current && c.id === openCid) { revs.push({ ...current, key: c.id, label: c.label, cutoff: c.cutoff_date, cid: c.id, pid: p.id }); continue; }
    try { const v = await store.loadVersion(c.id); revs.push({ key: c.id, label: c.label, cutoff: c.cutoff_date, cid: c.id, pid: p.id, tia: /^tia/.test(c.notes || ''), file: p.code + ' · ' + c.label, project: v.project, startDate: v.startDate || startDate }); } catch { unreadable.push(c.label); }
  }
  return { revs, unreadable };
}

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

// TIA events (with delay party tags) and analyses of the open project: records of the open store version
export function tiaStoreFor(ctx) {
  const key = projectKey(ctx);
  try { const s = createStore({ E: ctx.E, fetchText: async () => '' }), ss = s.session(); return tiaStore(key, { store: s, cid: ss && ss.cutoff_id }); } catch { return tiaStore(key); }
}

// the Projects store and the open version for records of a real project (monthly periods), else null
export function recordsFor(ctx) {
  if (ctx.isDemo) return null;
  try { const s = createStore({ E: ctx.E, fetchText: async () => '' }), ss = s.session(); return ss && ss.cutoff_id ? { store: s, cid: ss.cutoff_id } : null; } catch { return null; }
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
  const { revs, skipped } = useMemo(() => { const c = prepChain((raw || []).filter(r => !r.tia)); return { revs: c.revs.map(p => ({ ...p, ddIso: dataDateIso(p) })), skipped: c.skipped }; }, [raw]);
  return { revs, raw: raw || [], loading, skipped };
}

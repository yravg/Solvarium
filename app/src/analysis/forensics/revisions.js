// Revisions of the open project (no React): every saved version of the session project, oldest first, with the working state
// standing in for the open version. Moved out of views/analysis/forensics/useRevisions.js so agent/ modules can read it (layering).
// → [{ key, label, cutoff, file, project, startDate }] with .unreadable; cache keyed by project object and the open cutoff id.
import { appStore } from '../../projects/appStore.js';
import { tr } from '../../i18n/index.js';
import { bestEffort } from '../../util/safe.js';

const entries = new Map();
const openCid = () => { try { const ss = appStore().session(); return ss ? ss.cutoff_id : null; } catch { return null; } };
export const cache = {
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
    const store = appStore(ctx.E);
    const s = store.session();
    const p = s && (await store.projects()).find(x => x.id === s.project_id);
    if (p) {
      ({ revs, unreadable } = await projectRevisions(store, p, s.cutoff_id, current, ctx.startDate));
      if (!revs.some(r => r.key === s.cutoff_id)) revs.push(current);
    }
  } catch (e) { bestEffort('no store (private window): the open project alone')(e); }
  revs.unreadable = unreadable;
  cache.set(ctx.project, revs);
  return revs;
}

// every saved version of project p, oldest first; the open cutoff (if any) is the working state `current`.
// unreadable = labels of versions whose data could not be loaded (screens say so instead of dropping them silently)
export async function projectRevisions(store, p, openCid, current, startDate) {
  const cuts = [...p.cutoffs].sort((a, b) => a.cutoff_date.localeCompare(b.cutoff_date) || a.ver - b.ver);
  const revs = [], unreadable = [];
  for (const c of cuts) {
    if (current && c.id === openCid) { revs.push({ ...current, key: c.id, label: c.label, cutoff: c.cutoff_date, cid: c.id, pid: p.id, ver: c.ver, code: p.code }); continue; }
    try { const v = await store.loadVersion(c.id); revs.push({ key: c.id, label: c.label, cutoff: c.cutoff_date, cid: c.id, pid: p.id, ver: c.ver, code: p.code, tia: /^tia/.test(c.notes || ''), file: p.code + ' · ' + c.label, project: v.project, startDate: v.startDate || startDate }); } catch { unreadable.push(c.label); }
  }
  return { revs, unreadable };
}

export function defaultPair(revs, baseline) { // Compare's first pair [base, cmp]: base = the baseline version (ext.F23.baseline) when older than the latest, else the one before; cmp = the latest
  const n = revs.length, last = Math.max(0, n - 1);
  const b = baseline && baseline.version ? revs.findIndex(r => r.ver != null && String(r.ver) === String(baseline.version) && (!baseline.code || !r.code || baseline.code === r.code)) : -1;
  return [b >= 0 && b < last ? b : Math.max(0, n - 2), last];
}

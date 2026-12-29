// Revisions of the open project (no React): every saved version of the session project, oldest first, with the working state
// standing in for the open version. Moved out of views/analysis/forensics/useRevisions.ts so agent/ modules can read it (layering).
// → [{ key, label, cutoff, file, project, startDate }] with .unreadable; cache keyed by project object and the open cutoff id.
import { appStore } from '../../projects/appStore.ts';
import { tr } from '../../i18n/index.ts';
import { bestEffort } from '../../util/safe.ts';

export interface RevisionEntry {
  key: string;
  label: string;
  cutoff: string | null;
  cid?: string;
  pid?: string;
  ver?: number;
  code?: string;
  tia?: boolean;
  file: string;
  project: unknown;
  startDate: string;
}

export type RevisionList = RevisionEntry[] & { unreadable?: string[] };

export interface RevisionsContext {
  E?: unknown;
  project: unknown;
  meta: { rev?: string; name: string };
  startDate: string;
}

export interface ProjectCutoffSummary {
  id: string;
  label: string;
  cutoff_date: string;
  ver: number;
  notes?: string;
}

export interface StoredProjectSummary {
  id: string;
  code: string;
  cutoffs: ProjectCutoffSummary[];
}

export interface RevisionStoreLike {
  session: () => { project_id?: string; cutoff_id?: string | null } | null;
  projects: () => Promise<StoredProjectSummary[]>;
  loadVersion: (cid: string) => Promise<{ project: unknown; startDate?: string }>;
}

export interface BaselineRef {
  version?: string | number | null;
  code?: string | null;
}

interface CacheBucket {
  cid: string | null;
  revs: RevisionList;
}

const entries = new Map<unknown, CacheBucket>();
const openCid = (): string | null => { try { const ss = appStore().session(); return ss ? ss.cutoff_id : null; } catch { return null; } };
export const cache = {
  has: (p: unknown): boolean => entries.has(p) && entries.get(p)!.cid === openCid(),
  get: (p: unknown): RevisionList | undefined => (cache.has(p) ? entries.get(p)!.revs : undefined),
  set: (p: unknown, revs: RevisionList): Map<unknown, CacheBucket> => entries.set(p, { cid: openCid(), revs }),
  delete: (p: unknown): boolean => entries.delete(p),
};

// load (or reuse) the revisions of ctx.project; ctx needs { E, project, meta, startDate }. Also used by the main Agent tab.
export async function loadRevisions(ctx: RevisionsContext): Promise<RevisionList> {
  if (cache.has(ctx.project)) return cache.get(ctx.project)!;
  const current: RevisionEntry = { key: 'open', label: ctx.meta.rev && ctx.meta.rev !== '—' ? ctx.meta.rev : tr('forensics.open'), cutoff: null, file: ctx.meta.name, project: ctx.project, startDate: ctx.startDate };
  let revs: RevisionList = [current], unreadable: string[] = [];
  try {
    const store = appStore(ctx.E) as RevisionStoreLike;
    const s = store.session();
    const p = s && (await store.projects()).find(x => x.id === s.project_id);
    if (p) {
      ({ revs, unreadable } = await projectRevisions(store, p, s?.cutoff_id ?? null, current, ctx.startDate));
      if (!revs.some(r => r.key === s?.cutoff_id)) revs.push(current);
    }
  } catch (e) { bestEffort('no store (private window): the open project alone')(e); }
  revs.unreadable = unreadable;
  cache.set(ctx.project, revs);
  return revs;
}

// every saved version of project p, oldest first; the open cutoff (if any) is the working state `current`.
// unreadable = labels of versions whose data could not be loaded (screens say so instead of dropping them silently)
export interface CurrentRevisionInput {
  key?: string;
  label?: string;
  cutoff?: string | null;
  file?: string;
  project: unknown;
  startDate: string;
}

export async function projectRevisions(
  store: RevisionStoreLike,
  p: StoredProjectSummary,
  openCutoffId: string | null | undefined,
  current: CurrentRevisionInput | null | undefined,
  startDate: string,
): Promise<{ revs: RevisionList; unreadable: string[] }> {
  const cuts = [...p.cutoffs].sort((a, b) => a.cutoff_date.localeCompare(b.cutoff_date) || a.ver - b.ver);
  const revs: RevisionList = [], unreadable: string[] = [];
  for (const c of cuts) {
    if (current && c.id === openCutoffId) { revs.push({ file: p.code + ' · ' + c.label, ...current, key: c.id, label: c.label, cutoff: c.cutoff_date, cid: c.id, pid: p.id, ver: c.ver, code: p.code }); continue; }
    try { const v = await store.loadVersion(c.id); revs.push({ key: c.id, label: c.label, cutoff: c.cutoff_date, cid: c.id, pid: p.id, ver: c.ver, code: p.code, tia: /^tia/.test(c.notes || ''), file: p.code + ' · ' + c.label, project: v.project, startDate: v.startDate || startDate }); } catch { unreadable.push(c.label); }
  }
  return { revs, unreadable };
}

export function defaultPair(revs: RevisionEntry[], baseline?: BaselineRef | null): [number, number] { // Compare's first pair [base, cmp]: base = the baseline version (ext.F23.baseline) when older than the latest, else the one before; cmp = the latest
  const n = revs.length, last = Math.max(0, n - 1);
  const b = baseline && baseline.version ? revs.findIndex(r => r.ver != null && String(r.ver) === String(baseline.version) && (!baseline.code || !r.code || baseline.code === r.code)) : -1;
  return [b >= 0 && b < last ? b : Math.max(0, n - 2), last];
}

// Parent proposal on import (PRD US-EN01): a project is a library record the user creates once and every imported
// file is a revision of it. proj_short_name changes every month in real files (R518 -> R519-6 -> R521), so the
// parent is proposed by activity-ID overlap (task_code) against the latest version of each library project, and the
// user confirms: "3,832 of 3,919 IDs shared". Revisions, updates and baselines never take a slot.
import { latestCutoff } from './store.js';

export const OVERLAP_MIN = 0.6;  // share of the larger ID set that both files hold
export const MIN_SHARED = 3;     // a handful of generic IDs ('A1000') is not evidence of the same project
const LOAD_MAX = 8;              // library projects whose latest version is read for one import

/** IDs held by both sets. total = the larger set, so a small export of a big project does not look like a revision of it. */
export function idOverlap(a, b) {
  const A = a instanceof Set ? a : new Set(a), B = b instanceof Set ? b : new Set(b);
  const [small, big] = A.size <= B.size ? [A, B] : [B, A];
  let shared = 0;
  for (const id of small) if (big.has(id)) shared++;
  const total = Math.max(A.size, B.size);
  return { shared, total, ratio: total ? shared / total : 0, nNew: A.size, nOld: B.size };
}

// ids of an engine project: the activity id is the P6 task_code on an XER import
export const idsOf = (project) => new Set(((project && project.activities) || []).map(a => String(a.id)));

// why a parent cannot take the file: 'archived' (un-archive first) | 'read-only' (beyond the plan limit) | null
export const blockedReason = (p, readOnlyIds = []) => (p.archived_at ? 'archived' : readOnlyIds.includes(p.id) ? 'read-only' : null);

/**
 * The best parent for a file with these IDs, or null.
 * candidates: [{ project, cutoff, ids }] — each library project with its latest version's IDs.
 * → { project, cutoff, shared, total, ratio, next } next = the label the new version would get ('Update N').
 */
export function proposeParent(ids, candidates, { min = OVERLAP_MIN, minShared = MIN_SHARED } = {}) {
  let best = null;
  for (const c of candidates) {
    const o = idOverlap(ids, c.ids);
    if (o.shared < minShared || o.ratio < min) continue;
    if (!best || o.ratio > best.ratio || (o.ratio === best.ratio && o.shared > best.shared)) best = { project: c.project, cutoff: c.cutoff, ...o };
  }
  if (best) best.next = 'Update ' + (Math.max(0, ...(best.project.cutoffs || []).map(x => x.ver || 0)) + 1);
  return best;
}

/**
 * Read the latest version of the library's projects that could plausibly match (activity count within a factor of two;
 * demos, templates and tutorials never) and propose the parent. loadVersion(cid) → { project }.
 * opts.readOnlyIds: plan ids of read-only projects (from store.planStatus()), to flag a blocked parent.
 */
export async function findParent({ ids, rows, loadVersion, readOnlyIds = [], min, minShared }) {
  const n = ids.size;
  if (!n) return null;
  const cands = [];
  for (const p of rows || []) {
    if (p.kind === 'catalog' || p.kind === 'demo') continue;
    const c = latestCutoff(p);
    if (!c) continue;
    const m = c.activity_count || 0;
    if (m && (m > n * 2 || m < n / 2)) continue;
    cands.push({ p, c, d: Math.abs(m - n) });
  }
  cands.sort((x, y) => x.d - y.d);
  const loaded = [];
  for (const { p, c } of cands.slice(0, LOAD_MAX)) {
    try { loaded.push({ project: p, cutoff: c, ids: idsOf((await loadVersion(c.id)).project) }); } catch { /* an unreadable version cannot be a parent */ }
  }
  const best = proposeParent(ids, loaded, { min, minShared });
  return best ? { ...best, blocked: blockedReason(best.project, readOnlyIds) } : null;
}

export const newSchedmateId = () => 'sm-' + (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10));

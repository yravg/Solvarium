// WS-008 derived schedules: a schedule produced from another one (an optimised copy, a scenario kept as its own version, a generated
// what-if) records which source it came from and that source's content hash at that moment. The panel lists the derived schedules of the
// selected source; one whose source changed since is flagged Outdated. The hash is the logic hash (refBooks.projectHash: ids, names,
// durations, links, demand), so a view-only change does not outdate anything. Pure.
import { projectHash } from './refBooks.js';

export function derivedRecord(sourceId, sourceProject, { id, kind = 'derived', name = '' } = {}) {
  return { id: id || 'dv' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), kind, name, sourceId, sourceHash: projectHash(sourceProject), producedAt: Date.now() };
}
/** records whose source is `sourceId`, newest first, each with `outdated` against the source's current content */
export function derivedOf(records, sourceId, sourceProject) {
  const now = projectHash(sourceProject);
  return (records || []).filter(r => r.sourceId === sourceId).sort((a, b) => b.producedAt - a.producedAt).map(r => ({ ...r, outdated: r.sourceHash !== now }));
}
/** re-stamp a record after the user refreshed the derived schedule from the current source */
export const restamp = (record, sourceProject) => ({ ...record, sourceHash: projectHash(sourceProject), producedAt: Date.now() });

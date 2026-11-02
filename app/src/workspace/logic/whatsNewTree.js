// The New tab's feature tree: what each release changed, as a WBS. Release > area (the header group) > update > page, numbered 1, 1.1, 1.1.1, 1.1.1.1. Pure.
import { GROUPS, groupOf } from './headerNav.js';
import { CAT_GROUP } from './ribbon.js';

/** The header group an update belongs to, from its first page. A tab outside the groups (Projects) falls to Plan, as in the ribbon. */
export const areaOf = (entry, featureOf) => {
  const s = entry.steps[0];
  return (s.tab ? groupOf(s.tab) : CAT_GROUP[(featureOf(s.open) || {}).category]) || 'plan';
};

/** releases (already filtered) -> the tree; featureOf(id) gives a registry feature. Areas keep the header order. */
export function featureTree(releases, featureOf) {
  return releases.map((r, i) => {
    const code = String(i + 1), inArea = (id) => r.entries.filter(x => areaOf(x, featureOf) === id);
    const areas = GROUPS.map(g => g.id).filter(id => inArea(id).length).map((id, j) => {
      const ac = code + '.' + (j + 1);
      return { id, code: ac, entries: inArea(id).map((x, k) => ({ ...x, code: ac + '.' + (k + 1), pages: x.steps.map((s, n) => ({ ...s, code: ac + '.' + (k + 1) + '.' + (n + 1) })) })) };
    });
    return { ...r, code, areas };
  });
}

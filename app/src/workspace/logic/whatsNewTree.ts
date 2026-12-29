// The New tab's feature tree: what each release changed, as a WBS. Release > area (the header group) > update > page, numbered 1, 1.1, 1.1.1, 1.1.1.1. Pure.
import { GROUPS, groupOf } from './headerNav.js';
import { CAT_GROUP } from './ribbon.ts';

export interface WhatsNewStep {
  tab?: string;
  open?: string;
  props?: unknown;
}

export interface WhatsNewEntry<S extends WhatsNewStep = WhatsNewStep> {
  steps: S[];
}

export interface WhatsNewRelease<E extends WhatsNewEntry = WhatsNewEntry> {
  entries: E[];
}

export interface WhatsNewAreaNode<E extends WhatsNewEntry = WhatsNewEntry> {
  id: string;
  code: string;
  entries: Array<E & { code: string; pages: Array<E['steps'][number] & { code: string }> }>;
}

export type WhatsNewFeatureLookup = (id?: string) => unknown;

/** The header group an update belongs to, from its first page. A tab outside the groups (Projects) falls to Plan, as in the ribbon. */
export const areaOf = (entry: WhatsNewEntry, featureOf: WhatsNewFeatureLookup): string => {
  const s = entry.steps[0];
  const feat = featureOf(s.open) as { category?: string } | null | undefined;
  const cat = (feat || {}).category;
  return (s.tab ? groupOf(s.tab) : (cat ? (CAT_GROUP as Record<string, string>)[cat] : undefined)) || 'plan';
};

/** releases (already filtered) -> the tree; featureOf(id) gives a registry feature. Areas keep the header order. */
export function featureTree<T extends { entries: Array<{ steps: WhatsNewStep[] }> }>(releases: T[], featureOf: WhatsNewFeatureLookup): Array<T & { code: string; areas: WhatsNewAreaNode<T['entries'][number]>[] }> {
  return releases.map((r, i) => {
    const code = String(i + 1), inArea = (id: string) => r.entries.filter(x => areaOf(x, featureOf) === id);
    const areas: WhatsNewAreaNode<T['entries'][number]>[] = (GROUPS as Array<{ id: string }>).map(g => g.id).filter(id => inArea(id).length).map((id, j) => {
      const ac = code + '.' + (j + 1);
      return { id, code: ac, entries: inArea(id).map((x, k) => ({ ...x, code: ac + '.' + (k + 1), pages: x.steps.map((s, n) => ({ ...s, code: ac + '.' + (k + 1) + '.' + (n + 1) })) })) };
    });
    return { ...r, code, areas };
  });
}

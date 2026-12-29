// Tutorials gallery (F201): the rules of the screen over the workflow manifest (README.md beside this file). Pure: no React, no DOM.
// Tiers follow the PRD ranking (docs/requirements/workflows-100.prd.md). Test: scripts/test-tutorials-gallery.mjs.

export interface TutorialEntry {
  id: string;
  rank: number;
  title?: string;
  persona?: string;
  prompt?: string;
  outcome?: string;
  [key: string]: unknown;
}

export interface TutorialFilter {
  q?: string;
  tiers?: readonly string[];
}

export const TIERS = ['Top 5', 'Top 20', 'Top 50', '51-75', 'Last 25'] as const;
export const CLUSTERS = ['PLAN', 'UPDATE', 'CONTROL', 'CLAIMS', 'WORK'] as const;
export const OUTCOMES = ['answer', 'proposal', 'draft', 'window'] as const;

export const tierOf = (rank: number): (typeof TIERS)[number] => (rank <= 5 ? TIERS[0] : rank <= 20 ? TIERS[1] : rank <= 50 ? TIERS[2] : rank <= 75 ? TIERS[3] : TIERS[4]);
export const clusterOf = (e?: { id?: string } | null): string => String((e && e.id) || '').split('-')[0];

export function filterEntries<T extends TutorialEntry>(entries: readonly T[], { q = '', tiers = [] }: TutorialFilter = {}): T[] {
  const words = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  return entries
    .filter(e => !tiers.length || tiers.includes(tierOf(e.rank)))
    .filter(e => { const hay = [e.title, e.persona, e.prompt, e.id].join(' ').toLowerCase(); return words.every(w => hay.includes(w)); })
    .sort((a, b) => a.rank - b.rank);
}

export const groupByCluster = <T extends TutorialEntry>(entries: readonly T[]): Array<{ cluster: (typeof CLUSTERS)[number]; items: T[] }> => CLUSTERS.map(cluster => ({ cluster, items: entries.filter(e => clusterOf(e) === cluster) })).filter(g => g.items.length > 0);

export const videoPath = (e: Pick<TutorialEntry, 'rank' | 'id'>, base = '/'): string => base.replace(/\/?$/, '/') + 'tutorials/videos/' + e.rank + '-' + e.id + '.mp4';

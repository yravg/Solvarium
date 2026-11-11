// Tutorials gallery (F201): the rules of the screen over the workflow manifest (README.md beside this file). Pure: no React, no DOM.
// Tiers follow the PRD ranking (docs/requirements/workflows-100.prd.md). Test: scripts/test-tutorials-gallery.mjs.

export const TIERS = ['Top 5', 'Top 20', 'Top 50', '51-75', 'Last 25'];
export const CLUSTERS = ['PLAN', 'UPDATE', 'CONTROL', 'CLAIMS', 'WORK'];
export const OUTCOMES = ['answer', 'proposal', 'draft', 'window'];

export const tierOf = (rank) => (rank <= 5 ? TIERS[0] : rank <= 20 ? TIERS[1] : rank <= 50 ? TIERS[2] : rank <= 75 ? TIERS[3] : TIERS[4]);
export const clusterOf = (e) => String((e && e.id) || '').split('-')[0];

/** Entries matching every word of `q` (title, persona, prompt, id) and one of `tiers` (none picked: every tier), by rank. */
export function filterEntries(entries, { q = '', tiers = [] } = {}) {
  const words = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  return entries
    .filter(e => !tiers.length || tiers.includes(tierOf(e.rank)))
    .filter(e => { const hay = [e.title, e.persona, e.prompt, e.id].join(' ').toLowerCase(); return words.every(w => hay.includes(w)); })
    .sort((a, b) => a.rank - b.rank);
}

/** [{ cluster, items }] in CLUSTERS order; a cluster with no entry is left out. Items keep their order. */
export const groupByCluster = (entries) => CLUSTERS.map(cluster => ({ cluster, items: entries.filter(e => clusterOf(e) === cluster) })).filter(g => g.items.length);

/** The recorded walk-through of an entry (app/public/tutorials/videos, scripts/record-tutorials.mjs). */
export const videoPath = (e, base = '/') => base.replace(/\/?$/, '/') + 'tutorials/videos/' + e.rank + '-' + e.id + '.mp4';

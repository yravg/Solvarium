// Tutorials gallery (F201, app/src/tutorials/README.md): the pure rules of the gallery in tutorials/gallery.js. The manifest's own
// completeness (100 entries, PRD ranking, sample files) is test-tutorial-manifest.mjs; this suite holds what the screen does with it:
// tier of a rank, search, tier filter, cluster groups in a fixed order, the video path, the stage strings each entry must carry.
// Run from app/: node scripts/test-tutorials-gallery.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as G from '../src/tutorials/gallery.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

// tiers follow the PRD ranking (docs/requirements/workflows-100.prd.md): Top 5 (1-5), Top 20 (6-20), Top 50 (21-50), 51-75, Last 25 (76-100)
eq(G.TIERS, ['Top 5', 'Top 20', 'Top 50', '51-75', 'Last 25'], 'five tiers in ranking order');
eq([1, 5, 6, 20, 21, 50, 51, 75, 76, 100].map(G.tierOf), ['Top 5', 'Top 5', 'Top 20', 'Top 20', 'Top 50', 'Top 50', '51-75', '51-75', 'Last 25', 'Last 25'], 'tier of a rank at every boundary');
eq(G.CLUSTERS, ['PLAN', 'UPDATE', 'CONTROL', 'CLAIMS', 'WORK'], 'five clusters, in the PRD order');
eq(G.clusterOf({ id: 'CLAIMS-14' }), 'CLAIMS', 'cluster from the id prefix');

const E = [
  { rank: 21, id: 'CLAIMS-04', title: 'Contract notice and time-bar watch', persona: 'contract administrator', prompt: 'Which notices are due?' },
  { rank: 1, id: 'UPDATE-02', title: 'Weekly progress from the site Excel sheet', persona: 'site planner', prompt: 'Update progress from this sheet' },
  { rank: 80, id: 'WORK-12', title: 'Share a read-only view', persona: 'planner sharing with PM', prompt: 'Share this schedule read only' },
  { rank: 7, id: 'UPDATE-05', title: 'Variance against the baseline', persona: 'planning engineer', prompt: 'Which activities slipped?' },
];
eq(G.filterEntries(E, {}).map(e => e.rank), [1, 7, 21, 80], 'no filter: every entry, by rank');
eq(G.filterEntries(E, { tiers: ['Top 20'] }).map(e => e.id), ['UPDATE-05'], 'tier filter keeps its own ranks only (Top 20 is 6-20, not 1-20)');
eq(G.filterEntries(E, { tiers: ['Top 5', 'Last 25'] }).map(e => e.id), ['UPDATE-02', 'WORK-12'], 'several tiers picked: any of them');
eq(G.filterEntries(E, { tiers: [] }).length, 4, 'no tier picked is no filter');
eq(G.filterEntries(E, { q: 'SLIPPED' }).map(e => e.id), ['UPDATE-05'], 'search is case-insensitive and reads the prompt');
eq(G.filterEntries(E, { q: 'site planner' }).map(e => e.id), ['UPDATE-02'], 'search reads the persona');
eq(G.filterEntries(E, { q: 'work-12' }).map(e => e.id), ['WORK-12'], 'search reads the id');
eq(G.filterEntries(E, { q: '  baseline   variance ' }).map(e => e.id), ['UPDATE-05'], 'every word must match, in any order, spaces trimmed');
eq(G.filterEntries(E, { q: 'zzqx' }), [], 'no match: empty');
eq(G.filterEntries(E, { q: 'progress', tiers: ['Top 50'] }), [], 'search and tier together');

const groups = G.groupByCluster(G.filterEntries(E, {}));
eq(groups.map(g => g.cluster), ['UPDATE', 'CLAIMS', 'WORK'], 'groups in cluster order, empty clusters left out');
eq(groups[0].items.map(e => e.rank), [1, 7], 'a group keeps the rank order');

eq(G.videoPath({ rank: 1, id: 'UPDATE-02' }), '/tutorials/videos/1-UPDATE-02.mp4', 'video path from rank and id');
eq(G.videoPath({ rank: 1, id: 'UPDATE-02' }, '/app/'), '/app/tutorials/videos/1-UPDATE-02.mp4', 'under a base path');

// every entry the gallery ships can be drawn: an outcome it knows and the stage strings it shows
const all = G.CLUSTERS.flatMap(c => JSON.parse(readFileSync(new URL('../src/tutorials/workflows/' + c + '.json', import.meta.url), 'utf8')));
ok(all.length > 0, 'the five cluster files load');
ok(new Set(all.map(e => e.id)).size === all.length && new Set(all.map(e => e.rank)).size === all.length, 'ids and ranks are unique');
for (const e of all) {
  ok(G.CLUSTERS.includes(G.clusterOf(e)), e.id + ': cluster prefix known');
  ok(G.OUTCOMES.includes(e.outcome), e.id + ': outcome is answer, proposal, draft or window');
  ok(['question', 'answer', 'payoff'].every(k => typeof (e.stage || {})[k] === 'string' && e.stage[k].trim()), e.id + ': stage has question, answer and payoff');
  ok(e.stage.file === undefined || (typeof e.stage.file === 'string' && e.stage.file.length <= 40), e.id + ': a stage file chip is a short name');
  ok(typeof e.prompt === 'string' && e.prompt.trim() && Array.isArray(e.steps) && e.steps.length, e.id + ': a prompt to try and steps to list');
  ok(e.tier === undefined || e.tier === G.tierOf(e.rank), e.id + ': stated tier matches the rank');
}

console.log('test-tutorials-gallery: ' + n + ' checks passed (' + all.length + ' entries)');

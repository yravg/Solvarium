// Group and Sort (P6 parity, Gantt settings "Rows" tab): the band tree of the activity table. Band name / code / both, group to a WBS
// level (deeper activities fold into that band), bands in the P6 tree order or alphabetically, empty WBS bands on request, the activities
// sorted inside their band, and the P6 band colours per level. Pure: the Gantt row builder (state/ganttView.js) draws what this returns.
import { levelOf, pathChain, wbsLabel, sortWbsPaths } from './filters.js';

/** P6's default "Font & Color" per WBS level: [band background, text]. Level 10 and deeper reuse the last one. */
export const P6_BANDS = [['#0000FF', '#FFFF00'], ['#80FF80', '#000000'], ['#FFFF00', '#0000FF'], ['#0000FF', '#FFFFFF'], ['#FF0000', '#FFFFFF'],
  ['#80FFFF', '#000000'], ['#FF80FF', '#000000'], ['#FFFF80', '#000000'], ['#000000', '#FFFFFF']];

/** The band text: WBS name, WBS code (the path joined by '.', as P6 shows it) or both; other structures show their key. */
export function bandLabel(project, key, gs) {
  if (gs.structure !== 'wbs') return key;
  const name = wbsLabel(project, key), code = String(key).split(' / ').join('.');
  return gs.groupShow === 'code' ? code : gs.groupShow === 'both' && code !== name ? code + '  ' + name : name;
}

/** { bg, ink } of a band at depth `level` (1 = top) when the P6 colours are on, else null. */
export const bandColor = (level, gs) => (gs.bandColors ? (([bg, ink]) => ({ bg, ink }))(P6_BANDS[Math.min(P6_BANDS.length, Math.max(1, level)) - 1]) : null);

/**
 * The band tree. acts in table order; keyOf(a) = the group key (groupKeyOf); sortIn(list) = the activities of one band in display order (or null).
 * Returns { nodes: Map(key -> { key, level, all, own, parent }), order: [keys, siblings in display order] }.
 */
export function bandTree(project, acts, gs, keyOf, sortIn) {
  const wbs = gs.structure === 'wbs', cut = (k) => (wbs && gs.groupToLevel ? String(k).split(' / ').slice(0, gs.groupToLevel).join(' / ') : k);
  const nodes = new Map(), order = [];
  const ensure = (key) => { if (!nodes.has(key)) { nodes.set(key, { key, level: wbs ? levelOf(key) : 1, all: [], own: [], parent: null }); order.push(key); } return nodes.get(key); };
  const chainOf = (leaf) => { const chain = wbs ? pathChain(leaf) : [leaf]; chain.forEach((k, i) => { const n = ensure(k); if (i) n.parent = chain[i - 1]; }); return chain; };
  for (const a of acts) {
    const leaf = cut(keyOf(a)), chain = chainOf(leaf);
    for (const k of chain) nodes.get(k).all.push(a);
    nodes.get(leaf).own.push(a);
  }
  // Hide if empty off: every WBS node of the import shows, activities or not (within the group-to level)
  if (wbs && gs.groupHideEmpty === false && project && project.wbsOrder) for (const k of project.wbsOrder) if (cut(k) === k) chainOf(k);
  if (sortIn) for (const n of nodes.values()) if (n.own.length > 1) n.own = sortIn(n.own);
  const sorted = gs.groupAlpha
    ? order.map((k, i) => [k, i, bandLabel(project, k, gs)]).sort((x, y) => x[2].localeCompare(y[2], undefined, { numeric: true }) || x[1] - y[1]).map(x => x[0])
    : wbs ? sortWbsPaths(project, order) : order;
  return { nodes, order: sorted };
}

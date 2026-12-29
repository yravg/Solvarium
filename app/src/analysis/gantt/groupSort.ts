// Group and Sort (P6 parity, Gantt settings "Rows" tab): the band tree of the activity table. Band name / code / both, group to a WBS
// level (deeper activities fold into that band), bands in the P6 tree order or alphabetically, empty WBS bands on request, the activities
// sorted inside their band, and the P6 band colours per level. Pure: the Gantt row builder (state/ganttView.js) draws what this returns.
import { levelOf, pathChain, wbsLabel, sortWbsPaths } from './filters.ts';

export type BandColorPair = [string, string];

export interface BandColorSpec {
  bg: string;
  ink: string;
  level?: number;
}

export interface GroupSortSettings {
  structure?: string;
  groupShow?: 'name' | 'code' | 'both' | string;
  bandColors?: boolean;
  bandPalette?: 'classic' | 'pastel' | 'p6' | string;
  groupToLevel?: number | null;
  groupHideEmpty?: boolean;
  groupAlpha?: boolean;
  groupPageBreak?: boolean;
}

export interface BandTreeNode<T = unknown> {
  key: string;
  level: number;
  all: T[];
  own: T[];
  parent: string | null;
  pageBreak?: boolean;
}

export interface BandTreeResult<T = unknown> {
  nodes: Map<string, BandTreeNode<T>>;
  order: string[];
}

export interface GroupSortProject {
  wbsOrder?: string[];
  [key: string]: unknown;
}

/** P6's default "Font & Color" per WBS level: [band background, text]. Level 10 and deeper reuse the last one. */
export const P6_BANDS: BandColorPair[] = [['#0000FF', '#FFFF00'], ['#80FF80', '#000000'], ['#FFFF00', '#0000FF'], ['#0000FF', '#FFFFFF'], ['#FF0000', '#FFFFFF'],
  ['#80FFFF', '#000000'], ['#FF80FF', '#000000'], ['#FFFF80', '#000000'], ['#000000', '#FFFFFF']];
/** Classic WBS pastels (P6BP-153). Level 6 and deeper reuse the last one. Ink stays dark so the name reads. */
export const P6_PASTEL: BandColorPair[] = [['#D0FFD0', '#171717'], ['#D0FFFF', '#171717'], ['#D0D0FF', '#171717'], ['#FFD0FF', '#171717'], ['#FFFFD0', '#171717']];
export const P6_CLASSIC_BANDS: BandColorPair[] = [['#1B3B6F', '#FFFFFF'], ['#2E5B88', '#FFFFFF'], ['#D6EEF8', '#0F2942'], ['#D9F2E1', '#10331D'], ['#FCF3C6', '#3B2E00']];
export const classicWbsBand = (level: number): BandColorSpec & { level: number } => {
  const idx = Math.min(P6_CLASSIC_BANDS.length - 1, Math.max(0, Number(level) || 0));
  const [bg, ink] = P6_CLASSIC_BANDS[idx];
  return { bg, ink, level: idx };
};

/** The band text: WBS name, WBS code (the path joined by '.', as P6 shows it) or both; other structures show their key. */
export function bandLabel(project: GroupSortProject | null | undefined, key: string, gs: GroupSortSettings): string {
  if (gs.structure !== 'wbs') return key;
  const name: string = wbsLabel(project, key), code = String(key).split(' / ').join('.');
  return gs.groupShow === 'code' ? code : gs.groupShow === 'both' && code !== name ? code + '  ' + name : name;
}

/** { bg, ink } of a band at depth `level` (1 = top) when the P6 colours are on, else null. */
export const bandColor = (level: number, gs: GroupSortSettings): BandColorSpec | null => {
  if (!gs.bandColors) return null;
  if (gs.bandPalette === 'classic') return classicWbsBand(Math.max(1, Number(level) || 1));
  const pal = gs.bandPalette === 'pastel' ? P6_PASTEL : P6_BANDS;
  const [bg, ink] = pal[Math.min(pal.length, Math.max(1, level)) - 1];
  return { bg, ink };
};

/**
 * The band tree. acts in table order; keyOf(a) = the group key (groupKeyOf); sortIn(list) = the activities of one band in display order (or null).
 * Returns { nodes: Map(key -> { key, level, all, own, parent }), order: [keys, siblings in display order] }.
 */
export function bandTree<T>(
  project: GroupSortProject | null | undefined,
  acts: T[],
  gs: GroupSortSettings,
  keyOf: (a: T) => string,
  sortIn?: ((list: T[]) => T[]) | null,
): BandTreeResult<T> {
  const wbs = gs.structure === 'wbs';
  const cut = (k: string): string => (wbs && gs.groupToLevel ? String(k).split(' / ').slice(0, gs.groupToLevel).join(' / ') : k);
  const nodes = new Map<string, BandTreeNode<T>>(), order: string[] = [];
  const ensure = (key: string): BandTreeNode<T> => {
    if (!nodes.has(key)) { nodes.set(key, { key, level: wbs ? levelOf(key) : 1, all: [], own: [], parent: null }); order.push(key); }
    return nodes.get(key)!;
  };
  const chainOf = (leaf: string): string[] => {
    const chain: string[] = wbs ? pathChain(leaf) : [leaf];
    chain.forEach((k, i) => { const n = ensure(k); if (i) n.parent = chain[i - 1]; });
    return chain;
  };
  for (const a of acts) {
    const leaf = cut(keyOf(a)), chain = chainOf(leaf);
    for (const k of chain) nodes.get(k)!.all.push(a);
    nodes.get(leaf)!.own.push(a);
  }
  // Hide if empty off: every WBS node of the import shows, activities or not (within the group-to level)
  if (wbs && gs.groupHideEmpty === false && project && project.wbsOrder) for (const k of project.wbsOrder) if (cut(k) === k) chainOf(k);
  if (sortIn) for (const n of nodes.values()) if (n.own.length > 1) n.own = sortIn(n.own);
  const sorted: string[] = gs.groupAlpha
    ? order.map((k, i) => [k, i, bandLabel(project, k, gs)] as const).sort((x, y) => x[2].localeCompare(y[2], undefined, { numeric: true }) || x[1] - y[1]).map(x => x[0])
    : wbs ? sortWbsPaths(project, order) : order;
  return { nodes, order: sorted };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function dateIntervalKey(dayOffset: number, startUtcMs: number, interval: 'month' | 'week' | string): string {
  const base = Number.isFinite(startUtcMs) ? startUtcMs : Date.UTC(2026, 10, 1);
  const dt = new Date(base + (Number(dayOffset) || 0) * 86400000);
  const y = dt.getUTCFullYear();
  if (interval === 'month') return `${MONTHS[dt.getUTCMonth()]} ${y}`;
  const jan1 = Date.UTC(y, 0, 1);
  const wk = Math.max(1, Math.min(53, Math.floor((dt.getTime() - jan1) / (7 * 86400000)) + 1));
  return `W${String(wk).padStart(2, '0')} ${y}`;
}

export function dateIntervalBandTree<T>(
  acts: T[] | null | undefined,
  dayOf: (a: T) => number,
  startUtcMs: number,
  interval: 'month' | 'week' | string,
  gs: GroupSortSettings | null | undefined,
  sortIn?: ((list: T[]) => T[]) | null,
): BandTreeResult<T> {
  const nodes = new Map<string, BandTreeNode<T>>();
  const order: string[] = [];
  const keyOrder = new Map<string, number>();
  for (const a of acts || []) {
    const day = Number(dayOf(a)) || 0;
    const key = dateIntervalKey(day, startUtcMs, interval);
    if (!nodes.has(key)) {
      nodes.set(key, { key, level: 1, all: [], own: [], parent: null, pageBreak: !!(gs && gs.groupPageBreak) });
      order.push(key);
      keyOrder.set(key, day);
    }
    const n = nodes.get(key)!;
    n.all.push(a);
    n.own.push(a);
  }
  if (sortIn) for (const n of nodes.values()) if (n.own.length > 1) n.own = sortIn(n.own);
  order.sort((a, b) => (keyOrder.get(a) || 0) - (keyOrder.get(b) || 0));
  return { nodes, order };
}

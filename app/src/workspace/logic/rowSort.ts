// Row sort of the Data tab (kept apart from filterMenu.js so the main bundle does not pull the filter engine): { key: 'id' | 'name' | 'dur', dir }.
export type DataSortKey = 'id' | 'name' | 'dur';
export interface DataSortSpec { key: string; dir?: 'asc' | 'desc' | string }
export const DATA_SORT: [DataSortKey, string][] = [['id', 'ID'], ['name', 'Activity'], ['dur', 'Duration']];
const nat = (a: unknown, b: unknown): number => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
/** Rows ordered by { key: 'id' | 'name' | 'dur', dir } or a list of them (F09 Then by: compared in order); stable; any other key (or none) keeps the initial order. */
export function sortRows<T extends Record<string, unknown>>(rows: T[], sort?: DataSortSpec | DataSortSpec[] | null): T[] {
  const raw = Array.isArray(sort) ? sort : (sort ? [sort] : []);
  const keys = raw.filter((s): s is DataSortSpec => Boolean(s) && DATA_SORT.some(([k]) => k === s.key));
  if (!keys.length) return rows;
  const cmp = (x: T, y: T): number => { for (const s of keys) { const d = (s.dir === 'desc' ? -1 : 1) * (s.key === 'dur' ? Number(x[s.key]) - Number(y[s.key]) : nat(x[s.key], y[s.key])); if (d) return d; } return 0; };
  return rows.map((r, i): [T, number] => [r, i]).sort((x, y) => cmp(x[0], y[0]) || x[1] - y[1]).map(x => x[0]);
}

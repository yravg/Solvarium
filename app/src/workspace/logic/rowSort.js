// Row sort of the Data tab (kept apart from filterMenu.js so the main bundle does not pull the filter engine): { key: 'id' | 'name' | 'dur', dir }.
export const DATA_SORT = [['id', 'ID'], ['name', 'Activity'], ['dur', 'Duration']];
const nat = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
/** Rows ordered by { key: 'id' | 'name' | 'dur', dir } or a list of them (F09 Then by: compared in order); stable; any other key (or none) keeps the initial order. */
export function sortRows(rows, sort) {
  const keys = [].concat(sort || []).filter(s => s && DATA_SORT.some(([k]) => k === s.key));
  if (!keys.length) return rows;
  const cmp = (x, y) => { for (const s of keys) { const d = (s.dir === 'desc' ? -1 : 1) * (s.key === 'dur' ? Number(x[s.key]) - Number(y[s.key]) : nat(x[s.key], y[s.key])); if (d) return d; } return 0; };
  return rows.map((r, i) => [r, i]).sort((x, y) => cmp(x[0], y[0]) || x[1] - y[1]).map(x => x[0]);
}

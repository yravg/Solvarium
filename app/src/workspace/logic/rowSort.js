// Row sort of the Data tab (kept apart from filterMenu.js so the main bundle does not pull the filter engine): { key: 'id' | 'name' | 'dur', dir }.
export const DATA_SORT = [['id', 'ID'], ['name', 'Activity'], ['dur', 'Duration']];
const nat = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
/** Rows ordered by { key: 'id' | 'name' | 'dur', dir }; stable; any other key (or none) keeps the initial order. */
export function sortRows(rows, sort) {
  if (!sort || !DATA_SORT.some(([k]) => k === sort.key)) return rows;
  const num = sort.key === 'dur', sign = sort.dir === 'desc' ? -1 : 1;
  return rows.map((r, i) => [r, i]).sort((x, y) => (sign * (num ? Number(x[0][sort.key]) - Number(y[0][sort.key]) : nat(x[0][sort.key], y[0][sort.key]))) || x[1] - y[1]).map(x => x[0]);
}

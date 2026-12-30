// Filters / Sort entry of the Gantt and Data toolbars (F24 on the real screens). Pure: the saved filters of the project with their row
// counts, the filter state the view bus carries (the same object F24's Apply builds), and the row sort the Data tab applies.
import { evalFilter, savedOf } from './filterBuilder.ts';

export interface SavedFilterRow {
  name: string;
  def: Record<string, unknown>;
  count: number;
  of: number;
}

export interface FilterBusChip {
  id: string;
  label: string;
}

export interface FilterBusState {
  ids: string[];
  links: unknown[] | null;
  chips: FilterBusChip[];
  def: Record<string, unknown>;
  label: string;
}

/** Sort keys of the Gantt table (state key of settings.sortKey, label) and the ones the Data tab rows carry. */
export { DATA_SORT } from './rowSort.ts';
export const GANTT_SORT: [string, string][] = [['id', 'ID'], ['name', 'Activity'], ['dur', 'Duration'], ['sd', 'Start'], ['fd', 'Finish'], ['tf', 'Total float']];

/** The project's saved filters with how many rows each shows: [{ name, def, count, of }]. */
export function savedRows(project: unknown, ctx?: Record<string, unknown>): SavedFilterRow[] {
  return (savedOf(project) as Array<{ name: string; def: Record<string, unknown> }>).map(s => { const r = evalFilter(project, s.def, ctx); return { name: s.name, def: s.def, count: r.count, of: r.of }; });
}
/** The 'filter' bus value of a definition ({ ids, links, chips, def, label }); null when the definition filters nothing. */
export function filterState(project: unknown, def: Record<string, unknown>, ctx?: Record<string, unknown>, label?: string): FilterBusState | null {
  const r = evalFilter(project, def, ctx);
  if (!r.active) return null;
  return { ids: [...r.ids], links: r.links ? [...r.links] : null, chips: [{ id: 'f', label: (label || 'Filter') + ' · ' + r.count + ' of ' + r.of }, ...(r.chips as FilterBusChip[]).filter(c => c.id !== 'value').map(c => ({ id: c.id, label: c.label }))], def, label: label || (def.name as string) || 'Filter' };
}
export const hiddenCount = (filter: { ids?: unknown[] } | null | undefined, total: number): number => (filter && filter.ids ? Math.max(0, total - filter.ids.length) : 0);
export { sortRows } from './rowSort.ts';

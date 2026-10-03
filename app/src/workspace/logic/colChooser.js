// F06 "Select fields" of the Gantt column chooser: the group of every field, its Spider alternative name, and the search / group filter. Pure.
export const COL_GROUPS = { tf: 'reserves', tff: 'reserves', ff: 'reserves', sup: 'reserves', fxs: 'reserves', fxf: 'reserves', neg: 'reserves', drag: 'drag', acal: 'calendar', crit: 'crit', ctype: 'crit', rcf: 'level', dly: 'level', sig: 'signals' };
export const GROUP_ORDER = ['reserves', 'drag', 'crit', 'calendar', 'level', 'signals'];
// Spider's own field names (spiderFloats.js spiderExportFields), shown with "Show alternative names"
export const COL_ALT = { tf: 'Reserv / ReservD', tff: 'ReservFin', ff: 'f_FreeReserv', sup: 'ReservSuper', fxs: 'f_FlexStart', fxf: 'f_FlexFin', neg: 'ReservNeg', drag: 'f_DRAG', crit: 'f_Critical', ctype: 'f_CritType' };

/** items [{ key, label, title, alt, group }] -> the ones whose label, title, alternative name or key contains the query, in the chosen group (order kept) */
export function filterChooser(items, { query = '', group = '' } = {}) {
  const q = String(query || '').trim().toLowerCase().replace(/[\s_]+/g, '');
  const norm = (x) => String(x || '').toLowerCase().replace(/[\s_]+/g, '');
  return items.filter(it => (!group || it.group === group) && (!q || [it.label, it.title, it.alt, it.key].some(x => norm(x).includes(q))));
}

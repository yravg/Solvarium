// The c01 view state shared by the table (F09), the selector bar and layouts (F20), the filter builder (F24) and bulk editing (F26): one small
// in-memory store with subscribers (no React here; components/useBus.js is the hook). Windows are separate lazy chunks; this module is the one
// instance they share. What must survive a reload is persisted by its owner (table columns in api.prefs, layouts in the layout store, saved
// filters on the project).
//
//   keys  'table.<view>'   { cols: [{ id, w }], structure, level, collapsed, altNames }   the table's column set and structure (F09, F20 layouts)
//         'sort.<view>'    { key, dir, col }     sort of a table (F24, a header click); null = initial order
//         'filter'         { ids: [..] | null, chips: [{ id, label }], label, links: [..] | null }   the active row / link filter (F24)
//         'tableSel'       { view, ids: [..], key }   rows selected in the table and the current column (F26 acts on them)
//         'clip'           copied rows (bulkEdit.copyRows) for paste / paste at the same level
const state = new Map(), subs = new Set();
let rev = 0;
export const bus = {
  get: (k, d) => (state.has(k) ? state.get(k) : d),
  set(k, v) { if (v === undefined) state.delete(k); else state.set(k, v); rev++; for (const fn of [...subs]) { try { fn(k, v); } catch { /* a closed window */ } } },
  sub(fn) { subs.add(fn); return () => subs.delete(fn); },
  rev: () => rev,
  reset() { state.clear(); rev++; for (const fn of [...subs]) { try { fn('*'); } catch { /* ignore */ } } },
};

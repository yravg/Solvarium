// Three-way merge of two edited copies of one record (COL-001). Pure: projects/remoteStorage.js loads it when a save meets someone else's
// change, and the API server re-exports mergeEdits (server/collab.mjs).
//   mergeEdits(base, mine, theirs)        two edit sets { [id]: { field: value } } made on the same base -> { merged, conflicts }: disjoint
//                                         fields merge, the same field with two values is a listed conflict
//   merge3(base, mine, theirs, picks)     whole JSON values, the same rule at every level: an object merges field by field, a list of rows
//                                         with an id merges row by row, a JSON text inside a string (the project of a version payload) is
//                                         merged as its value, two lists that only grew at the end (a log) keep both tails.
//                                         -> { value, conflicts: [{ path, base, mine, theirs }], mine: [path], theirs: [path] }
//                                         A conflict keeps THEIR value until picks[path] === 'mine'; picks[path] === 'theirs' settles it.
//   mergeText(base, mine, theirs, picks)  the same on JSON texts -> { text, conflicts, mine, theirs }; a text that is not a JSON object is
//                                         one conflict at path '' (the whole record)

export type EditSet = Record<string, Record<string, unknown>>;

export interface EditConflict {
  id: string;
  field: string;
  base: unknown;
  mine: unknown;
  theirs: unknown;
}

export interface MergeEditsResult {
  merged: EditSet;
  conflicts: EditConflict[];
}

export type MergePick = 'mine' | 'theirs';
export type MergePicks = Record<string, MergePick>;

export interface MergeConflict {
  path: string;
  base: unknown;
  mine: unknown;
  theirs: unknown;
}

export interface Merge3Result {
  value: unknown;
  conflicts: MergeConflict[];
  mine: string[];
  theirs: string[];
}

export interface MergeTextResult {
  text: string;
  conflicts: MergeConflict[];
  mine: string[];
  theirs: string[];
}

interface MergeContext {
  picks: MergePicks;
  conflicts: MergeConflict[];
  mine: string[];
  theirs: string[];
}

/** base, mine, theirs: { [id]: { field: value } } (an edit set keyed by activity id). Returns { merged, conflicts }. */
export function mergeEdits(base: EditSet, mine: EditSet, theirs: EditSet): MergeEditsResult {
  const merged: EditSet = {}, conflicts: EditConflict[] = [];
  for (const id of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
    const a = mine[id] || {}, b = theirs[id] || {}, out: Record<string, unknown> = {};
    for (const f of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const inA = f in a, inB = f in b;
      if (inA && inB && JSON.stringify(a[f]) !== JSON.stringify(b[f])) conflicts.push({ id, field: f, base: (base[id] || {})[f], mine: a[f], theirs: b[f] });
      else out[f] = inA ? a[f] : b[f];
    }
    if (Object.keys(out).length) merged[id] = out;
  }
  return { merged, conflicts };
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const isRows = (v: unknown): v is Array<Record<string, any>> => Array.isArray(v) && v.every(x => isObj(x) && x.id != null) && new Set(v.map(x => String(x.id))).size === v.length;
const rowsOf = (v: Array<Record<string, any>> | null | undefined): Record<string, any> => Object.fromEntries((v || []).map(x => [String(x.id), x]));
const parsed = (s: unknown): Record<string, any> | undefined => { if (typeof s !== 'string' || s[0] !== '{') return undefined; try { return JSON.parse(s) as Record<string, any>; } catch { return undefined; } };
const kids = (v: unknown): Record<string, any> | undefined => (isObj(v) ? v : isRows(v) ? rowsOf(v) : parsed(v));
// the changed fields below one path, for the "what was merged" notice
function note(list: string[], b: unknown, x: unknown, path: string): void {
  const kb = kids(b), kx = kids(x);
  if (!kb || !kx) { list.push(path); return; }
  for (const k of new Set([...Object.keys(kb), ...Object.keys(kx)])) if (!same(kb[k], kx[k])) note(list, kb[k], kx[k], path ? path + '/' + k : k);
}
// what a log gained: x is the end of b (old rows may have dropped off the front) followed by new rows; null for any other change
const tail = (b: unknown[], x: unknown[]): unknown[] | null => {
  const had = new Set(b.map(i => JSON.stringify(i))), add = x.filter(i => !had.has(JSON.stringify(i))), rest = x.slice(0, x.length - add.length);
  return (rest.length || !b.length) && same(x.slice(rest.length), add) && same(b.slice(b.length - rest.length), rest) ? add : null;
};
const leaf = (b: unknown, m: unknown, t: unknown, path: string, c: MergeContext): unknown => { if (c.picks[path] === 'mine') return m; if (c.picks[path] !== 'theirs') c.conflicts.push({ path, base: b, mine: m, theirs: t }); return t; };

// the fields of one object (or the rows of one list, keyed by id): mergeEdits decides, a field both sides changed is merged one level down
function fields(b: Record<string, any>, m: Record<string, any>, t: Record<string, any>, path: string, c: MergeContext, rows: boolean): Record<string, any> {
  const edits = (x: Record<string, any>): Record<string, unknown> => { const e: Record<string, unknown> = {}; for (const k of new Set([...Object.keys(b), ...Object.keys(x)])) if (!same(b[k], x[k])) e[k] = x[k]; return e; };
  const em = edits(m), et = edits(t), r = mergeEdits({ o: b }, { o: em }, { o: et });
  const out: Record<string, any> = { ...b }, at = (k: string): string => (path ? path + '/' + k : k), set = (k: string, v: unknown): void => { if (v === undefined) delete out[k]; else out[k] = v; };
  for (const [k, v] of Object.entries(r.merged.o || {})) { set(k, v); if (!(k in et)) note(c.mine, b[k], v, at(k)); else if (!(k in em)) note(c.theirs, b[k], v, at(k)); }
  for (const { field: k } of r.conflicts) {
    if (k === 'updated_at' || k === 'next') set(k, m[k] > t[k] ? m[k] : t[k]); // a "last changed" stamp, a row counter: the higher one
    // one conflict for the whole row, never a mix of the two: two new rows under the same counter number (or both marked `added`) are two
    // different things, and a row one side marked `gone` was removed there while the other side changed it
    else set(k, rows && m[k] && t[k] && (!m[k].gone !== !t[k].gone || (!(k in b) && (typeof m[k].id === 'number' || (m[k].added && t[k].added))))
      ? leaf(b[k], m[k], t[k], at(k), c) : walk(b[k], m[k], t[k], at(k), c));
  }
  return out;
}

function walk(b: unknown, m: unknown, t: unknown, path: string, c: MergeContext): unknown {
  if (same(m, t)) return m;
  if (same(b, m)) { note(c.theirs, b, t, path); return t; }
  if (same(b, t)) { note(c.mine, b, m, path); return m; }
  if (isObj(m) && isObj(t)) return fields(isObj(b) ? b : {}, m, t, path, c, false);
  if (isRows(m) && isRows(t) && (b == null || isRows(b))) {
    const out = fields(rowsOf(b), rowsOf(m), rowsOf(t), path, c, true); // their order, then the rows only mine has
    return [...new Set([...t, ...m].map(x => String(x.id)))].filter(id => id in out).map(id => out[id]);
  }
  if (Array.isArray(b) && Array.isArray(m) && Array.isArray(t)) { const add = tail(b, m); if (add && tail(b, t)) return [...t, ...add]; }
  const pm = parsed(m), pt = parsed(t);
  if (pm && pt) return JSON.stringify(walk(parsed(b), pm, pt, path, c));
  return leaf(b, m, t, path, c);
}

export function merge3(base: unknown, mine: unknown, theirs: unknown, picks: MergePicks = {}): Merge3Result {
  const c: MergeContext = { picks, conflicts: [], mine: [], theirs: [] };
  return { value: walk(base, mine, theirs, '', c), conflicts: c.conflicts, mine: c.mine, theirs: c.theirs };
}

export function mergeText(base: string, mine: string, theirs: string, picks: MergePicks = {}): MergeTextResult {
  const pm = parsed(mine), pt = parsed(theirs);
  if (!pm || !pt) return { text: theirs, conflicts: [{ path: '', base, mine, theirs }], mine: [], theirs: [] };
  const r = merge3(parsed(base), pm, pt, picks);
  return { text: JSON.stringify(r.value), conflicts: r.conflicts, mine: r.mine, theirs: r.theirs };
}

// IFC / BIM 3D, B2 Selection Sets (board BM14; matrix BIM-020, BIM-021, BIM-130 to BIM-132, BIM-134), pure.
// Stored on the project as ext.F187.sets = [{ id, kind: 'folder' | 'set' | 'smart', name, desc, parent, guids, rules, sig, locked }]:
// a set keeps its elements by GlobalId (they survive a model update); a smart set also keeps its rules and re-sorts only when Update
// is pressed (auto refresh off, as the reference). sig = the model it was last sorted on; another model marks it "needs Update".
//   cleanSets(x)                       stored or imported value -> a valid list (unknown fields and kinds dropped, broken parents to the top)
//   addSet / editSet / removeSet / moveSet / copySets / pasteSets   the new list (moveSet refuses a folder into itself)
//   ruleIds(rules, { index, levels, find })   Promise of element ids: rules in order, Inclusive adds, Intersect keeps, Exclude removes
//   modelSig(index)                    a short signature of the model's GlobalIds
//   setTree(sets, index, sig)          the pane tree in the Building Explorer node shape ({ key, label, kind, ids, children }) + set fields
export const RULE_MODES = ['Inclusive', 'Intersect', 'Exclude'];
export const SET_FIELDS = ['Category', 'Buildings', 'Property'];
export const SET_OPS = [['contains', 'Contains'], ['equals', 'Equals'], ['starts', 'Starts With'], ['exists', 'Has Value']];
const KINDS = ['folder', 'set', 'smart'];
const str = (x, n = 200) => (typeof x === 'string' ? x.slice(0, n) : '');

function cleanRule(r) {
  if (!r || typeof r !== 'object') return null;
  const mode = RULE_MODES.includes(r.mode) ? r.mode : 'Inclusive', field = SET_FIELDS.includes(r.field) ? r.field : null;
  if (!field) return null;
  return { mode, field, value: str(r.value), prop: field === 'Property' ? str(r.prop) : '', op: field === 'Property' && SET_OPS.some(o => o[0] === r.op) ? r.op : 'equals' };
}

export function cleanSets(x) {
  const list = (Array.isArray(x) ? x : []).filter(s => s && typeof s === 'object' && typeof s.id === 'string' && s.id && KINDS.includes(s.kind)).slice(0, 2000);
  const seen = new Set(), out = [];
  for (const s of list) {
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    out.push({
      id: s.id.slice(0, 40), kind: s.kind, name: str(s.name, 120) || 'Selection Set', desc: str(s.desc, 500), parent: str(s.parent, 40),
      guids: s.kind === 'folder' ? [] : (Array.isArray(s.guids) ? s.guids : []).filter(g => typeof g === 'string' && g).slice(0, 200000),
      rules: s.kind === 'smart' ? (Array.isArray(s.rules) ? s.rules : []).map(cleanRule).filter(Boolean).slice(0, 50) : [],
      sig: str(s.sig, 40), locked: !!s.locked,
    });
  }
  const folders = new Set(out.filter(s => s.kind === 'folder').map(s => s.id));
  for (const s of out) if (s.parent && (!folders.has(s.parent) || s.parent === s.id)) s.parent = '';
  // a parent loop (only from a hand-edited file) goes to the top
  for (const s of out) { let p = s.parent, n = 0; while (p && n++ < out.length) p = (out.find(x => x.id === p) || {}).parent; if (p) s.parent = ''; }
  return out;
}

export const setsOf = (project) => cleanSets(project && project.ext && project.ext.F187 && project.ext.F187.sets);
const nextId = (sets) => 's' + (sets.reduce((m, s) => Math.max(m, Number(s.id.slice(1)) || 0), 0) + 1);
const under = (sets, id) => { const out = new Set([id]); let grew = true; while (grew) { grew = false; for (const s of sets) if (s.parent && out.has(s.parent) && !out.has(s.id)) { out.add(s.id); grew = true; } } return out; };

export function addSet(sets, item) { const s = cleanSets([{ ...item, id: nextId(sets) }])[0]; return { sets: [...sets, { ...s, parent: sets.some(x => x.id === item.parent && x.kind === 'folder') ? item.parent : '' }], id: s.id }; }
export function editSet(sets, id, patch) { return sets.map(s => (s.id === id ? { ...cleanSets([{ ...s, ...patch, id, kind: s.kind }])[0], parent: s.parent } : s)); }
export function removeSet(sets, id) { const gone = under(sets, id); return sets.filter(s => !gone.has(s.id)); }
export function moveSet(sets, id, parent) {
  if (parent && (under(sets, id).has(parent) || !sets.some(s => s.id === parent && s.kind === 'folder'))) return null;
  return sets.map(s => (s.id === id ? { ...s, parent: parent || '' } : s));
}
/** Copy: the item and everything under it; Paste puts a fresh copy under `parent` (a folder or the top) */
export function copySets(sets, id) { const keep = under(sets, id); return sets.filter(s => keep.has(s.id)).map(s => ({ ...s, guids: [...s.guids], rules: s.rules.map(r => ({ ...r })) })); }
export function pasteSets(sets, clip, parent) {
  if (!clip || !clip.length) return { sets, id: '' };
  let n = Number(nextId(sets).slice(1));
  const ids = new Map(clip.map(s => [s.id, 's' + n++])), top = clip[0];
  const add = clip.map(s => ({ ...s, id: ids.get(s.id), parent: s === top ? (sets.some(x => x.id === parent && x.kind === 'folder') ? parent : '') : ids.get(s.parent) || '', name: s === top ? s.name + ' - Copy' : s.name, locked: false }));
  return { sets: [...sets, ...add], id: ids.get(top.id) };
}

/** element ids of the rules, in rule order. find(ids, q) is the engine worker's Find Elements (property rules only). */
export async function ruleIds(rules, { index, levels, find }) {
  let cur = new Set();
  const all = index.map(e => e.id);
  for (const r of rules || []) {
    const v = String(r.value || '').trim();
    const hit = r.field === 'Category' ? all.filter((id, i) => index[i].cls === v)
      : r.field === 'Buildings' ? all.filter(id => levels.get(id) === v)
      : (r.op !== 'exists' && !v) || !String(r.prop || '').trim() ? [] : await find(all, { field: 'Property', prop: r.prop, op: r.op, value: v });
    const h = new Set(hit);
    if (r.mode === 'Intersect') cur = new Set([...cur].filter(id => h.has(id)));
    else if (r.mode === 'Exclude') cur = new Set([...cur].filter(id => !h.has(id)));
    else for (const id of h) cur.add(id);
  }
  return all.filter(id => cur.has(id));
}

export function modelSig(index) {
  let h = 5381;
  for (const e of index || []) for (const c of String(e.guid || e.id)) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  return (index || []).length + '-' + h.toString(36);
}

/** the pane tree: root "Selection Sets" > folders > sets. A set node also carries { set, missing, stale }. */
export function setTree(sets, index, sig) {
  const byGuid = new Map((index || []).map(e => [e.guid, e.id]));
  const node = (s) => {
    if (s.kind === 'folder') { const children = sets.filter(x => x.parent === s.id).map(node); return { key: s.id, label: s.name, kind: 'group', set: s, ids: [...new Set(children.flatMap(c => c.ids))], children }; }
    const ids = s.guids.map(g => byGuid.get(g)).filter(x => x != null);
    return { key: s.id, label: s.name, kind: 'set', set: s, ids, missing: s.guids.length - ids.length, stale: s.kind === 'smart' && s.sig !== sig, children: [] };
  };
  const children = sets.filter(s => !s.parent).map(node);
  return { key: 'root', label: 'Selection Sets', kind: 'root', ids: [...new Set(children.flatMap(c => c.ids))], children };
}

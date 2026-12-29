// Properties kit (F104, Spider help parity wave B): ONE page / field schema per object kind drives the generic properties window for the resource,
// assignment, team, material, material set / centre, resource / material cost period, link and department dialogs of the Spider help.
// Where a field lives:
//   core fields (flag core) go through the writer that already owns them (resMaster.setResource, materials.updateMaterial, ...), so their effect is unchanged;
//   every other field is kept in project.ext.F104.props[kind][id] and is NOT read by any engine: the schema says so (calc:false) and the window labels it
//   "not used in calculation". The day-grid engines and the Spider minute engine are not touched, so a patch of such fields returns the same
//   activities / resources objects.
// Departments and groups of resources / materials are real objects in project.ext.F104.depts (a tree: parent, members); the Resource Gantt reads them.
// Pure; every writer returns { project } or { error: '<field or reason>' }. Group edit: ids has more than one entry, the patch holds only the fields the user filled.
import { extOf, withExt, readResources, readAssignments, setAssignment, addAssignment, removeAssignment, srcOf, str } from './resModel.js';
import * as MST from './resMaster.ts';
import * as MT from './materials.js';
import * as ST from './structures.ts';
import * as CM from './costModel.js';

const clone = (x?: any) => JSON.parse(JSON.stringify(x));
const HEX = /^#[0-9a-fA-F]{6}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (s?: any) => DATE.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const f = (k?: any, type?: any, o: any = {}) => ({ k, type, calc: false, ...o });
const COLS = {
  qtyDates: [f('date', 'date'), f('qty', 'num', { min: 0 })],
  prodPeriods: [f('start', 'date'), f('finish', 'date'), f('value', 'num'), f('repeat', 'enum', { options: ['none', 'weekly', 'monthly', 'yearly'], def: 'none' }), f('use', 'bool', { def: true }), f('pctPrev', 'bool', { def: false })],
  comps: [f('comp', 'text'), f('value', 'num', { min: 0 })],
  refs: [f('target', 'text'), f('note', 'text', { opt: true })],
};
const REPEAT = ['none', 'daily', 'weekly', 'monthly', 'yearly'];

// kind -> pages -> fields. calc:true = a calculation reads it (it is a core field with an existing writer).
export const SCHEMAS = {
  res: [
    { id: 'data', fields: [f('name', 'text', { core: true, calc: true }), f('short', 'text', { max: 16 }), f('type', 'enum', { core: true, options: MST.RES_TYPES }), f('cap', 'num', { core: true, calc: true, gt: 0 }),
      f('calendar', 'cal', { core: true, calc: true }), f('color', 'color', { core: true }), f('start', 'date'), f('finish', 'date'), f('inHours', 'bool', { def: true }),
      f('email', 'text', { core: true }), f('notify', 'int', { core: true, min: 0 })] },
    { id: 'qty', fields: [f('qtyDates', 'rows', { cols: 'qtyDates', sort: 'date' })] },
    { id: 'links', fields: [], open: [['F11', 'assignments'], ['F59', 'materials'], ['F49', 'user_fields']] },
  ],
  asg: [
    { id: 'data', fields: [f('prio', 'int', { min: 0, max: 1000, def: 0 }), f('type', 'text', { max: 24 }), f('calendar', 'cal'), f('fixedCost', 'num', { min: 0, def: 0, calc: true }), f('notes', 'text', { multi: true })] },
    { id: 'prod', fields: [f('prodPeriods', 'rows', { cols: 'prodPeriods', sort: 'start', calc: true })] },
    { id: 'links', fields: [], open: [['F34', 'performance'], ['F32', 'costs'], ['F59', 'materials']] },
  ],
  asgMulti: [{ id: 'data', fields: [f('prio', 'int', { min: 0, max: 1000, def: 0 }), f('fixedCost', 'num', { min: 0, def: 0, calc: true }), f('notes', 'text', { multi: true })] }, { id: 'links', fields: [], open: [['F51', 'crews', 'crews']] }],
  asgSkill: [{ id: 'data', fields: [f('by', 'enum', { options: ['quantity', 'productivity'], def: 'quantity' }), f('prio', 'int', { min: 0, max: 1000, def: 0 }), f('notes', 'text', { multi: true })] }, { id: 'links', fields: [], open: [['F51', 'skills', 'skills']] }],
  team: [{ id: 'data', fields: [f('fixedMode', 'enum', { options: ['none', 'units', 'percent', 'duration'], def: 'none' }), f('fixedValue', 'num', { min: 0, def: 0 }), f('start', 'date'), f('finish', 'date'), f('notes', 'text', { multi: true })] }, { id: 'links', fields: [], open: [['F51', 'teams', 'teams']] }],
  mat: [
    { id: 'data', fields: [f('name', 'text', { core: true, calc: true }), f('unit', 'text', { core: true, calc: true, max: 12 }), f('type', 'enum', { core: true, calc: true, options: MT.TYPES }), f('nameForCols', 'text', { max: 24 }), f('colWidth', 'int', { min: 20, max: 400 }),
      f('discrete', 'bool', { def: false }), f('backload', 'bool', { def: false }), f('mc', 'bool', { def: false }), f('decimals', 'int', { min: 0, max: 6, def: 2 }), f('calendar', 'cal'), f('color', 'color'), f('notes', 'text', { multi: true })] },
    { id: 'links', fields: [], open: [['F59', 'prices'], ['F59', 'centres']] },
  ],
  matSet: [{ id: 'data', fields: [f('name', 'text', { core: true, calc: true }), f('nameForCols', 'text', { max: 24 }), f('useInSched', 'bool', { def: true }), f('type', 'text', { max: 24 }), f('unit', 'text', { max: 12 }), f('decimals', 'int', { min: 0, max: 6, def: 2 }), f('notes', 'text', { multi: true })] }],
  matCentre: [{ id: 'data', fields: [f('inclConsumption', 'bool', { def: true }), f('inclSupply', 'bool', { def: true }), f('nameForCols', 'text', { max: 24 }), f('useInSched', 'bool', { def: true }), f('decimals', 'int', { min: 0, max: 6, def: 2 }), f('sort', 'int', { min: 0 }), f('notes', 'text', { multi: true })] }],
  resCentre: [{ id: 'data', fields: [f('nameForCols', 'text', { max: 24 }), f('sumMode', 'enum', { options: ['max', 'simple'], def: 'simple' }), f('notes', 'text', { multi: true })] }],
  resPeriod: [{ id: 'data', fields: [f('finish', 'date'), f('repeat', 'enum', { options: REPEAT, def: 'none' }), f('use', 'bool', { def: true, calc: true }), f('comps', 'rows', { cols: 'comps', calc: true }), f('notes', 'text', { multi: true })] }],
  matPeriod: [{ id: 'data', fields: [f('finish', 'date'), f('repeat', 'enum', { options: REPEAT, def: 'none' }), f('use', 'bool', { def: true }), f('comps', 'rows', { cols: 'comps' }), f('notes', 'text', { multi: true })] }],
  link: [{ id: 'data', fields: [f('color', 'color'), f('primary', 'bool', { def: false }), f('resDep', 'bool', { def: true }), f('switchState', 'enum', { options: ['', 'on', 'off'], def: '' }), f('ident', 'text', { max: 24 }), f('notes', 'text', { multi: true })] }],
  dept: [{ id: 'data', fields: [f('name', 'text', { core: true, calc: true }), f('short', 'text', { core: true, max: 16 }), f('calendar', 'cal', { core: true }), f('color', 'color', { core: true }), f('sumVolumes', 'bool', { core: true, def: false }), f('level', 'ro'), f('notes', 'text', { core: true, multi: true })] },
    { id: 'members', fields: [f('members', 'members', { core: true })] }],
};
// Phases of the main WBS (id = phase code) and cost components (id = component id): name and code come from their owner (read only here), the page is References.
(SCHEMAS as any).phase = [{ id: 'data', fields: [f('code', 'ro'), f('name', 'ro')] }];
(SCHEMAS as any).costComp = [{ id: 'data', fields: [f('code', 'ro'), f('name', 'ro')] }];
// References to documents, sites, folders (Spider help, References): a list of paths / URLs with a note, kept on the object; no calculation reads it.
for (const k of ['res', 'mat', 'matSet', 'matCentre', 'resCentre', 'dept', 'phase', 'costComp']) (SCHEMAS as Record<string, any>)[k].push({ id: 'refs', fields: [f('refs', 'rows', { cols: 'refs' })] });
export const KIND_IDS = Object.keys(SCHEMAS);
export const pagesOf = (kind?: any) => (SCHEMAS as Record<string, any>)[kind] || [];
export const fieldInfo = (kind?: any, k?: any) => { for (const p of pagesOf(kind)) for (const x of p.fields) if (x.k === k) return x; return null; };
export const colsOf = (name?: any) => (COLS as Record<string, any>)[name] || [];

// ------------------------------------------------------------------------------------------------------------ store
const store = (project?: any) => { const x = clone(extOf(project, 'F104') || {}); x.v = 1; x.props = x.props || {}; x.depts = x.depts || []; return x; };
const put = (project?: any, x?: any) => withExt(project, 'F104', x);

function ownerIds(project?: any, kind?: any) {
  if (kind === 'phase') return new Set(ST.mainTree(project).nodes.map((n?: any) => n.code));
  if (kind === 'costComp') return new Set(CM.normalizeModel(extOf(project, 'F32'), project).components.map((c?: any) => c.id));
  if (kind === 'dept') return new Set((((extOf(project, 'F104') || {}).depts) || []).map((d?: any) => d.id));
  if (kind === 'res') return new Set(project.resources.map((r?: any) => r.id));
  if (kind === 'mat') return new Set(MT.normalizeMaterials(extOf(project, 'F59')).materials.map((m?: any) => m.id));
  if (kind === 'matSet') return new Set(MT.normalizeMaterials(extOf(project, 'F59')).sets.map((m?: any) => m.id));
  return null; // free-form keys: the owner windows hand over ids that exist
}
const calIds = (project?: any) => { const s = new Set(Object.keys(project.calendars || {})); const src = srcOf(project); if (src) for (const c of src.calendars || []) s.add(str(c.Code)); return s; };

/** the values of one object: schema defaults, then what is stored, then the core values read from their owner */
export function readProps(project?: any, kind?: any, id?: any) {
  const st = ((extOf(project, 'F104') || {}).props || {})[kind] || {}, own = st[id] || {}, out: Record<string, any> = {};
  for (const p of pagesOf(kind)) for (const x of p.fields) if (x.type === 'rows') out[x.k] = own[x.k] || []; else if (x.type !== 'ro' && x.type !== 'members') out[x.k] = own[x.k] !== undefined ? own[x.k] : x.def !== undefined ? x.def : x.type === 'bool' ? false : x.type === 'int' || x.type === 'num' ? null : '';
  if (kind === 'res') { const r = readResources(project).find((x?: any) => x.id === id); if (r) Object.assign(out, { name: r.name, type: r.type, cap: r.cap, calendar: r.calendar, color: own.color || r.color, email: r.email, notify: r.notify === '' || r.notify == null ? null : r.notify }); }
  if (kind === 'phase') { const n = ST.mainTree(project).nodes.find((x?: any) => x.code === id); if (n) Object.assign(out, { code: n.code, name: n.name }); }
  if (kind === 'costComp') { const c = CM.normalizeModel(extOf(project, 'F32'), project).components.find((x?: any) => x.id === id); if (c) Object.assign(out, { code: c.code, name: c.name }); }
  if (kind === 'mat' || kind === 'matSet') { const m = MT.normalizeMaterials(extOf(project, 'F59')), o = (kind === 'mat' ? m.materials : m.sets).find((x?: any) => x.id === id); if (o) { out.name = o.name; if (kind === 'mat') { out.unit = o.unit; out.type = o.type; } else { out.unit = own.unit !== undefined ? own.unit : o.unit || ''; } } }
  if (kind === 'dept') { const d = [...deptRows(project, 'res'), ...deptRows(project, 'mat')].find((x?: any) => x.id === id); if (d) Object.assign(out, { name: d.name, short: d.short || '', calendar: d.calendar || '', color: d.color || '', sumVolumes: !!d.sumVolumes, notes: d.notes || '', refs: d.refs || [], level: d.depth + 1, members: d.members.slice() }); }
  return out;
}

function checkField(project?: any, x?: any, v?: any) {
  if (x.type === 'bool') return typeof v === 'boolean';
  if (x.type === 'text') return typeof v === 'string' && (!x.max || v.length <= x.max) && (!x.core || x.k !== 'name' || v.trim().length > 0);
  if (x.type === 'num' || x.type === 'int') { if (v === null || v === '') return !x.gt; if (typeof v !== 'number' || !Number.isFinite(v)) return false; if (x.type === 'int' && !Number.isInteger(v)) return false; if (x.min != null && v < x.min) return false; if (x.max != null && v > x.max) return false; return !(x.gt != null && !(v > x.gt)); }
  if (x.type === 'color') return v === '' || HEX.test(v);
  if (x.type === 'date') return v === '' || isDate(v);
  if (x.type === 'enum') return x.options.includes(v);
  if (x.type === 'cal') { if (v === '') return true; const ids = calIds(project); return !ids.size || ids.has(v); }
  if (x.type === 'members') return Array.isArray(v);
  if (x.type === 'rows') {
    if (!Array.isArray(v)) return false;
    return v.every((r?: any) => (COLS as Record<string, any>)[x.cols].every((c?: any) => checkField(project, { ...c }, r[c.k] === undefined ? (c.type === 'text' ? '' : c.def !== undefined ? c.def : null) : r[c.k]) && !(c.gt != null && r[c.k] == null) && !(c.type === 'date' && !isDate(r[c.k] || ''))
      && !(c.type === 'text' && !c.opt && !String(r[c.k] || '').trim())));
  }
  return false;
}
// cross-field rules on the merged values
const RULES = {
  res: (v?: any) => (v.start && v.finish && v.finish < v.start ? 'finish' : null),
  resPeriod: (v?: any) => null,
  team: (v?: any) => (v.start && v.finish && v.finish < v.start ? 'finish' : v.fixedMode === 'percent' && v.fixedValue > 100 ? 'fixedValue' : null),
  asg: (v?: any) => ((v.prodPeriods || []).some((r?: any) => r.finish < r.start || r.value == null || (r.pctPrev ? r.value <= -100 : !(r.value > 0))) ? 'prodPeriods' : null), // a value is a productivity (> 0) or, with pctPrev, a % change (> -100)
  matPeriod: () => null,
};
/** total of the cost components of one period (Spider: several components per period) */
export const periodTotal = (v?: any) => (v.comps || []).reduce((a?: any, c?: any) => a + (+c.value || 0), 0);

/**
 * Apply a patch to one or more objects of a kind. Nothing is written when any id or value is refused.
 * Rows fields (qtyDates, prodPeriods, comps) are replaced whole and sorted by their date column when the schema says so.
 */
export function setProps(project?: any, kind?: any, ids?: any, patch?: any) {
  if (!(SCHEMAS as Record<string, any>)[kind]) return { error: 'kind' };
  if (!Array.isArray(ids) || !ids.length) return { error: 'unknown' };
  const own = ownerIds(project, kind);
  if (own && ids.some((i?: any) => !own.has(i))) return { error: 'unknown' };
  if (kind === 'dept') { let p = project; for (const id of ids) { const r = setDept(p, id, patch); if (r.error) return r; p = r.project; } return { project: p }; }
  const clean: Record<string, any> = {};
  for (const k of Object.keys(patch)) {
    const x = fieldInfo(kind, k); if (!x || x.type === 'ro') return { error: k };
    if (!checkField(project, x, patch[k])) return { error: k };
    clean[k] = x.type === 'rows' && x.sort ? [...patch[k]].sort((a?: any, b?: any) => String(a[x.sort]).localeCompare(String(b[x.sort]))) : patch[k];
  }
  let next = project;
  const x = store(project);
  for (const id of ids) {
    const merged = { ...readProps(project, kind, id), ...clean };
    const bad = (RULES as Record<string, any>)[kind] && (RULES as Record<string, any>)[kind](merged); if (bad) return { error: bad };
  }
  for (const id of ids) {
    const own1 = { ...((x.props[kind] || {})[id] || {}) };
    for (const k of Object.keys(clean)) {
      const fi = fieldInfo(kind, k), v = clean[k];
      if (fi.core) {
        const r = writeCore(next, kind, id, k, v); if (r.error) return { error: k };
        next = (r as any).project;
        if (kind === 'res' && k === 'color') delete own1.color;
        continue;
      }
      own1[k] = v;
    }
    x.props[kind] = { ...(x.props[kind] || {}), [id]: own1 };
    if (!Object.keys(own1).length) delete x.props[kind][id];
  }
  return { project: put(next, x) };
}

function writeCore(project?: any, kind?: any, id?: any, k?: any, v?: any) {
  if (kind === 'res') {
    if (k === 'color') return { project: { ...project, resources: project.resources.map((r?: any) => (r.id === id ? { ...r, color: v || r.color } : r)) } };
    const patch = k === 'notify' ? { notify: v == null ? '' : v } : { [k]: v };
    return MST.setResource(project, id, patch);
  }
  if (kind === 'mat' || kind === 'matSet') {
    const m = MT.normalizeMaterials(extOf(project, 'F59'));
    if (kind === 'matSet' && k === 'name') { const r = MT.sets.update(m, id, { name: v }); return r.ok ? { project: withExt(project, 'F59', r.model) } : { error: 1 }; }
    if (kind === 'mat') { const r = MT.updateMaterial(m, id, { [k]: v }); return r.ok ? { project: withExt(project, 'F59', r.model) } : { error: 1 }; }
  }
  return { error: 1 };
}

// ------------------------------------------------------------------------------------------------------------ departments and groups
/** the tree objects of one scope ('res' | 'mat'), in creation order */
export function readDepts(project?: any, scope = 'res') {
  return (((extOf(project, 'F104') || {}).depts) || []).filter((d?: any) => d.scope === scope).map((d?: any) => ({ ...d, members: [...(d.members || [])] }));
}
const nextId = (all?: any) => { let n = all.length + 1; while (all.some((d?: any) => d.id === 'D' + n)) n++; return 'D' + n; };
const scopeIds = (project?: any, scope?: any) => (scope === 'mat' ? new Set(MT.normalizeMaterials(extOf(project, 'F59')).materials.map((m?: any) => m.id)) : new Set(project.resources.map((r?: any) => r.id)));

/** a department (kind 'dept') or group (kind 'group'); parent = id, or sameLevelAs = id of a node whose parent is taken. -> { project, id } */
export function addDept(project: any, { name, parent = null, sameLevelAs = null, scope = 'res', kind = 'dept', members = [] }: any) {
  if (!str(name).trim()) return { error: 'name' };
  const x = store(project), same = sameLevelAs ? x.depts.find((d?: any) => d.id === sameLevelAs && d.scope === scope) : null;
  if (sameLevelAs && !same) return { error: 'parent' };
  const par = same ? same.parent : parent;
  if (par && !x.depts.some((d?: any) => d.id === par && d.scope === scope)) return { error: 'parent' };
  const id = nextId(x.depts);
  x.depts.push({ id, scope, kind, name: str(name).trim(), short: '', calendar: '', color: '', sumVolumes: false, notes: '', parent: par || null, members: [...members] });
  return { project: put(project, x), id };
}
export function setDept(project?: any, id?: any, patch?: any) {
  const x = store(project), d = x.depts.find((y?: any) => y.id === id); if (!d) return { error: 'unknown' };
  for (const k of Object.keys(patch)) {
    const fi = fieldInfo('dept', k); if (!fi || fi.type === 'ro') return { error: k };
    if (k === 'members') { const r = setMembers(project, id, patch.members); if (r.error) return r; return { project: r.project }; }
    if (!checkField(project, fi, patch[k])) return { error: k };
  }
  for (const k of Object.keys(patch)) d[k] = typeof patch[k] === 'string' && k === 'name' ? patch[k].trim() : patch[k];
  return { project: put(project, x) };
}
function setMembers(project?: any, id?: any, list?: any) {
  const d = readDepts(project, (store(project).depts.find((y?: any) => y.id === id) || {}).scope).find((y?: any) => y.id === id);
  if (!d) return { error: 'unknown' };
  const ok = scopeIds(project, d.scope); if (list.some((i?: any) => !ok.has(i))) return { error: 'members' };
  let p = project;
  const drop = d.members.filter((i?: any) => !list.includes(i)), add = list.filter((i?: any) => !d.members.includes(i));
  if (drop.length) p = moveToDept(p, drop, null, d.scope).project;
  if (add.length) p = moveToDept(p, add, id, d.scope).project;
  return { project: p };
}
const under = (depts?: any, id?: any, root?: any) => { for (let c = depts.find((d?: any) => d.id === id); c; c = depts.find((d?: any) => d.id === c.parent)) if (c.id === root) return true; return false; };
/** move a department under another (null = top level); a department cannot go under itself or one of its children */
export function moveDept(project?: any, id?: any, parent?: any) {
  const x = store(project), d = x.depts.find((y?: any) => y.id === id); if (!d) return { error: 'unknown' };
  if (parent && !x.depts.some((y?: any) => y.id === parent && y.scope === d.scope)) return { error: 'parent' };
  if (parent && under(x.depts, parent, id)) return { error: 'cycle' };
  d.parent = parent || null;
  return { project: put(project, x) };
}
/** delete a department: its sub-departments and members go up to its parent; the resources stay in the project */
export function removeDept(project?: any, id?: any) {
  const x = store(project), d = x.depts.find((y?: any) => y.id === id); if (!d) return { error: 'unknown' };
  const par = x.depts.find((y?: any) => y.id === d.parent);
  if (par) par.members = [...par.members, ...d.members];
  for (const y of x.depts) if (y.parent === id) y.parent = d.parent;
  x.depts = x.depts.filter((y?: any) => y.id !== id);
  return { project: put(project, x) };
}
/** put resources / materials into a department (cut and paste); deptId null takes them out of every department (Exclude from structure) */
export function moveToDept(project?: any, ids?: any, deptId?: any, scope = 'res') {
  const x = store(project);
  if (!ids.length) return { error: 'empty' };
  const ok = scopeIds(project, scope); if (ids.some((i?: any) => !ok.has(i))) return { error: 'unknown' };
  const to = deptId ? x.depts.find((d?: any) => d.id === deptId && d.scope === scope) : null;
  if (deptId && !to) return { error: 'parent' };
  for (const d of x.depts) if (d.scope === scope) d.members = d.members.filter((m?: any) => !ids.includes(m));
  if (to) to.members = [...to.members, ...ids];
  return { project: put(project, x) };
}
export const excludeFromStructure = (project?: any, ids?: any, scope = 'res') => moveToDept(project, ids, null, scope);
/** enclose the picked resources / materials into a new group, placed under their common parent when they share one */
export function encloseResources(project?: any, ids?: any, name?: any, scope = 'res') {
  if (!ids || !ids.length) return { error: 'empty' };
  const ok = scopeIds(project, scope); if (ids.some((i?: any) => !ok.has(i))) return { error: 'unknown' };
  const x = store(project), parents = new Set(ids.map((i?: any) => (x.depts.find((d?: any) => d.scope === scope && d.members.includes(i)) || {}).id || null));
  const par = parents.size === 1 ? [...parents][0] : null;
  const r = addDept(project, { name, parent: par, scope, kind: 'group' }); if (r.error) return r;
  const m = moveToDept(r.project, ids, r.id, scope);
  return { project: m.project, id: r.id };
}
/** rows for the Resource Gantt: depth-first, own members first then the sub-departments' (ids = everything under the node). Empty when none are stored. */
export function deptRows(project?: any, scope = 'res') {
  const ok = scopeIds(project, scope), all = readDepts(project, scope).map((d?: any) => ({ ...d, members: d.members.filter((m?: any) => ok.has(m)) })), out: any[] = [];
  const walk = (parent?: any, depth?: any) => {
    for (const d of all.filter((y?: any) => (y.parent || null) === parent)) {
      const row = { ...d, depth, own: d.members, ids: [] };
      out.push(row); const at = out.length - 1; walk(d.id, depth + 1);
      row.ids = [...d.members, ...out.slice(at + 1).filter((y?: any) => y.parent === d.id).flatMap((y?: any) => y.ids)];
    }
  };
  walk(null, 0);
  return out;
}
/** Material Gantt group pop-up: convert a group of materials into a material set (members kept, group removed) */
export function groupToSet(project?: any, id?: any) {
  const d = readDepts(project, 'mat').find((y?: any) => y.id === id); if (!d) return { error: 'unknown' };
  const m = MT.normalizeMaterials(extOf(project, 'F59'));
  const r = MT.sets.add(m, { code: d.short || d.name, name: d.name, members: d.members });
  if (!r.ok) return { error: 'code' };
  const q = withExt(project, 'F59', r.model);
  return removeDept(q, id);
}

// ------------------------------------------------------------------------------------------------------------ Replace assignments
/** move the assignments of one resource to another on the given activities (all when acts is omitted); units add onto an assignment the target already has */
export function replaceAssignments(project: any, { from, to, acts = null }: any) {
  if (from === to) return { error: 'same' };
  const ids = new Set(project.resources.map((r?: any) => r.id)); if (!ids.has(from) || !ids.has(to)) return { error: 'unknown' };
  const rows = readAssignments(project).rows.filter((r?: any) => r.key === r.act + '|r|' + from && (!acts || acts.includes(r.act)));
  if (!rows.length) return { error: 'none' };
  let p = project;
  for (const r of rows) {
    const tk = r.act + '|r|' + to, have = readAssignments(p).rows.find((y?: any) => y.key === tk);
    const res = have ? setAssignment(p, tk, { number: have.number + r.number }) : addAssignment(p, r.act, to, r.number);
    if (res.error) return { error: res.error };
    const rm = removeAssignment(res.project, r.key); if (rm.error) return { error: rm.error };
    p = rm.project;
  }
  return { project: p, n: rows.length };
}

// ------------------------------------------------------------------------------------------------------------ Link table extra columns
/** Notes / Primary / Resource dependency / State of switch / Identifier of one link as the table shows them */
export function linkExtras(project?: any, key?: any) {
  const v = readProps(project, 'link', key), yn = (b?: any) => (b ? 'Yes' : 'No');
  return { notes: v.notes, primary: yn(v.primary), resDep: yn(v.resDep), switchState: v.switchState, ident: v.ident };
}

/** the objects a department of that scope can hold, for the member picker */
export function pickList(project?: any, scope = 'res') {
  return scope === 'mat' ? MT.normalizeMaterials(extOf(project, 'F59')).materials.map((m?: any) => ({ id: m.id, name: m.name })) : project.resources.map((r?: any) => ({ id: r.id, name: r.name }));
}

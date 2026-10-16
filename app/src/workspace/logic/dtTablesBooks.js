// Data Transfer targets of the reference books of wave E3 (Spider help "Material / Productivity / Resource / Cost periods", "Overtime", "Resource Production",
// "Skill assignment", "Performance Archive", and the structure books of WBS / OBS / MBS). Same contract as the tables in dataTransfer.js:
//   { id, label, key, fields, read(project) -> [row], put(project, patch, existing, ctx) -> { project } | { error }, expand?(project, linkValues) -> [{ ...fields }] }
// `expand` (optional): a row that links by a TYPE and matches no table row is added once for every object of that type (Spider periods books are keyed by resource /
// material type); `multi` lets one linking value match many table rows, every one is updated. Pure; no import of dataTransfer.js (it imports this file).
import * as RM from './resModel.js';
import * as MT from './materials.js';
import * as PD from './periods.js';
import * as OT from './overtimeObjects.js';
import * as CR from './crews.js';
import * as ST from './structures.js';
import * as PK from './propsKit.js';
import * as LC from './linearChars.js';
import * as PE from './pbsEdit.js';
import { extOf, withExt } from './resModel.js';
import { readRecord, withRecord } from './perfInput.js';

const str = (v) => (v == null ? '' : String(v).trim());
const f = (code, type = 'TEXT') => ({ code, type });
const fail = (e) => ({ error: String((e && e.error) || e) });
const has = (v) => v !== undefined;
const keep = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const clone = (x) => JSON.parse(JSON.stringify(x));
const T = [];
const def = (id, label, key, fields, read, put, extra = {}) => T.push({ id, label, key, fields, read, put, ...extra });

// ---------------------------------------------------------------- resource and cost periods (ext.F57.avail)
const availOf = (p, rid) => clone((((p.ext || {}).F57 || {}).avail || {})[rid] || []);
const baseQty = (p, rid) => (RM.readResources(p).find(r => r.id === rid) || {}).cap || 0;
const typeRes = (p, type) => RM.readResources(p).filter(r => r.type === type);
const useOf = (v) => (v === undefined ? undefined : /^(no|false|0|off)$/i.test(str(v)) ? false : true);
const yn = (x) => (x.use === false ? 'no' : 'yes');
const r6 = (x) => Math.round(x * 1e6) / 1e6;
// the value of a period from its change in percent against the previous period (or the base): Spider "value change as percentage"
const fromPct = (list, start, base, key, pct) => { const prev = [...list].filter(x => x.start < start && x[key] != null && x[key] !== '').sort((a, b) => (a.start < b.start ? -1 : 1)).pop(); return r6((prev ? +prev[key] : base) * (1 + pct / 100)); };
function periodPut(withQty) {
  return (p, v, ex) => {
    const rid = ex ? ex.RES : v.RES, start = ex ? ex.START : v.START;
    if (!RM.readResources(p).some(r => r.id === rid)) return { error: 'no resource ' + rid };
    const list = availOf(p, rid), at = list.findIndex(x => x.start === start);
    const patch = keep({ finish: v.FINISH, qty: withQty ? v.QTY : undefined, cost: v.COST === '' ? undefined : v.COST, repeat: v.REPEAT, use: useOf(v.USE), note: v.NOTE });
    if (withQty && patch.qty === undefined && has(v.QTYPCT)) patch.qty = fromPct(list, start, baseQty(p, rid), 'qty', v.QTYPCT);
    if (patch.cost === undefined && has(v.COSTPCT)) patch.cost = fromPct(list, start, PD.baseOf(p, rid).cost, 'cost', v.COSTPCT);
    if (patch.use === true) patch.use = undefined; // only 'no' is stored
    if (ex) { if (at < 0) return { error: 'no period from ' + start }; list[at] = { ...list[at], ...patch }; if (has(v.USE) && patch.use === undefined) delete list[at].use; }
    else list.push({ id: 'p' + (list.length + 1), start, finish: patch.finish || start, qty: has(patch.qty) ? patch.qty : baseQty(p, rid), repeat: 'none', ...patch });
    const r = PD.setPeriods(p, rid, list); return r.error ? { error: 'period ' + r.error } : r;
  };
}
const byType = (p, lv) => (lv.RES === undefined && lv.TYPE ? typeRes(p, lv.TYPE).map(r => ({ RES: r.id })) : null);
const resRows = (p, keepRow) => RM.readResources(p).flatMap(r => PD.periodRows(r.cap, PD.baseOf(p, r.id).cost, availOf(p, r.id)).filter(keepRow).map(x => ({ RES: r.id, TYPE: r.type, START: x.start, FINISH: x.finish, QTY: x.qty, QTYPCT: x.qtyPct == null ? '' : x.qtyPct, COST: x.cost == null ? '' : x.cost, COSTPCT: x.costPct == null ? '' : x.costPct, REPEAT: x.repeat || 'none', USE: yn(x), NOTE: x.note || '' })));
def('resperiods', 'Resource periods', ['RES', 'START'], [f('RES'), f('TYPE'), f('START'), f('FINISH'), f('QTY', 'NUM'), f('QTYPCT', 'NUM'), f('COST', 'NUM'), f('COSTPCT', 'NUM'), f('REPEAT'), f('USE'), f('NOTE')], (p) => resRows(p, () => true), periodPut(true), { multi: true, expand: byType });
def('costperiods', 'Resource cost periods', ['RES', 'START'], [f('RES'), f('TYPE'), f('START'), f('FINISH'), f('COST', 'NUM'), f('COSTPCT', 'NUM'), f('REPEAT'), f('USE'), f('NOTE')],
  (p) => resRows(p, (x) => x.cost != null && x.cost !== '').map(({ QTY, QTYPCT, ...r }) => r), periodPut(false), { multi: true, expand: byType });

// ---------------------------------------------------------------- material price periods (ext.F59 prices)
const matModel = (p) => MT.normalizeMaterials(p.ext && p.ext.F59);
def('matperiods', 'Material periods', ['MAT', 'START'], [f('MAT'), f('TYPE'), f('START'), f('PRICE', 'NUM')],
  (p) => { const m = matModel(p); return m.materials.flatMap(x => (m.prices[x.id] || []).map(q => ({ MAT: x.code, TYPE: x.type, START: q.date, PRICE: q.price }))); },
  (p, v, ex) => {
    const m = matModel(p), code = ex ? ex.MAT : v.MAT, mat = m.materials.find(x => x.code.toUpperCase() === str(code).toUpperCase());
    if (!mat) return { error: 'no material ' + code };
    const start = ex ? ex.START : v.START, list = (m.prices[mat.id] || []).map(x => ({ ...x })), at = list.findIndex(x => x.date === start);
    if (ex) { if (at < 0) return { error: 'no price from ' + start }; if (has(v.PRICE)) list[at].price = v.PRICE; } else list.push({ date: start, price: v.PRICE === undefined ? mat.price : v.PRICE });
    const r = MT.setPrices(m, mat.id, list); return r.ok ? { project: RM.withExt(p, 'F59', r.model) } : fail(r.error);
  }, { multi: true, expand: (p, lv) => (lv.MAT === undefined && lv.TYPE ? matModel(p).materials.filter(x => x.type === lv.TYPE).map(x => ({ MAT: x.code })) : null) });

// ---------------------------------------------------------------- seasonal productivity periods (ext.F57.prod[rid].dated)
def('prodperiods', 'Productivity periods', ['RES', 'START'], [f('RES'), f('START'), f('FINISH'), f('PCT', 'NUM'), f('REPEAT'), f('USE'), f('NOTE')],
  (p) => RM.readResources(p).flatMap(r => PD.seasonOf(p, r.id).dated.map(d => ({ RES: r.id, START: d.start, FINISH: d.finish, PCT: d.pct, REPEAT: d.repeat || 'none', USE: yn(d), NOTE: d.note || '' }))),
  (p, v, ex) => {
    const rid = ex ? ex.RES : v.RES; if (!RM.readResources(p).some(r => r.id === rid)) return { error: 'no resource ' + rid };
    const s = PD.seasonOf(p, rid), dated = clone(s.dated), start = ex ? ex.START : v.START, at = dated.findIndex(d => d.start === start);
    const patch = keep({ finish: v.FINISH, pct: v.PCT, repeat: v.REPEAT, use: useOf(v.USE), note: v.NOTE });
    if (patch.use === true) patch.use = undefined;
    if (ex) { if (at < 0) return { error: 'no period from ' + start }; dated[at] = { ...dated[at], ...patch }; if (has(v.USE) && patch.use === undefined) delete dated[at].use; } else dated.push({ start, finish: patch.finish || start, pct: has(patch.pct) ? patch.pct : 100, ...(patch.repeat ? { repeat: patch.repeat } : {}), ...(patch.use === false ? { use: false } : {}), ...(patch.note ? { note: patch.note } : {}) });
    const r = PD.setSeason(p, rid, { months: s.months, dated }); return r.error ? { error: 'period ' + r.error } : r;
  });

// ---------------------------------------------------------------- resource production (ext.F57.events, kind start / finish)
def('production', 'Resource production', ['ACT', 'RES', 'MOMENT'], [f('ACT'), f('RES'), f('MOMENT'), f('QTY', 'NUM'), f('OFFSET', 'NUM')],
  (p) => Object.entries(((p.ext || {}).F57 || {}).events || {}).flatMap(([rid, list]) => list.filter(e => e.kind !== 'date').map(e => ({ ACT: e.act, RES: rid, MOMENT: e.kind, QTY: e.delta, OFFSET: Number(e.offset) || 0 }))),
  (p, v, ex) => {
    const rid = ex ? ex.RES : v.RES, act = ex ? ex.ACT : v.ACT, kind = str(ex ? ex.MOMENT : v.MOMENT).toLowerCase();
    if (!['start', 'finish'].includes(kind)) return { error: 'moment is start or finish' };
    if (!p.activities.some(a => a.id === act)) return { error: 'no activity ' + act };
    const list = clone((((p.ext || {}).F57 || {}).events || {})[rid] || []), at = list.findIndex(e => e.kind === kind && e.act === act);
    const patch = keep({ delta: v.QTY, offset: v.OFFSET });
    if (ex) { if (at < 0) return { error: 'no production' }; list[at] = { ...list[at], ...patch }; } else list.push({ kind, act, offset: 0, delta: has(patch.delta) ? patch.delta : 0, ...patch });
    const r = PD.setEvents(p, rid, list); return r.error ? { error: 'production ' + r.error } : r;
  });

// ---------------------------------------------------------------- overtime objects (ext.F57.otObjects)
def('overtime', 'Overtime', ['CODE'], [f('CODE'), f('NAME'), f('CALENDAR'), f('COMPS'), f('RESOURCES'), f('NOTES')],
  (p) => OT.readOt(p).map(o => ({ CODE: o.code, NAME: o.name, CALENDAR: o.calendar, COMPS: OT.compsText(o.comps), RESOURCES: o.resources.join(', '), NOTES: o.notes })),
  (p, v, ex) => {
    const cur = ex ? OT.readOt(p).find(o => o.code === ex.CODE) : { code: v.CODE, name: v.NAME || v.CODE, calendar: '', notes: '', comps: {}, resources: [] };
    const comps = has(v.COMPS) ? OT.parseComps(v.COMPS) : cur.comps; if (!comps) return { error: 'comps are code=percent; code=percent' };
    const r = OT.setOt(p, { ...cur, ...keep({ name: v.NAME, calendar: v.CALENDAR, notes: v.NOTES }), comps, resources: has(v.RESOURCES) ? str(v.RESOURCES).split(/[;,]/).map(s => s.trim()).filter(Boolean) : cur.resources });
    return r.error ? { error: 'overtime ' + r.error } : r;
  });

// ---------------------------------------------------------------- skill assignment: the members of a resource skill
def('skillassign', 'Skill assignments', ['SKILL', 'RES'], [f('SKILL'), f('RES'), f('PRIORITY', 'NUM'), f('LOAD', 'NUM'), f('PROD', 'NUM')],
  (p) => CR.readSkills(p).flatMap(s => s.members.map(m => ({ SKILL: s.code, RES: m.res, PRIORITY: m.priority, LOAD: m.load, PROD: m.prod == null ? '' : m.prod }))),
  (p, v, ex) => {
    const code = ex ? ex.SKILL : v.SKILL, s = CR.readSkills(p).find(x => x.code === code); if (!s) return { error: 'no skill ' + code };
    const rid = ex ? ex.RES : v.RES, members = s.members.map(m => ({ res: m.res, priority: m.priority, load: m.load, prod: m.prod }));
    const patch = keep({ priority: v.PRIORITY, load: v.LOAD, prod: v.PROD });
    const at = members.findIndex(m => m.res === rid);
    if (ex) members[at] = { ...members[at], ...patch }; else members.push({ res: rid, priority: members.length + 1, load: 100, prod: null, ...patch });
    const r = CR.setSkill(p, { code: s.code, name: s.name, type: s.type, members }); return r.error ? { error: 'skill ' + r.error } : r;
  });

// ---------------------------------------------------------------- teams of an activity (the F11 team labels; parameters in ext.F51.teams)
def('teams', 'Teams', ['ACT', 'TEAM'], [f('ACT'), f('TEAM'), f('NAME'), f('LAG', 'NUM'), f('PRIO', 'NUM'), f('CALENDAR'), f('SHARE', 'NUM')],
  (p) => p.activities.flatMap(a => CR.readTeams(p, a.id).map(t => ({ ACT: a.id, TEAM: t.id, NAME: t.name, LAG: t.lag, PRIO: t.prio, CALENDAR: t.calendar, SHARE: t.share == null ? '' : t.share }))),
  (p, v, ex) => {
    const act = ex ? ex.ACT : v.ACT, id = ex ? ex.TEAM : v.TEAM;
    if (!ex) return { error: 'no team ' + id + ' on ' + act }; // a team exists when assignments carry its label; the book sets its parameters
    const r = CR.setTeam(p, act, id, keep({ name: v.NAME, lag: v.LAG, prio: v.PRIO, calendar: v.CALENDAR, share: v.SHARE })); return r.error ? { error: 'team ' + r.error } : r;
  });

// ---------------------------------------------------------------- structures: phases of the main WBS, nodes of manual structures, the structures themselves
const phaseNodes = (p) => ST.mainTree(p).nodes;
def('phases', 'Phases (WBS)', ['CODE'], [f('CODE'), f('NAME'), f('PARENT')],
  (p) => phaseNodes(p).map(n => ({ CODE: n.code, NAME: n.name, PARENT: n.parent || '' })),
  (p, v, ex) => {
    const nodes = phaseNodes(p), by = (c) => nodes.find(n => n.code === c);
    if (!ex) { // ASSUMED: the project numbers a new phase itself, so the code of the book row only links the row
      const par = str(v.PARENT) === '' ? { path: '' } : by(str(v.PARENT)); if (!par) return { error: 'no parent phase ' + v.PARENT };
      return ST.newPhase(p, { at: par.path, below: !!par.path, name: v.NAME || v.CODE });
    }
    let q = p;
    if (has(v.NAME)) { const r = ST.renamePhase(q, by(ex.CODE).path, v.NAME); if (r.error) return fail(r); q = r.project; }
    if (has(v.PARENT)) {
      const now = phaseNodes(q), me = now.find(n => n.code === ex.CODE), pn = str(v.PARENT) === '' ? { path: '' } : now.find(n => n.code === v.PARENT);
      if (!pn) return { error: 'no parent phase ' + v.PARENT };
      const r = ST.movePhase(q, me.path, pn.path); if (r.error) return fail(r); q = r.project;
    }
    return { project: q };
  });

const TYPES = ['OBS', 'RBS', 'MBS', 'WBS'];
const manual = (p) => ST.structureList(p).filter(s => s.kind === 'manual');
def('structures', 'Structures', ['CODE'], [f('CODE'), f('NAME'), f('TYPE')],
  (p) => ST.structureList(p).filter(s => s.code !== ST.MAIN).map(s => ({ CODE: s.code, NAME: s.name, TYPE: s.type })),
  (p, v, ex) => {
    if (ex) { if (has(v.TYPE) && str(v.TYPE).toUpperCase() !== ex.TYPE) return { error: 'the type of a structure is fixed' }; return has(v.NAME) ? ST.updateStructure(p, ex.CODE, { name: v.NAME }) : { project: p }; }
    const type = str(v.TYPE || 'OBS').toUpperCase(); if (!TYPES.includes(type)) return { error: 'type is one of ' + TYPES.join(', ') };
    const a = ST.addStructure(p, { name: v.NAME || v.CODE, type }); if (a.error) return fail(a);
    // ASSUMED: the book code becomes the structure code (nothing refers to a new structure yet); the active-structure pointer falls back to the first one
    return v.CODE && v.CODE !== a.code && !ST.structureList(a.project).some(s => s.code === v.CODE) ? ST.updateStructure(a.project, a.code, { code: v.CODE }) : a;
  });
def('structnodes', 'Structure nodes (OBS, MBS, ...)', ['STRUCT', 'CODE'], [f('STRUCT'), f('CODE'), f('NAME'), f('PARENT')],
  (p) => manual(p).flatMap(s => (s.nodes || []).map(n => ({ STRUCT: s.code, CODE: n.code, NAME: n.name, PARENT: n.parent || '' }))),
  (p, v, ex) => {
    const sc = ex ? ex.STRUCT : v.STRUCT, s = manual(p).find(x => x.code === sc); if (!s) return { error: 'no manual structure ' + sc };
    const nodes = (s.nodes || []).map(n => ({ ...n })), code = ex ? ex.CODE : v.CODE, at = nodes.findIndex(n => n.code === code);
    const parent = has(v.PARENT) ? (str(v.PARENT) || null) : undefined;
    if ((parent && !nodes.some(n => n.code === parent)) || parent === code) return { error: 'no parent node ' + parent };
    for (let q = parent; q;) { if (q === code) return { error: 'a node cannot sit under itself' }; q = (nodes.find(n => n.code === q) || {}).parent; }
    if (ex) nodes[at] = { ...nodes[at], ...keep({ name: v.NAME, parent }) }; else nodes.push({ code, name: v.NAME || code, parent: parent || null });
    return ST.updateStructure(p, sc, { nodes });
  });

// Material / resource group trees (the departments of F104, Spider Material and Resource Gantt reference books): CODE is the id of the node, a new row is numbered by the project.
for (const [id, scope, label] of [['matgroups', 'mat', 'Material structure (groups)'], ['resgroups', 'res', 'Resource structure (departments, groups)']]) {
  def(id, label, ['CODE'], [f('CODE'), f('NAME'), f('SHORT'), f('PARENT'), f('MEMBERS')],
    (p) => PK.readDepts(p, scope).map(d => ({ CODE: d.id, NAME: d.name, SHORT: d.short || '', PARENT: d.parent || '', MEMBERS: d.members.join(',') })),
    (p, v, ex) => {
      const list = PK.readDepts(p, scope), parent = has(v.PARENT) ? (str(v.PARENT) || null) : undefined;
      if (parent && !list.some(d => d.id === parent)) return { error: 'no parent node ' + parent };
      const members = has(v.MEMBERS) ? str(v.MEMBERS).split(/[,;]/).map(x => x.trim()).filter(Boolean) : undefined;
      let q = p, code = ex && ex.CODE;
      if (!ex) { const r = PK.addDept(q, { name: v.NAME || v.CODE, parent: parent || null, scope }); if (r.error) return fail(r); q = r.project; code = r.id; }
      else if (parent !== undefined && parent !== (list.find(d => d.id === code).parent || null)) { const r = PK.moveDept(q, code, parent); if (r.error) return fail(r); q = r.project; }
      const patch = keep({ short: has(v.SHORT) ? str(v.SHORT) : undefined, name: ex && has(v.NAME) ? str(v.NAME) : undefined });
      if (Object.keys(patch).length) { const r = PK.setDept(q, code, patch); if (r.error) return fail(r); q = r.project; }
      if (members) { const r = PK.setDept(q, code, { members }); if (r.error) return fail(r); q = r.project; } // members go through their own writer
      return { project: q };
    });
}

// Projects (PBS) book: the programme PBS (ext.F75.prog) through pbsEdit.js, the same edits as the PBS table of the Portfolio window. CODE is the key; a new row takes the given CODE.
// Member projects are never changed here (their node is set in the Portfolio window).
def('pbs', 'Projects (PBS)', ['CODE'], [f('CODE'), f('NAME'), f('PARENT'), f('MANAGER'), f('PRIORITY', 'NUM')],
  (p) => { const prog = (extOf(p, 'F75') || {}).prog; return prog ? prog.pbs.map(n => ({ CODE: PE.codeOf(n), NAME: n.name, PARENT: n.parent == null ? '' : PE.codeOf(prog.pbs.find(x => x.id === n.parent) || { id: n.parent }), MANAGER: n.manager || '', PRIORITY: n.priority == null ? '' : n.priority })) : []; },
  (p, v, ex) => {
    const prog = (extOf(p, 'F75') || {}).prog; if (!prog) return { error: 'no programme: create it in the Portfolio window' };
    const idOf = (code) => (prog.pbs.find(n => PE.codeOf(n).toLowerCase() === str(code).toLowerCase()) || {}).id;
    const parent = has(v.PARENT) ? (str(v.PARENT) ? idOf(v.PARENT) : null) : undefined;
    if (has(v.PARENT) && str(v.PARENT) && parent === undefined) return { error: 'no parent node ' + v.PARENT };
    let q = prog, id = ex && idOf(ex.CODE);
    if (!id) { const r = PE.newNode(q, { parent: parent || null, name: str(v.NAME), code: str(v.CODE) }); if (!r.ok) return fail(r); q = r.prog; id = r.id; }
    const patch = keep({ name: ex && has(v.NAME) ? str(v.NAME) : undefined, manager: has(v.MANAGER) ? str(v.MANAGER) : undefined, priority: has(v.PRIORITY) ? v.PRIORITY : undefined, parent: ex ? parent : undefined });
    const u = PE.updateNode(q, id, patch); if (!u.ok) return fail(u);
    return { project: withExt(p, 'F75', { ...extOf(p, 'F75'), prog: u.prog }) };
  });

// Linear characteristics (ext.F72.linear): a value for a stretch from..to of the linear object; Distribute (linearChars.js) shares it out to the activities by Start / End Location
def('linchars', 'Linear characteristics', ['CHAR', 'FROM', 'TO'], [f('CHAR'), f('FROM', 'NUM'), f('TO', 'NUM'), f('VALUE', 'NUM')],
  (p) => LC.readChars(p).map(r => ({ CHAR: r.char, FROM: r.from, TO: r.to, VALUE: r.value })),
  (p, v, ex) => {
    const list = LC.readChars(p), key = ex || { CHAR: v.CHAR, FROM: v.FROM, TO: v.TO };
    const at = list.findIndex(r => r.char === key.CHAR && r.from === +key.FROM && r.to === +key.TO);
    const c = LC.checkChar({ char: key.CHAR, from: key.FROM, to: key.TO, value: has(v.VALUE) ? v.VALUE : at >= 0 ? list[at].value : null }); if (c.error) return { error: c.error };
    if (at >= 0) list[at] = c.row; else list.push(c.row);
    return { project: withExt(p, 'F72', { ...(extOf(p, 'F72') || {}), linear: list }) };
  });

// Actual material costs book (ext.F59.actuals): one row per material and month. ASSUMED: a second hand entry with the same material and month is shown but the book updates the first.
const matActuals = (p) => { const m = MT.normalizeMaterials(extOf(p, 'F59')), code = new Map(m.materials.map(x => [x.id, x.code])); return { m, code, rows: m.actuals.map(a => ({ a, MAT: code.get(a.mat) || a.mat, PERIOD: a.period })) }; };
def('matactuals', 'Actual material costs', ['MAT', 'PERIOD'], [f('MAT'), f('PERIOD'), f('QTY', 'NUM'), f('UNITCOST', 'NUM'), f('COST', 'NUM')],
  (p) => matActuals(p).rows.map(r => ({ MAT: r.MAT, PERIOD: r.PERIOD, QTY: r.a.qty, UNITCOST: r.a.unitCost == null ? '' : r.a.unitCost, COST: r.a.cost })),
  (p, v, ex) => {
    const { m, rows } = matActuals(p), key = ex || v, at = rows.find(r => r.MAT === key.MAT && r.PERIOD === key.PERIOD);
    const put = (model) => ({ project: withExt(p, 'F59', model) });
    if (at) { // a changed quantity or unit cost re-prices the row unless the book gives the cost itself
      const qty = has(v.QTY) ? v.QTY : at.a.qty, uc = has(v.UNITCOST) ? v.UNITCOST : at.a.unitCost;
      if (!(qty >= 0) || !Number.isFinite(+qty)) return { error: 'quantity must be a number' };
      const cost = has(v.COST) ? +v.COST : has(v.QTY) || has(v.UNITCOST) ? +qty * (uc == null || uc === '' ? 0 : +uc) : at.a.cost;
      return put({ ...m, actuals: m.actuals.map(a => (a === at.a ? { ...a, qty: +qty, unitCost: uc === '' ? null : uc, cost } : a)) });
    }
    const mat = m.materials.find(x => x.code === key.MAT); if (!mat) return { error: 'no material ' + key.MAT };
    const r = MT.addActual(m, { mat: mat.id, period: key.PERIOD, qty: has(v.QTY) ? v.QTY : 0, unitCost: has(v.UNITCOST) ? v.UNITCOST : null, cost: has(v.COST) ? v.COST : null, source: 'book' });
    return r.ok ? put(r.model) : { error: r.error };
  });

// ---------------------------------------------------------------- performance archive (ext.F34.archive): the actual data of a period, edited selectively
const FACT = ['VOLDONE', 'PCT', 'RESHOURS', 'ACTUALCOST'], FACT_KEY = { VOLDONE: 'volDone', PCT: 'pct', RESHOURS: 'resHours', ACTUALCOST: 'actualCost' };
const DATE = /^\d{4}-\d{2}-\d{2}$/;
def('perfarchive', 'Performance archive', ['ACT', 'START', 'FINISH'], [f('ACT'), f('START'), f('FINISH'), ...FACT.map(c => f(c, 'NUM'))],
  (p) => readRecord(p).archive.flatMap(per => (per.rows || []).map(r => ({ ACT: r.id, START: per.start, FINISH: per.finish, ...Object.fromEntries(FACT.map(c => [c, r[FACT_KEY[c]] == null ? '' : r[FACT_KEY[c]]])) }))),
  (p, v, ex) => {
    const rec = readRecord(p), archive = clone(rec.archive), act = ex ? ex.ACT : v.ACT, a = p.activities.find(x => x.id === act);
    if (!a) return { error: 'no activity ' + act };
    const start = ex ? ex.START : v.START, finish = ex ? ex.FINISH : v.FINISH;
    if (!DATE.test(str(start)) || !DATE.test(str(finish)) || finish < start) return { error: 'the actual period needs a start and a finish date, in order' };
    const patch = Object.fromEntries(FACT.filter(c => has(v[c])).map(c => [FACT_KEY[c], v[c]]));
    if (has(patch.pct) && !(patch.pct >= 0 && patch.pct <= 100)) return { error: 'pct is 0..100' };
    let per = archive.find(x => x.start === start && x.finish === finish);
    if (!per) { per = { id: (archive.length ? Math.max(...archive.map(x => x.id || 0)) : 0) + 1, start, finish, fromVer: null, toVer: null, rows: [] }; archive.push(per); }
    const row = per.rows.find(r => r.id === act);
    if (row) Object.assign(row, patch);
    else { const pct = has(patch.pct) ? patch.pct : 0; per.rows.push({ id: act, name: a.name, kind: a.dur === 0 ? 'milestone' : 'duration', volDone: 0, volPeriod: 0, pct, status: pct >= 100 ? 'Complete' : pct > 0 ? 'Active' : 'NotStart', remainH: 0, spentH: 0, resHours: 0, workload: 0, qtyActual: 0, matCost: 0, matFixed: 0, actualCost: 0, flags: [], ...patch }); }
    return { project: withRecord(p, { ...rec, archive }) };
  });

export const BOOK_TABLES = T;

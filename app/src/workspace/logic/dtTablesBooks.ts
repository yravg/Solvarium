// Data Transfer targets of the reference books of wave E3 (Spider help "Material / Productivity / Resource / Cost periods", "Overtime", "Resource Production",
// "Skill assignment", "Performance Archive", and the structure books of WBS / OBS / MBS). Same contract as the tables in dataTransfer.js:
//   { id, label, key, fields, read(project) -> [row], put(project, patch, existing, ctx) -> { project } | { error }, expand?(project, linkValues) -> [{ ...fields }] }
// `expand` (optional): a row that links by a TYPE and matches no table row is added once for every object of that type (Spider periods books are keyed by resource /
// material type); `multi` lets one linking value match many table rows, every one is updated. Pure; no import of dataTransfer.js (it imports this file).
import * as RM from './resModel.js';
import * as MT from './materials.js';
import * as PD from './periods.ts';
import * as OT from './overtimeObjects.ts';
import * as CR from './crews.ts';
import * as ST from './structures.ts';
import * as PK from './propsKit.ts';
import * as LC from './linearChars.ts';
import * as PE from './pbsEdit.ts';
import { extOf, withExt } from './resModel.js';
import { readRecord, withRecord } from './perfInput.ts';

const str = (v?: any) => (v == null ? '' : String(v).trim());
const f = (code?: any, type = 'TEXT') => ({ code, type });
const fail = (e?: any) => ({ error: String((e && e.error) || e) });
const has = (v?: any) => v !== undefined;
const keep = (o?: any) => Object.fromEntries(Object.entries(o).filter(([, v]: any) => v !== undefined));
const clone = (x?: any) => JSON.parse(JSON.stringify(x));
const T: any[] = [];
const def = (id?: any, label?: any, key?: any, fields?: any, read?: any, put?: any, extra: any = {}) => T.push({ id, label, key, fields, read, put, ...extra });

// ---------------------------------------------------------------- resource and cost periods (ext.F57.avail)
const availOf = (p?: any, rid?: any) => clone((((p.ext || {}).F57 || {}).avail || {})[rid] || []);
const baseQty = (p?: any, rid?: any) => (RM.readResources(p).find((r?: any) => r.id === rid) || {}).cap || 0;
const typeRes = (p?: any, type?: any) => RM.readResources(p).filter((r?: any) => r.type === type);
const useOf = (v?: any) => (v === undefined ? undefined : /^(no|false|0|off)$/i.test(str(v)) ? false : true);
const yn = (x?: any) => (x.use === false ? 'no' : 'yes');
const r6 = (x?: any) => Math.round(x * 1e6) / 1e6;
// the value of a period from its change in percent against the previous period (or the base): Spider "value change as percentage"
const fromPct = (list?: any, start?: any, base?: any, key?: any, pct?: any) => { const prev = [...list].filter((x?: any) => x.start < start && x[key] != null && x[key] !== '').sort((a?: any, b?: any) => (a.start < b.start ? -1 : 1)).pop(); return r6((prev ? +prev[key] : base) * (1 + pct / 100)); };
function periodPut(withQty?: any) {
  return (p?: any, v?: any, ex?: any) => {
    const rid = ex ? ex.RES : v.RES, start = ex ? ex.START : v.START;
    if (!RM.readResources(p).some((r?: any) => r.id === rid)) return { error: 'no resource ' + rid };
    const list = availOf(p, rid), at = list.findIndex((x?: any) => x.start === start);
    const patch = keep({ finish: v.FINISH, qty: withQty ? v.QTY : undefined, cost: v.COST === '' ? undefined : v.COST, repeat: v.REPEAT, use: useOf(v.USE), note: v.NOTE });
    if (withQty && patch.qty === undefined && has(v.QTYPCT)) patch.qty = fromPct(list, start, baseQty(p, rid), 'qty', v.QTYPCT);
    if (patch.cost === undefined && has(v.COSTPCT)) patch.cost = fromPct(list, start, PD.baseOf(p, rid).cost, 'cost', v.COSTPCT);
    if (patch.use === true) patch.use = undefined; // only 'no' is stored
    if (ex) { if (at < 0) return { error: 'no period from ' + start }; list[at] = { ...list[at], ...patch }; if (has(v.USE) && patch.use === undefined) delete list[at].use; }
    else list.push({ id: 'p' + (list.length + 1), start, finish: patch.finish || start, qty: has(patch.qty) ? patch.qty : baseQty(p, rid), repeat: 'none', ...patch });
    const r = PD.setPeriods(p, rid, list); return r.error ? { error: 'period ' + r.error } : r;
  };
}
const byType = (p?: any, lv?: any) => (lv.RES === undefined && lv.TYPE ? typeRes(p, lv.TYPE).map((r?: any) => ({ RES: r.id })) : null);
const resRows = (p?: any, keepRow?: any) => RM.readResources(p).flatMap((r?: any) => PD.periodRows(r.cap, PD.baseOf(p, r.id).cost, availOf(p, r.id)).filter(keepRow).map((x?: any) => ({ RES: r.id, TYPE: r.type, START: x.start, FINISH: x.finish, QTY: x.qty, QTYPCT: x.qtyPct == null ? '' : x.qtyPct, COST: x.cost == null ? '' : x.cost, COSTPCT: x.costPct == null ? '' : x.costPct, REPEAT: x.repeat || 'none', USE: yn(x), NOTE: x.note || '' })));
def('resperiods', 'Resource periods', ['RES', 'START'], [f('RES'), f('TYPE'), f('START'), f('FINISH'), f('QTY', 'NUM'), f('QTYPCT', 'NUM'), f('COST', 'NUM'), f('COSTPCT', 'NUM'), f('REPEAT'), f('USE'), f('NOTE')], (p?: any) => resRows(p, () => true), periodPut(true), { multi: true, expand: byType });
def('costperiods', 'Resource cost periods', ['RES', 'START'], [f('RES'), f('TYPE'), f('START'), f('FINISH'), f('COST', 'NUM'), f('COSTPCT', 'NUM'), f('REPEAT'), f('USE'), f('NOTE')],
  (p?: any) => resRows(p, (x?: any) => x.cost != null && x.cost !== '').map(({ QTY, QTYPCT, ...r }: any) => r), periodPut(false), { multi: true, expand: byType });

// ---------------------------------------------------------------- material price periods (ext.F59 prices)
const matModel = (p?: any) => MT.normalizeMaterials(p.ext && p.ext.F59);
def('matperiods', 'Material periods', ['MAT', 'START'], [f('MAT'), f('TYPE'), f('START'), f('PRICE', 'NUM')],
  (p?: any) => { const m = matModel(p); return m.materials.flatMap((x?: any) => (m.prices[x.id] || []).map((q?: any) => ({ MAT: x.code, TYPE: x.type, START: q.date, PRICE: q.price }))); },
  (p?: any, v?: any, ex?: any) => {
    const m = matModel(p), code = ex ? ex.MAT : v.MAT, mat = m.materials.find((x?: any) => x.code.toUpperCase() === str(code).toUpperCase());
    if (!mat) return { error: 'no material ' + code };
    const start = ex ? ex.START : v.START, list = (m.prices[mat.id] || []).map((x?: any) => ({ ...x })), at = list.findIndex((x?: any) => x.date === start);
    if (ex) { if (at < 0) return { error: 'no price from ' + start }; if (has(v.PRICE)) list[at].price = v.PRICE; } else list.push({ date: start, price: v.PRICE === undefined ? mat.price : v.PRICE });
    const r = MT.setPrices(m, mat.id, list); return r.ok ? { project: RM.withExt(p, 'F59', r.model) } : fail(r.error);
  }, { multi: true, expand: (p?: any, lv?: any) => (lv.MAT === undefined && lv.TYPE ? matModel(p).materials.filter((x?: any) => x.type === lv.TYPE).map((x?: any) => ({ MAT: x.code })) : null) });

// ---------------------------------------------------------------- seasonal productivity periods (ext.F57.prod[rid].dated)
def('prodperiods', 'Productivity periods', ['RES', 'START'], [f('RES'), f('START'), f('FINISH'), f('PCT', 'NUM'), f('REPEAT'), f('USE'), f('NOTE')],
  (p?: any) => RM.readResources(p).flatMap((r?: any) => PD.seasonOf(p, r.id).dated.map((d?: any) => ({ RES: r.id, START: d.start, FINISH: d.finish, PCT: d.pct, REPEAT: d.repeat || 'none', USE: yn(d), NOTE: d.note || '' }))),
  (p?: any, v?: any, ex?: any) => {
    const rid = ex ? ex.RES : v.RES; if (!RM.readResources(p).some((r?: any) => r.id === rid)) return { error: 'no resource ' + rid };
    const s = PD.seasonOf(p, rid), dated = clone(s.dated), start = ex ? ex.START : v.START, at = dated.findIndex((d?: any) => d.start === start);
    const patch = keep({ finish: v.FINISH, pct: v.PCT, repeat: v.REPEAT, use: useOf(v.USE), note: v.NOTE });
    if (patch.use === true) patch.use = undefined;
    if (ex) { if (at < 0) return { error: 'no period from ' + start }; dated[at] = { ...dated[at], ...patch }; if (has(v.USE) && patch.use === undefined) delete dated[at].use; } else dated.push({ start, finish: patch.finish || start, pct: has(patch.pct) ? patch.pct : 100, ...(patch.repeat ? { repeat: patch.repeat } : {}), ...(patch.use === false ? { use: false } : {}), ...(patch.note ? { note: patch.note } : {}) });
    const r = PD.setSeason(p, rid, { months: s.months, dated }); return r.error ? { error: 'period ' + r.error } : r;
  });

// ---------------------------------------------------------------- resource production (ext.F57.events, kind start / finish)
def('production', 'Resource production', ['ACT', 'RES', 'MOMENT'], [f('ACT'), f('RES'), f('MOMENT'), f('QTY', 'NUM'), f('OFFSET', 'NUM')],
  (p?: any) => Object.entries(((p.ext || {}).F57 || {}).events || {}).flatMap(([rid, list]: any) => list.filter((e?: any) => e.kind !== 'date').map((e?: any) => ({ ACT: e.act, RES: rid, MOMENT: e.kind, QTY: e.delta, OFFSET: Number(e.offset) || 0 }))),
  (p?: any, v?: any, ex?: any) => {
    const rid = ex ? ex.RES : v.RES, act = ex ? ex.ACT : v.ACT, kind = str(ex ? ex.MOMENT : v.MOMENT).toLowerCase();
    if (!['start', 'finish'].includes(kind)) return { error: 'moment is start or finish' };
    if (!p.activities.some((a?: any) => a.id === act)) return { error: 'no activity ' + act };
    const list = clone((((p.ext || {}).F57 || {}).events || {})[rid] || []), at = list.findIndex((e?: any) => e.kind === kind && e.act === act);
    const patch = keep({ delta: v.QTY, offset: v.OFFSET });
    if (ex) { if (at < 0) return { error: 'no production' }; list[at] = { ...list[at], ...patch }; } else list.push({ kind, act, offset: 0, delta: has(patch.delta) ? patch.delta : 0, ...patch });
    const r = PD.setEvents(p, rid, list); return r.error ? { error: 'production ' + r.error } : r;
  });

// ---------------------------------------------------------------- overtime objects (ext.F57.otObjects)
def('overtime', 'Overtime', ['CODE'], [f('CODE'), f('NAME'), f('CALENDAR'), f('COMPS'), f('RESOURCES'), f('NOTES')],
  (p?: any) => OT.readOt(p).map((o?: any) => ({ CODE: o.code, NAME: o.name, CALENDAR: o.calendar, COMPS: OT.compsText(o.comps), RESOURCES: o.resources.join(', '), NOTES: o.notes })),
  (p?: any, v?: any, ex?: any) => {
    const cur = ex ? OT.readOt(p).find((o?: any) => o.code === ex.CODE) : { code: v.CODE, name: v.NAME || v.CODE, calendar: '', notes: '', comps: {}, resources: [] };
    const comps = has(v.COMPS) ? OT.parseComps(v.COMPS) : (cur as any).comps; if (!comps) return { error: 'comps are code=percent; code=percent' };
    const r = OT.setOt(p, { ...cur, ...keep({ name: v.NAME, calendar: v.CALENDAR, notes: v.NOTES }), comps, resources: has(v.RESOURCES) ? str(v.RESOURCES).split(/[;,]/).map((s?: any) => s.trim()).filter(Boolean) : (cur as any).resources });
    return r.error ? { error: 'overtime ' + r.error } : r;
  });

// ---------------------------------------------------------------- skill assignment: the members of a resource skill
def('skillassign', 'Skill assignments', ['SKILL', 'RES'], [f('SKILL'), f('RES'), f('PRIORITY', 'NUM'), f('LOAD', 'NUM'), f('PROD', 'NUM')],
  (p?: any) => CR.readSkills(p).flatMap((s?: any) => s.members.map((m?: any) => ({ SKILL: s.code, RES: m.res, PRIORITY: m.priority, LOAD: m.load, PROD: m.prod == null ? '' : m.prod }))),
  (p?: any, v?: any, ex?: any) => {
    const code = ex ? ex.SKILL : v.SKILL, s = CR.readSkills(p).find((x?: any) => x.code === code); if (!s) return { error: 'no skill ' + code };
    const rid = ex ? ex.RES : v.RES, members = s.members.map((m?: any) => ({ res: m.res, priority: m.priority, load: m.load, prod: m.prod }));
    const patch = keep({ priority: v.PRIORITY, load: v.LOAD, prod: v.PROD });
    const at = members.findIndex((m?: any) => m.res === rid);
    if (ex) members[at] = { ...members[at], ...patch }; else members.push({ res: rid, priority: members.length + 1, load: 100, prod: null, ...patch });
    const r = CR.setSkill(p, { code: s.code, name: s.name, type: s.type, members }); return r.error ? { error: 'skill ' + r.error } : r;
  });

// ---------------------------------------------------------------- teams of an activity (the F11 team labels; parameters in ext.F51.teams)
def('teams', 'Teams', ['ACT', 'TEAM'], [f('ACT'), f('TEAM'), f('NAME'), f('LAG', 'NUM'), f('PRIO', 'NUM'), f('CALENDAR'), f('SHARE', 'NUM')],
  (p?: any) => p.activities.flatMap((a?: any) => CR.readTeams(p, a.id).map((t?: any) => ({ ACT: a.id, TEAM: t.id, NAME: t.name, LAG: t.lag, PRIO: t.prio, CALENDAR: t.calendar, SHARE: t.share == null ? '' : t.share }))),
  (p?: any, v?: any, ex?: any) => {
    const act = ex ? ex.ACT : v.ACT, id = ex ? ex.TEAM : v.TEAM;
    if (!ex) return { error: 'no team ' + id + ' on ' + act }; // a team exists when assignments carry its label; the book sets its parameters
    const r = CR.setTeam(p, act, id, keep({ name: v.NAME, lag: v.LAG, prio: v.PRIO, calendar: v.CALENDAR, share: v.SHARE })); return r.error ? { error: 'team ' + r.error } : r;
  });

// ---------------------------------------------------------------- structures: phases of the main WBS, nodes of manual structures, the structures themselves
const phaseNodes = (p?: any) => ST.mainTree(p).nodes;
def('phases', 'Phases (WBS)', ['CODE'], [f('CODE'), f('NAME'), f('PARENT')],
  (p?: any) => phaseNodes(p).map((n?: any) => ({ CODE: n.code, NAME: n.name, PARENT: n.parent || '' })),
  (p?: any, v?: any, ex?: any) => {
    const nodes = phaseNodes(p), by = (c?: any) => nodes.find((n?: any) => n.code === c);
    if (!ex) { // ASSUMED: the project numbers a new phase itself, so the code of the book row only links the row
      const par = str(v.PARENT) === '' ? { path: '' } : by(str(v.PARENT)); if (!par) return { error: 'no parent phase ' + v.PARENT };
      return ST.newPhase(p, { at: par.path, below: !!par.path, name: v.NAME || v.CODE });
    }
    let q = p;
    if (has(v.NAME)) { const r = ST.renamePhase(q, by(ex.CODE).path, v.NAME); if ((r as any).error) return fail(r); q = (r as any).project; }
    if (has(v.PARENT)) {
      const now = phaseNodes(q), me = now.find((n?: any) => n.code === ex.CODE), pn = str(v.PARENT) === '' ? { path: '' } : now.find((n?: any) => n.code === v.PARENT);
      if (!pn) return { error: 'no parent phase ' + v.PARENT };
      const r = ST.movePhase(q, me.path, pn.path); if ((r as any).error) return fail(r); q = (r as any).project;
    }
    return { project: q };
  });

const TYPES = ['OBS', 'RBS', 'MBS', 'WBS'];
const manual = (p?: any) => ST.structureList(p).filter((s?: any) => s.kind === 'manual');
def('structures', 'Structures', ['CODE'], [f('CODE'), f('NAME'), f('TYPE')],
  (p?: any) => ST.structureList(p).filter((s?: any) => s.code !== ST.MAIN).map((s?: any) => ({ CODE: s.code, NAME: s.name, TYPE: s.type })),
  (p?: any, v?: any, ex?: any) => {
    if (ex) { if (has(v.TYPE) && str(v.TYPE).toUpperCase() !== ex.TYPE) return { error: 'the type of a structure is fixed' }; return has(v.NAME) ? ST.updateStructure(p, ex.CODE, { name: v.NAME }) : { project: p }; }
    const type = str(v.TYPE || 'OBS').toUpperCase(); if (!TYPES.includes(type)) return { error: 'type is one of ' + TYPES.join(', ') };
    const a = ST.addStructure(p, { name: v.NAME || v.CODE, type }); if (a.error) return fail(a);
    // ASSUMED: the book code becomes the structure code (nothing refers to a new structure yet); the active-structure pointer falls back to the first one
    return v.CODE && v.CODE !== a.code && !ST.structureList(a.project).some((s?: any) => s.code === v.CODE) ? ST.updateStructure(a.project, a.code, { code: v.CODE }) : a;
  });
def('structnodes', 'Structure nodes (OBS, MBS, ...)', ['STRUCT', 'CODE'], [f('STRUCT'), f('CODE'), f('NAME'), f('PARENT')],
  (p?: any) => manual(p).flatMap((s?: any) => (s.nodes || []).map((n?: any) => ({ STRUCT: s.code, CODE: n.code, NAME: n.name, PARENT: n.parent || '' }))),
  (p?: any, v?: any, ex?: any) => {
    const sc = ex ? ex.STRUCT : v.STRUCT, s = manual(p).find((x?: any) => x.code === sc); if (!s) return { error: 'no manual structure ' + sc };
    const nodes = (s.nodes || []).map((n?: any) => ({ ...n })), code = ex ? ex.CODE : v.CODE, at = nodes.findIndex((n?: any) => n.code === code);
    const parent = has(v.PARENT) ? (str(v.PARENT) || null) : undefined;
    if ((parent && !nodes.some((n?: any) => n.code === parent)) || parent === code) return { error: 'no parent node ' + parent };
    for (let q = parent; q;) { if (q === code) return { error: 'a node cannot sit under itself' }; q = (nodes.find((n?: any) => n.code === q) || {}).parent; }
    if (ex) nodes[at] = { ...nodes[at], ...keep({ name: v.NAME, parent }) }; else nodes.push({ code, name: v.NAME || code, parent: parent || null });
    return ST.updateStructure(p, sc, { nodes });
  });

// Material / resource group trees (the departments of F104, Spider Material and Resource Gantt reference books): CODE is the id of the node, a new row is numbered by the project.
for (const [id, scope, label] of [['matgroups', 'mat', 'Material structure (groups)'], ['resgroups', 'res', 'Resource structure (departments, groups)']]) {
  def(id, label, ['CODE'], [f('CODE'), f('NAME'), f('SHORT'), f('PARENT'), f('MEMBERS')],
    (p?: any) => PK.readDepts(p, scope).map((d?: any) => ({ CODE: d.id, NAME: d.name, SHORT: d.short || '', PARENT: d.parent || '', MEMBERS: d.members.join(',') })),
    (p?: any, v?: any, ex?: any) => {
      const list = PK.readDepts(p, scope), parent = has(v.PARENT) ? (str(v.PARENT) || null) : undefined;
      if (parent && !list.some((d?: any) => d.id === parent)) return { error: 'no parent node ' + parent };
      const members = has(v.MEMBERS) ? str(v.MEMBERS).split(/[,;]/).map((x?: any) => x.trim()).filter(Boolean) : undefined;
      let q = p, code = ex && ex.CODE;
      if (!ex) { const r = PK.addDept(q, { name: v.NAME || v.CODE, parent: parent || null, scope }); if (r.error) return fail(r); q = r.project; code = r.id; }
      else if (parent !== undefined && parent !== (list.find((d?: any) => d.id === code).parent || null)) { const r = PK.moveDept(q, code, parent); if (r.error) return fail(r); q = r.project; }
      const patch = keep({ short: has(v.SHORT) ? str(v.SHORT) : undefined, name: ex && has(v.NAME) ? str(v.NAME) : undefined });
      if (Object.keys(patch).length) { const r = PK.setDept(q, code, patch); if (r.error) return fail(r); q = r.project; }
      if (members) { const r = PK.setDept(q, code, { members }); if (r.error) return fail(r); q = r.project; } // members go through their own writer
      return { project: q };
    });
}

// Projects (PBS) book: the programme PBS (ext.F75.prog) through pbsEdit.js, the same edits as the PBS table of the Portfolio window. CODE is the key; a new row takes the given CODE.
// Member projects are never changed here (their node is set in the Portfolio window).
def('pbs', 'Projects (PBS)', ['CODE'], [f('CODE'), f('NAME'), f('PARENT'), f('MANAGER'), f('PRIORITY', 'NUM')],
  (p?: any) => { const prog = (extOf(p, 'F75') || {}).prog; return prog ? prog.pbs.map((n?: any) => ({ CODE: PE.codeOf(n), NAME: n.name, PARENT: n.parent == null ? '' : PE.codeOf(prog.pbs.find((x?: any) => x.id === n.parent) || { id: n.parent }), MANAGER: n.manager || '', PRIORITY: n.priority == null ? '' : n.priority })) : []; },
  (p?: any, v?: any, ex?: any) => {
    const prog = (extOf(p, 'F75') || {}).prog; if (!prog) return { error: 'no programme: create it in the Portfolio window' };
    const idOf = (code?: any) => (prog.pbs.find((n?: any) => PE.codeOf(n).toLowerCase() === str(code).toLowerCase()) || {}).id;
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
  (p?: any) => LC.readChars(p).map((r?: any) => ({ CHAR: r.char, FROM: r.from, TO: r.to, VALUE: r.value })),
  (p?: any, v?: any, ex?: any) => {
    const list = LC.readChars(p), key = ex || { CHAR: v.CHAR, FROM: v.FROM, TO: v.TO };
    const at = list.findIndex((r?: any) => r.char === key.CHAR && r.from === +key.FROM && r.to === +key.TO);
    const c = LC.checkChar({ char: key.CHAR, from: key.FROM, to: key.TO, value: has(v.VALUE) ? v.VALUE : at >= 0 ? list[at].value : null }); if (c.error || !c.row) return { error: c.error };
    if (at >= 0) list[at] = c.row; else list.push(c.row);
    return { project: withExt(p, 'F72', { ...(extOf(p, 'F72') || {}), linear: list }) };
  });

// Actual material costs book (ext.F59.actuals): one row per material and month. ASSUMED: a second hand entry with the same material and month is shown but the book updates the first.
const matActuals = (p?: any) => { const m = MT.normalizeMaterials(extOf(p, 'F59')), code = new Map(m.materials.map((x?: any) => [x.id, x.code])); return { m, code, rows: m.actuals.map((a?: any) => ({ a, MAT: code.get(a.mat) || a.mat, PERIOD: a.period })) }; };
def('matactuals', 'Actual material costs', ['MAT', 'PERIOD'], [f('MAT'), f('PERIOD'), f('QTY', 'NUM'), f('UNITCOST', 'NUM'), f('COST', 'NUM')],
  (p?: any) => matActuals(p).rows.map((r?: any) => ({ MAT: r.MAT, PERIOD: r.PERIOD, QTY: r.a.qty, UNITCOST: r.a.unitCost == null ? '' : r.a.unitCost, COST: r.a.cost })),
  (p?: any, v?: any, ex?: any) => {
    const { m, rows } = matActuals(p), key = ex || v, at = rows.find((r?: any) => r.MAT === key.MAT && r.PERIOD === key.PERIOD);
    const put = (model?: any) => ({ project: withExt(p, 'F59', model) });
    if (at) { // a changed quantity or unit cost re-prices the row unless the book gives the cost itself
      const qty = has(v.QTY) ? v.QTY : at.a.qty, uc = has(v.UNITCOST) ? v.UNITCOST : at.a.unitCost;
      if (!(qty >= 0) || !Number.isFinite(+qty)) return { error: 'quantity must be a number' };
      const cost = has(v.COST) ? +v.COST : has(v.QTY) || has(v.UNITCOST) ? +qty * (uc == null || uc === '' ? 0 : +uc) : at.a.cost;
      return put({ ...m, actuals: m.actuals.map((a?: any) => (a === at.a ? { ...a, qty: +qty, unitCost: uc === '' ? null : uc, cost } : a)) });
    }
    const mat = m.materials.find((x?: any) => x.code === key.MAT); if (!mat) return { error: 'no material ' + key.MAT };
    const r = MT.addActual(m, { mat: mat.id, period: key.PERIOD, qty: has(v.QTY) ? v.QTY : 0, unitCost: has(v.UNITCOST) ? v.UNITCOST : null, cost: has(v.COST) ? v.COST : null, source: 'book' });
    return r.ok ? put(r.model) : { error: r.error };
  });

// ---------------------------------------------------------------- performance archive (ext.F34.archive): the actual data of a period, edited selectively
const FACT = ['VOLDONE', 'PCT', 'RESHOURS', 'ACTUALCOST'], FACT_KEY = { VOLDONE: 'volDone', PCT: 'pct', RESHOURS: 'resHours', ACTUALCOST: 'actualCost' };
const DATE = /^\d{4}-\d{2}-\d{2}$/;
def('perfarchive', 'Performance archive', ['ACT', 'START', 'FINISH'], [f('ACT'), f('START'), f('FINISH'), ...FACT.map((c?: any) => f(c, 'NUM'))],
  (p?: any) => readRecord(p).archive.flatMap((per?: any) => (per.rows || []).map((r?: any) => ({ ACT: r.id, START: per.start, FINISH: per.finish, ...Object.fromEntries(FACT.map((c?: any) => [c, r[(FACT_KEY as Record<string, any>)[c]] == null ? '' : r[(FACT_KEY as Record<string, any>)[c]]])) }))),
  (p?: any, v?: any, ex?: any) => {
    const rec = readRecord(p), archive = clone(rec.archive), act = ex ? ex.ACT : v.ACT, a = p.activities.find((x?: any) => x.id === act);
    if (!a) return { error: 'no activity ' + act };
    const start = ex ? ex.START : v.START, finish = ex ? ex.FINISH : v.FINISH;
    if (!DATE.test(str(start)) || !DATE.test(str(finish)) || finish < start) return { error: 'the actual period needs a start and a finish date, in order' };
    const patch = Object.fromEntries(FACT.filter((c?: any) => has(v[c])).map((c?: any) => [(FACT_KEY as Record<string, any>)[c], v[c]]));
    if (has(patch.pct) && !(patch.pct >= 0 && patch.pct <= 100)) return { error: 'pct is 0..100' };
    let per = archive.find((x?: any) => x.start === start && x.finish === finish);
    if (!per) { per = { id: (archive.length ? Math.max(...archive.map((x?: any) => x.id || 0)) : 0) + 1, start, finish, fromVer: null, toVer: null, rows: [] }; archive.push(per); }
    const row = per.rows.find((r?: any) => r.id === act);
    if (row) Object.assign(row, patch);
    else { const pct = has(patch.pct) ? patch.pct : 0; per.rows.push({ id: act, name: a.name, kind: a.dur === 0 ? 'milestone' : 'duration', volDone: 0, volPeriod: 0, pct, status: pct >= 100 ? 'Complete' : pct > 0 ? 'Active' : 'NotStart', remainH: 0, spentH: 0, resHours: 0, workload: 0, qtyActual: 0, matCost: 0, matFixed: 0, actualCost: 0, flags: [], ...patch }); }
    return { project: withRecord(p, { ...rec, archive }) };
  });

export const BOOK_TABLES = T;

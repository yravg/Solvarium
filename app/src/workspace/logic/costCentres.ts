// Cost centres (F58: SP-05-11, SP-08-04, SP-18-16, SP-20-19). A centre groups components (and objects: resources, materials) and rolls cost
// up per activity, resource, assignment and WBS phase. A DERIVED centre is computed from other centres (Custo Total = Investimento +
// Operacao + Despesas + Reserva; Fluxo de Caixa = Custo Total + Financiamento). Every value says whether the unit cost was APPLIED
// (money: quantity x unit cost) or IGNORED (the quantity before the unit cost), because the two differ by design (SP-08-04).
//
//   centre { id, code, name, short, incSpend, incProfit, allMaterials (every material of the project takes part), members: [{ type: 'component' | 'resource' | 'material', id }],
//            derived: null | [{ centre, sign: 1 | -1 }], ignoreUnitCost }
//   A component, resource or material belongs to ONE centre (moving it removes it from the previous one).
// Stored on the project as project.ext.F58 = { v: 1, centres: [...], seq }.
import { r2 } from './ctx.js';

export type CentreMemberType = 'component' | 'resource' | 'material';

export interface CentreMember {
  type: CentreMemberType;
  id: string;
}

export interface DerivedPart {
  centre: string;
  sign?: number;
}

export interface CostCentre {
  id: string;
  code: string;
  name: string;
  short: string;
  incSpend: boolean;
  incProfit: boolean;
  allMaterials: boolean;
  members: CentreMember[];
  derived?: DerivedPart[] | null;
  ignoreUnitCost: boolean;
  [k: string]: unknown;
}

export interface CostCentresModel {
  v: 1;
  centres: CostCentre[];
  seq: number;
}

export interface CostLineLike {
  res?: string | null;
  mat?: string | null;
  comp?: string | null;
  act?: string | null;
  kind?: string;
  obj?: string | null;
  phase?: string | null;
  total?: number;
  qty?: number;
}

export interface CostCalcLike {
  lines: CostLineLike[];
  components: Record<string, { formulaTotal?: number | null }> | Record<string, unknown> | object;
}

export interface CentreValueRow {
  id: string;
  code: string;
  value: number;
  qty: number;
  formulaTotal: number | null;
  lines: number;
  derived: boolean;
  comps: Set<string>;
  mode: 'applied' | 'ignored';
  shown: number;
}

export interface CentreMutationResult {
  ok: boolean;
  id: string;
  model: CostCentresModel;
  error?: string;
}

export const emptyCentres = (): CostCentresModel => ({ v: 1, centres: [], seq: 0 });
export function normalizeCentres(raw: unknown): CostCentresModel {
  if (!raw || typeof raw !== 'object') return emptyCentres();
  const r = raw as Partial<CostCentresModel>;
  return { v: 1, seq: r.seq || 0, centres: (r.centres || []).map(c => ({ ...c, short: c.short ?? '', incSpend: c.incSpend ?? true, incProfit: c.incProfit ?? false, allMaterials: c.allMaterials ?? false, members: c.members ?? [], derived: c.derived ?? null, ignoreUnitCost: c.ignoreUnitCost ?? false })) };
}
const nid = (m: CostCentresModel): { id: string; seq: number } => { let n = (m.seq || 0) + 1; const used = new Set(m.centres.map(c => c.id)); while (used.has('G' + n)) n++; return { id: 'G' + n, seq: n }; };

export function addCentre(model: CostCentresModel, patch: Partial<CostCentre> = {}): CentreMutationResult {
  const { id, seq } = nid(model), code = patch.code || id;
  if (model.centres.some(c => c.code.toLowerCase() === String(code).toLowerCase())) return { ok: false, error: 'centre code ' + code + ' is already used' } as CentreMutationResult;
  const c: CostCentre = { short: '', incSpend: true, incProfit: false, allMaterials: false, members: [], derived: null, ignoreUnitCost: false, name: code, ...patch, id, code };
  return { ok: true, id, model: { ...model, seq, centres: [...model.centres, c] } };
}
export function updateCentre(model: CostCentresModel, id: string | undefined, patch: Partial<CostCentre>): CentreMutationResult {
  if (!id || !model.centres.some(c => c.id === id)) return { ok: false, error: 'no centre ' + id } as CentreMutationResult;
  if ('code' in patch) {
    if (!String(patch.code).trim()) return { ok: false, error: 'a centre needs a code' } as CentreMutationResult;
    if (model.centres.some(c => c.id !== id && c.code.toLowerCase() === String(patch.code).toLowerCase())) return { ok: false, error: 'centre code ' + patch.code + ' is already used' } as CentreMutationResult;
  }
  if ('derived' in patch && patch.derived) {
    const next = model.centres.map(c => (c.id === id ? { ...c, derived: patch.derived! } : c));
    const cyc = derivedCycle(next); if (cyc) return { ok: false, error: 'circular derived centres: ' + cyc } as CentreMutationResult;
  }
  return { ok: true, id, model: { ...model, centres: model.centres.map(c => (c.id === id ? { ...c, ...patch } : c)) } };
}
export function removeCentre(model: CostCentresModel, id: string): CostCentresModel {
  return { ...model, centres: model.centres.filter(c => c.id !== id).map(c => (c.derived ? { ...c, derived: c.derived.filter(p => p.centre !== id) } : c)) };
}
export function moveCentre(model: CostCentresModel, id: string, dir: number): CostCentresModel {
  const i = model.centres.findIndex(c => c.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= model.centres.length) return model;
  const a = model.centres.slice(); [a[i], a[j]] = [a[j], a[i]]; return { ...model, centres: a };
}
/** Drag to reorder: put centre `id` just before centre `beforeId` (null = at the end). Unknown ids or a drop on itself change nothing. */
export function moveCentreTo(model: CostCentresModel, id: string, beforeId: string | null): CostCentresModel {
  const from = model.centres.findIndex(c => c.id === id);
  if (from < 0 || id === beforeId || (beforeId != null && !model.centres.some(c => c.id === beforeId))) return model;
  const a = model.centres.slice(), [x] = a.splice(from, 1), to = beforeId == null ? a.length : a.findIndex(c => c.id === beforeId);
  a.splice(to, 0, x); return { ...model, centres: a };
}
/** Put a component / resource / material in a centre; it leaves the centre it was in. on=false removes it. */
export function setMember(model: CostCentresModel, centreId: string | undefined, type: CentreMemberType, id: string, on = true): CostCentresModel {
  const centres = model.centres.map(c => {
    const rest = (c.members || []).filter(m => !(m.type === type && m.id === id));
    if (c.id === centreId && on && !c.derived) return { ...c, members: [...rest, { type, id }] };
    return { ...c, members: rest };
  });
  return { ...model, centres };
}
function derivedCycle(centres: CostCentre[]): string | null {
  const by = new Map(centres.map(c => [c.id, c])), state: Record<string, number> = {};
  const visit = (id: string, path: string[]): string | null => {
    if (state[id] === 2) return null;
    if (state[id] === 1) return path.slice(path.indexOf(id)).concat(id).map(x => (by.get(x) || { code: x }).code || x).join(' -> ');
    state[id] = 1; const c = by.get(id);
    for (const p of (c && c.derived) || []) { const r = visit(p.centre, path.concat(id)); if (r) return r; }
    state[id] = 2; return null;
  };
  for (const c of centres) { const r = visit(c.id, []); if (r) return r; }
  return null;
}

/** Which centre a cost line belongs to: a resource or material centre first (the object), then the component's centre; null = none. */
export function centreOfLine(
  centres: Array<{ id?: string; derived?: Array<{ centre: string; sign?: number }> | null; members?: CentreMember[]; allMaterials?: boolean }>,
  line: CostLineLike,
): string | null {
  const base = centres.filter(c => !c.derived);
  const has = (c: { members?: CentreMember[] }, type: CentreMemberType, id: string | null | undefined): boolean => id != null && (c.members || []).some(m => m.type === type && m.id === id);
  let hit: { id?: string } | undefined;
  if (line.res) hit = base.find(c => has(c, 'resource', line.res));
  if (!hit && line.mat) hit = base.find(c => has(c, 'material', line.mat)) || base.find(c => c.allMaterials); // "All materials": every material of the project is a participant
  if (!hit) hit = base.find(c => has(c, 'component', line.comp));
  return hit && hit.id ? hit.id : null;
}

/**
 * Value of every centre. calc = costModel.calcModel(...). Returns { [centreId]: { id, code, value, qty, formulaTotal, mode, lines, derived } } where
 * value = money with the unit cost applied, qty = the quantity before the unit cost, formulaTotal = the formula results of the components
 * that have a formula (unit cost ignored), `shown` = what the column prints given the centre's mode (value, or qty when it ignores unit cost).
 */
export function centreValues(calc: CostCalcLike, cmodel: CostCentresModel): Record<string, CentreValueRow> {
  const cs = cmodel.centres, out: Record<string, CentreValueRow> = {};
  for (const c of cs) if (!c.derived) out[c.id] = { id: c.id, code: c.code, value: 0, qty: 0, formulaTotal: null, lines: 0, derived: false, comps: new Set(), mode: 'applied', shown: 0 };
  for (const ln of calc.lines) {
    const id = centreOfLine(cs, ln); if (!id) continue;
    const o = out[id]; o.value += ln.total || 0; o.qty += ln.qty || 0; o.lines++; if (ln.comp) o.comps.add(ln.comp);
  }
  for (const c of cs) if (!c.derived) {
    const compsMap = (calc.components || {}) as Record<string, { formulaTotal?: number | null }>;
    for (const m of c.members || []) if (m.type === 'component') {
      const row = compsMap[m.id];
      if (row && row.formulaTotal != null) out[c.id].formulaTotal = (out[c.id].formulaTotal || 0) + row.formulaTotal;
    }
  }
  // derived centres, in dependency order
  const done = new Set<string>(), by = new Map(cs.map(c => [c.id, c]));
  const resolve = (c: CostCentre): void => {
    if (done.has(c.id) || !c.derived) return;
    let v = 0, q = 0;
    for (const p of c.derived) {
      const src = by.get(p.centre); if (!src) continue;
      if (src.derived) resolve(src);
      const s = out[p.centre]; if (!s) continue;
      v += (p.sign || 1) * s.value; q += (p.sign || 1) * s.qty;
    }
    // a derived centre has no formula total: adding formula results of unlike centres would mix what the book keeps apart
    out[c.id] = { id: c.id, code: c.code, value: v, qty: q, formulaTotal: null, lines: 0, derived: true, comps: new Set(), mode: 'applied', shown: 0 };
    done.add(c.id);
  };
  for (const c of cs) resolve(c);
  for (const c of cs) { const o = out[c.id]; if (o) { o.mode = c.ignoreUnitCost ? 'ignored' : 'applied'; o.shown = c.ignoreUnitCost ? o.qty : o.value; } }
  return out;
}

/** Spend / profit totals by the IncSpend / IncProf flags of the base centres. */
export function centreTotals(calc: CostCalcLike, cmodel: CostCentresModel): { spend: number; profit: number } {
  const v = centreValues(calc, cmodel); let spend = 0, profit = 0;
  for (const c of cmodel.centres) { if (c.derived) continue; if (c.incSpend) spend += v[c.id].shown; if (c.incProfit) profit += v[c.id].shown; }
  return { spend, profit };
}

/** Roll-up table: rows of one dimension ('activity' | 'resource' | 'assignment' | 'phase') x the base centres (+ 'none').
 *  { columns: [{ id, code, name, mode }], rows: [{ key, label, cells: { [centreId | 'none']: number }, total }], totals } */
export function rollup(
  calc: CostCalcLike,
  cmodel: CostCentresModel,
  dimension: 'activity' | 'resource' | 'assignment' | 'phase' | string,
  labelOf: (k: string) => string = (k) => k,
): { columns: Array<{ id: string; code: string; name: string; mode: 'applied' | 'ignored' }>; rows: Array<{ key: string; label: string; cells: Record<string, number>; total: number }>; totals: Record<string, number> & { total: number } } {
  const cs = cmodel.centres.filter(c => !c.derived);
  const rows = new Map<string, { key: string; label: string; cells: Record<string, number>; total: number }>();
  const keyOf = (ln: CostLineLike): string | null => {
    if (dimension === 'activity') return ln.act || null;
    if (dimension === 'resource') return ln.res || null;
    if (dimension === 'assignment') return ln.kind === 'assignment' ? (ln.obj || null) : null;
    if (dimension === 'phase') return ln.phase || null;
    return null;
  };
  for (const ln of calc.lines) {
    const k = keyOf(ln); if (k == null) continue;
    const cid = centreOfLine(cmodel.centres, ln) || 'none', c = cs.find(x => x.id === cid);
    const val = c && c.ignoreUnitCost ? (ln.qty || 0) : (ln.total || 0);
    const r = rows.get(k) || { key: k, label: labelOf(k), cells: {}, total: 0 };
    r.cells[cid] = (r.cells[cid] || 0) + val; r.total += val; rows.set(k, r);
  }
  const list = [...rows.values()];
  const totals: Record<string, number> & { total: number } = { total: 0 };
  for (const r of list) { for (const [k, v] of Object.entries(r.cells)) totals[k] = (totals[k] || 0) + v; totals.total += r.total; }
  return { columns: cs.map(c => ({ id: c.id, code: c.code, name: c.name, mode: c.ignoreUnitCost ? 'ignored' : 'applied' })), rows: list, totals };
}

/** Components that point at no centre, centres with no member, derived centres that name a missing centre. */
export function centreIssues(cmodel: CostCentresModel, costModel: { components: Array<{ id: string; name: string; system?: string }> }): Array<{ kind: 'component' | 'empty' | 'derived'; id: string; text: string }> {
  const out: Array<{ kind: 'component' | 'empty' | 'derived'; id: string; text: string }> = [];
  const inCentre = new Set(cmodel.centres.flatMap(c => (c.members || []).filter(m => m.type === 'component').map(m => m.id)));
  for (const c of costModel.components) if (!inCentre.has(c.id) && c.system !== 'res') out.push({ kind: 'component', id: c.id, text: c.name + ' has no centre' });
  for (const c of cmodel.centres) if (!c.derived && !(c.members || []).length) out.push({ kind: 'empty', id: c.id, text: c.name + ' has no member' });
  const ids = new Set(cmodel.centres.map(c => c.id));
  for (const c of cmodel.centres) for (const p of c.derived || []) if (!ids.has(p.centre)) out.push({ kind: 'derived', id: c.id, text: c.name + ' is derived from a centre that no longer exists' });
  return out;
}

/** Suggest centres from the project's resources: plant (excavators, rigs, cranes) versus labour, plus Prelims for the time-related component. */
export function suggestCentres(project: unknown, costModel: unknown): CostCentresModel {
  const proj = (project || {}) as { resources?: Array<{ id: string; name?: string }> };
  const cm = (costModel || {}) as { components?: Array<{ id: string; system?: string }> };
  let m = emptyCentres();
  const plant = /excav|rig|crane|plant|pile|piling|loader|truck|dozer/i;
  const add = (patch: Partial<CostCentre>): string => { const r = addCentre(m, patch); if (r.ok && r.model && r.id) { m = r.model; return r.id; } return ''; };
  const lab = add({ code: 'LAB', name: 'Labour', short: 'Lab' }), pla = add({ code: 'PLA', name: 'Plant', short: 'Pla' }), mat = add({ code: 'MAT', name: 'Materials', short: 'Mat', ignoreUnitCost: true }), pre = add({ code: 'PRE', name: 'Prelims', short: 'Pre' });
  for (const r of proj.resources || []) m = setMember(m, plant.test(r.name || r.id) ? pla : lab, 'resource', r.id, true);
  const td = (cm.components || []).find(c => c.system === 'td'); if (td) m = setMember(m, pre, 'component', td.id, true);
  void mat; return m;
}

// ---------------------------------------------------------------- the House A centres (U7): 5 centres, 2 derived
/** costModel = costModel.houseAModel(); components are looked up by code (C1..C6). */
export function houseACentres(costModel: { components: Array<{ id: string; code: string }> }): CostCentresModel {
  let m = emptyCentres();
  const id = (code: string): string => (costModel.components.find(c => c.code === code) || { id: '' }).id;
  const add = (patch: Partial<CostCentre>): string => { const r = addCentre(m, patch); if (r.ok && r.model && r.id) { m = r.model; return r.id; } return ''; };
  const inv = add({ code: 'INV', name: 'Investimento', short: 'Inv' }), ope = add({ code: 'OPE', name: 'Operacao', short: 'Ope' }), des = add({ code: 'DES', name: 'Despesas', short: 'Des' }),
    res = add({ code: 'RES', name: 'Reserva', short: 'Res' }), fin = add({ code: 'FIN', name: 'Financiamento', short: 'Fin', incSpend: false, incProfit: true });
  for (const [c, codes] of [[inv, ['C1', 'C2']], [ope, ['C3']], [des, ['C4']], [res, ['C5']], [fin, ['C6']]] as Array<[string, string[]]>) for (const code of codes) m = setMember(m, c, 'component', id(code), true);
  const ct = add({ code: 'CT', name: 'Custo Total', short: 'Ct', derived: [inv, ope, des, res].map(c => ({ centre: c, sign: 1 as const })) });
  add({ code: 'FC', name: 'Fluxo de Caixa', short: 'Fc', incSpend: false, derived: [{ centre: ct, sign: 1 }, { centre: fin, sign: 1 }] });
  return m;
}
export const round2 = r2;

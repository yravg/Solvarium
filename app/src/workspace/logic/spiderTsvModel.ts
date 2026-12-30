// The cost, material and structure tables of a Spider table set, written from the window models (F32 costs, F17 resource rates, F59 materials, F21 structures)
// for a project that has no carried table set to follow (EXP-001, W-33). The inverse of io/spiderModel.js: only INPUT columns are written; Plan, Total and the
// calculated dates of a structure are Spider's own calculation. Pure: no DOM, no React. Docs: docs/prds/spider-import-map.md.
import { spiderOrder } from './spiderColumns.ts';
import { normalizeFunding, baseCodeOf, exportMultipliers, exportOptsOf } from './finance.ts';

export interface SpiderTsvTable {
  fields: string[];
  rows: string[][];
}

export interface ModelTablesResult {
  tables: Record<string, SpiderTsvTable>;
  warnings: string[];
}

const s = (v: unknown): string => (v == null ? '' : String(v));
const yn = (b: unknown): string => (b ? 'Yes' : 'No');
const nz = (v: unknown): string => (v == null || v === '' || Number(v) === 0 ? '' : String(v));
const table = (name: string, objs: Array<Record<string, unknown>>): SpiderTsvTable => { // rows as objects -> { fields (Spider header order), rows }
  const f: string[] = []; for (const o of objs) for (const k of Object.keys(o)) if (!f.includes(k)) f.push(k);
  const fields = spiderOrder(name, f); return { fields, rows: objs.map((o) => fields.map((k) => s(o[k]))) };
};
const STRUCT: Record<string, string> = { OBS: 'obs', RBS: 'rbs', MBS: 'mbs' };

/** rows of `gen` joined into `base` by Code: blank cells of a base row are filled from the generated row, rows the base lacks are appended (columns in Spider order) */
export function mergeByCode(name: string, base: SpiderTsvTable, gen: SpiderTsvTable): SpiderTsvTable {
  const fields = spiderOrder(name, [...new Set([...base.fields, ...gen.fields])]), ib = base.fields.indexOf('Code'), ig = gen.fields.indexOf('Code');
  const cell = (t: SpiderTsvTable, r: string[], f: string): string => { const i = t.fields.indexOf(f); return i < 0 ? '' : r[i] ?? ''; };
  const byCode = new Map(gen.rows.map((r) => [r[ig], r])), have = new Set(base.rows.map((r) => r[ib]));
  const rows = base.rows.map((r) => { const g = byCode.get(r[ib]); return fields.map((f) => cell(base, r, f) || (g ? cell(gen, g, f) : '')); });
  for (const r of gen.rows) if (!have.has(r[ig])) rows.push(fields.map((f) => cell(gen, r, f)));
  return { fields, rows };
}

/**
 * -> { tables: { name: { fields, rows } }, warnings }. Only tables that have rows are returned.
 * ASSUMED: a material price is a mat_cost row (MatCode, CostCode, Fix); the cost it is under is the one it was read from (`costCode` of the material), else the first
 * cost component written. No probe file holds a priced material, so the shape follows Appendix C (MatCode, CostCode, Fix) and is not checked against Spider.
 */
export function modelTables(project: any): ModelTablesResult {
  const ext = (project && project.ext) || {}, F32 = ext.F32, F17 = ext.F17, F59 = ext.F59, F21 = ext.F21, warnings: string[] = [], out: Record<string, SpiderTsvTable> = {};
  const put = (name: string, objs: Array<Record<string, unknown>>): void => { if (objs.length) out[name] = table(name, objs); };

  // ---- costs (F32): the components a Spider file can hold (imported ones, and any a cost entry uses); the system rate-card, time and penalty ones are the app's own
  const code = new Map<string, string>();
  if (F32 && Array.isArray(F32.components)) {
    const used = new Set((F32.entries || []).map((e: any) => e.comp));
    const comps = F32.components.filter((c: any) => !c.system && (String(c.id).startsWith('sp_') || used.has(c.id)));
    for (const c of comps) {
      code.set(c.id, c.code);
      if (c.basis && c.basis !== 'fixed' && !String(c.id).startsWith('sp_')) warnings.push(`Cost component ${c.code}: Spider's cost table holds a unit cost only, the ${c.basis} basis is not written.`);
    }
    // F-01 toggle (F64 exportOpts.apply, default off): Cost = the multiplier at the report date; a currency without a rate keeps the stored cost and is listed, or stops the write (onError 'block')
    const fund = normalizeFunding(ext.F64), eo = exportOptsOf(fund), mult = new Map<string, number>();
    if (eo.apply) {
      const at = fund.reportDate || project.startDate, rows = exportMultipliers(F32, baseCodeOf(fund, project.currency), fund.currencies, at).filter((r: any) => code.has(r.comp));
      const bad = rows.filter((r: any) => r.error);
      if (bad.length && eo.onError === 'block') throw new Error('Cost multipliers cannot be applied: ' + bad.map((r: any) => r.code + ' (' + r.error + ')').join(', ') + '. Add the rate in Currencies, or choose "Write and list the errors".');
      for (const r of rows) if (!r.error) mult.set(r.comp, r.multiplier);
      warnings.push('Cost multipliers applied at ' + at + ' (Currencies, export option).', ...bad.map((r: any) => 'Cost component ' + r.code + ' keeps its stored cost: ' + r.error + '.'));
    }
    put('cost', comps.map((c: any) => ({ Code: c.code, Name: c.name, Cost: mult.has(c.id) ? mult.get(c.id) : c.unitCost, ByFormula: yn(c.spiderByFormula), Discount: nz(c.npvRate), f_Capital: c.capital ? 'Yes' : '', f_CalcOvertime: yn(c.calcOvertime !== false), f_UseInSched: yn(c.sched), f_UseInRisk: yn(c.risk) })));
    const entry = (e: any, extra: Record<string, unknown>) => ({ ...extra, CostCode: code.get(e.comp), Hour: e.hour == null ? '' : s(e.hour), Fix: nz(e.fix) });
    const ok = (e: any): boolean => code.has(e.comp) && (nz(e.fix) !== '' || e.hour != null);
    const opers: Array<Record<string, unknown>> = F32.entries.filter((e: any) => e.kind === 'activity' && ok(e)).map((e: any) => entry(e, { OperCode: e.obj }));
    const assigns: Array<Record<string, unknown>> = F32.entries.filter((e: any) => e.kind === 'assignment' && ok(e)).map((e: any) => { const [o, r] = String(e.obj).split('|'); return entry(e, { OperCode: o, ResCode: r }); });
    // Calculated rows: Spider lists an (activity, cost) row and an (activity, resource, cost) row for every assignment of a resource that has a cost rate (res_cost),
    // input columns blank (real exports COST03_per_hour, COST04_res_cost_financing; the other 34 v26 probes have no rated assignment). Plan / Total stay out:
    // rate x workload is exact on those probes and on Thesis_Bridge but not on 1km_road / FinMat (other cost parts on the same row), so it is not derivable here.
    // ASSUMED: every assignment (units > 0) of a rated resource is listed, a zero-duration one included (no probe has one).
    const haveO = new Set(opers.map((r) => r.OperCode + '|' + r.CostCode)), haveA = new Set(assigns.map((r) => r.OperCode + '|' + r.ResCode + '|' + r.CostCode));
    for (const a of (project && project.activities) || []) for (const [rid, u] of Object.entries<number>(a.req || {})) if (u > 0) for (const c of ((F17 && F17.res && F17.res[rid]) || {}).costs || []) {
      const cc = code.get(c.comp); if (!cc || c.perHour == null || c.perHour === '') continue;
      if (!haveO.has(a.id + '|' + cc)) { haveO.add(a.id + '|' + cc); opers.push({ OperCode: a.id, CostCode: cc, Hour: '', Fix: '' }); }
      if (!haveA.has(a.id + '|' + rid + '|' + cc)) { haveA.add(a.id + '|' + rid + '|' + cc); assigns.push({ OperCode: a.id, ResCode: rid, CostCode: cc, Hour: '', Fix: '' }); }
    }
    put('oper_cost', opers); put('assign_cost', assigns);
  }
  if (F17 && F17.res) put('res_cost', Object.entries<any>(F17.res).flatMap(([rid, v]) => (v.costs || []).filter((c: any) => code.has(c.comp)).map((c: any) => ({ ResCode: rid, CostCode: code.get(c.comp), Hour: c.perHour }))));

  // ---- materials (F59)
  if (F59 && Array.isArray(F59.materials)) {
    const mc = new Map<string, string>(F59.materials.map((m: any) => [m.id, m.code]));
    put('mat', F59.materials.map((m: any) => ({ Code: m.code, Name: m.name, Unit: m.unit })));
    const firstCost = [...code.values()][0];
    put('mat_cost', F59.materials.filter((m: any) => Number(m.price) > 0 && (m.costCode || firstCost)).map((m: any) => ({ MatCode: m.code, CostCode: m.costCode || firstCost, Fix: m.price })));
    if (F59.materials.some((m: any) => Number(m.price) > 0 && !(m.costCode || firstCost))) warnings.push('A material price is not written: the project has no cost component to put it under.');
    const entry = (e: any, extra: Record<string, unknown>) => ({ ...extra, MatCode: mc.get(e.mat), Hour: nz(e.rate), Fix: nz(e.qty) });
    const ofKind = (k: string): any[] => (F59.entries || []).filter((e: any) => e.kind === k && mc.has(e.mat));
    put('oper_mat', ofKind('activity').map((e) => entry(e, { OperCode: e.obj })));
    put('res_mat', ofKind('resource').map((e) => entry(e, { ResCode: e.obj })));
    put('assign_mat', ofKind('assignment').map((e) => { const [o, r] = String(e.obj).split('|'); return entry(e, { OperCode: o, ResCode: r }); }));
  }

  // ---- OBS / RBS / MBS (F21); the WBS tables come from the Spider source. A structure code `struct_<kind>` is Spider's `struct_main`.
  for (const [type, pre] of Object.entries(STRUCT)) {
    const list = ((F21 && F21.structures) || []).filter((x: any) => x.type === type);
    const sc = (x: any): string => (x.code === 'struct_' + pre ? 'struct_main' : x.code.replace(new RegExp('^struct_' + pre + '_'), ''));
    // every Spider export holds the main OBS and MBS (struct_main) even when empty; the RBS only appears with a resource structure (76 of 227 probe runs)
    put(pre, list.length ? list.map((x: any) => ({ Code: sc(x), Name: x.name, RespStruct: x.main || sc(x) === 'struct_main' ? 'Yes' : '' })) : pre === 'rbs' ? [] : [{ Code: 'struct_main', Name: 'Structure Main', RespStruct: 'Yes' }]);
    const depth = (x: any, n: any): number => { let d = 1, p = n.parent; const by = new Map<string, any>(x.nodes.map((q: any) => [q.code, q])); while (p && by.has(p) && d < 64) { d++; p = by.get(p).parent; } return d; };
    put(pre + '_cont', list.flatMap((x: any) => x.nodes.map((n: any) => ({ StructCode: sc(x), Code: n.code, Name: n.name, Level: depth(x, n) }))));
    put(pre + '_obj', list.flatMap((x: any) => x.nodes.flatMap((n: any) => (n.objs || []).map((o: any) => ({ StructCode: sc(x), ObjCode: o, ParentCode: n.code })))));
  }
  return { tables: out, warnings };
}

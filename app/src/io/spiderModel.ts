// What a Spider file holds beyond the schedule, loaded into the models the windows read (docs/prds/spider-import-map.md).
// Pure: spiderModelExt(sp, project) -> { ext, report }. Nothing here touches the day grid, so the CPM / RSC suites stay byte-identical.
// Calculated columns (Plan, Total, Pes, Exp, Opt) are never imported: the app computes them. Only INPUT columns are read.
import { seedModel } from '../workspace/logic/costModel.js';
import { emptyMaterials } from '../workspace/logic/materials.js';
import { spiderOrg, spiderProgramme } from './spiderOrg.ts';
import { emptyFunding } from '../workspace/logic/finance.js';
import { mainWbsCode } from '../workspace/logic/wbsCodes.js';
import { importModes } from './spiderModes.ts';
import KNOW from './sprjKnowledge.ts';

export const MODEL_EXT_MAX_CHARS = 400000;

export interface SpiderImportMapEntry {
  status: 'schedule' | 'imported' | 'parked';
  target?: string;
  why?: string;
}

export interface SpiderModelReport {
  imported: string[];
  parked: string[];
  warnings: string[];
}

export interface SpiderModelExtResult {
  ext: Record<string, any>;
  report: SpiderModelReport;
  structFor: (a: { id: string | number }) => Record<string, string>;
}

const SCHEDULE: string[] = ['project', 'activities', 'links', 'resources', 'assigns', 'weeks', 'calendars', 'days', 'excepts', 'calendarsExcepts', 'wbs', 'wbsCont', 'wbsObjects',
  'resourcesMults', 'resourcesMultsCont', 'resourcesSkills', 'resourcesSkillsCont', 'assignsResourcesMults', 'assignsResourcesSkills', 'assignsHierarchy'];
const IMPORTED: Record<string, string> = {
  costs: 'F32 cost components', activitiesCosts: 'F32 cost entries (Fix, Hour inputs)', assignsCosts: 'F32 cost entries on assignments', resourcesCosts: 'F17 resource cost per hour',
  materials: 'F59 materials', materialsCosts: 'F59 material price', resourcesMaterials: 'F59 consumption per resource hour', activitiesMaterials: 'F59 consumption on activities', assignsMaterials: 'F59 consumption on assignments',
  matSets: 'F59 material sets', matSetsCont: 'F59 material sets', matCenters: 'F59 material centres', matCentersCont: 'F59 material centres',
  costCenters: 'F58 cost centres', costCentersCont: 'F58 cost centre members', resCenters: 'F17 resource group', resCentersCont: 'F17 resource group',
  userFields: 'F49 user fields', userFieldsValues: 'F49 user field values', fieldsEnumerableValues: 'F49 enumerated values',
  performance: 'F34 performance archive (actual volume, work load and cost per input)', teams: 'F51 teams', obs: 'F21 OBS', obsCont: 'F21 OBS nodes', obsObjects: 'F21 OBS objects', rbs: 'F21 RBS', rbsCont: 'F21 RBS nodes', rbsObjects: 'F21 RBS objects',
  mbs: 'F21 MBS', mbsCont: 'F21 MBS nodes', mbsObjects: 'F21 MBS objects',
  layouts: 'F72 Time x Location layouts (code and name only); DSH Spider Modes (Gantt layout and pane descriptions, ext.SPMODES)',
  users: 'F74 users (role from the right, flags, folder, addresses)', accessRights: 'F74 access rights', accessRightsCont: 'F74 access rights (per-node grants: reported, not read)', areas: 'F74 areas', areasParams: 'F74 area conditions',
  actionsLog: 'F31 Spider change log (kept as read-only history; newest 500 rows)',
  pbs: 'F75 programme (PBS; unverified shape)', pbsCont: 'F75 PBS nodes (unverified shape)', pbsObjects: 'F75 PBS projects (unverified shape)',
};
const PARK: [RegExp, string][] = [
  [/^assignsResourcesSkills/, 'skill assignments (a skill stands for a pool of resources); the app assigns the resources themselves, so it keeps no skill substitution; kept in the carried file for a lossless re-export'],
  [/^structure_[356]$/, 'a structure table the .sprj decoder carries outside the Spider JSON key list (the 3rd, 5th or 6th kind-118 table that is not the WBS, OBS, MBS or RBS; one root row: Code, Name, Calen; their meaning is not learned); no window reads them; kept in the carried file'],
  [/^(monteCarlo|trends)/, "Spider's own Monte Carlo samples and trend heads (results of its run); F43 / F60 / F62 compute theirs from the schedule and the saved versions"],
  [/^(performance|reports|statistic|areasStatistics)/, 'results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows)'],
  [/^(printTemplates|filters|markers|standardFields|scripts|formulas|refBooks|signals|piquets|types)/, 'Spider screen or UI configuration with no window in the app'],
  [/(Periods|Production|OverTimes|Skills|Mults|interruptions)/i, 'time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export'],
  [/(Costs|Materials|MatSets|Centers)$/, 'calculated roll-up (Plan / Total) of a structure or object; the app recomputes it'],
  [/^(risks|riskExcepts|triggers)/, 'risk register tables; the risk window reads the Monte Carlo inputs of the activities'],
  [/Fields$/, 'column layout of a Spider table'],
];
const why = (k: string): string => (PARK.find(([re]) => re.test(k)) || [null, 'no window reads it yet; kept in the carried file for a lossless re-export'])[1];

export const SPIDER_IMPORT_MAP: Record<string, SpiderImportMapEntry> = Object.fromEntries(KNOW.keys.map((k: string): [string, SpiderImportMapEntry] => [k,
  SCHEDULE.includes(k) ? { status: 'schedule', target: 'schedule import (project, activities, links, resources, calendars)' }
    : IMPORTED[k] ? { status: 'imported', target: IMPORTED[k] } : { status: 'parked', why: why(k) }]));
for (const k of Object.keys(IMPORTED)) if (!SPIDER_IMPORT_MAP[k]) SPIDER_IMPORT_MAP[k] = { status: 'imported', target: IMPORTED[k] };
for (const k of ['structure_3', 'structure_5', 'structure_6']) SPIDER_IMPORT_MAP[k] = { status: 'parked', why: why(k) };
export const EXTRA_KEYS: string[] = Object.keys(IMPORTED);

const str = (v: unknown, d = ''): string => (v === undefined || v === null ? d : String(v));
const num = (v: unknown, d = 0): number => { if (v === undefined || v === null || v === '') return d; const n = Number(v); return Number.isFinite(n) ? n : d; };
const has = (v: unknown): boolean => v !== undefined && v !== null && v !== '' && Number(v) !== 0;
const yes = (v: unknown, d = true): boolean => (v === undefined || v === '' ? d : String(v) === 'Yes');
const safe = (c: unknown): string => String(c).replace(/[^A-Za-z0-9_]/g, '_');
/** Spider date "04/01/22  08:00:00" (month first) -> ISO day, '' when unreadable */
const isoDate = (t: unknown): string => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(str(t).trim()); if (!m) return ''; const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`; };
const rowsOf = (sp: Record<string, any>, k: string): Record<string, any>[] => (Array.isArray(sp[k]) ? sp[k] : []);
/** "C inc|M Asph" -> [{ t: 'C', code: 'inc' }, { t: 'M', code: 'Asph' }] */
const content = (r: Record<string, any>): { t: string; code: string }[] => str(r.ContentCodes).split('|').map(s => s.trim()).filter(Boolean).map(s => { const m = /^([A-Za-z])\s+(.+)$/.exec(s); return m ? { t: m[1].toUpperCase(), code: m[2] } : { t: '', code: s }; });
/** members of a group: its Cont rows (group column + ObjCode), else its ContentCodes */
function members(sp: Record<string, any>, contKey: string, groupCols: string[], groups: Record<string, any>[]): Map<string, { t: string; code: string }[]> {
  const by = new Map<string, { t: string; code: string }[]>(groups.map(g => [str(g.Code), []]));
  for (const r of rowsOf(sp, contKey)) {
    const gc = groupCols.map(c => r[c]).find(v => v !== undefined && v !== ''); const l = by.get(str(gc));
    if (l && r.ObjCode !== undefined) l.push({ t: str(r.ObjType).toUpperCase(), code: str(r.ObjCode) });
  }
  for (const g of groups) if (!by.get(str(g.Code))!.length) by.set(str(g.Code), content(g));
  return by;
}

export function spiderModelExt(sp: Record<string, any>, project: Record<string, any>): SpiderModelExtResult {
  const ext: Record<string, any> = {}, warnings: string[] = [], imported: string[] = [], used = new Set<string>();
  if (rowsOf(sp,'monteCarlo').length || Array.isArray(sp._sprj?.trends)) {
    const samples = rowsOf(sp,'monteCarlo').filter(r=>r.DurPlanD!=null && r.DurPlanD!=='').map(r=>Number(r.DurPlanD)).filter(Number.isFinite).sort((a,b)=>a-b);
    ext.spiderRiskHistory = { trends:Array.isArray(sp._sprj?.trends) ? sp._sprj.trends.filter((r: any)=>typeof r?.code==='string' && Array.isArray(r.points) && r.points.every((p: any)=>typeof p?.date==='string' && Number.isFinite(p.value))) : [], trials:samples.length, p50:samples[Math.ceil(samples.length*.5)-1], p80:samples[Math.ceil(samples.length*.8)-1] };
  }
  const present = (k: string): boolean => rowsOf(sp, k).length > 0;
  const mark = (...ks: string[]): void => { for (const k of ks) if (present(k)) used.add(k); };
  const acts = new Set<string>((project.activities || []).map((a: any) => String(a.id)));
  const resIds = new Set<string>((project.resources || []).map((r: any) => String(r.id)));
  const resId = (c: unknown): string => String(c);

  // ---- costs (F32): components from `costs`; entries only from the INPUT columns Fix and Hour
  const compOf = new Map<string, string>(); // Spider cost code -> component id
  if (present('costs')) {
    const m: Record<string, any> = seedModel(project), taken = new Set<string>(m.components.map((c: any) => c.code.toLowerCase()));
    for (const r of rowsOf(sp, 'costs')) {
      const code = str(r.Code); if (!code) continue;
      const id = 'sp_' + safe(code), unit = num(r.Cost, 1);
      compOf.set(code, id);
      m.components.push({ id, code: taken.has(code.toLowerCase()) ? 'sp_' + code : code, name: str(r.Name, code), basis: 'fixed', unitCost: unit, sched: yes(r.f_UseInSched), risk: yes(r.f_UseInRisk), calcOvertime: yes(r.f_CalcOvertime), doMC: yes(r.f_DoMC), system: null,
        // ASSUMED: Spider's Discount is the component's discount rate for the investment analysis (PRD: "a discount rate and a capitalisation flag"), not a price
        // reduction, so it goes to npvRate (read by financeCommands.analyseProject) and the F32 totals stay as they were; f_Capital is the capitalisation flag
        discount: 0, npvRate: num(r.Discount), capital: yes(r.f_Capital, false), quantity: 0, formula: '', funding: unit < 0, currency: '', ...(yes(r.ByFormula, false) ? { spiderByFormula: true } : {}) });
    }
    const add = (e: Record<string, any>): void => { m.seq += 1; m.entries.push({ id: 'E' + m.seq, fix: 0, hour: null, vol: null, volume: null, fact: null, ...e }); };
    for (const r of [...rowsOf(sp, 'activitiesCosts'), ...rowsOf(sp, 'operCost')]) { // operCost: the name the probe pack's DERIVED spider_json (tools/to_spider_json.py) gives the same table; Spider's own JSON says activitiesCosts
      const comp = compOf.get(str(r.CostCode)); if (!comp || !acts.has(str(r.OperCode)) || !(has(r.Fix) || has(r.Hour))) continue;
      add({ comp, kind: 'activity', obj: str(r.OperCode), fix: num(r.Fix), hour: has(r.Hour) ? num(r.Hour) : null });
    }
    for (const r of rowsOf(sp, 'assignsCosts')) {
      const comp = compOf.get(str(r.CostCode)); if (!comp || !acts.has(str(r.OperCode)) || !resIds.has(resId(r.ResCode)) || !(has(r.Fix) || has(r.Hour))) continue;
      add({ comp, kind: 'assignment', obj: str(r.OperCode) + '|' + str(r.ResCode), fix: num(r.Fix), hour: has(r.Hour) ? num(r.Hour) : null });
    }
    // financing (PRD 18.13, shape assumed): a component whose activity entries are all negative (or positive on a negative-unitCost funding component) is money IN -> F64 tranche per entry
    const fin = new Set<string>(m.components.filter((c: any) => !c.system && c.funding !== true && m.entries.some((e: any) => e.comp === c.id) && m.entries.filter((e: any) => e.comp === c.id).every((e: any) => e.kind === 'activity' && e.fix < 0)).map((c: any) => c.id));
    for (const c of m.components) if (fin.has(c.id)) c.funding = true;
    const start = new Map<string, string>(rowsOf(sp, 'activities').map(r => [str(r.Code), isoDate(r.Start)])), unit = new Map<string, number>(m.components.map((c: any) => [c.id, Math.abs(c.unitCost) || 1]));
    const tr = m.entries.filter((e: any) => {
      if (e.kind !== 'activity') return false;
      const comp = m.components.find((c: any) => c.id === e.comp);
      if (!comp || !comp.funding) return false;
      return (comp.unitCost < 0 && e.fix > 0) || (comp.unitCost >= 0 && e.fix < 0);
    }).map((e: any, i: number) => ({ id: 'T' + (i + 1), name: ((project.activities || []).find((a: any) => String(a.id) === e.obj) || {}).name || e.obj, act: e.obj, date: start.get(e.obj) || '', amount: Math.abs(e.fix) * (unit.get(e.comp) || 1) }));
    if (tr.length) { ext.F64 = { ...emptyFunding(), tranches: tr, seq: tr.length }; imported.push('financing'); }
    ext.F32 = m; mark('costs', 'activitiesCosts', 'assignsCosts'); imported.push('costs');
    if (m.entries.length) imported.push('activitiesCosts');
  }

  // ---- resource cost per hour (F17) and resource groups
  const f17: Record<string, any> = {};
  for (const r of rowsOf(sp, 'resourcesCosts')) {
    const rid = resId(r.ResCode), comp = compOf.get(str(r.CostCode)); if (!resIds.has(rid) || !comp || !(num(r.Hour) > 0)) continue;
    ((f17[rid] = f17[rid] || {}).costs = f17[rid].costs || []).push({ comp, perHour: num(r.Hour) });
  }
  if (Object.keys(f17).length) { mark('resourcesCosts'); imported.push('resourcesCosts'); }
  const groups = rowsOf(sp, 'resCenters');
  if (groups.length) {
    const mem = members(sp, 'resCentersCont', ['CentCode', 'Code'], groups);
    for (const g of groups) for (const o of mem.get(str(g.Code)) || []) if (resIds.has(resId(o.code)) && (!o.t || o.t === 'R')) (f17[resId(o.code)] = f17[resId(o.code)] || {}).pool = str(g.Name, str(g.Code));
    mark('resCenters', 'resCentersCont'); imported.push('resCenters');
  }
  if (Object.keys(f17).length) ext.F17 = { v: 1, res: f17 };

  // ---- materials (F59)
  const matOf = new Map<string, string>();
  if (present('materials')) {
    const M: Record<string, any> = emptyMaterials(), price = new Map<string, number>();
    const priceCost = new Map<string, string>(); // the cost a price was read under, so an export can write it back under the same one
    for (const r of rowsOf(sp, 'materialsCosts')) { price.set(str(r.MatCode), (price.get(str(r.MatCode)) || 0) + num(r.Fix)); if (!priceCost.has(str(r.MatCode)) && str(r.CostCode)) priceCost.set(str(r.MatCode), str(r.CostCode)); }
    for (const r of rowsOf(sp, 'materials')) {
      const code = str(r.Code); if (!code) continue; const id = 'sp_' + safe(code); matOf.set(code, id);
      M.materials.push({ id, code, name: str(r.Name, code), unit: str(r.Unit) || 'pcs', type: 'consumable', price: Math.round((price.get(code) || 0) * 1e6) / 1e6, opening: 0, flag: '', ...(priceCost.has(code) ? { costCode: priceCost.get(code) } : {}) });
    }
    const put = (e: Record<string, any>): void => { M.seq += 1; M.entries.push({ id: 'N' + M.seq, timing: 'even', atStart: 0, atFinish: 0, volume: null, ...e }); };
    for (const r of rowsOf(sp, 'resourcesMaterials')) { const mat = matOf.get(str(r.MatCode)); if (mat && resIds.has(resId(r.ResCode)) && num(r.Hour) > 0) put({ mat, kind: 'resource', obj: str(r.ResCode), mode: 'hour', qty: 0, rate: num(r.Hour) }); }
    for (const r of rowsOf(sp, 'activitiesMaterials')) { const mat = matOf.get(str(r.MatCode)); if (mat && acts.has(str(r.OperCode)) && (has(r.Fix) || has(r.Hour))) put({ mat, kind: 'activity', obj: str(r.OperCode), mode: has(r.Fix) ? 'fixed' : 'hour', qty: num(r.Fix), rate: num(r.Hour) }); }
    // Material Gantt Actual / Remaining: Spider keeps Fact (actual) and Plan (remaining) per activity and material, Total = Plan + Fact (analysis/gantt/expandRows.js)
    for (const r of rowsOf(sp, 'activitiesMaterials')) { const mat = matOf.get(str(r.MatCode)); if (mat && acts.has(str(r.OperCode)) && (has(r.Fact) || has(r.Plan))) (M.spiderSplit || (M.spiderSplit = {}))[str(r.OperCode) + '|' + mat] = { fact: num(r.Fact), plan: num(r.Plan) }; }
    for (const r of rowsOf(sp, 'assignsMaterials')) { const mat = matOf.get(str(r.MatCode)); if (mat && acts.has(str(r.OperCode)) && resIds.has(resId(r.ResCode)) && (has(r.Fix) || has(r.Hour))) put({ mat, kind: 'assignment', obj: str(r.OperCode) + '|' + str(r.ResCode), mode: has(r.Fix) ? 'fixed' : 'hour', qty: num(r.Fix), rate: num(r.Hour) }); }
    for (const [src, cont, dst, cols, p] of [['matSets', 'matSetsCont', 'sets', ['SetCode', 'CentCode', 'Code'], 'S'], ['matCenters', 'matCentersCont', 'centres', ['CentCode', 'Code'], 'G']] as [string, string, string, string[], string][]) {
      const gs = rowsOf(sp, src); if (!gs.length) continue; const mem = members(sp, cont, cols, gs);
      gs.forEach((g, i) => M[dst].push({ id: p + 'sp' + (i + 1), code: str(g.Code), name: str(g.Name, str(g.Code)), members: (mem.get(str(g.Code)) || []).map(o => matOf.get(o.code)).filter(Boolean) }));
      mark(src, cont);
    }
    ext.F59 = M; mark('materials', 'materialsCosts', 'resourcesMaterials', 'activitiesMaterials', 'assignsMaterials'); imported.push('materials', 'materialsCosts');
  }

  // ---- cost centres (F58)
  if (present('costCenters')) {
    const gs = rowsOf(sp, 'costCenters'), mem = members(sp, 'costCentersCont', ['CentCode', 'Code'], gs), kind: Record<string, string> = { C: 'component', M: 'material', R: 'resource' };
    const centres = gs.map((g, i) => ({ id: 'G' + (i + 1), code: str(g.Code), name: str(g.Name, str(g.Code)), short: '', incSpend: yes(g.IncSpend), incProfit: yes(g.IncProf, false), derived: null, ignoreUnitCost: false,
      members: (mem.get(str(g.Code)) || []).map(o => { const t = kind[o.t]; const id = t === 'component' ? compOf.get(o.code) : t === 'material' ? matOf.get(o.code) : t === 'resource' && resIds.has(resId(o.code)) ? resId(o.code) : null; return t && id ? { type: t, id } : null; }).filter(Boolean) }));
    ext.F58 = { v: 1, seq: centres.length, centres }; mark('costCenters', 'costCentersCont'); imported.push('costCenters');
  }

  // ---- user fields (F49)
  if (present('userFields')) {
    const TYPE: Record<string, string> = { numerical: 'number', number: 'number', date: 'date', text: 'text', enumerable: 'enum', enumeration: 'enum', enum: 'enum' };
    const fields: Record<string, any>[] = [], seen = new Set<string>();
    for (const r of rowsOf(sp, 'userFields')) {
      let code = safe(str(r.Code)); if (!code) continue; if (/^[0-9]/.test(code)) code = 'F_' + code; while (seen.has(code.toLowerCase())) code += '_';
      seen.add(code.toLowerCase());
      const base = TYPE[str(r.Type).toLowerCase()] || 'text', flag = base === 'text' ? [['f_IsColor', 'color'], ['f_IsLink', 'link'], ['f_IsNote', 'note']].find(([k]) => yes(r[k], false)) : null; // the flags of a text field are its colour / link / note types
      fields.push({ code, name: str(r.Name, code), type: flag ? flag[1] : base, options: [], byFormula: false, formula: '', sumToPhase: '', signal: false, monteCarlo: yes(r.f_DoMC, false), useInRisk: yes(r.f_UseInRisk, false), useInComparison: yes(r.f_UseInCompare, false), changeInTables: yes(r.f_ChangeValuesInTables, false), role: '', spiderCode: str(r.Code) });
    }
    const byCode = new Map<string, Record<string, any>>(fields.map(f => [f.spiderCode, f])), values: Record<string, Record<string, any>> = {}, enums: Record<string, string[]> = {};
    for (const r of rowsOf(sp, 'userFieldsValues')) {
      const f = byCode.get(str(r.Code)), obj = str(r.ObjCode); if (!f || str(r.ObjType, 'O') !== 'O' || !acts.has(obj) || r.Value === undefined || r.Value === '') continue;
      let v: string | number = f.type === 'number' ? Number(String(r.Value).replace(',', '.')) : String(r.Value); if (f.type === 'number' && !Number.isFinite(v)) continue;
      // ASSUMED: a colour value written as a whole number is Spider's BGR integer (the same form as the Color column of excepts)
      if (f.type === 'color' && typeof v === 'string' && /^\d+$/.test(v)) { const iv = +v; v = '#' + [iv & 255, iv >> 8 & 255, iv >> 16 & 255].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase(); }
      (values[obj] = values[obj] || {})[f.code] = v;
    }
    let noise = 0; // ASSUMED: control characters or over 200 characters = decoder noise from a native .sprj, not a value (seen in one real file)
    for (const r of rowsOf(sp, 'fieldsEnumerableValues')) {
      const f = byCode.get(str(r.Code)), v = str(r.Value); if (!v) continue;
      if (v.length > 200 || /[\x00-\x08\x0b-\x1f]/.test(v)) { noise++; continue; }
      if (f) { f.type = 'enum'; (f.options = f.options || []).push({ value: v, label: v }); } else (enums[str(r.Code)] = enums[str(r.Code)] || []).push(v);
    }
    if (noise) warnings.push(`F49: ${noise} enumerated values skipped (unreadable text)`);
    ext.F49 = { fields: fields.map(({ spiderCode: _sc, ...f }) => f), values, renames: {}, ...(Object.keys(enums).length ? { enums } : {}) };
    mark('userFields', 'userFieldsValues', 'fieldsEnumerableValues'); imported.push('userFields');
  }

  // ---- teams (F51) and the team of each assignment (F11)
  const teamRows = rowsOf(sp, 'teams'), asg: Record<string, { team: string }> = {};
  for (const r of rowsOf(sp, 'assigns')) if (str(r.TeamCode) && acts.has(str(r.OperCode)) && resIds.has(resId(r.ResCode))) asg[`${str(r.OperCode)}|r|${str(r.ResCode)}`] = { team: str(r.TeamCode) };
  if (Object.keys(asg).length) ext.F11 = { v: 1, asg };
  if (teamRows.length) {
    const teams: Record<string, Record<string, any>> = {};
    for (const r of teamRows) { const a = str(r.OperCode); if (!acts.has(a) || !str(r.Code)) continue; (teams[a] = teams[a] || {})[str(r.Code)] = { name: str(r.Name), type: str(r.Type), lag: 0, fixed: yes(r.Fixed, false), unitPercent: str(r.UnitPercent), lagType: str(r.LagType), lagUnit: str(r.LagUnit) }; }
    ext.F51 = { v: 1, teams }; mark('teams'); imported.push('teams');
  }

  // ---- structures (F21): OBS / RBS / MBS and the WBS besides the main one (the main WBS is read into the activities' own phases)
  const structures: Record<string, any>[] = [], mainWbs = mainWbsCode(sp);
  for (const [pre, type] of [['obs', 'OBS'], ['rbs', 'RBS'], ['mbs', 'MBS'], ['wbs', 'WBS']] as [string, string][]) {
    const heads = rowsOf(sp, pre).filter(h => pre !== 'wbs' || str(h.Code) !== mainWbs), conts = rowsOf(sp, pre + 'Cont'), objs = rowsOf(sp, pre + 'Objects');
    if (!conts.length && !objs.length) continue;
    for (const h of heads.length ? heads : pre === 'wbs' ? [] : [{ Code: 'struct_main', Name: type }]) {
      const sc = str(h.Code), code = 'struct_' + pre + (heads.length > 1 ? '_' + safe(sc) : ''), stack: string[] = [], nodes: { code: string; name: string; parent: string | null; objs: string[] }[] = [];
      for (const r of conts.filter(c => (str(c.StructCode) || 'struct_main') === sc && str(c.Code))) { // a row without Code is no node (a node with Code '' was its own parent: ST.finishTree looped)
        const lvl = num(r.Level, stack.length + 1); stack.length = Math.max(0, Math.min(stack.length, lvl - 1));
        nodes.push({ code: str(r.Code), name: str(r.Name, str(r.Code)), parent: stack.length ? stack[stack.length - 1] : null, objs: [] }); stack[lvl - 1] = str(r.Code);
      }
      const byCode = new Map(nodes.map(n => [n.code, n]));
      // Spider keeps an object once per structure ("included more than once! It will be excluded"): ASSUMED the first parent stays, the repeats are named
      const seenObj = new Set<string>(), dup: string[] = [];
      for (const o of objs.filter(c => str(c.StructCode) === sc)) {
        const n = byCode.get(str(o.ParentCode)); if (!n) continue;
        if (seenObj.has(str(o.ObjCode))) { dup.push(str(o.ObjCode)); continue; }
        seenObj.add(str(o.ObjCode)); n.objs.push(str(o.ObjCode));
      }
      const name = str(h.Name, type), byFormula = yes(h.ByFormula, false), useFilter = yes(h.f_UseFilter, false);
      if (dup.length) warnings.push(`${pre}Objects: ${dup.length} objects are included more than once (several parents) in the structure ${name}, the first parent is kept (${dup.slice(0, 5).join(', ')}${dup.length > 5 ? ', ...' : ''})`);
      // the nodes are kept as Spider exported them; rebuilding them from the formula or the filter needs Spider's own field and filter definitions
      if (byFormula || useFilter) warnings.push(`${pre}: the structure ${name} is built by ${byFormula ? 'formula' + (str(h.Formula) ? ' (' + str(h.Formula) + ')' : '') : 'filter'} in Spider, it is kept as the exported nodes`);
      if (nodes.length) structures.push({ code, name, type, kind: 'manual', nodes, ...(yes(h.RespStruct, false) ? { main: true } : {}), ...(byFormula || useFilter ? { spider: { byFormula, useFilter, filterCode: str(h.f_FilterCode), fieldCodes: str(h.FieldCodes), formula: str(h.Formula) } } : {}) });
    }
  }
  if (structures.length) { ext.F21 = { structures }; mark('obs', 'obsCont', 'obsObjects', 'rbs', 'rbsCont', 'rbsObjects', 'mbs', 'mbsCont', 'mbsObjects'); imported.push('obs'); }

  // ---- users, access rights, areas (F74) and the PBS (F75)
  const org = spiderOrg(sp, project);
  if (org) { ext.F74 = { org: org.org }; warnings.push(...org.warnings); mark('users', 'accessRights', 'accessRightsCont', 'areas', 'areasParams'); imported.push('users'); }
  const pg = spiderProgramme(sp, project);
  if (pg) { ext.F75 = { prog: pg.prog }; warnings.push(...pg.warnings); mark('pbs', 'pbsCont', 'pbsObjects'); imported.push('pbs'); }

  // ---- Time x Location (PRD 18.13, shape assumed): the layouts named for the time-location chart; the chart set-up inside Source is not decoded
  const tl = rowsOf(sp, 'layouts').filter(r => /time\s*[x\u00d7-]?\s*loc|\blob\b/i.test(str(r.Name)));
  if (tl.length) { ext.F72 = { spiderLayouts: tl.map(r => ({ code: str(r.Code), name: str(r.Name) })) }; mark('layouts'); imported.push('layouts'); }
  // ---- Spider Modes (DSH-M01..M03): every layout's Gantt set-up and panes as widget descriptions, with the import report
  const modes = importModes(rowsOf(sp, 'layouts'));
  if (modes.report.length) { ext.SPMODES = modes; mark('layouts'); imported.push('layouts'); }

  // ---- performance actuals (F34 archive): one period per input time, the activity rows only (rows with a ResCode are the same work split by resource).
  // The archive is what F46 reads as actual cost and what the next input counts from. Spider's volume is cumulative at the row's Fin.
  if (present('performance')) {
    const iso = (t: unknown): string => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(str(t).trim()); if (!m) return ''; const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`; };
    const byAct = new Map<string, Record<string, any>>((project.activities || []).map((a: any) => [String(a.id), a])), pGroups = new Map<string, [Record<string, any>, Record<string, any>][]>();
    for (const r of rowsOf(sp, 'performance')) { const a = byAct.get(str(r.OperCode)); if (!a || str(r.ResCode) || !iso(r.Fin)) continue; const k = str(r.f_InputTime); let arr = pGroups.get(k); if (!arr) { arr = []; pGroups.set(k, arr); } arr.push([a, r]); }
    const archive = [...pGroups.values()].map((g) => ({ start: g.map(([, r]) => iso(r.Start)).sort()[0], finish: g.map(([, r]) => iso(r.Fin)).sort().pop() || '', rows: g.map(([a, r]) => {
      const vol = has(r.Vol) ? num(r.Vol) : null, plan = a.spider && a.spider.volPlan > 0 ? a.spider.volPlan : 0, pct = vol != null && plan ? Math.min(100, Math.round(vol / plan * 1e4) / 100) : 0;
      return { id: a.id, name: a.name, kind: str(r.DPH) === 'Productivity' ? 'productivity' : 'duration', status: pct >= 100 ? 'Complete' : 'Active', pct, volDone: vol, volPeriod: vol, spentH: 0, resHours: num(r.WorkLoadFact), workload: num(r.WorkLoadFact), qtyActual: 0, matCost: 0, matFixed: 0, actualCost: num(r.CostFact), flags: [] };
    }) })).sort((x, y) => (x.finish < y.finish ? -1 : x.finish > y.finish ? 1 : 0)).map((p, i) => ({ id: i + 1, fromVer: null, toVer: null, ...p }));
    if (archive.length) { ext.F34 = { plan: {}, input: { periodEnd: '', volMode: 'cum', ids: [], rows: {} }, archive }; mark('performance'); imported.push('performance'); }
  }

  // ---- Spider change log (F31): history for the reader, not replayed. ASSUMED: the .sprj log keeps the newest row first, so the first 500 rows are the newest.
  if (present('actionsLog')) {
    const all = rowsOf(sp, 'actionsLog'), iso = (t: unknown): string => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s+(\d{1,2}):(\d{2}):(\d{2})/.exec(str(t).trim()); if (!m) return str(t); const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}T${m[4].padStart(2, '0')}:${m[5]}:${m[6]}`; };
    ext.F31 = { spiderLog: all.slice(0, 500).map(r => ({ time: iso(r.ActionTime), person: str(r.Person), action: str(r.ActionName) })) };
    if (all.length > 500) warnings.push(`F31: Spider change log has ${all.length} rows, the newest 500 are kept (500 of ${all.length})`);
    mark('actionsLog'); imported.push('actionsLog');
  }

  // ---- project properties (F23): the default team name of the project table
  const defTeam = str((rowsOf(sp, 'project')[0] || {}).DefTeamName).trim();
  if (defTeam) ext.F23 = { defaultTeam: defTeam };

  // ---- size guard: a piece too large for the saved version is dropped whole, never half written
  for (const k of Object.keys(ext)) if (JSON.stringify(ext[k]).length > MODEL_EXT_MAX_CHARS) { delete ext[k]; warnings.push(`${k}: Spider model data too large to keep with the project, not loaded (the file still holds it)`); }

  // ---- activities in an additional structure (a.struct) and the report
  const st = ext.F21 && ext.F21.structures;
  const structFor = (a: { id: string | number }): Record<string, string> => { const out: Record<string, string> = {}; for (const s of st || []) { const n = s.nodes.find((x: any) => x.objs.includes(String(a.id))); if (n) out[s.code] = n.code; } return out; };
  const report: SpiderModelReport = { imported: [...new Set([...imported, ...used])], parked: Object.keys(sp).filter(k => SPIDER_IMPORT_MAP[k] && SPIDER_IMPORT_MAP[k].status === 'parked' && present(k)), warnings };
  return { ext, report, structFor };
}

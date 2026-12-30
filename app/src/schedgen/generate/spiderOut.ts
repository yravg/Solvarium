// SchedGen -> Spider JSON (the table set of Spider's JSON export that io/spider.js spiderToProject reads and io/sprjKnowledge.js lists), so a
// generated project carries every table a detailed Spider project carries: calendars, WBS / OBS / RBS / MBS, resources, crews (multi-resources),
// skills, teams, assignments with costs / materials / centres, materials, cost components and cost centres, links, user fields, formulas,
// filters, layouts, print templates, reports, target areas, scripts, users and access rights, performance (progress), Monte Carlo and
// probability trends. Pure; values are Spider's text form (numbers as strings, dates "MM/DD/YY  HH:MM:SS").
//
// Contract
//   toSpiderJSON(gen, { auto, risk, version }) -> Spider JSON object
//     gen   generateProject result (project, versions, tp, meta);  auto  rules.ts automation;  risk { pct: { 10: day, ... }, finish: [day], trend: [[dataDate, prob %]] }
//     version: index of gen.versions whose progress and data date the file shows (null = the baseline plan)
//   SPIDER_TABLES   the table keys this module fills
import { ROLES, MATERIALS, TYPES } from '../knowledge.ts';
import { formatSpiderDate } from '../../io/spider.js';

export interface ToSpiderOptions {
  auto?: any;
  risk?: any;
  version?: number | null;
}

const S = (x: unknown): string => (x == null ? '' : String(typeof x === 'number' ? Math.round(x * 1e6) / 1e6 : x));
const LINK: Record<string, string> = { FS: 'Finish-Start', SS: 'Start-Start', FF: 'Finish-Finish', SF: 'Start-Finish' };
const CC: Record<string, string> = { 'Direct works': 'DW', Subcontract: 'SC', Indirects: 'IND', Engineering: 'ENGG', Procurement: 'PROC', Fabrication: 'FABR', Commissioning: 'COMM', Marine: 'MAR', 'Hook-up': 'HUC', Shutdown: 'SHUT', Equipment: 'EQP' };
export const SPIDER_TABLES: string[] = ['project', 'weeks', 'days', 'calendars', 'excepts', 'calendarsExcepts', 'resources', 'resourcesCosts', 'resourcesMaterials', 'resourcesCenters', 'resourcesMults', 'resourcesMultsCont',
  'resourcesSkills', 'resourcesSkillsCont', 'materials', 'materialsCosts', 'costs', 'costCenters', 'costCentersCont', 'resCenters', 'resCentersCont', 'matCenters', 'matCentersCont', 'activities', 'activitiesCosts',
  'activitiesMaterials', 'activitiesCenters', 'assigns', 'assignsCosts', 'assignsMaterials', 'assignsCenters', 'assignsHierarchy', 'assignsResourcesMults', 'assignsResourcesMultsCosts', 'assignsResourcesMultsMaterials',
  'assignsResourcesMultsCenters', 'assignsResourcesSkills', 'assignsResourcesSkillsCosts', 'assignsResourcesSkillsMaterials', 'assignsResourcesSkillsCenters', 'teams', 'teamsCosts', 'teamsMaterials', 'teamsCenters', 'links',
  'wbs', 'wbsCont', 'wbsObjects', 'wbsCosts', 'wbsMaterials', 'wbsCenters', 'wbsFields', 'obs', 'obsCont', 'obsObjects', 'obsCosts', 'obsMaterials', 'obsCenters', 'rbs', 'rbsCont', 'mbs', 'mbsCont', 'mbsObjects', 'mbsCosts',
  'types', 'userFields', 'userFieldsValues', 'fieldsEnumerableValues', 'userFieldsCalc', 'formulas', 'filters', 'scripts', 'standardFields', 'users', 'accessRights', 'accessRightsCont', 'layouts', 'printTemplates',
  'reports', 'reportsParams', 'reportsFields', 'trendsProbability', 'areas', 'areasParams', 'performance', 'performanceCosts', 'performanceMaterials', 'performanceCenters', 'monteCarlo', 'monteCarloCosts', 'monteCarloCenters'];

export function toSpiderJSON(gen: any, { auto, risk = null, version = null }: ToSpiderOptions = {}): Record<string, any> {
  const base = gen.project, v = version != null && gen.versions[version] ? gen.versions[version] : null, p = v ? v.project : base, sg = base.ext.SG;
  const cal = base.calendars[base.defaultCal], H = cal.hoursPerDay || 8, t0 = Date.parse(base.startDate + 'T00:00:00Z');
  const at = (day: number, h = 8): string => formatSpiderDate(new Date(t0 + day * 864e5 + h * 36e5));
  const fin = (S0: number, F0: number): string => at(Math.max(S0, F0 - 1), 8 + H);
  const code = 'SG-' + base.startDate.replace(/-/g, '').slice(2) + '-' + sg.spec.industry.slice(0, 4).toUpperCase();
  const J: Record<string, any> = Object.fromEntries(SPIDER_TABLES.map(k => [k, [] as any[]]));
  const dd = v ? v.dataDate : 0;
  J.project = { Code: code, Name: base.name, Version: String(v ? v.no : 0), CurTime: Math.round((t0 + dd * 864e5 + 8 * 36e5) / 1000), DirTime: Math.round((t0 + 8 * 36e5) / 1000) };
  // calendar
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], wk = cal.week, nWork = wk.filter(Boolean).length;
  J.weeks.push({ Code: '0', Name: 'Blank week', MeanWorkDay: '0', WorkDays: '0', WorkHours: '0' });
  J.weeks.push({ Code: '1', Name: cal.name, MeanWorkDay: S(H), WorkDays: S(nWork), WorkHours: S(nWork * H), ...Object.fromEntries(DAYS.map((d, i) => [d, S(wk[i] ? H : 0)])) });
  DAYS.forEach((_d, i) => { if (wk[i]) J.days.push({ WeekCode: '1', DayNumber: String(((i + 1) % 7) + 1), Start: '8:00', Fin: (8 + H) + ':00' }); });
  J.calendars.push({ Code: '1', Name: cal.name, MeanWorkDay: S(H), WorkDays: S(nWork), WorkHours: S(nWork * H), WeekCode: '1', WeekName: cal.name, Main: 'Main', ...Object.fromEntries(DAYS.map((d, i) => [d, S(wk[i] ? H : 0)])) });
  (cal.exceptions || []).forEach((t: number, i: number) => { J.excepts.push({ Code: 'X' + (i + 1), Name: 'Non-working day', Start: at(t, 0), Fin: at(t + 1, 0), WeekCode: '0', WeekName: 'Blank week' }); J.calendarsExcepts.push({ Except: 'X' + (i + 1), Calen: '1' }); });
  // cost components and centres
  const costs = [['LAB', 'Labour cost'], ['EQP', 'Equipment cost'], ['MAT', 'Material cost'], ['IND', 'Indirect cost']];
  for (const [c, n] of costs) J.costs.push({ Code: c, Name: n, Cost: '1', ByFormula: c === 'IND' ? 'Yes' : 'No', NotRecalc: 'Yes' });
  for (const [name, c] of Object.entries(CC)) if (sg.costCentres[name] != null) J.costCenters.push({ Code: c, Name: name });
  // resources, skills (pools by kind), crews (multi-resources by work type), centres
  const resById = new Map<string, any>(p.resources.map((r: any) => [r.id, r]));
  for (const r of p.resources) {
    const kind = ROLES[r.id] ? ROLES[r.id][1] : 'labour';
    J.resources.push({ Code: r.id, Name: r.name, Calen: '1', Number: S(r.cap), NumPlan: S(r.cap), Type: kind === 'equipment' ? 'eq' : 'lb', f_UseInSched: 'Yes', f_SumWorkLoad: 'Yes' });
    J.resourcesCosts.push({ ResCode: r.id, CostCode: kind === 'equipment' ? 'EQP' : 'LAB', Hour: S(r.rate / H) });
    if (kind === 'equipment') J.resourcesMaterials.push({ ResCode: r.id, MatCode: 'FUEL', Hour: S(Math.max(5, Math.round(ROLES[r.id][2] / 8))) });
    J.resourcesCenters.push({ ResCode: r.id, CentCode: 'DW', CenterType: 'CC' });
    J.rbsCont.push({ StructCode: 'struct_main', Code: r.id, Name: r.name, Level: '2' });
  }
  J.rbs.push({ Code: 'struct_main', Name: 'Resource breakdown' });
  J.resCenters.push({ Code: 'P', Name: 'People' }, { Code: 'M', Name: 'Machines' });
  for (const r of p.resources) J.resCentersCont.push({ CentCode: ROLES[r.id] && ROLES[r.id][1] === 'equipment' ? 'M' : 'P', ObjCode: r.id });
  const pools = { EQ: 'Heavy equipment', TR: 'Trades' };
  for (const [c, n] of Object.entries(pools)) {
    const mem = p.resources.filter((r: any) => (ROLES[r.id] && ROLES[r.id][1] === 'equipment') === (c === 'EQ'));
    if (!mem.length) continue;
    J.resourcesSkills.push({ Code: c, Name: n, ContentCodes: mem.map((r: any) => 'R ' + r.id + '  100 ').join('|'), ContentNames: mem.map((r: any) => r.name).join('|') });
    for (const r of mem) J.resourcesSkillsCont.push({ ResPoolCode: c, ResCode: r.id, ObjType: 'R', Load: '100' });
  }
  const crews = new Map<string, Record<string, number>>();
  for (const a of p.activities) { const x = sg.acts[a.id]; if (x && TYPES[x.type] && !crews.has(x.type)) crews.set(x.type, Object.fromEntries((Object.entries(a.req) as [string, number][]).map(([r, n]) => [r, Math.max(1, Math.round(n / Math.max(1, x.crews)))]))); }
  for (const [t, comp] of crews) {
    J.resourcesMults.push({ Code: 'C_' + t, Name: TYPES[t].n + ' crew', ContentCodes: Object.entries(comp).map(([r, n]) => n + ' ' + r + ' R 100 ').join('|'), ContentNames: Object.keys(comp).map(r => (resById.get(r) || {}).name || r).join('|') });
    for (const [r, n] of Object.entries(comp)) J.resourcesMultsCont.push({ ResMultCode: 'C_' + t, ResCode: r, Number: S(n), ObjType: 'R', Load: '100' });
  }
  // materials
  for (const [m, q] of Object.entries(sg.materials) as [string, number][]) {
    const [name, unit, price] = MATERIALS[m];
    J.materials.push({ Code: m, Name: name, Unit: unit, f_pln_Consum: S(q), CostPlan: S(q * price) });
    J.materialsCosts.push({ MatCode: m, CostCode: 'MAT', Fix: S(price), FixOpt: S(price * 0.95), FixExp: S(price), FixPes: S(price * 1.12) });
    J.mbsCont.push({ StructCode: 'struct_main', Code: m, Name: name, Level: '2' }); J.mbsObjects.push({ StructCode: 'struct_main', ObjCode: m, ParentCode: 'MAT' });
    J.matCentersCont.push({ CentCode: 'MC', ObjCode: m }); J.costCentersCont.push({ CentCode: 'DW', ObjCode: m, ObjType: 'M' });
  }
  J.mbs.push({ Code: 'struct_main', Name: 'Material breakdown' }); J.mbsCont.unshift({ StructCode: 'struct_main', Code: 'MAT', Name: 'Materials', Level: '1' });
  J.mbsCosts.push({ PhaseCode: 'MAT', CostCode: 'MAT', StructCode: 'struct_main', Plan: S((Object.entries(sg.materials) as [string, number][]).reduce((s, [m, q]) => s + q * MATERIALS[m][2], 0)) });
  J.matCenters.push({ Code: 'MC', Name: 'Materials' });
  for (const r of p.resources) J.costCentersCont.push({ CentCode: 'DW', ObjCode: r.id, ObjType: 'R' });
  // WBS: project / phase / zone
  const wbsCode = new Map<string, string>(); let wn = 0;
  const wbsOf = (path: string): string => {
    if (wbsCode.has(path)) return wbsCode.get(path)!;
    const parts = path.split(' / '), parent = parts.length > 1 ? wbsOf(parts.slice(0, -1).join(' / ')) : 'ROOT', c = 'W' + (++wn);
    wbsCode.set(path, c); J.wbsCont.push({ StructCode: 'struct_main', Code: c, Name: parts[parts.length - 1], Level: String(parts.length + 1), BSC: '0', Calen: '1' }); J.wbsObjects.push({ StructCode: 'struct_main', ObjCode: c, ParentCode: parent });
    return c;
  };
  J.wbs.push({ Code: 'struct_main', Name: 'WBS', f_UseHier: 'Yes' }); J.wbsCont.push({ StructCode: 'struct_main', Code: 'ROOT', Name: base.name, Level: '1', BSC: '0', Calen: '1' });
  // OBS: by trade (cost centre of the work)
  J.obs.push({ Code: 'struct_main', Name: 'Organisation' }); J.obsCont.push({ StructCode: 'struct_main', Code: 'ORG', Name: 'Contractor', Level: '1' });
  for (const [name, c] of Object.entries(CC)) if (sg.costCentres[name] != null) { J.obsCont.push({ StructCode: 'struct_main', Code: 'O_' + c, Name: name + ' team', Level: '2' }); J.obsCosts.push({ DepCode: 'O_' + c, CostCode: 'LAB', StructCode: 'struct_main', Plan: S(sg.costCentres[name]) }); J.obsCenters.push({ DepCode: 'O_' + c, CentCode: c, StructCode: 'struct_main', Plan: S(sg.costCentres[name]) }); }
  // activities and everything hanging off them
  const tp = gen.tp || {};
  let uni = 1000;
  for (const a of p.activities) {
    const x = sg.acts[a.id] || { type: 'MS' }, T = TYPES[x.type], w = wbsOf(a.wbs || 'General');
    const S0 = a.blStart ?? 0, F0 = a.blFinish ?? S0, done = a.status === 'Complete', act = a.status === 'Active';
    const row: Record<string, string> = { Code: a.id, Name: a.name, Calen: '1', DPH: a.dur === 0 ? 'Milestone' : T && T.p > 0 ? 'Productivity' : 'Duration', Type: x.type, Unit: x.unit || '', VolPlan: S(x.qty || 0),
      DurPlan: S(a.dur * H), DurPlanD: S(a.dur), CostPlan: S(x.cost || 0), Start: at(S0), Fin: fin(S0, F0), AsapStart: at(S0), AsapFin: fin(S0, F0), f_UniId: String(++uni), f_DoMC: 'Yes' };
    if (tp[a.id]) Object.assign(row, { DurPlanOpt: S(tp[a.id].o * H), DurPlanPes: S(tp[a.id].p * H), DurPlanExp: S(tp[a.id].e * H) });
    if (done || act) Object.assign(row, { FactStart: at(a.actStart), ...(done ? { FactFin: fin(a.actStart, a.actFinish) } : {}), VolFact: S(done ? x.qty || 0 : ((x.qty || 0) * (a.pct || 0)) / 100) });
    J.activities.push(row);
    J.types.some((t: any) => t.Type === x.type) || J.types.push({ Type: x.type, TypeName: T ? T.n : 'Milestone', Color: String(0x3e7cb1 + J.types.length * 4100), LineType: 'Solid', f_LineWidth: '3', ShadeType: 'Absent' });
    J.wbsObjects.push({ StructCode: 'struct_main', ObjCode: a.id, ParentCode: w });
    if (T) J.obsObjects.push({ StructCode: 'struct_main', ObjCode: a.id, ParentCode: 'O_' + CC[T.cc] });
    if (!T) continue;
    const cc = CC[T.cc], team = { OperCode: a.id, Code: '1', OperName: a.name, Name: 'Team 1', Type: x.type, VolPlan: S(x.qty), DurPlanD: S(a.dur), UnitPercent: 'Unit of volume', Fixed: 'No', CostPlan: S(x.cost) };
    J.teams.push(team);
    J.activitiesCosts.push({ OperCode: a.id, CostCode: 'LAB', Plan: S(x.costRes), Total: S(x.costRes) }, { OperCode: a.id, CostCode: 'MAT', Plan: S(x.costMat), Total: S(x.costMat) });
    J.activitiesCenters.push({ OperCode: a.id, CentCode: cc, CenterType: 'CC', Plan: S(x.cost), Total: S(x.cost) });
    J.teamsCosts.push({ OperCode: a.id, CostCode: 'LAB', TeamCode: '1', Plan: S(x.costRes), Total: S(x.costRes) });
    J.teamsCenters.push({ OperCode: a.id, TeamCode: '1', CentCode: cc, CenterType: 'CC', Plan: S(x.cost) });
    J.wbsCosts.push({ PhaseCode: w, CostCode: 'LAB', StructCode: 'struct_main', Plan: S(x.costRes), Total: S(x.costRes) });
    J.wbsCenters.push({ PhaseCode: w, CentCode: cc, StructCode: 'struct_main', Plan: S(x.cost) });
    J.wbsFields.push({ StructCode: 'struct_main', PhaseCode: w, Code: 'Qty', Value: S(x.qty), Total: S(x.qty) });
    for (const [m, q] of Object.entries(x.mats || {})) {
      J.activitiesMaterials.push({ OperCode: a.id, MatCode: m, Plan: S(q), Total: S(q) }); J.teamsMaterials.push({ OperCode: a.id, MatCode: m, TeamCode: '1', Plan: S(q) });
      J.wbsMaterials.push({ PhaseCode: w, MatCode: m, StructCode: 'struct_main', Plan: S(q) }); J.obsMaterials.push({ DepCode: 'O_' + cc, MatCode: m, StructCode: 'struct_main', Plan: S(q) });
    }
    J.assignsResourcesMults.push({ Code: 'C_' + x.type, Number: S(x.crews), NumPlan: S(x.crews), VolPlan: S(x.qty), Load: '100', NumberMin: '1', CostPlan: S(x.costRes), OperCode: a.id, OperName: a.name, TeamCode: '1' });
    J.assignsResourcesMultsCosts.push({ Code: 'C_' + x.type, OperCode: a.id, CostCode: 'LAB', TeamCode: '1', Plan: S(x.costRes) });
    J.assignsResourcesMultsCenters.push({ Code: 'C_' + x.type, OperCode: a.id, CentCode: cc, CenterType: 'CC', TeamCode: '1', Plan: S(x.costRes) });
    for (const [m, q] of Object.entries(x.mats || {})) J.assignsResourcesMultsMaterials.push({ Code: 'C_' + x.type, OperCode: a.id, MatCode: m, TeamCode: '1', Plan: S(q) });
    for (const [r, n] of Object.entries(a.req) as [string, number][]) {
      const res = resById.get(r), cost = n * (res ? res.rate : 0) * a.dur;
      J.assigns.push({ OperCode: a.id, ResCode: r, OperName: a.name, ResName: res ? res.name : r, Number: S(n), NumPlan: S(n), Load: '100', TeamCode: '1', CostPlan: S(cost), DurPlan: S(a.dur * H) });
      J.assignsCosts.push({ OperCode: a.id, CostCode: ROLES[r] && ROLES[r][1] === 'equipment' ? 'EQP' : 'LAB', ResCode: r, Plan: S(cost), Total: S(cost) });
      J.assignsCenters.push({ OperCode: a.id, CentCode: cc, CenterType: 'CC', ResCode: r, Plan: S(cost), Total: S(cost) });
      J.assignsHierarchy.push({ OperCode: a.id, TeamCode: '1', ResCode: 'C_' + x.type });
      if (ROLES[r] && ROLES[r][1] === 'equipment') J.assignsMaterials.push({ OperCode: a.id, ResCode: r, MatCode: 'FUEL', Plan: S(n * a.dur * H * Math.max(5, Math.round(ROLES[r][2] / 8))) });
    }
    const pool = Object.keys(a.req).some(r => ROLES[r] && ROLES[r][1] === 'equipment') ? 'EQ' : 'TR';
    if (J.resourcesSkills.some((s: any) => s.Code === pool)) {
      J.assignsResourcesSkills.push({ Code: pool, Number: '1', Load: '100', CostPlan: '0', OperCode: a.id, OperName: a.name, TeamCode: '1' });
      J.assignsResourcesSkillsCosts.push({ Code: pool, OperCode: a.id, CostCode: 'EQP', TeamCode: '1', Plan: '0' }); J.assignsResourcesSkillsCenters.push({ Code: pool, OperCode: a.id, CentCode: cc, TeamCode: '1', Plan: '0' });
      J.assignsResourcesSkillsMaterials.push({ Code: pool, OperCode: a.id, MatCode: 'FUEL', TeamCode: '1', Plan: '0' });
    }
    if (done || act) {
      const vol = done ? x.qty : ((x.qty || 0) * (a.pct || 0)) / 100, f = done ? a.actFinish : dd, frac = x.qty ? vol / x.qty : 0;
      J.performance.push({ f_InputTime: at(dd, 17), Start: at(a.actStart), Fin: at(Math.max(a.actStart, f - 1), 8 + H), Vol: S(vol), Dur: S(Math.max(0, f - a.actStart) * H), NumDaysFact: S(Math.max(0, f - a.actStart)), CostFact: S(x.cost * frac), OperCode: a.id, OperName: a.name });
      J.performanceCosts.push({ OperCode: a.id, CostCode: 'LAB', Start: at(a.actStart), Fin: at(Math.max(a.actStart, f - 1), 8 + H), Total: S(x.costRes * frac) });
      J.performanceCenters.push({ OperCode: a.id, CentCode: cc, Start: at(a.actStart), Total: S(x.cost * frac) });
      for (const [m, q] of Object.entries(x.mats || {}) as [string, number][]) J.performanceMaterials.push({ OperCode: a.id, MatCode: m, Start: at(a.actStart), Total: S(q * frac) });
    }
  }
  for (const a of p.activities) for (const l of a.preds) J.links.push({ PredCode: l.id, SuccCode: a.id, PredName: (p.activities.find((x: any) => x.id === l.id) || {}).name || '', SuccName: a.name, TypeSF: LINK[l.type || 'FS'], LagType: 'Time', Lag: S((l.lag || 0) * H), LagUnit: 'Hour', Calen: '1', Main: 'Yes' });
  // fields, rules, scripts, layouts, reports, areas, users
  const A = auto || { F49: { fields: [] }, F108: { rows: [] }, F24: { saved: [] }, F71: { scripts: [] }, layouts: [], reports: [], areas: [] };
  const TYPE: Record<string, string> = { enum: 'Text', text: 'Text', number: 'Numerical', signal: 'Numerical' };
  for (const f of A.F49.fields) {
    J.userFields.push({ Code: f.code, Name: f.name, Type: TYPE[f.type] || 'Text', ByFormula: f.byFormula ? 'Yes' : 'No', sf_Enum: f.type === 'enum' ? 'Yes' : 'No', sf_TypeSignal: f.type === 'signal' ? 'Yes' : 'No', f_DoMC: 'No' });
    if (f.byFormula) J.userFieldsCalc.push({ Code: f.code, ObjType: 'O' });
    for (const o of f.options || []) J.fieldsEnumerableValues.push({ Code: f.code, Value: String(o.label), ObjType: 'O' });
  }
  for (const [id, vals] of Object.entries(A.F49.values || {}) as [string, Record<string, any>][]) for (const [c, val] of Object.entries(vals)) if (val !== '' && val != null) J.userFieldsValues.push({ Code: c, ObjCode: id, Value: S(val), Total: S(typeof val === 'number' ? val : 0), ObjType: 'O' });
  for (const r of A.F108.rows) J.formulas.push({ Code: r.code, Name: r.name, Source: r.formula, f_ExecAfterSched: r.afterSched ? 'Yes' : 'No', f_CalcAfterCalc: r.afterCost ? 'Yes' : 'No', f_ApplyAfterMonFact: r.afterPerf ? 'Yes' : 'No', f_ApplyToAll: r.all ? 'Yes' : 'No' });
  for (const f of A.F24.saved) J.filters.push({ Code: f.name.replace(/\W+/g, '_').slice(0, 20), Name: f.name, Source: f.def.topology === 'driving' ? 'f_LinkCrit = "Yes"' : f.def.lookahead ? 'AsapStart <= #DataDate + ' + 7 * f.def.lookahead.weeks : f.def.perf ? 'FactStart <> "" AND FactFin = ""' : 'f_Resources CONTAINS "' + ((f.def.uses || {}).id || '') + '"' });
  for (const s of A.F71.scripts) J.scripts.push({ Code: s.id.toUpperCase(), Name: s.name, Script: s.text.replace(/\n/g, ' ').trim(), Favour: 'No', f_ExecAfterSched: s.hooks && s.hooks.sched ? 'Yes' : 'No', f_CalcAfterCalc: s.hooks && s.hooks.cost ? 'Yes' : 'No', f_ApplyAfterMonFact: s.hooks && s.hooks.perf ? 'Yes' : 'No' });
  for (const l of A.layouts) J.layouts.push({ Code: l.code, Name: l.name, Source: `<Version>2</Version> <ConfName></ConfName> <Project> <GantAct> <Columns2>${l.cols.map((c: string) => c + ' ' + (c === 'Name' ? 300 : 105) + ' -1').join(' ')} </Columns2> <RowLines>1</RowLines> <Filter>${l.filter}</Filter> <Sort>${l.sort}</Sort> </GantAct> </Project>` });
  for (const l of A.layouts.slice(0, 4)) for (const [i, c] of l.cols.slice(0, 6).entries()) J.standardFields.push({ Code: c, ObjType: 'O', sf_AltName: 'No', ShortName: c, Sort: 'Yes', ...(i === 0 ? { f_UseInCompare: 'Yes' } : {}) });
  J.standardFields = [...new Map(J.standardFields.map((r: any) => [r.Code, r])).values()];
  ['A3 landscape plan', 'A1 programme', 'Weekly look-ahead', 'Cost report'].forEach((n, i) => J.printTemplates.push({ Code: 'PT' + (i + 1), Name: n, Scale: '100', Title: base.name, SubTitle: n, CornerUL: '#ProjCode', CornerUR: '#DataDate' }));
  for (const r of A.reports) {
    J.reports.push({ Code: r.code, Name: r.name, ObjName: base.name, ObjCode: code, Version: '1', Period: r.period, WithPlan: 'Yes', WithFact: 'Yes' });
    J.reportsParams.push({ RepCode: r.code, Name: r.name, Step2Code: r.param, Step2Type: 'G', SpendType: 'Total' });
    J.reportsFields.push({ RepCode: r.code, ObjType: 'O', FieldCode: 'Code', Width: '60', f_ColumnPlace: 'Left part' }, { RepCode: r.code, ObjType: 'O', FieldCode: 'Name', Width: '200', f_ColumnPlace: 'Left part' });
  }
  const p80 = risk && risk.pct ? risk.pct[80] : null, budget = sg.direct + sg.indirectPerDay * (p80 || 0);
  for (const ar of A.areas) {
    const conds = ar.conds.map(([f, op]: [string, string]) => [f, op, f === 'DurSumD' ? Math.round(p80 || 0) : Math.round(budget * 1.05)]);
    J.areas.push({ Code: ar.code, Name: ar.name, ContentCodes: conds.map((c: any[]) => c.join(' ')).join('|'), ContentNames: 'Duration|Cost' });
    for (const [f, op, b] of conds) J.areasParams.push({ AreaCode: ar.code, Code: f, f_Cond: op, f_Bound: S(b) });
  }
  J.users.push({ Code: 'Admin', Name: 'Project administrator', RightCode: 'Admin', RightName: 'Administrator rights' }, { Code: 'Planner', Name: 'Planner', RightCode: 'Edit', RightName: 'Edit rights' }, { Code: 'Client', Name: 'Client viewer', RightCode: 'View', RightName: 'Read-only' });
  J.accessRights.push({ Code: 'Admin', Name: 'Administrator rights' }, { Code: 'Edit', Name: 'Edit rights' }, { Code: 'View', Name: 'Read-only' });
  J.accessRightsCont.push({ Code: 'View', Name: 'Read-only', ObjType: 'PH', ObjCode: 'ROOT', Right: 'V' }, { Code: 'Edit', Name: 'Edit rights', ObjType: 'PH', ObjCode: 'ROOT', Right: 'E' });
  // risk: Monte Carlo finishes (a sample of the iterations) and the probability trend across versions
  if (risk && risk.finish) {
    const step = Math.max(1, Math.floor(risk.finish.length / 200));
    for (let i = 0; i < risk.finish.length; i += step) {
      const f = risk.finish[i];
      J.monteCarlo.push({ ObjCode: 'ROOT', StructCode: 'struct_main', Start: at(0), Fin: at(Math.max(0, Math.round(f) - 1), 8 + H), DurPlanD: S(f), DurSumD: S(f) });
      J.monteCarloCosts.push({ CostCode: 'LAB', Plan: S(sg.direct * (f / Math.max(1, risk.pct[50]))), Total: S(sg.direct * (f / Math.max(1, risk.pct[50]))) });
      J.monteCarloCenters.push({ CentCode: 'DW', CenterType: 'CC', Plan: S(sg.direct), Total: S(sg.direct) });
    }
    for (const [d, prob] of risk.trend || []) J.trendsProbability.push({ ObjCode: 'ROOT', SpentObjType: 'UF', SpentObjCode: 'Fin', StructCode: 'struct_main', Directive: String(Math.round((t0 + (p80 || 0) * 864e5) / 1000)), Date: at(d), ProbTerm: S(prob), f_Method: 'Monte Carlo' });
  }
  return J;
}

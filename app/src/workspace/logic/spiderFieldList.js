// Spider's "Select fields" window of the Activity Gantt chart (help topics idh_dlgganttfields / idh_operganttcolumns): the groups of fields and every
// standard activity field with its Spider code, the value source of each column, and the list filter / sort. Pure.
// Names follow the help topic "Activity Gantt columns"; codes are Spider's activity field codes (sp.exe field table, spiderColumns.js `oper`).
// Every code and name is a string of sp.exe (test:gantt-selfields checks it when Spider is installed); the name <-> code pairing is ASSUMED where the help gives no code: Person = Manager, Folder = References (URL), f_Materials = Layer, f_Model = Element of the model, FixPercent = Fixed volume [for teams],
// f_SwitchState = State of switch, f_SwitchCondition = Trigger state, TargetStart / TargetFin = Start / Finish [Critical], rReserv / rReservFin = Start / Finish [Buffer], rCostPlan / rCostDiff = Total cost [Critical] / [Buffer],
// ContFin / CostContr / WorkLoadContr = [Target], ProbTerm / CostProb / WorkLoadProb = [Probability 3 Scenarios], the _MCPRB twins = [Probability Monte Carlo].

import { catalog, formatValue } from './tableEngine.js';
import { propsOf } from './activityProps.js';

export const STANDARD = ['primary', 'assign', 'materials', 'reserves', 'investment', 'eva', 'risk', 'other'];
// the tree: All standard and its groups, then the groups of the project's own objects (cost components, materials, ...), then 'extra' = the
// SchedMate fields Spider does not list, kept out of All standard so that list reads as Spider's
export const TREE = ['all', ...STANDARD, 'costs', 'centres', 'materials_obj', 'matsets', 'matcentres', 'user', 'extra'];

const G = (group, list) => list.map(([code, name]) => ({ code, name, group }));
export const SPIDER_FIELDS = [
  ...G('primary', [
    ['TeamDurD', 'Duration of teams total, Days [Remaining]'], ['TeamDur', 'Duration of teams total, Hours [Remaining]'],
    ['DurSumD', 'Duration, Days [Cumulative]'], ['DurPlanD', 'Duration, Days [Remaining]'], ['DurFactD', 'Duration, Days [Actual]'],
    ['DurSum', 'Duration, Hours [Cumulative]'], ['DurPlan', 'Duration, Hours [Remaining]'], ['DurFact', 'Duration, Hours [Actual]'],
    ['Unit', 'Unit of volume'], ['Calen', 'Calendar'], ['Alap', 'ASAP / ALAP'], ['Code', 'Code'], ['BSC', 'Code WBS'],
    ['NumDaysSum', 'Number of working days [Cumulative]'], ['NumDays', 'Number of working days [Remaining]'], ['NumDaysFact', 'Number of working days [Actual]'],
    ['Notes', 'Notes'], ['Person', 'Manager'], ['Name', 'Name'],
    ['Start', 'Start'], ['AlapStart', 'Start [ALAP]'], ['AsapStart', 'Start [ASAP]'], ['StartDir', 'Start [NET]'], ['FactStart', 'Start [Actual]'],
    ['CostTotal', 'Total cost [Cumulative]'], ['CostPlan', 'Total cost [Remaining]'], ['CostFact', 'Total cost [Actual]'],
    ['VolSum', 'Volume [Cumulative]'], ['VolPlan', 'Volume [Remaining]'], ['VolFact', 'Volume [Actual]'],
    ['Fin', 'Finish'], ['AlapFin', 'Finish [ALAP]'], ['AsapFin', 'Finish [ASAP]'], ['FinDir', 'Finish [NLT]'], ['FactFin', 'Finish [Actual]'],
    ['Prior', 'Priority'], ['Type', 'Type'], ['DPH', 'DPH type'],
    ['WorkLoadSum', 'Resource-hours [Cumulative]'], ['WorkLoadPlan', 'Resource-hours [Remaining]'], ['WorkLoadFact', 'Resource-hours [Actual]'], ['Level', 'Level'],
  ]),
  ...G('assign', [
    ['Load', 'Workload'], ['LoadMin', 'Workload [Minimal]'], ['LoadPlan', 'Workload [Scheduled]'], ['AssIndex', 'Index'], ['f_UseCalen', 'Use calendar'],
    ['Number', 'Quantity'], ['NumberMin', 'Quantity [Minimal]'], ['NumPlan', 'Quantity [Scheduled]'], ['Variable', 'Variable workload and number'],
    ['Prod', 'Productivity'], ['ProdCur', 'Productivity [Current]'], ['UnitPercent', 'Percent of volume [for teams]'],
  ]),
  ...G('materials', [
    ['f_sum_Total', 'Total [Cumulative]'], ['f_pln_Total', 'Total [Remaining]'], ['f_act_Total', 'Total [Actual]'],
    ['f_sum_Supply', 'Supply [Cumulative]'], ['f_pln_Supply', 'Supply [Remaining]'], ['f_act_Supply', 'Supply [Actual]'],
    ['f_tim_Consum', 'Consumption [Per hour]'], ['f_sum_Consum', 'Consumption [Cumulative]'], ['f_vol_Consum', 'Consumption [Per volume unit]'],
    ['f_pln_Consum', 'Consumption [Remaining]'], ['f_prf_Consum', 'Consumption [Profile]'], ['f_act_Consum', 'Consumption [Actual]'], ['f_fix_Consum', 'Consumption [Fixed]'],
  ]),
  ...G('reserves', [
    ['f_DRAGD', 'DRAG, Days'], ['f_DRAGH', 'DRAG, Hours'], ['f_FlexStartD', 'Start FLEX, Days'], ['f_FlexStartH', 'Start FLEX, Hours'],
    ['f_FlexFinD', 'Finish FLEX, Days'], ['f_FlexFinH', 'Finish FLEX, Hours'], ['ReservD', 'Float total, Days'], ['Reserv', 'Float total, Hours'],
    ['ReservFinD', 'Float total, Finish, Days'], ['ReservFinH', 'Float total, Finish, Hours'],
    ['f_ReservNumDays', 'Float total, Number of days'], ['f_ReservNegStartD', 'Float negative, Start, Days'], ['f_ReservNegStartH', 'Float negative, Start, Hours'],
    ['f_ReservNegFinD', 'Float negative, Finish, Days'], ['f_ReservNegFinH', 'Float negative, Finish, Hours'],
    ['f_FreeReservD', 'Float free, Days'], ['f_FreeReservH', 'Float free, Hours'], ['ReservSuperD', 'Float super, Days'], ['ReservSuperH', 'Float super, Hours'],
  ]),
  ...G('investment', [
    ['IRR', 'IRR'], ['IRR_Plan', 'IRR [Remaining]'], ['MIRR', 'MIRR'],
    ['PayBackMoment', 'Payback period'], ['NPV', 'NPV'], ['NPV_Plan', 'NPV [Remaining]'],
  ]),
  ...G('eva', [
    ['f_BAC', 'BAC'], ['f_PSc', 'PSc'], ['f_SPI', 'SPI(t)'], ['SPI', 'SPI'], ['SPI%', 'SPI%'], ['CPI', 'CPI'], ['CPI%', 'CPI%'], ['f_TCPI', 'TCPI'], ['f_PF', 'PF'],
    ['f_DeviationD', 'SV(t), Days'], ['f_DeviationH', 'SV(t), Hours'], ['f_VAC', 'VAC'], ['f_VAC%', 'VAC%'], ['f_ES', 'ES'], ['SV', 'SV'], ['SV%', 'SV%'],
    ['CV', 'CV'], ['CV%', 'CV%'], ['f_EAC', 'EAC'], ['BCWP', 'BCWP'], ['BCWS', 'BCWS'], ['f_PSp', 'PSp'], ['ACWP', 'ACWP'],
  ]),
  ...G('risk', [
    ['f_TriggerProb', 'Trigger probability'],
    ['IRR_Prob_MCPRB', 'IRR [Probability Monte Carlo]'], ['IRR_Prob', 'IRR [Probability 3 Scenarios]'],
    ['IRR_Contr', 'IRR [Target]'], ['IRR_Crit', 'IRR [Critical]'],
    ['DurProbD_MCPRB', 'Duration, Days [Probability Monte Carlo]'], ['DurProbD', 'Duration, Days [Probability 3 Scenarios]'], ['DurContrD', 'Duration, Days [Target]'], ['DurCritD', 'Duration, Days [Critical]'],
    ['DurProb_MCPRB', 'Duration, Hours [Probability Monte Carlo]'], ['DurProb', 'Duration, Hours [Probability 3 Scenarios]'], ['DurContr', 'Duration, Hours [Target]'], ['DurCrit', 'Duration, Hours [Critical]'],
    ['f_CritIndex', 'Criticality index'], ['rReserv', 'Start [Buffer]'], ['TargetStart', 'Start [Critical]'],
    ['rCostDiff', 'Total cost [Buffer]'], ['CostProb_MCPRB', 'Total cost [Probability Monte Carlo]'], ['CostProb', 'Total cost [Probability 3 Scenarios]'], ['CostContr', 'Total cost [Target]'], ['rCostPlan', 'Total cost [Critical]'],
    ['rReservFin', 'Finish [Buffer]'], ['ProbTerm_MCPRB', 'Finish [Probability Monte Carlo]'], ['ProbTerm', 'Finish [Probability 3 Scenarios]'], ['ContFin', 'Finish [Target]'], ['TargetFin', 'Finish [Critical]'],
    ['f_DoMC', 'Perform Monte Carlo analysis'], ['f_SwitchCondition', 'Trigger state'],
    ['WorkLoadProb_MCPRB', 'Resource-hours [Probability Monte Carlo]'], ['WorkLoadProb', 'Resource-hours [Probability 3 Scenarios]'], ['WorkLoadContr', 'Resource-hours [Target]'], ['WorkLoadCrit', 'Resource-hours [Critical]'],
    ['NPV_Prob_MCPRB', 'NPV [Probability Monte Carlo]'], ['NPV_Prob', 'NPV [Probability 3 Scenarios]'], ['NPV_Contr', 'NPV [Target]'], ['NPV_Crit', 'NPV [Critical]'],
  ]),
  ...G('other', [
    ['f_AutoMileStone', 'Perform automatically [for milestones and hammocks]'], ['f_UniId', 'Identifier'],
    ['f_UsePercProdAssign', 'Use percentage change of assignment productivity'], ['f_PercProdAssign', 'Percentage change of assignment productivity'],
    ['f_UseFormula', 'Use formula for switch condition'], ['f_KeyVolume', 'Key volume'], ['f_CodeIdent', 'Code in the original project'], ['f_InterruptCode', 'Work interruption code'],
    ['ObjCode', 'Project code'], ['f_Adjusted', 'Adjustable duration'], ['ShortName', 'Short name'], ['f_Critical', 'Critical'], ['MultSpend', 'Scalable'],
    ['LocStart', 'Start location'], ['LocFin', 'Finish location'], ['f_Resources', 'Assigned resources'],
    ['f_BrokenLink', 'Preceding link is broken'], ['f_BrokenLink2', 'Preceding link was broken'], ['EarlyStart', 'Start [Early]'], ['f_ContinuousWork', 'Continuous'],
    ['f_PortBoundBeg', 'Portfolio restriction on the start'], ['f_PortBoundEnd', 'Portfolio restriction on the finish'],
    ['f_InterruptNotLong', 'Restrict performance interruptions'], ['f_InterruptNotLongDur', 'Restrict performance interruptions [Duration]'], ['f_InterruptNotLongUnit', 'Restrict performance interruptions [Unit]'],
    ['FinSuperAlap', 'Finish [Latest]'], ['EarlyFin', 'Finish [Early]'], ['f_Error', 'Error'],
    ['f_SuccOpers', 'Succeeding activities'], ['f_SuccOpersEnd', 'Succeeding activities from finish'], ['f_PredOpers', 'Preceding activities'], ['f_PredOpersBeg', 'Preceding activities to start'],
    ['Split', 'Interruptable'], ['f_SplitDatesText', 'Interruptions'], ['f_PriorRelative', 'Priority relative'], ['f_DelayReason', 'Reason of delay'],
    ['f_Materials', 'Layer'], ['f_MessagesNumber', 'Messages in the chat [number]'], ['f_MessagesNew', 'Messages in the chat [new only]'], ['f_SwitchState', 'State of switch'],
    ['f_SpecType', 'Special type'], ['Folder', 'References to documents, sites, folders (URL)'],
    ['f_CompStatus', 'Comparison status [Baseline]'], ['f_CompStatusCompared', 'Comparison status [Compared]'], ['SumVol', 'Sum volumes'], ['CalcDif', 'Calculate variance trends'],
    ['f_CritType', 'Criticality type'], ['f_NotedStart', 'Notification sent'], ['f_Aggregated', 'Aggregated'], ['f_TakeInSched', 'Consider in scheduling'],
    ['Fixed', 'Fixed [for teams]'], ['FixPercent', 'Fixed volume / Fixed volume percentage [for teams]'], ['Formula', 'Formula for switch condition'],
    ['Color', 'Graph color'], ['f_FontColor', 'Text color'], ['f_RowColor', 'Background color'],
    ['ResCentQuan', 'Resource center [Quantity]'], ['ResCentHour', 'Resource center [Workload]'], ['f_Model', 'Element of the model'], ['f_IsSatellite', 'Is satellite'],
    ['f_Canceled', 'Canceled by switch or trigger'],
  ]),
];

// SchedMate catalog fields (logic/tableEngine.js `catalog('activities')`) that compute a Spider field: by the catalog's alternative name (= the Spider
// code), except these pairs. The catalog's day-valued floats and durations bind to the Days codes, never to the Hours codes their alt names; its own
// target dates and P80 term are not Spider's risk fields of the same code: TargetStart / TargetFin / ProbTerm read the three-scenario risk fields (spiderFields/risk.js).
const BIND = { DurPlanD: 'remain', DurFactD: 'durFact', DurSumD: 'durSum', ReservD: 'tfD', f_FreeReservD: 'ffD', BSC: 'wbs', f_BAC: 'bac', Reserv: 'tfH', f_FreeReservH: 'ffH', DurPlan: 'durPlanH', DurFact: 'durFactH', DurSum: 'durSumH', NPV: 'actNpv', IRR: 'actIrr', MIRR: 'actMirr',
  TargetStart: 'risk.critStart', TargetFin: 'risk.critFin', ProbTerm: 'risk.probTerm3' };
const NOT_ALT = new Set(['DurPlan', 'DurFact', 'DurSum', 'Reserv', 'f_FreeReservH']);

// the tree node of a SchedMate field Spider does not list among the standard ones: the project's own objects by catalog key, else 'extra'
const OWN_GROUP = (f) => (f.group === 'user' ? 'user' : /^cent\./.test(f.key) ? 'centres' : /^comp\./.test(f.key) ? 'costs' : /^matq\./.test(f.key) ? 'materials_obj'
  : /^mset\./.test(f.key) ? 'matsets' : /^mcent\./.test(f.key) ? 'matcentres' : 'extra');
/** catalog = the activity fields of tableEngine.catalog -> one row per Spider field { code, name, group, field|null }, then the SchedMate fields
 *  Spider does not list (user fields, cost centres, the rest under 'extra'), so nothing the table window offers is lost */
export function selectFieldRows(catalog) {
  const byKey = new Map(catalog.map(f => [f.key, f])), byAlt = new Map(catalog.map(f => [f.alt, f]));
  const used = new Set();
  const rows = SPIDER_FIELDS.map(s => {
    const f = byKey.get(BIND[s.code]) || (NOT_ALT.has(s.code) ? null : byAlt.get(s.code)) || null;
    if (f) used.add(f.key);
    return { ...s, field: f };
  });
  const taken = new Set(SPIDER_FIELDS.map(s => s.code));
  for (const f of catalog) if (!used.has(f.key)) rows.push({ code: taken.has(f.alt) ? 'sm.' + f.key : (taken.add(f.alt), f.alt), name: f.name, group: OWN_GROUP(f), field: f, own: true });
  return rows;
}

/** rows of one tree node, filtered by the find text on the code or the name, sorted by the code or the name */
export function listFor(rows, { node = 'all', find = '', by = 'name' } = {}) {
  const q = String(find).trim().toLowerCase();
  const inNode = (r) => (node === 'all' ? STANDARD.includes(r.group) : r.group === node);
  return rows.filter(r => inNode(r) && (!q || r.code.toLowerCase().includes(q) || r.name.toLowerCase().includes(q)))
    .sort((a, b) => String(a[by]).localeCompare(String(b[by]), 'en', { sensitivity: 'base' }));
}

/** value of a Spider field on an activity: the SchedMate computation when there is one (a property-dialog field reads the dialog's value, formOf(a) = propsOf), else the cell
 *  of the imported Spider file, else null; q = an assignment row of the activity (analysis/gantt/asgTree.js): the field's per-assignment value (spiderFields/assign.js), else blank */
export function fieldValue(row, a, srcRow, formOf, q) {
  if (q) return row.field && row.field.asg ? row.field.asg(a, q) : null;
  if (row.risk) return row.field && row.field.mods && row.field.mods.risk ? row.field.get(a, { risk: row.risk }, a) : null; // no per-object risk analysis yet
  if (row.field && !row.field.get && row.field.form && formOf) { const v = (formOf(a) || {})[row.field.form]; return v == null || v === '' ? null : row.field.num ? Number(v) : v; }
  if (row.field) return row.field.get ? row.field.get(a, { cmp: row.cmp || 'current', exp: row.exp || 'cumulative' }, a) : a[row.field.key];
  const v = srcRow ? srcRow[row.code] : null;
  return v == null || v === '' ? null : v;
}

/** where a field's values come from on this project: 'calc' (SchedMate computes it), 'file' (a column of the imported Spider file), 'none' (blank cells) */
export function fieldSource(row, project) {
  if (row.field) return 'calc';
  const acts = project && project.spiderSource && project.spiderSource.activities;
  return Array.isArray(acts) && acts.some(r => r && r[row.code] != null && r[row.code] !== '') ? 'file' : 'none';
}

const CMP = { baseline: 'Baseline', compared: 'Compared', difference: 'Difference' };
/** a field has a comparison column when its SchedMate computation takes one (catalog mods.cmp) */
export const hasCmp = (row) => !!(row && row.field && row.field.mods && row.field.mods.cmp);
// Expenditure type and Risk analysis frames (help idh_dlgganttfields): they make columns of the Cost components, Cost centers, Materials, Material sets,
// Material centers and User defined fields; a standard field carries its expenditure type in its own code ([Remaining] ...) and its risk values are the
// fields of the Risk analysis group. Fixed / Per hour / Per volume unit / Profile exist for cost components, materials and material sets only.
export const EXP = { remaining: 'Remaining', actual: 'Actual', cumulative: 'Cumulative', fixed: 'Fixed', perHour: 'Per hour', perVolume: 'Per volume unit', profile: 'Profile' };
const OBJ = new Set(['costs', 'centres', 'materials_obj', 'matsets', 'matcentres']);
/** the expenditure types a row takes (cumulative is its plain column) */
export const expModsOf = (row) => (!row || !row.own || !OBJ.has(row.group) || !row.field || !row.field.mods || !row.field.mods.exp ? []
  : ['costs', 'materials_obj', 'matsets'].includes(row.group) ? Object.keys(EXP) : ['remaining', 'actual', 'cumulative']);
export const hasExp = (row) => expModsOf(row).length > 0;
// risk columns: critical / target value, probability of meeting the target (3 scenarios, Monte Carlo), and the Monte Carlo optimistic / most likely / pessimistic trio
export const RISK = { critical: 'Critical', target: 'Target', prob3: 'Probability 3 scenarios', probMC: 'Probability Monte Carlo', mcOpt: 'Optimistic', mcExp: 'Most likely', mcPess: 'Pessimistic' };
export const hasRisk = (row) => !!(row && row.own && (OBJ.has(row.group) || row.group === 'user') && row.field && row.field.num);

/** the column ids Show writes for picked rows: each comparison source the field takes (current = the plain id), each expenditure type it takes
 *  (`code|actual`; cumulative = the plain id) and each risk column (`code|target`; 'mc' = the optimistic, most likely and pessimistic trio) */
export function columnIds(rows, { cmp = ['current'], exp = ['cumulative'], risk = [] } = {}) {
  const ids = [], rk = risk.flatMap(k => (k === 'mc' ? ['mcOpt', 'mcExp', 'mcPess'] : RISK[k] ? [k] : []));
  for (const r of rows) {
    const ok = expModsOf(r), exps = ok.length ? exp.filter(k => ok.includes(k)).map(k => (k === 'cumulative' ? '' : k)) : [''];
    for (const e of exps) for (const c of cmp) if (c === 'current' || (CMP[c] && hasCmp(r))) ids.push([r.code, e, c === 'current' ? '' : c].filter(Boolean).join('|'));
    if (hasRisk(r)) for (const k of rk) ids.push(r.code + '|' + k);
  }
  return [...new Set(ids)];
}
const parseId = (id) => { const [code, ...mods] = String(id).split('|'); const m = (T) => mods.find(x => T[x]) || null;
  return { code, exp: m(EXP), cmp: m(CMP), risk: m(RISK), bad: mods.length > 2 || mods.some(x => !EXP[x] && !CMP[x] && !RISK[x]) }; };

/** the Gantt table's Select-fields columns: ids (gantt.fieldCols, `code` or `code|baseline|compared|difference`) -> the known rows, and the
 *  cell text of one on an activity. ctx = the tableEngine catalog context (cpm, day0, unit, fmtDay, sp, currency, compared); the imported
 *  Spider rows are indexed once per call */
export function fieldColumns(project, codes, ctx = {}) {
  const by = new Map(selectFieldRows(catalog('activities', project, { ...ctx, invest: true })).map(r => [r.code, r])); // Select fields always lists the per-activity investment fields
  const src = project.spiderSource && Array.isArray(project.spiderSource.activities) ? new Map(project.spiderSource.activities.map(r => [String(r.Code), r])) : null;
  const props = new Map(), formOf = (a) => { if (!props.has(a.id)) props.set(a.id, propsOf(project, a.id, ctx)); return props.get(a.id); };
  return {
    cols: (codes || []).map(id => { const { code, exp, cmp, risk, bad } = parseId(id), r = by.get(code);
      return r && !bad && (!cmp || hasCmp(r)) && (!exp || expModsOf(r).includes(exp)) && (!risk || hasRisk(r)) ? { ...r, id: String(id), cmp: cmp || 'current', exp: exp || 'cumulative', risk,
        riskNa: !!risk && !(r.field.mods && r.field.mods.risk), fromFile: fieldSource(r, project) === 'file',
        name: r.name + (exp ? ' [' + EXP[exp] + ']' : '') + (cmp ? ' [' + CMP[cmp] + ']' : '') + (risk ? ' [' + RISK[risk] + ']' : '') } : null; }).filter(Boolean),
    value: (r, a, q) => { try { return fieldValue(r, a, src && src.get(String(a.id)), formOf, q); } catch { return null; } },
    text: (r, a, q) => { try { return formatValue(r.field || { type: 'text' }, fieldValue(r, a, src && src.get(String(a.id)), formOf, q), ctx); } catch { return '#ERR'; } },
  };
}

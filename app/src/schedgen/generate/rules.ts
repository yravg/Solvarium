// SchedGen rules and automation: the user fields, formulas, filters, scripts with triggers, layouts, reports and target areas a detailed project
// carries, generated so they WORK in the app: user-field formulas in the F49 language (workspace/logic/formula.js), formula-table rows (F108),
// saved filters (F24, filterBuilder.js definitions), project scripts (F71, commands of workspace/logic/cmdRegistry.js) with run-after triggers.
// Layout columns come from the learned library (spiderView layoutCols), else a standard set. Pure data; eval/realism.ts runs every formula,
// filter and script through the app's own evaluators.
//
// Contract
//   automation(project, sg, { lib }) -> { F49, F108, F24, F71, layouts: [{ code, name, cols: [field], filter, sort }], reports: [{ code, name, period, param }],
//                                         areas: [{ code, name, conds: [[field, op, bound]] }] }
//   SCRIPTS   [{ code, name, text, hooks }]   script texts (Spider grammar)
import { TYPES } from '../knowledge.ts';
import { spiderView } from '../learn/library.ts';
import type { PatternLibrary } from '../learn/library.ts';
import { wasmSchedgenRulesRankCols } from '../../engine/analysisWasmBridge.ts';

export interface SchedgenScriptDef {
  code: string;
  name: string;
  text: string;
  hooks: Record<string, boolean>;
}

export interface SchedgenAutomationResult {
  F49: { fields: any[]; values: Record<string, Record<string, any>>; renames: Record<string, string> };
  F108: { rows: any[] };
  F24: { saved: Array<{ name: string; def: Record<string, any> }> };
  F71: { scripts: any[] };
  layouts: Array<{ code: string; name: string; cols: string[]; filter: string; sort: string }>;
  reports: Array<{ code: string; name: string; period: string; param: string }>;
  areas: Array<{ code: string; name: string; conds: Array<[string, string, number | null]> }>;
}

export const SCRIPTS: SchedgenScriptDef[] = [
  { code: 'SG_RECALC', name: 'Recalculate schedule, costs and resources', text: 'ProjCalcSched;\nProjCalcCost;\nProjCalcRes;\n', hooks: { perf: true } },
  { code: 'SG_WEEKLY', name: 'Weekly update: schedule, earned value, critical path', text: 'ProjCalcSched;\nProjCalcEVA;\nProjCritical;\n', hooks: {} },
  { code: 'SG_RISK', name: 'Risk run: Monte Carlo of dates and costs', text: 'ProjCalcRiskMC;\nProjCalcProbMC;\n', hooks: { sched: true } },
];
const STD_COLS = { plan: ['Level', 'Code', 'Name', 'DurPlanD', 'Start', 'Fin', 'AsapStart', 'AsapFin', 'AlapStart', 'AlapFin', 'ReservD', 'Calen'],
  progress: ['Level', 'Code', 'Name', 'VolPlan', 'VolFact', 'VolSum', 'Unit', 'FactStart', 'FactFin', 'DurFactD', 'DurSumD'],
  cost: ['Level', 'Code', 'Name', 'CostPlan', 'CostFact', 'CostTotal', 'WorkLoadPlan', 'WorkLoadFact'],
  resources: ['Level', 'Code', 'Name', 'Number', 'NumPlan', 'Prod', 'Type', 'DPH'],
  risk: ['Level', 'Code', 'Name', 'DurPlanD', 'UF_Opt', 'UF_Pes', 'UF_Exp', 'ReservD'] };

export function automation(project: any, sg: { acts: Record<string, any>; zones?: string[] | null }, { lib }: { lib?: PatternLibrary | null } = {}): SchedgenAutomationResult {
  const used = [...new Set(Object.values(sg.acts).map(x => x.type).filter((t): t is string => Boolean(t && TYPES[t])))].sort();
  const F49: SchedgenAutomationResult['F49'] = {
    fields: [
      { code: 'WorkType', name: 'Work type', type: 'enum', options: used.map(t => ({ value: t, label: TYPES[t].n })), byFormula: false, formula: '', sumToPhase: '' },
      { code: 'Zone', name: 'Zone', type: 'text', byFormula: false, formula: '', sumToPhase: '' },
      { code: 'Qty', name: 'Quantity', type: 'number', byFormula: false, formula: '', sumToPhase: 'sum' },
      { code: 'UnitRate', name: 'Cost per unit', type: 'number', byFormula: true, formula: 'Cost / max(Qty; 1)', sumToPhase: '' },
      { code: 'DailyOutput', name: 'Output per day', type: 'number', byFormula: true, formula: 'Qty / max(Duration; 1)', sumToPhase: '' },
      { code: 'FloatSignal', name: 'Float signal', type: 'signal', byFormula: true, formula: 'if(TotalFloat <= 0; 3; if(TotalFloat <= 10; 2; 1))', options: [{ value: 1, label: 'Float above 10 days', color: '#2F6B4F' }, { value: 2, label: 'Near critical', color: '#C88A2D' }, { value: 3, label: 'Critical', color: '#B5523B' }], sumToPhase: '' },
      { code: 'Contingency', name: 'Contingency', type: 'number', byFormula: false, formula: '', sumToPhase: 'sum' },
      { code: 'RiskBand', name: 'Risk band', type: 'text', byFormula: false, formula: '', sumToPhase: '' },
    ],
    values: {}, renames: {},
  };
  for (const a of project.activities) { const x = sg.acts[a.id]; if (x && TYPES[x.type]) F49.values[a.id] = { WorkType: x.type, Zone: sg.zones && x.zone != null ? sg.zones[x.zone] : '', Qty: x.qty }; }
  const row = (id: number, code: string, name: string, group: string, formula: string, flags: Record<string, boolean> = {}) => ({ id, code, name, group, formula, notes: '', afterSched: false, afterCost: false, afterPerf: false, all: true, url: '', textColor: '', bgColor: '', ...flags });
  const F108 = { rows: [
    row(1, 'CONT', 'Contingency at 10 % of cost', 'Cost control', 'Contingency = Cost * 0.1', { afterCost: true }),
    row(2, 'RISK', 'Risk band from total float', 'Risk', 'RiskBand = if(TotalFloat <= 5; "High"; if(TotalFloat <= 20; "Medium"; "Low"))', { afterSched: true }),
  ] };
  const F24 = { saved: [
    { name: 'Driving path', def: { name: 'Driving path', topology: 'driving' } },
    { name: '3-week look-ahead', def: { name: '3-week look-ahead', lookahead: { weeks: 3 } } },
    { name: 'Progress input due', def: { name: 'Progress input due', perf: true } },
    { name: 'Uses ' + ((project.resources || [])[0] || { id: '' }).id, def: { name: 'Uses ' + ((project.resources || [])[0] || { id: '' }).id, uses: { kind: 'resource', id: ((project.resources || [])[0] || { id: '' }).id } } },
  ] };
  const F71 = { scripts: SCRIPTS.map((s, i) => ({ id: s.code.toLowerCase(), name: s.name, text: s.text, owner: 'schedgen', scope: 'project', lastRun: null, lastExit: null, created: '2026-01-01T00:00:00.000Z', hooks: s.hooks, order: i })) };
  // layouts: the learned most frequent columns lead the plan layout
  const colEntries = (Object.entries(spiderView(lib).layoutCols || {}) as [string, number][]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const colCounts = new Uint32Array(colEntries.length);
  const colValid = new Uint8Array(colEntries.length);
  for (let i = 0; i < colEntries.length; i++) {
    colCounts[i] = colEntries[i][1] >>> 0;
    colValid[i] = /^[A-Za-z][\w]*$/.test(colEntries[i][0]) && !/^c_|^UF_/.test(colEntries[i][0]) ? 1 : 0;
  }
  const wRanked = colEntries.length ? wasmSchedgenRulesRankCols(colCounts, colValid, 14) : null;
  const learned = wRanked
    ? Array.from(wRanked, (idx) => colEntries[idx][0])
    : colEntries.filter((_, i) => colValid[i] === 1).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([k]) => k).slice(0, 14);
  const plan = learned.length >= 6 ? [...new Set(['Level', 'Code', 'Name', ...learned])].slice(0, 16) : STD_COLS.plan;
  const layouts = [
    { code: 'SG_PLAN', name: 'Plan: dates and floats', cols: plan, filter: '', sort: 'Start' },
    { code: 'SG_PROG', name: 'Progress: fact against plan', cols: STD_COLS.progress, filter: 'Progress input due', sort: 'Start' },
    { code: 'SG_COST', name: 'Costs and cost centres', cols: STD_COLS.cost, filter: '', sort: 'Code' },
    { code: 'SG_RES', name: 'Resources and crews', cols: STD_COLS.resources, filter: '', sort: 'Code' },
    { code: 'SG_RISK', name: 'Risk: three-point durations', cols: STD_COLS.risk, filter: 'Driving path', sort: 'Start' },
    { code: 'SG_LA', name: 'Look-ahead (3 weeks)', cols: STD_COLS.plan.slice(0, 7), filter: '3-week look-ahead', sort: 'Start' },
  ];
  const reports = [
    { code: 'SG_COSTW', name: 'Cost by week', period: 'By weeks', param: 'CostTotal' }, { code: 'SG_VOLW', name: 'Volume by week', period: 'By weeks', param: 'VolSum' },
    { code: 'SG_LABM', name: 'Labour by month', period: 'By months', param: 'WorkLoadSum' }, { code: 'SG_EVA', name: 'Earned value', period: 'By months', param: 'CostFact' },
  ];
  const areas: SchedgenAutomationResult['areas'] = [{ code: 'SG_TGT', name: 'Schedule and budget target', conds: [['DurSumD', '<=', null], ['CostTotal', '<=', null]] }];
  return { F49, F108, F24, F71, layouts, reports, areas };
}

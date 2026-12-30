// DSH-011: the render forms (PRD 6.1) and the chart catalogue (PRD 6.2-6.5), each row with a default widget description. Pure data.
// FORMS status: built / partial / new from the PRD letters B / P / M; F19-F26 are listed in the PRD as "added", i.e. new.
// CATALOGUE status: the PRD status letters verbatim ('B', 'P', 'M', 'B / M' ...); scripts/test-dashboard.mjs checks both against the PRD.

export interface RenderFormDef {
  id: string;
  name: string;
  form: string | null;
  status: string;
}

export interface CatalogueEntry {
  id: string;
  mode: string | null;
  title: string;
  family: string;
  status: string;
  description: {
    v: number;
    id: string;
    title: string;
    catalogue: string;
    form: string;
    query: Record<string, any>;
    options: { followFilters: boolean };
  };
}

export const FORMS: RenderFormDef[] = ([
  ['F01', 'Per-period histogram', 'histogram', 'partial'], ['F02', 'Plain and stacked columns', 'stacked', 'partial'], ['F03', 'Line', 'line', 'partial'],
  ['F04', 'Cumulative S-curve', 'scurve', 'partial'], ['F05', 'Banana envelope', 'banana', 'new'], ['F06', 'Baseline overlay (query.baseline on any time chart)', null, 'new'],
  ['F07', 'Income / expenditure / balance flows', 'flow', 'partial'], ['F08', 'Availability line with overloads', 'availability', 'built'],
  ['F09', 'Probability-trend lines', 'probtrend', 'built'], ['F10', 'Distribution', 'distribution', 'partial'], ['F11', 'Scatter with areas', 'scatter', 'partial'],
  ['F12', 'Tornado', 'tornado', 'built'], ['F13', 'Pie and doughnut-as-gauge', 'pie', 'partial'], ['F14', 'Trigger graph', 'trigger', 'built'],
  ['F15', 'Time x Location', 'timeloc', 'built'], ['F16', 'Network, tree and hierarchy charts', 'network', 'partial'], ['F17', 'Gantt strip', 'ganttstrip', 'partial'],
  ['F18', 'KPI tile and KPI strip', 'kpi', 'partial'], ['F19', 'Progress bar / bullet', 'progress', 'new'], ['F20', 'Ranked horizontal bar', 'ranked', 'new'],
  ['F21', 'Milestone stepper', 'stepper', 'new'], ['F22', 'Table with status colours', 'table', 'new'], ['F23', 'Status count chips', 'chips', 'new'],
  ['F24', 'Notes box with live tokens', 'notes', 'new'], ['F25', 'Waterfall', 'waterfall', 'new'], ['F26', 'Picture', 'picture', 'new'],
  // DFS-031 (dashboard-format-styles PRD 6.3): the dense forms
  ['F27', 'Heatmap (WBS x period)', 'heatmap', 'new'], ['F28', 'Small multiples', 'smallmultiples', 'new'], ['F29', 'Sparkline table', 'sparktable', 'new'],
  ['F30', 'Bullet chart', 'bullet', 'new'], ['F31', 'KPI card with trend sparkline', 'kpispark', 'new'],
  // AUTO-DASH AD-61..63 (the waterfall F25 draws the AD-60 bridges)
  ['F32', 'Stage bar', 'stagebar', 'new'], ['F33', 'Status strip cell', 'statusstrip', 'new'], ['F34', 'Milestone trend analysis', 'mta', 'new'],
] as Array<[string, string, string | null, string]>).map(([id, name, form, status]) => ({ id, name, form, status }));

const W = 'week', M = 'month', PR = 'project';
// id, Spider Mode, title, family, PRD status, form, query (period defaults to day, cumulative to false)
const ROWS: Array<[string, string | null, string, string, string, string, Record<string, any>]> = [
  ['C01', '035', 'Project cost histogram', 'cost', 'P', 'histogram', { source: 'cost', split: 'costCentre', period: W }],
  ['C02', '037', 'Total cost composition', 'cost', 'M', 'stacked', { source: 'cost', split: 'component', period: W }],
  ['C03', '045', 'Material histogram', 'materials', 'P', 'histogram', { source: 'material', measure: 'out', period: W }],
  ['C04', '047', 'Material-centre composition', 'materials', 'M/P', 'histogram', { source: 'material', measure: 'out', split: 'member', period: W }],
  ['C05', '050', 'Resource allocation', 'resources', 'P', 'histogram', { source: 'resource', measure: 'units', period: W }],
  ['C06', '055', 'Resource histogram, quantity and hours', 'resources', 'P', 'histogram', { source: 'resource', measure: 'hours', split: 'member', period: W }],
  ['C07', '057', 'Labour-centre load composition', 'resources', 'P', 'stacked', { source: 'resource', split: 'member', period: W }],
  ['C08', '059', 'Banana curve, total spending', 'cost', 'M', 'banana', { source: 'cost', cumulative: true, alap: true, period: W }],
  ['C09', '060', 'Resource schedule by department', 'resources', 'P', 'histogram', { source: 'resource', owner: { type: 'obs' }, period: W }],
  ['C10', '065', 'Materials schedule, income and expenditure', 'materials', 'P', 'flow', { source: 'material', measure: 'inout', owner: { type: 'phase' }, period: W }],
  ['C11', '070 / 105', 'Materials schedule / arrival', 'materials', 'P', 'ganttstrip', { source: 'material', measure: 'gantt' }],
  ['C12', '100', 'Possible x Feasible (HR)', 'resources', 'P', 'ganttstrip', { source: 'activities', measure: 'compare' }],
  ['C13', '110', 'IN x OUT materials balance', 'materials', 'P', 'flow', { source: 'material', measure: 'inout', cumulative: true, period: W }],
  ['C14', '115 / 120', 'Adjusted material / resource scenario', 'resources', 'M', 'line', { source: 'resource', baseline: 'baseline', period: W }],
  ['C15', '550', 'Disbursement flow', 'cash', 'P', 'histogram', { source: 'cash', spend: 'expense', period: M }],
  ['C16', '560', 'Financing flow', 'cash', 'P', 'flow', { source: 'cash', cumulative: true, period: M }],
  ['C17', '570', 'Cash flow', 'cash', 'P', 'flow', { source: 'cash', spend: 'balance', period: M }],
  ['C18', '590', 'Time x Location', 'structure', 'P', 'timeloc', { source: 'activities', measure: 'location' }],
  ['C19', null, 'User-field pane', 'controls', 'P', 'histogram', { source: 'userfield', period: W }],
  ['C20', null, 'EVA pane BCWS / BCWP / ACWP', 'eva', 'B / M', 'line', { source: 'eva', cumulative: true }],
  ['C21', null, 'Success-probability trend panes', 'risk', 'B', 'probtrend', { source: 'risk', measure: 'scenarios' }],
  ['C22', null, 'Variance trend pane', 'controls', 'P', 'line', { source: 'trend', measure: 'finish' }],
  ['C23', null, 'Resource overloads bar', 'resources', 'B', 'histogram', { source: 'resource', measure: 'over' }],
  ['C24', null, 'Data distribution on the graph', 'controls', 'M', 'histogram', { source: 'userfield', period: W }],
  ['C25', null, 'Pie on a pane', 'business', 'M', 'pie', { source: 'activities', measure: 'status', period: PR }],
  ['C26', null, 'Series options: plan, fact, baseline, cumulative', 'cost', 'M', 'line', { source: 'cost', cumulative: true, withPlan: true, withFact: true, baseline: 'baseline' }],
  ['C27', null, 'Standard report diagrams: cost, resources (quantity, workload)', 'resources', 'P', 'histogram', { source: 'resource', measure: 'hours', period: W }],
  ['C28', null, 'EVA, variance-trend and success-probability-trend report diagrams', 'eva', 'P', 'line', { source: 'eva', cumulative: true, period: W }],
  ['C29', null, 'Probability distribution (finish, cost)', 'risk', 'P', 'distribution', { source: 'risk', measure: 'distribution', period: PR }],
  ['C30', null, 'Distribution of activity duration and resource peak', 'risk', 'M', 'distribution', { source: 'risk', measure: 'd_dur' }],
  ['C31', null, 'Monte Carlo scatter with areas', 'risk', 'P', 'scatter', { source: 'risk', measure: 'scatter' }],
  ['C32', null, 'Tornado, trigger chart, risk Gantt', 'risk', 'B / B / P', 'tornado', { source: 'risk', measure: 'tornado', period: PR }],
  ['C33', null, 'Network, predecessor / successor, WBS, OBS, PBS charts', 'structure', 'P / M', 'network', { source: 'structure', measure: 'network' }],
  ['C34', null, 'Projects hierarchy, project Gantt, calendar Gantt', 'structure', 'P / M', 'ganttstrip', { source: 'structure', measure: 'hierarchy' }],
  ['C35', null, '2D model', 'structure', 'P', 'timeloc', { source: 'structure', measure: '2d' }],
  ['C36', null, 'DCMA 14 check bar and pass / fail tiles', 'controls', 'P', 'kpi', { source: 'dcma', period: PR }],
  ['C37', null, 'Critical, near-critical and float distribution', 'controls', 'P', 'histogram', { source: 'float', period: PR }],
  ['C38', null, 'Milestone tracker', 'controls', 'P', 'stepper', { source: 'milestones', baseline: 'baseline', period: PR }],
  ['C39', null, 'SPI / CPI / BEI / CEI trend', 'eva', 'M', 'line', { source: 'eva', measure: 'indices' }],
  ['C40', null, 'Look-ahead table', 'controls', 'M', 'table', { source: 'activities', measure: 'lookahead' }],
  ['C41', null, 'Progress by WBS / discipline', 'controls', 'M', 'progress', { source: 'activities', measure: 'progress' }],
  ['C42', null, 'Scenario comparison', 'risk', 'P', 'ranked', { source: 'scenario', period: PR }],
  ['C43', null, 'Delay / constraint analysis', 'controls', 'M', 'chips', { source: 'activities', measure: 'delay' }],
  // DFS-031 (dashboard-format-styles PRD 6.3, canvas F13): one row per dense form
  ['C44', null, 'Float heatmap by WBS and week', 'controls', 'M', 'heatmap', { source: 'float', measure: 'wbs', period: W }],
  ['C45', null, 'Resource load by crew, small multiples', 'resources', 'M', 'smallmultiples', { source: 'resource', measure: 'units', split: 'member', period: W }],
  ['C46', null, 'Workload sparkline table by WBS', 'controls', 'M', 'sparktable', { source: 'activities', measure: 'wbsload', period: W }],
  ['C47', null, 'Percent complete vs planned by WBS (bullet)', 'controls', 'M', 'bullet', { source: 'activities', measure: 'progress', period: PR }],
  ['C48', null, 'Cost to date with trend', 'cost', 'M', 'kpispark', { source: 'cost', cumulative: true, period: W }],
  // AUTO-DASH AD-60..63 (canvas A06-A09)
  ['C49', null, 'Finish date bridge', 'controls', 'M', 'waterfall', { source: 'bridge', measure: 'finish', baseline: 'baseline', period: PR }],
  ['C50', null, 'Cost bridge to EAC', 'cost', 'M', 'waterfall', { source: 'bridge', measure: 'cost', period: PR }],
  ['C51', null, 'Cash bridge', 'cash', 'M', 'waterfall', { source: 'bridge', measure: 'cash', period: PR }],
  ['C52', null, 'Permits, RFIs and submittals by stage', 'controls', 'M', 'stagebar', { source: 'register', period: PR }],
  ['C53', null, 'Status strip by WBS', 'controls', 'M', 'statusstrip', { source: 'activities', measure: 'strip', period: PR }],
  ['C54', null, 'Milestone trend analysis', 'controls', 'M', 'mta', { source: 'milestones', measure: 'trend', period: PR }],
];

export const CATALOGUE: CatalogueEntry[] = ROWS.map(([id, mode, title, family, status, form, query]) => ({
  id, mode, title, family, status,
  description: { v: 1, id, title, catalogue: id, form, query: { period: 'day', cumulative: false, ...query }, options: { followFilters: true } },
}));

/** Every word must appear in the row's id, Spider Mode, title, family, form, source or measure; "Mode" is ignored. '' = every row. */
export function searchCatalogue(text: unknown): CatalogueEntry[] {
  const words = String(text || '').toLowerCase().split(/\s+/).filter(w => w && w !== 'mode');
  return CATALOGUE.filter(c => {
    const q = c.description.query, hay = [c.id, c.mode, c.title, c.family, c.description.form, q.source, q.measure].filter(Boolean).join(' ').toLowerCase();
    return words.every(w => hay.includes(w));
  });
}

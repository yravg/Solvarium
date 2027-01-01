// F42 Guided tutorials, workflow gallery and persona entry points: the eight stages of the first-project tutorial with the screen that performs each, the values the tutorial
// asserts at its last step (computed by the engine on the Riverside demo, compared with the asserted constants), the workflow gallery, the House A s1 walk (read from the
// synthetic golden set), the FinMat import report and the six personas. Pure: the window supplies the engine, the project and the navigation.
import { houseALike } from './goldenSet.ts';
import { SAMPLE_OF, isStandIn, STANDIN_MP } from './sampleSets.ts';
import { goldenReport, importCounts, EXPECT, fmtMs } from './acceptance.ts';
import { moneyAbbrev } from '../../util/money.ts';

export interface TutorialStage {
  id: string;
  tab: string;
  win: string | null;
}

export interface TutorialState {
  step: number;
  done: number[];
  skipped: boolean;
}

export interface TutorialResultSummary {
  activities: number;
  start: string;
  finish: string;
  duration: number;
  elapsed: number;
  timeCost: number;
  idleCost: number;
  total: number;
  damages: number;
  critical: Array<{ id: string; name: string; es: number; ef: number }>;
}

export interface WorkflowStep {
  key: string;
  tab: string | null;
  win: string | null;
  hot: string;
  props?: Record<string, any>;
}

export interface WorkflowItem {
  id: string;
  prd: string;
  fixture: boolean;
  steps: WorkflowStep[];
  expected: string[];
  partial?: string;
  sample?: string;
}

export interface PersonaSpec {
  id: string;
  init: string;
  tab: string;
  panels: string[];
  role: string | null;
}

// ---- tutorial (SP-18-01)
const ST = (id: string, tab: string, win?: string | null): TutorialStage => ({ id, tab, win: win || null });
export const STAGES: TutorialStage[] = [ST('create', 'projects'), ST('activities', 'data'), ST('resources', 'data'), ST('cpm', 'gantt'), ST('level', 'sim'), ST('cost', 'timecost'), ST('risk', 'risk'), ST('result', 'reports')];
export const blankTutorial = (): TutorialState => ({ step: 0, done: [], skipped: false });
/** move to the next / previous stage; moving on from a stage marks it done. Past the last stage the tutorial is finished (step stays on the last). */
export function advance(s: TutorialState, dir = 1): TutorialState {
  const last = STAGES.length - 1, done = s.done.slice();
  if (dir > 0 && !done.includes(s.step)) done.push(s.step);
  return { ...s, done, step: Math.max(0, Math.min(last, s.step + dir)), skipped: false };
}
export const skipTutorial = (s: TutorialState): TutorialState => ({ ...s, skipped: true });
export const replayTutorial = (): TutorialState => blankTutorial();
export const tutorialFinished = (s: TutorialState): boolean => s.done.length === STAGES.length;

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const p2 = (n: number): string => String(n).padStart(2, '0');
/** 'YYYY-MM-DD' + n calendar days */
export function addDays(iso: string, n: number): string { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
export const fmtDate = (iso: string): string => { const d = new Date(iso + 'T00:00:00Z'); return p2(d.getUTCDate()) + '-' + MON[d.getUTCMonth()] + '-' + String(d.getUTCFullYear()).slice(2); };
// MONEY-01: the tutorial prints the one canonical abbreviated notation; a surface may label it with its dataset currency ('£').
export const fmtMoney = (n: number, cur = ''): string => moneyAbbrev(n, cur);

/** what the tutorial's last step shows: the CPM schedule of the project from `start`, and its costs (the engine's computeCosts on the CPM result) */
export function tutorialResult(E: any, project: any, start = '2024-07-15'): TutorialResultSummary {
  const c = E.solveCPM(project), k = E.computeCosts(project, c);
  const critical = project.activities.filter((a: any) => c.critical.has(a.id)).sort((a: any, b: any) => c.ES[a.id] - c.ES[b.id] || a.id.localeCompare(b.id, undefined, { numeric: true }))
    .map((a: any) => ({ id: a.id, name: a.name, es: c.ES[a.id], ef: c.EF[a.id] }));
  return { activities: project.activities.length, start, finish: addDays(start, E.finishDayOf(c.makespan)), duration: c.makespanWd, elapsed: c.makespan, timeCost: k.timeCost, idleCost: k.idleCost, total: k.total, damages: k.penalty, critical };
}
/** the asserted values of the Riverside walkthrough (TUT1) */
export const TUT1 = { activities: 30, start: '2024-07-15', finish: '2024-11-20', duration: 93, total: 1122350, damages: 0 };
/** one row per asserted value: expected, actual, ok */
export function assertTutorial(r: any, want: typeof TUT1 = TUT1): Array<{ k: string; expected: string; actual: string; ok: boolean }> {
  const row = <T,>(k: string, e: T, a: T, fmt: (x: T) => string = String) => ({ k, expected: fmt(e), actual: fmt(a), ok: e === a });
  return [row('activities', want.activities, r.activities), row('start', want.start, r.start, fmtDate), row('finish', want.finish, r.finish, fmtDate), row('duration', want.duration, r.duration, (x) => x + ' wd'),
    row('total', want.total, Math.round(r.total), (x) => fmtMoney(x, '£')), row('damages', want.damages, Math.round(r.damages), (x) => fmtMoney(x, '£'))];
}

// ---- workflow gallery (SP-18-22)
const S = (key: string, tab: string | null, win?: string | null, hot?: string, props?: Record<string, any>): WorkflowStep => ({ key, tab: tab || null, win: win || null, hot: hot || '', ...(props ? { props } : {}) });
// prd = the section of PRD 18; 18.1 is the first-project tutorial above. partial = the key of a step the app cannot perform yet (named in the guide, never faked).
const W = (id: string, prd: string, fixture: boolean, steps: WorkflowStep[], expected: string[], partial?: string): WorkflowItem => ({ id, prd, fixture, steps, expected, ...(partial ? { partial } : {}), ...(SAMPLE_OF[id] ? { sample: SAMPLE_OF[id] } : {}) });
// sample = the key of a synthetic dataset in sampleSets.js (APP-012) that the gallery offers for download
export const WORKFLOWS: any[] = [
  W('u1', '18.2', false, [S('wplace', null, 'F40'), S('newproj', 'projects'), S('props', null, 'F23'), S('sched', null, 'F19')], ['project properties of sw001', 'A01-01']),
  W('tam', '18.3', false, [S('ufields', null, 'F49'), S('signals', null, 'F52'), S('tamfilter', null, 'F24'), S('matrix', null, 'F49', '', { tab: 'matrix' })], ['user fields, formulas and signals on the stakeholders', 'matrix 10 x 30 = 300 S · 30 x 30 = 900 C', 'A02']),
  W('u3', '18.4', false, [S('wbs', null, 'F21'), S('links', null, 'F15'), S('switch', null, 'F61')], ['WBS by codes, links, decision milestone', 'A04..A06']),
  W('u4', '18.5', false, [S('cal', null, 'F03'), S('constr', null, 'F01'), S('frag', null, 'F48'), S('floats', null, 'F06')], ['calendars, constraints, fragnets, floats', 'A07, A08']),
  W('u5', '18.6', false, [S('pool', null, 'F17'), S('crews', null, 'F51'), S('rperiods', null, 'F57'), S('mats', null, 'F59'), S('ccent', null, 'F58')], ['pools, crews, skills, overtime, materials, cost centres', 'A09']),
  W('u6', '18.7', false, [S('assign', null, 'F11'), S('loading', null, 'F14'), S('matbal', null, 'F68'), S('costent', null, 'F32')], ['allocation of resources, materials and costs', 'A10']),
  W('u7', '18.8', false, [S('costent', null, 'F32'), S('funding', null, 'F64'), S('invest', null, 'F73')], ['estimate, budget, funding and currency', 'A11']),
  W('cf1', '18.9', true, [S('cpm', 'gantt', 'F19', 'F9'), S('costs', 'timecost', null, 'F8'), S('peaks', 'gantt', 'F14', 'Ctrl+F8')], ['82 wd · 22/09/2009 17:00', 'R$ 502,094.40 · B 20/10, C 3/2 over']),
  W('lvl', '18.9', true, [S('level', 'sim', 'F18', 'Ctrl+F9'), S('compare', 'assurance')], ['s2 <= 124 d · R$ 579,234.40', 's3 <= 110 d (30/10/2009)']),
  W('ctl', '18.10', false, [S('update', 'data'), S('eva', 'timecost')], ['EVA lines per update m1 to m4', 'AT-060..072']),
  W('u11', '18.11', false, [S('cycle', null, 'F54'), S('delta', null, 'F84'), S('cmpbase', null, 'F36'), S('trend', null, 'F62')], ['corrective actions, change control, new baseline', 'A18, A19']),
  W('sdpm', '18.12', false, [S('branch', 'risk'), S('run', 'risk')], ['branch impact on finish', 'AT-080..083']),
  W('finmat', '18.13', false, [S('import', null, 'F16'), S('fidelity', null, 'F45'), S('calc', null, 'F10')], ['12 activities, 3 resources, 14 assignments (stand-in)'], 'mpparts'),   // the stand-in's counts; the vendor file's (54 / 9 / 137, 14 materials, 8 financing instalments, Time x Location 590) are in the card note and the FinMat tab
  W('batch', '18.14', false, [S('cli', null, 'F30'), S('script', null, 'F71'), S('publish', null, 'F65')], ['nightly recalculation and publishing']),
  W('tsv', '18.15', false, [S('tsvio', null, 'F13'), S('fidelity', null, 'F45')], ['Spider v26 to older Spider through the TSV tables']),
];

// ---- House A s1 walk (SP-18-22): read from the synthetic golden set, compared with the PRD 20.1 values
export const CF_PEAKS = [{ k: 'A', peak: 10, cap: 10, over: false }, { k: 'B', peak: 20, cap: 10, over: true }, { k: 'C', peak: 3, cap: 2, over: true }];
export function casaWalk(json: any = houseALike()): { ok: boolean; start?: string; finish?: string; wd?: number; items?: any; classes?: any; totalCents?: number } {
  const g = goldenReport(json);
  if (!g.ok) return { ok: false };
  return { ok: g.finish === EXPECT.finish && g.wd === EXPECT.wd && g.totalCents === EXPECT.totalCents, start: fmtMs(g.start), finish: fmtMs(g.finish), wd: g.wd, items: g.items, classes: g.classes, totalCents: g.totalCents };
}
export const cents = (c?: number | null): string => ((Number(c) || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ---- FinMat (SP-18-32): what imports and what is reported, never dropped silently
export const MP_PARTS = [
  { k: 'blocks', n: '51', in: true }, { k: 'indirect', n: '3', in: true }, { k: 'network', n: '', in: true }, { k: 'resources', n: '9 · 137', in: true },
  { k: 'materials', n: '14', in: false }, { k: 'financing', n: '8 x -514,574', in: false }, { k: 'timeloc', n: '', in: false },
];
/** a loaded FinMat-shaped Spider JSON against the counts the PRD gives: activities, resources, assignments */
export function finMatCheck(json: any): { rows: Array<{ k: string; expected: number; actual: number; ok: boolean }>; ok: boolean; standIn: boolean } {
  const c = importCounts(json), standIn = isStandIn(json), want = standIn ? STANDIN_MP : EXPECT.mp; // I-07: the sample stand-in is checked against its own counts
  const rows = ([['activities', want.activities, c.activities], ['resources', want.resources, c.resources], ['assigns', want.assigns, c.assigns]] as Array<[string, number, number]>).map(([k, e, a]) => ({ k, expected: e, actual: a, ok: e === a }));
  return { rows, ok: rows.every(r => r.ok), standIn };
}

// ---- personas (SP-01-11): default tab and panels per role of the person; Viewer is bound to the viewer role
const P = (id: string, init: string, tab: string, panels: string[], role?: string | null): PersonaSpec => ({ id, init, tab, panels, role: role || null });
export const PERSONAS: PersonaSpec[] = [
  P('planner', 'Pl', 'gantt', ['Activities', 'Links', 'Levelling']), P('cost', 'Cc', 'timecost', ['Cost curve', 'EVA', 'Variances']),
  P('pm', 'Pm', 'dash', ['KPI cards', 'SP trends', 'Health checks']), P('portfolio', 'Fo', 'projects', ['Portfolio shelf', 'Shared resources']),
  P('site', 'Sm', 'gantt', ['Look-ahead', 'Progress entry']), P('viewer', 'Vw', 'dash', ['Gantt', 'Reports'], 'viewer'),
];
export const personaById = (id: string): PersonaSpec | null => PERSONAS.find(p => p.id === id) || null;
/** the role the app takes after a persona is picked: Viewer forces viewer; any other persona lifts a viewer back to planner and keeps planner / admin */
export const roleFor = (persona: any, current?: string | null): string => (persona && persona.role) || (current === 'viewer' ? 'planner' : (current || 'planner'));

/** gallery filter: keeps the workflows whose title, PRD section or id contains the text (case-insensitive); an empty text keeps all */
export const filterWorkflows = <T extends Record<string, any>>(list: T[], q: unknown, title: (w: T) => string): T[] => { const x = String(q || '').trim().toLowerCase(); return x ? list.filter(w => (title(w) + ' ' + w.prd + ' ' + w.id).toLowerCase().includes(x)) : list; };

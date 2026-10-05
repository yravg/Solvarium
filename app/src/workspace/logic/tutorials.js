// F42 Guided tutorials, workflow gallery and persona entry points: the eight stages of the first-project tutorial with the screen that performs each, the values the tutorial
// asserts at its last step (computed by the engine on the Riverside demo, compared with the asserted constants), the workflow gallery, the Casa Feliz s1 walk (read from the
// synthetic golden set), the MeuPredio import report and the six personas. Pure: the window supplies the engine, the project and the navigation.
import { casaFelizLike } from './goldenSet.js';
import { goldenReport, importCounts, EXPECT, fmtMs } from './acceptance.js';

// ---- tutorial (SP-18-01)
const ST = (id, tab, win) => ({ id, tab, win: win || null });
export const STAGES = [ST('create', 'projects'), ST('activities', 'data'), ST('resources', 'data'), ST('cpm', 'gantt'), ST('level', 'sim'), ST('cost', 'timecost'), ST('risk', 'risk'), ST('result', 'reports')];
export const blankTutorial = () => ({ step: 0, done: [], skipped: false });
/** move to the next / previous stage; moving on from a stage marks it done. Past the last stage the tutorial is finished (step stays on the last). */
export function advance(s, dir = 1) {
  const last = STAGES.length - 1, done = s.done.slice();
  if (dir > 0 && !done.includes(s.step)) done.push(s.step);
  return { ...s, done, step: Math.max(0, Math.min(last, s.step + dir)), skipped: false };
}
export const skipTutorial = (s) => ({ ...s, skipped: true });
export const replayTutorial = () => blankTutorial();
export const tutorialFinished = (s) => s.done.length === STAGES.length;

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const p2 = (n) => String(n).padStart(2, '0');
/** 'YYYY-MM-DD' + n calendar days */
export function addDays(iso, n) { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
export const fmtDate = (iso) => { const d = new Date(iso + 'T00:00:00Z'); return p2(d.getUTCDate()) + '-' + MON[d.getUTCMonth()] + '-' + String(d.getUTCFullYear()).slice(2); };
export const fmtMoney = (n) => (Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(2) + 'm' : Math.round(n / 1e3) + 'k');

/** what the tutorial's last step shows: the CPM schedule of the project from `start`, and its costs (the engine's computeCosts on the CPM result) */
export function tutorialResult(E, project, start = '2024-07-15') {
  const c = E.solveCPM(project), k = E.computeCosts(project, c);
  const critical = project.activities.filter(a => c.critical.has(a.id)).sort((a, b) => c.ES[a.id] - c.ES[b.id] || a.id.localeCompare(b.id, undefined, { numeric: true }))
    .map(a => ({ id: a.id, name: a.name, es: c.ES[a.id], ef: c.EF[a.id] }));
  return { activities: project.activities.length, start, finish: addDays(start, E.finishDayOf(c.makespan)), duration: c.makespanWd, elapsed: c.makespan, timeCost: k.timeCost, idleCost: k.idleCost, total: k.total, damages: k.penalty, critical };
}
/** the asserted values of the Riverside walkthrough (TUT1) */
export const TUT1 = { activities: 30, start: '2024-07-15', finish: '2024-11-20', duration: 93, total: 1122350, damages: 0 };
/** one row per asserted value: expected, actual, ok */
export function assertTutorial(r, want = TUT1) {
  const row = (k, e, a, fmt = String) => ({ k, expected: fmt(e), actual: fmt(a), ok: e === a });
  return [row('activities', want.activities, r.activities), row('start', want.start, r.start, fmtDate), row('finish', want.finish, r.finish, fmtDate), row('duration', want.duration, r.duration, (x) => x + ' wd'),
    row('total', want.total, Math.round(r.total), (x) => '£' + fmtMoney(x)), row('damages', want.damages, Math.round(r.damages), (x) => '£' + x)];
}

// ---- workflow gallery (SP-18-22)
const S = (key, tab, win, hot) => ({ key, tab: tab || null, win: win || null, hot: hot || '' });
export const WORKFLOWS = [
  { id: 'cf1', fixture: true, steps: [S('cpm', 'gantt', 'F19', 'F9'), S('costs', 'timecost', null, 'F8'), S('peaks', 'gantt', 'F14', 'Ctrl+F8')], expected: ['82 wd · 22/09/2009 17:00', 'R$ 502,094.40 · B 20/10, C 3/2 over'] },
  { id: 'lvl', fixture: true, steps: [S('level', 'sim', 'F18', 'Ctrl+F9'), S('compare', 'assurance')], expected: ['s2 <= 124 d · R$ 579,234.40', 's3 <= 110 d (30/10/2009)'] },
  { id: 'ctl', fixture: false, steps: [S('update', 'data'), S('eva', 'timecost')], expected: ['EVA lines per update m1 to m4', 'AT-060..072'] },
  { id: 'sdpm', fixture: false, steps: [S('branch', 'risk'), S('run', 'risk')], expected: ['branch impact on finish', 'AT-080..083'] },
];

// ---- Casa Feliz s1 walk (SP-18-22): read from the synthetic golden set, compared with the PRD 20.1 values
export const CF_PEAKS = [{ k: 'A', peak: 10, cap: 10, over: false }, { k: 'B', peak: 20, cap: 10, over: true }, { k: 'C', peak: 3, cap: 2, over: true }];
export function casaWalk(json = casaFelizLike()) {
  const g = goldenReport(json);
  if (!g.ok) return { ok: false };
  return { ok: g.finish === EXPECT.finish && g.wd === EXPECT.wd && g.totalCents === EXPECT.totalCents, start: fmtMs(g.start), finish: fmtMs(g.finish), wd: g.wd, items: g.items, classes: g.classes, totalCents: g.totalCents };
}
export const cents = (c) => (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ---- MeuPredio (SP-18-32): what imports and what is reported, never dropped silently
export const MP_PARTS = [
  { k: 'blocks', n: '51', in: true }, { k: 'indirect', n: '3', in: true }, { k: 'network', n: '', in: true }, { k: 'resources', n: '9 · 137', in: true },
  { k: 'materials', n: '14', in: false }, { k: 'financing', n: '8 x -514,574', in: false }, { k: 'timeloc', n: '', in: false },
];
/** a loaded MeuPredio-shaped Spider JSON against the counts the PRD gives: activities, resources, assignments */
export function meuPredioCheck(json) {
  const c = importCounts(json), want = EXPECT.mp;
  const rows = [['activities', want.activities, c.activities], ['resources', want.resources, c.resources], ['assigns', want.assigns, c.assigns]].map(([k, e, a]) => ({ k, expected: e, actual: a, ok: e === a }));
  return { rows, ok: rows.every(r => r.ok) };
}

// ---- personas (SP-01-11): default tab and panels per role of the person; Viewer is bound to the viewer role
const P = (id, init, tab, panels, role) => ({ id, init, tab, panels, role: role || null });
export const PERSONAS = [
  P('planner', 'Pl', 'gantt', ['Activities', 'Links', 'Levelling']), P('cost', 'Cc', 'timecost', ['Cost curve', 'EVA', 'Variances']),
  P('pm', 'Pm', 'dash', ['KPI cards', 'SP trends', 'Health checks']), P('portfolio', 'Fo', 'projects', ['Portfolio shelf', 'Shared resources']),
  P('site', 'Sm', 'gantt', ['Look-ahead', 'Progress entry']), P('viewer', 'Vw', 'dash', ['Gantt', 'Reports'], 'viewer'),
];
export const personaById = (id) => PERSONAS.find(p => p.id === id) || null;
/** the role the app takes after a persona is picked: Viewer forces viewer; any other persona lifts a viewer back to planner and keeps planner / admin */
export const roleFor = (persona, current) => (persona && persona.role) || (current === 'viewer' ? 'planner' : (current || 'planner'));

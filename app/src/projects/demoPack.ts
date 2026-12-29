// The shared demo pack (canvas boards step 3): what a fresh demo clone needs so every feature has something to show. Synthetic, built from the demo's own
// plan, never from a real schedule. The working plan stays the demo's plan to the day (Spider benchmark values and test numbers are untouched): the differences
// live in a Baseline tag of version 1, two scenarios, a few alerts (ext.F76) and a risk register with O/ML/P ranges.
//   demoPack(E, project, { now, startDate })  -> { project, tag, scenarios, risks, inputs }   project = the payload with ext.F76 and the F23 baseline reference
//   storePack(store, kv, row, cutoff, pack)   -> writes the tag, the register and the ranges as version records, the scenarios under the app's scenario key
// A demo that states a limit in the catalog (`scope`) gets no pack: projects/store.ts decides.
import * as Alerts from '../alerts/store.ts';
import { snapshotOf } from '../alerts/rules.ts';
import { expandTemplate } from '../analysis/risk/uncertainty.ts';
import { registerStore } from '../analysis/risk/register.js';
import { saveTag } from '../workspace/logic/schedulePage.ts';
import { withBaseline } from '../workspace/logic/versions.js';
import { STORAGE_KEYS } from '../ids.ts';

export const BASELINE_TAG = 'Baseline';
const BY = 'Demo data';

export interface DemoRiskRow {
  id: string;
  title: string;
  acts: string[];
  prob: number;
  postProb: number;
  o: number;
  ml: number;
  p: number;
  cost: number;
  mitigationCost: number;
  category: string;
  owner: string;
  due: string;
  mitigation: string;
  source: string;
  status: string;
}

export interface DemoScenario {
  id: string;
  name: string;
  note: string;
  parent: null;
  creator: string;
  createdAt: number;
  project: any;
  base: null;
  order: unknown;
  orderRule: string;
  changeBaseline: null;
  day0: unknown;
}

export interface DemoPackResult {
  project: any;
  tag: any;
  scenarios: DemoScenario[];
  risks: DemoRiskRow[];
  inputs: unknown;
}

// the work the pack hangs on: critical activities with a duration, longest first, then the rest (a plan with almost no critical path still gets five)
function keyWork(E: any, project: any): any[] {
  const cpm = E.solveCPM(project), crit: Set<string> = (cpm && cpm.critical) || new Set(), worked = project.activities.filter((a: any) => a.dur > 0);
  return [...worked].sort((a: any, b: any) => (Number(b.dur > 1) - Number(a.dur > 1)) || (Number(crit.has(b.id)) - Number(crit.has(a.id))) || (b.dur - a.dur));
}
const copy = (project: any): any => ({ ...project, activities: project.activities.map((a: any) => ({ ...a, preds: (a.preds || []).map((p: any) => ({ ...p })), req: { ...(a.req || {}) }, crash: a.crash ? { ...a.crash } : null })), resources: (project.resources || []).map((r: any) => ({ ...r })) });
const reshape = (project: any, acts: any[], f: (d: number) => number): any => { const p = copy(project), set = new Set(acts.map((a: any) => a.id)); for (const a of p.activities) if (set.has(a.id)) a.dur = f(a.dur); return p; };

function riskRows(work: any[]): DemoRiskRow[] {
  const pick = (i: number): any => work[i % work.length];
  const row = (n: number, title: string, a: any, prob: number, postProb: number, o: number, ml: number, p: number, category: string, owner: string, mitigation: string): DemoRiskRow => ({ id: 'R-0' + n, title, acts: [a.id], prob, postProb, o, ml, p, cost: 1.5, mitigationCost: 0.4, category, owner, due: '—', mitigation, source: 'demo', status: 'accepted' });
  return [
    row(1, 'Long-lead delivery arrives late', pick(0), 45, 25, 2, 5, 10, 'Duration', 'Procurement lead', 'Expedite and hold a second supplier'),
    row(2, 'Key crew not available when needed', pick(1), 40, 20, 1, 4, 8, 'Resource', 'Construction manager', 'Book the crew early, cross-train a second one'),
    row(3, 'Rework after inspection', pick(2), 35, 20, 1, 3, 7, 'Duration', 'Quality lead', 'Hold a pre-inspection walk-down'),
    row(4, 'Scope change after design freeze', pick(3), 30, 15, 2, 6, 12, 'Schedule logic', 'Design manager', 'Change board before release'),
    row(5, 'Weather or access stops the work', pick(4), 25, 25, 1, 2, 5, 'Calendar', 'Site manager', 'Allowance in the plan, night work as cover'),
  ];
}

export function demoPack(E: any, project: any, { now, startDate }: { now: number; startDate: string }): DemoPackResult {
  const work = keyWork(E, project), top = work.slice(0, 3);
  // the baseline was a little tighter than today's plan, so Compare and the Gantt have something to show
  const tag = reshape(project, top, d => Math.max(1, d - Math.max(1, Math.round(d * 0.15))));
  const worst = reshape(project, top, d => d + Math.max(1, Math.round(d * 0.2))), fast = reshape(project, top, d => Math.max(1, d - Math.max(1, Math.round(d * 0.1))));
  const specs: Array<[string, any, string]> = [
    ['Acceleration: shorten the critical work', fast, 'Key critical activities 10 % shorter.'],
    ['Downside: critical work runs long', worst, 'Key critical activities 20 % longer.'],
  ];
  const scenarios: DemoScenario[] = specs
    .map(([name, p, note], i) => ({ id: 'scdemo' + (i + 1), name, note, parent: null, creator: 'demo', createdAt: now, project: p, base: null, order: E.makeOrder(p, 'LST'), orderRule: 'LST', changeBaseline: null, day0: project.calendars[project.defaultCal].day0 }));

  let st: any = Alerts.emptyState();
  const raise = (i: number, text: string, title: string): unknown => { const a = Alerts.createAlert(E, project, { id: 'aldemo' + i, text, by: BY, now: now - i * 3600000, startDate, title }); st = Alerts.upsert(st, a); return a; };
  const a0 = work[0], crew = (project.resources || []).find((r: any) => r.cap > 1);
  raise(3, 'Supplier cannot confirm the next delivery date', 'Delivery date not confirmed');
  if (crew) raise(2, `only ${crew.cap - 1} ${crew.name}`, 'Crew reduced for two weeks');
  raise(1, `delay ${a0.id} by 5 days`, a0.name + ' slips 5 days');
  st = { ...st, snapshot: snapshotOf(E, project) };
  const seeded = withBaseline(project, { code: '', version: '1', tag: 1, tagName: BASELINE_TAG });
  return { project: { ...seeded, ext: { ...seeded.ext, F76: st } }, tag, scenarios, risks: riskRows(work), inputs: expandTemplate(project, { lo: 0.9, hi: 1.4, minDur: 3 }) };
}

// the key of App.scenarioKey: a built-in dataset (Riverside) keeps its dataset key, so it is tagged by that and no version
export const scenarioKeyOf = (row: { code: string }, cutoff: { label: string }, project: { key?: string; name: string }): string => STORAGE_KEYS.scenariosPrefix + (project.key === 'custom' ? row.code + '|' + cutoff.label : project.key + '|') + '|' + project.name;

/** kv = the storage the app's scenarios live in (localStorage in the browser). Runs once, on a fresh clone with its one version. */
export function storePack(store: any, kv: Pick<Storage, 'setItem'>, row: { code: string }, cutoff: { id: string | number; label: string }, pack: DemoPackResult, startDate: string): void {
  saveTag(store, cutoff.id, BASELINE_TAG, { project: { ...pack.tag, spiderSource: undefined, ext: undefined }, startDate: startDate as any, by: BY, at: pack.scenarios[0].createdAt });
  registerStore(store, cutoff.id).replace(pack.risks);
  store.saveRecord(cutoff.id, 'risk-inputs', { id: 1, inputs: pack.inputs }, { carry: true });
  const list = pack.scenarios.map(s => ({ ...s, project: { ...s.project, calendars: undefined, spiderSource: undefined, ext: undefined } }));
  kv.setItem(scenarioKeyOf(row, cutoff, pack.project), JSON.stringify(list));
}

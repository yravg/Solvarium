// WF-T15 app glue of the project controls answers (routes and texts: agent/controlAnswers.js; numbers: analysis/reports/controlKpis.js).
// state/agentChat.js agentSend calls controlTurn before the plain answers. WF-T20: the people routes (approval queue, P6 / Spider words, review
// notes and comments, share for review, Spider match: agent/peopleApp.js peopleTurn) answer first, through this same door. Read-only except the warning rules, which are a proposal stored
// only on the planner's Accept (controlDecide) in this browser, per project (WARN_KEY); Undo takes them back.
//
// Contract
//   controlTurn(app, msg, deps?) -> Promise<{ key, tool, reply } | null>   deps.revs: [{ key, label, project, startDate }] (tests), deps.store
//   controlDecide(app, msgT, accept, prop, by) -> void                       by 'planner' only
//   warningsFor(app, deps?) -> Promise<{ rules, breaches, unknown } | null>  null without rules; Home and the answers read it
//   rulesFor(app) / saveRules(app, rules) -> rules                            this browser's store, keyed by the open project
// Refusals: a route with nothing to answer from says why in the reply (never a guess); nothing throws to the chat.
import * as K from '../analysis/reports/controlKpis.ts';
import type { ThresholdRule } from '../analysis/reports/controlKpis.ts';
import * as A from './controlAnswers.ts';
import { factsOf } from './answersApp.ts';
import { draftFacts } from '../analysis/drafts/facts.ts';
import { runHealth, schemeLabel } from './dcma.js';
import { projectKey } from '../analysis/forensics/stores.ts';
import { contractDates, loadRegister } from '../analysis/forensics/eot.ts';
import { bestEffort } from '../util/safe.ts';

export interface ControlTurnDeps {
  revs?: Array<Record<string, any>>;
  store?: Record<string, any>;
  [k: string]: any;
}

export interface WarningsForResult {
  rules: ThresholdRule[];
  breaches: Array<Record<string, any>>;
  unknown: ThresholdRule[];
}

export const WARN_KEY = 'airl.kpi.warn.v1';
const screen = (label: string, to: string[]) => ({ kind: 'screen', label, to });
const reply = (text: string, extra: Record<string, any> = {}) => ({ role: 'agent', text, chips: [], mode: 'rules', ...extra });
const MODULE: Record<string, string> = { kpi: 'KPI set', trend: 'Trend over the updates', mta: 'Milestone trend', scurve: 'S-curve', manpower: 'Resource peaks', portfolio: 'Portfolio roll-up', warn: 'Warning rules', weights: 'Weighted progress', 'worst-kpi': 'KPI set', breach: 'Warning rules', 'scurve-end': 'S-curve', 'peak-when': 'Resource peaks', 'worst-project': 'Portfolio roll-up', 'most-moved': 'Milestone trend', 'decisions-slide': 'Steering deck', 'by-discipline': 'Weighted progress' };

const keyOf = (app: Record<string, any>): string => { const f = factsOf(app); try { return projectKey({ E: app.E, isDemo: false, meta: { name: f.name || (app.project && app.project.name) } }); } catch (e) { bestEffort('warning rules: project key')(e); return 'n:' + (f.name || 'project'); } };
const readAll = (): Record<string, ThresholdRule[]> => { try { return JSON.parse(globalThis.localStorage.getItem(WARN_KEY) || '{}') || {}; } catch (e) { bestEffort('no storage: no warning rules')(e); return {}; } };
export const rulesFor = (app: Record<string, any>): ThresholdRule[] => readAll()[keyOf(app)] || [];
export function saveRules(app: Record<string, any>, rules: ThresholdRule[] | null | undefined): boolean {
  const all = readAll(), k = keyOf(app);
  if (rules && rules.length) all[k] = rules; else delete all[k];
  try { globalThis.localStorage.setItem(WARN_KEY, JSON.stringify(all)); return true; } catch (e) { bestEffort('no storage: warning rules not stored')(e); return false; }
}

// the saved versions of the open project, oldest first (TIA copies left out); the open schedule alone without a store
async function revisionsOf(app: Record<string, any>, f: ReturnType<typeof factsOf>, deps: ControlTurnDeps): Promise<Array<Record<string, any>>> {
  if (deps.revs) return deps.revs;
  try {
    const { loadRevisions } = await import('../analysis/forensics/revisions.ts');
    return (await loadRevisions({ E: app.E, project: f.p, meta: { rev: f.rev, name: f.name }, startDate: f.startDate })).filter((r: any) => !r.tia);
  } catch (e) { bestEffort('control answer: saved versions')(e); return [{ key: 'open', label: f.rev, project: f.p, startDate: f.startDate }]; }
}
// the versions up to the open one (a later saved version is not "previous")
const upToOpen = (revs: Array<Record<string, any>>, p: Record<string, any>) => { const i = revs.findIndex((r) => r.project === p); return i >= 0 ? revs.slice(0, i + 1) : revs; };

/** The KPI set of the open version plus the rules crossed; also used by Home's warning line. */
async function kpiOfApp(app: Record<string, any>, f: ReturnType<typeof factsOf>, deps: ControlTurnDeps): Promise<Record<string, any>> {
  const revs = upToOpen(await revisionsOf(app, f, deps), f.p);
  let contract: any[] = [];
  try { contract = contractDates(loadRegister(keyOf(app), f.p, f.startDate)); } catch (e) { bestEffort('no EoT register: no contract dates')(e); }
  const open = revs.length ? revs : [{ label: f.rev, project: f.p, startDate: f.startDate }];
  const fx = draftFacts({ revisions: open.map((r) => ({ ...r, startDate: r.startDate || f.startDate })) as any, contract, name: f.name });
  if (!fx.ok) return { error: fx.error };
  const scheme = app.activeScheme ? app.activeScheme() : undefined;
  let bei: { value: number; num: number; den: number } | null = null; // the strict DCMA #14 row (agent/dcma.js runHealth): its text reads '0.50 · done / due'
  try { const row = runHealth(f.p, app.cpmForView ? app.cpmForView() : app.baseline, scheme).find((x: any) => x.no === 14 && /bei/i.test(x.title || '')); const m = row && row.status !== 'n/c' && /^\s*(\d+(?:\.\d+)?)\s*·\s*(\d+)\s*\/\s*(\d+)/.exec(row.text || ''); if (m && +m[3] > 0) bei = { value: +m[2] / +m[3], num: +m[2], den: +m[3] }; } catch (e) { bestEffort('KPI: BEI check')(e); }
  const tr = open.length >= 2 ? K.trendOverUpdates(open as any) : null, trow = tr && tr.ok ? tr.value.rows[tr.value.rows.length - 1] : null;
  const kpi = K.kpiOf({ facts: fx.value as any, bei, trendRow: trow });
  return { kpi, facts: fx.value, versions: open.length, dcmaLabel: schemeLabel(scheme), trend: tr };
}
export async function warningsFor(app: Record<string, any>, deps: ControlTurnDeps = {}): Promise<any> {
  const rules = rulesFor(app);
  if (!rules.length || !app.project) return null;
  const f = factsOf(app), r = await kpiOfApp(app, f, deps);
  if (r.error) return { rules, breaches: [], unknown: rules };
  return { rules, ...K.checkThresholds(rules, r.kpi) };
}

function previousUser(app: Record<string, any>, msg: string): string {
  const msgs: Array<Record<string, any>> = (app.state && app.state.agent && app.state.agent.msgs) || [];
  let skip = true;
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i];
    if (!m || m.role !== 'user') continue;
    if (skip && m.text === msg) { skip = false; continue; }
    return m.text || '';
  }
  return '';
}
function priorRules(app: Record<string, any>, msg: string): ThresholdRule[] {
  const msgs: Array<Record<string, any>> = (app.state && app.state.agent && app.state.agent.msgs) || [];
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i], rules = m && m.proposal && m.proposal.action && m.proposal.action.kind === 'kpi_thresholds' && m.proposal.action.rules;
    if (rules && rules.length) return rules;
  }
  const prev = previousUser(app, msg);
  if (prev) { const p = K.parseThresholds(prev); if (p.ok) return p.value; }
  return rulesFor(app);
}
async function peakBundle(app: Record<string, any>, msg: string, f: ReturnType<typeof factsOf>) {
  const { usageOf } = await import('../workspace/logic/plan.js'), lev = !!(app.leveled && app.leveled.usage), u = usageOf(app, lev ? 'leveled' : 'unleveled');
  if (!u) return { empty: 'usage' as const };
  const days = /\b(\d+)\s*months?\b/i.exec(msg), dd = f.p.dataDate | 0;
  const m = K.manpowerPeak({ resources: f.p.resources || [], usage: u.usage, startIso: f.startDate, fromDay: dd, days: days ? Math.min(24, +days[1]) * 30 + 1 : 91 });
  if (!m.ok) return { empty: 'peak' as const };
  return { value: m.value, plan: lev ? 'levelled plan' : 'unlevelled plan' };
}

const HANDLERS: Record<string, (app: Record<string, any>, msg: string, f: ReturnType<typeof factsOf>, deps: ControlTurnDeps) => Promise<Record<string, any>>> = {
  async kpi(app, _msg, f, deps) {
    const r = await kpiOfApp(app, f, deps);
    if (r.error) return reply(r.error);
    const chk = K.checkThresholds(rulesFor(app), r.kpi);
    const text = A.kpiText(r.kpi, { ...f, prevLabel: r.facts.prevLabel, versions: r.versions, src: r.facts.src, dcmaLabel: r.dcmaLabel, breaches: chk.breaches });
    const crit = r.facts.critical.slice(0, 12).map((x: any) => x.id);
    return reply(text, { matches: crit.length ? [{ label: 'Critical', count: crit.length, ids: crit }] : [], warn: chk.breaches.length > 0 || undefined,
      refs: [screen('Plan · Dashboard (say "make a KPI dashboard" for the KPI template)', ['dash']), { kind: 'source', label: `KPI set · ${f.rev} · DD ${f.dataDate}` }], opens: r.kpi.costLoaded ? [{ feature: 'F46' }] : [{ feature: 'F62', props: { tab: 'trend' } }] });
  },
  async trend(app, _msg, f, deps) {
    const revs = await revisionsOf(app, f, deps), t = K.trendOverUpdates(revs as any);
    if (!t.ok) return tooFew(app, f, t.n, 'A trend over the updates');
    const k = await kpiOfApp(app, f, deps), chk = k.kpi ? K.checkThresholds(rulesFor(app), k.kpi) : { breaches: [] };
    return reply(A.trendText(t.value, { ...f, breaches: chk.breaches }), { warn: chk.breaches.length > 0 || undefined, opens: [{ feature: 'F62', props: { tab: 'finish' } }], refs: [screen('Forensics · Trend (charts)', ['forensics', 'trend'])] });
  },
  async mta(app, _msg, f, deps) {
    const m = K.milestoneTrend((await revisionsOf(app, f, deps)) as any);
    if (!m.ok && m.code === 'too-few') return tooFew(app, f, m.n, 'A milestone trend');
    if (!m.ok) return reply(A.tooFewText(2, 'A milestone trend').replace(/needs[\s\S]*$/, 'needs milestones (zero-duration activities); this schedule has none.'));
    return reply(A.mtaText(m.value, f), { opens: [{ feature: 'F62', props: { tab: 'trend' } }], refs: [screen('Plan · Dashboard (say "add a milestone trend chart" for the MTA tile)', ['dash'])] });
  },
  async scurve(app, _msg, f, deps) {
    const s = K.sCurve(upToOpen(await revisionsOf(app, f, deps), f.p) as any);
    if (!s.ok) return reply('No S-curve: the schedule has no activity to plan.');
    const cur = f.p.currency ? f.p.currency + ' ' : '', money = (v: number) => cur + (Math.round(v * 100) / 100).toLocaleString('en-GB');
    return reply(A.sCurveText(s.value, f, money), { refs: [screen('Forensics · Trend (S-curve chart)', ['forensics', 'trend'])], opens: s.value.basis === 'cost' ? [{ feature: 'F46' }] : [] });
  },
  async manpower(app, msg, f) {
    const m = await peakBundle(app, msg, f);
    if ('empty' in m && m.empty === 'usage') return reply('No resource usage on this schedule: no activity has a resource assignment.', { opens: [{ feature: 'F14' }] });
    if ('empty' in m) return reply('No resource peak: no resource has assigned work on this schedule. Assign resources (Resources, or a resource-loaded .xer) and ask again.', { opens: [{ feature: 'F14' }] });
    return reply(A.manpowerText(m.value, f, m.plan), { opens: [{ feature: 'F14', props: { tab: 'peaks' } }] });
  },
  async 'peak-when'(app, msg, f) {
    const m = await peakBundle(app, msg, f);
    if ('empty' in m && m.empty === 'usage') return reply('**Peak:** 0. No resource usage on this schedule.');
    if ('empty' in m) return reply('**Peak:** 0. No resource has assigned work on this schedule.');
    return reply(A.peakWhenText(m.value, f));
  },
  async portfolio(app, _msg, _f, deps) {
    const store = deps.store || app.projApi;
    if (!store || !store.portfolio) return reply('The Projects store is not available here, so there is nothing to roll up.', { opens: [{ feature: 'F75' }] });
    let snaps: any[]; try { const r = await store.portfolio({}); snaps = (r && r.snapshots) || []; } catch (e) { return reply(`The portfolio could not be read: ${(e instanceof Error && e.message) || String(e)}.`, { warn: true, opens: [{ feature: 'F75' }] }); }
    if (!snaps || !snaps.length) return reply('Your Projects store holds no project yet. Save each schedule as a project (Projects, Import, or "save this as a new version"), then ask again.', { opens: [{ feature: 'F75' }] });
    return reply(A.portfolioText(K.portfolioSummary(snaps)), { opens: [{ feature: 'F75' }] });
  },
  async warn(app, msg, f, deps) {
    const p = K.parseThresholds(msg), have = rulesFor(app), r = await kpiOfApp(app, f, deps), kpi = r.kpi || {};
    if (!p.ok) {
      if (!have.length) return reply('No warning rules on this project yet. Say for example "warn me when CPI < 0.95 or float erodes more than 10 days".');
      return reply(A.rulesText(have, K.checkThresholds(have, kpi)));
    }
    const rules = K.mergeRules(have, p.value);
    return reply(A.rulesText(p.value, K.checkThresholds(p.value, kpi), { proposal: true }), {
      proposal: { id: 'kw' + Date.now(), status: 'pending', summary: 'Store ' + p.value.length + ' warning rule' + (p.value.length === 1 ? '' : 's'), action: { kind: 'kpi_thresholds', rules, before: have }, editCount: p.value.length, matches: [],
        edits: p.value.map((x) => ({ raw: true, activityId: '—', activityName: K.ruleText(x), field: 'warning', before: (have.find((h) => h.measure === x.measure && h.op === x.op) || {} as Partial<ThresholdRule>).value ?? 'none', after: x.value })) } });
  },
  async weights(_app, msg, f) {
    const rule = A.parseWeights(msg);
    if (!rule.ok) return reply('**Weights:** ' + rule.reason + '. Name each step and a weight that adds up to 100.');
    return reply(A.weightsText(rule, A.progressByDiscipline(f.p), f));
  },
  async 'by-discipline'(app, msg, f) {
    const prev = previousUser(app, msg), rule = prev ? A.parseWeights(prev) : null;
    return reply(A.disciplineText(A.progressByDiscipline(f.p), rule && rule.ok ? rule : null, f));
  },
  async 'worst-kpi'(app, _msg, f, deps) {
    const r = await kpiOfApp(app, f, deps);
    if (r.error) return reply('**Worst KPI:** ' + r.error);
    return reply(A.worstKpiText(r.kpi, f));
  },
  async breach(app, msg, f, deps) {
    const rules = priorRules(app, msg), r = await kpiOfApp(app, f, deps);
    return reply(A.breachText(rules, K.checkThresholds(rules, r.kpi || {}), f));
  },
  async 'scurve-end'(app, _msg, f, deps) {
    const s = K.sCurve(upToOpen(await revisionsOf(app, f, deps), f.p) as any);
    if (!s.ok) return reply('**At the end:** no actual and no planned figure (0 activities to plan).');
    return reply(A.scurveEndText(s.value, f));
  },
  async 'worst-project'(app, _msg, f, deps) {
    const store = deps.store || app.projApi;
    if (!store || !store.portfolio) return reply('**Worst project:** the portfolio roll-up has 0 projects in this turn.');
    let snaps: any[];
    try { const r = await store.portfolio({}); snaps = (r && r.snapshots) || []; }
    catch (e) { return reply('**Worst project:** the portfolio did not answer (' + ((e instanceof Error && e.message) || String(e)) + '). 0 projects ranked.'); }
    if (!snaps.length) return reply(A.worstProjectText(K.portfolioSummary([]), f));
    return reply(A.worstProjectText(K.portfolioSummary(snaps), f));
  },
  async 'most-moved'(app, _msg, f, deps) {
    const m = K.milestoneTrend((await revisionsOf(app, f, deps)) as any);
    if (!m.ok && m.code === 'too-few') return reply(A.mostMovedMissing(m.n ?? 0));
    if (!m.ok) return reply('**Milestone:** this schedule has 0 milestones. Import a version that has them, then the move can be ranked.');
    return reply(A.mostMovedText(m.value, f));
  },
  async 'decisions-slide'() {
    return reply(A.decisionsSlideText());
  },
};
function tooFew(app: Record<string, any>, f: ReturnType<typeof factsOf>, n: number | undefined, what: string) {
  const text = A.tooFewText(n ?? 0, what);
  if (!app.projSaveOpen) return reply(text, { refs: [screen('Projects · Import a version file', ['projects', 'home'])] });
  const a = app.projActive ? app.projActive() : null;
  return reply(text + ' Accept below saves the open schedule as a version now.', { refs: [screen('Projects · Import a version file', ['projects', 'home'])],
    proposal: { id: 'ac' + Date.now(), status: 'pending', summary: a ? `Save ${a.project.code} as a new version` : `Save ${f.name || 'the open schedule'} as a project`, action: { kind: 'save_version' }, editCount: 1, matches: [],
      edits: [{ raw: true, activityId: '—', activityName: 'Save version', field: 'version', before: a ? a.cutoff.label : 'not saved', after: a ? 'next version' : 'new project, dated ' + f.dataDate }] } });
}

export async function controlTurn(app: Record<string, any>, msg: string, deps: ControlTurnDeps = {}): Promise<{ key: string; tool: string; reply: Record<string, any> } | null> {
  const pt = await import('./peopleApp.ts').then((m) => m.peopleTurn(app, msg, deps as any)); if (pt) return pt; // WF-T20 (agent/peopleChat.js routes; same { key, tool, reply })
  const key = A.controlFollow(msg) || A.routeControl(msg);
  const bare = key === 'portfolio' || key === 'worst-project' || key === 'decisions-slide';
  if (!key || (!bare && (!app.project || !(app.project.activities || []).length || !app.baseline))) return null;
  const f = factsOf(app);
  let r: Record<string, any>;
  try { r = await HANDLERS[key](app, msg, f, deps); } catch (e) { r = reply(`${MODULE[key] || key} could not be computed: ${(e instanceof Error && e.message) || String(e)}. Nothing was changed.`, { warn: true }); }
  if (r && key !== 'portfolio' && key !== 'worst-project' && app.agentSpider && app.agentSpider()) r = { ...r, text: r.text + '\n\nSpider project: these figures come from the day-grid CPM of each version (as Forensics and Drafts); the Spider minute CPM dates are on the Gantt.' };
  const route = A.controlRouteOf(key);
  return r ? { key, tool: (route && route.tool) || 'q', reply: { ...r, record: { v: 1, key, module: MODULE[key] || key, q: msg, rev: f.rev, dataDate: f.dataDate, ids: [], state: 'ok' } } } : null;
}

export function controlDecide(app: Record<string, any>, msgT: number, accept: boolean, prop: Record<string, any>, by = 'planner'): void {
  const set = (status: string) => app.setState((s: any) => ({ agent: { ...s.agent, msgs: s.agent.msgs.map((m: any) => (m.t === msgT ? { ...m, proposal: { ...m.proposal, status } } : m)) } }));
  const say = (text: string, warn = false) => app.agentPush({ role: 'agent', text, chips: [], mode: 'rules', ...(warn ? { warn: true } : {}) });
  if (by !== 'planner') { say('Warning rules need your own Accept: an agent or an automatic apply never stores them.', true); return; }
  if (!accept) { set('rejected'); say('Proposal rejected. No rule was stored.'); return; }
  const a = prop.action;
  if (!saveRules(app, a.rules)) { say('Not stored: this browser does not keep local data (private window or storage full). Nothing changed.', true); return; }
  if (app.histSide) app.histSide('Accept', { undo: () => saveRules(app, a.before || []), redo: () => saveRules(app, a.rules) });
  set('accepted');
  say(`Stored ${a.rules.length} warning rule${a.rules.length === 1 ? '' : 's'} for this project: ${a.rules.map(K.ruleText).join('; ')}. Home and the KPI and trend answers show a warning line when one is crossed. Undo takes this back.`);
}

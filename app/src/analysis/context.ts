// Analysis areas: navigation config + the one context object every analysis screen receives.
// Plain JS (no JSX) so node test scripts can import it directly.
import { RIVERSIDE } from './demo/riverside.ts';
import { parityFor } from './parity/api.ts';
import { spiderParityState } from './parity/spiderParity.ts';
import { DEMO_INPUTS, inputsFor } from './reports/demoInputs.ts';
import { loadDemoInputs } from './reports/demoStore.ts';
import { loadSourceXer } from '../projects/sourceXer.ts';

// T-22-10 / T-22-03: the demo inputs every analysis screen reads (ctx.demoInputs).
// Demo: the rows stored on the open version in the Projects store, else the seeded generator.
// Real project: empty inputs marked "set in project setup". Any failure gives { state: 'error', reason };
// the Shell then shows "Demo inputs could not be generated" with Retry instead of a half-filled screen.
// Mock failure for demos and browser checks: ?demoInputs=fail fails until Retry is clicked once.
const MOCK_FAIL = typeof location !== 'undefined' && /[?&]demoInputs=fail\b/.test(location.search || '');
let lastInputs: any = null; // { key, val }: one entry, so each render does not re-read the store
// A store version holds demo.* rows only on the construction demo (saveDemoInputs refuses others), so an open
// Riverside clone reads its own stored rows while a real project stays empty.
export function demoInputsState({ isDemo, store, retry = 0, load }: any) {
  const cid = (store && store.openCutoffId) || null;
  const key = isDemo + '|' + cid + '|' + retry, rows = store ? store.rows : null; // a store reload re-reads
  if (!load && lastInputs && lastInputs.key === key && lastInputs.rows === rows) return lastInputs.val;
  let val;
  try {
    const stored = !load && cid && store.api && store.api.loadRecords ? loadDemoInputs(store.api, cid) : null;
    if (!isDemo && !stored) val = { state: 'real', inputs: inputsFor(null) };
    else {
      if (MOCK_FAIL && !retry) throw new Error('seed file demo-inputs.json did not load (mock failure)');
      const inputs = load ? load() : stored || DEMO_INPUTS();
      if (!inputs || !(inputs.revisions || []).length) throw new Error('the seed produced no revisions');
      val = { state: 'ok', inputs, stored: !!stored };
    }
  } catch (e: any) {
    val = { state: 'error', reason: String((e && e.message) || e) };
  }
  if (!load) lastInputs = { key, rows, val };
  return val;
}

// A stored version reopened after a reload has no XER in memory: the source file kept with the version
// (projects/sourceXer.js) feeds ctx.source.xer, so Assurance · Parity reads the file's own dates again.
// One entry cached on the version id and the store's rows, so a render does not unpack the file again.
let lastSource: any = null; // { cid, rows, api, val }
export function storedSourceFor(store: any = undefined, isDemo: any = undefined): any {
  const cid = (store && store.openCutoffId) || null;
  if (isDemo || !cid || !store.api || !store.api.loadRecords) return null;
  if (lastSource && lastSource.cid === cid && lastSource.rows === store.rows && lastSource.api === store.api) return lastSource.val;
  let val: any = null;
  try { val = loadSourceXer(store.api, cid); } catch { val = null; }
  lastSource = { cid, rows: store.rows, api: store.api, val };
  return val;
}

// Main tabs and their sub-tab strips, in the order the artboards draw them (design note s3).
// `area` = the folder under views/analysis/ whose index.js registers the sub-tab's component.
// `label` = show the mono area label left of the strip (as on the Parity/Quality/Scorecard/Forensics boards).
const s = (key: any = undefined, label: any = undefined, area: any = undefined, extra: any = undefined) => ({ key, label, area, ...extra });
// T-14-05: the offline single-file build ((window as any).__AIRL_EMBED__) has no plan limits, so it shows no plan UI either.
export const OFFLINE_BUILD = typeof window !== 'undefined' && !!(window as any).__AIRL_EMBED__;
export const AREAS: Record<string, any> = {
  assurance: { label: 'Assurance', subs: [
    s('parity', 'Parity', 'parity', { lbl: true }), s('quality', 'Quality', 'quality', { lbl: true }),
    s('scorecard', 'Scorecard', 'quality', { lbl: true }), s('metrics', 'Metrics', 'quality'), s('ribbon', 'Ribbon', 'quality'), s('fuse', 'Fuse', 'quality'),
    s('cleanse', 'Cleanse', 'quality'), s('benchmark', 'Benchmark', 'quality'),
  ] },
  forensics: { label: 'Forensics', subs: [
    s('compare', 'Compare', 'forensics', { lbl: true }), s('windows', 'Windows', 'forensics', { lbl: true }),
    s('halfstep', 'Half-step', 'forensics', { lbl: true }), s('tia', 'TIA', 'forensics', { lbl: true }),
    s('trend', 'Trend', 'forensics', { lbl: true }), s('eot', 'EoT register', 'forensics', { lbl: true }),
  ] },
  // Order as the Risk, Exposure and CostRisk boards draw it (Cost risk before Scenarios).
  risk: { label: 'Risk', subs: [
    s('inputs', 'Inputs', 'risk'), s('register', 'Register', 'risk'), s('results', 'Results', 'risk'), s('paths', 'Paths', 'risk'),
    s('exposure', 'Exposure', 'risk'), s('costrisk', 'Cost risk', 'risk'), s('scenarios', 'Scenarios', 'risk'), s('weather', 'Weather windows', 'risk'), s('benchmark', 'Benchmark', 'risk'), s('acumen', 'Acumen Risk', 'risk'),
  ] },
  timecost: { label: 'Time–Cost', subs: [s('crash', 'Crash', 'timecost'), s('candidates', 'Candidates', 'timecost'), s('network', 'Network', 'timecost')] },
  reports: { label: 'Reports', subs: [
    s('reports', 'Reports', 'reports'), s('monthly', 'Monthly', 'forensics'), s('trace', 'Trace', 'reports'), s('agent', 'Agent', 'reports'),
  ] },
  // `home` is the existing Projects home (ProjectsTab), not a registry entry.
  // 'adminplans' is instance-level (SCHEDMATE_ADMIN_EMAILS, server/plans.mjs adminPlanRoutes): editing what a tier's
  // numbers are, not a per-account screen, so it is unconditional here and the server 404s a non-admin who opens it.
  projects: { label: 'Projects', subs: [s('home', 'Projects', null), s('portfolio', 'Portfolio', 'projects'), s('setup', 'Setup', 'projects'), ...(OFFLINE_BUILD ? [] : [s('limits', 'Plan & limits', 'projects'), s('adminplans', 'Admin · Plans', 'projects')])] },
};
export const ANALYSIS_TABS = ['assurance', 'forensics', 'risk', 'timecost', 'reports'];

export function subOf(tab: any = undefined, subState: any = undefined): any {
  const a = AREAS[tab];
  if (!a) return null;
  return a.subs.find((x: any = undefined) => x.key === (subState || {})[tab]) || a.subs[0];
}

/**
 * Build the context every analysis screen receives as its single `ctx` prop.
 * Called by App.analysisCtx(); screens never touch App state directly.
 *
 * ctx = {
 *   tab, sub, area            current main tab, sub-tab key, owning folder
 *   go(tab, sub?)             navigate (sub omitted = remembered/first)
 *   v                         App.renderVals() output (chrome, KPIs, handlers)
 *   E                         engine module (solveCPM, airl, computeCosts, …)
 *   project                   open engine project { activities, resources, calendars, … } or null
 *   cpm                       solveCPM(project) result (ES/EF/LS/LF/TF maps …) or null
 *   p6Cpm                     the P6 view in the same shape (state/spider.js p6Cpm: P6 minute CPM, or the dates and floats P6 stored) or null
 *   healthCpm, healthOpts     the CPM and profile Validation scores (state/spider.js cpmForView, healthOpts); read through agent/dcma.js healthInput
 *   plan                      AIRL leveled result or null (not run yet)
 *   order                     the adopted AIRL placement order (activity ids; LST by default, a SolvaOpt best order after Optimize)
 *   orderRule                 the rule the order came from ('LST', or a custom/engine rule; F151: which plan the Risk run samples)
 *   spiderLevel               the project's saved Spider Level options (field, direction, variant, …), for the Spider RSC sampler (F151)
 *   startDate                 'YYYY-MM-DD', day 0 of the engine grid
 *   demo                      RIVERSIDE demo dataset (design note s4)
 *   isDemo                    true when the open project is the Riverside · 30 demo → render from `demo`
 *   meta                      { name, rev, dataDate, source } of what is on screen (demo or real)
 *   demoInputs                { state: 'ok'|'real'|'error', inputs, stored, reason } F41 inputs; retryDemoInputs() reloads
 *   source                    { kind, name, xer } of the open imported file, xer = the XER text (null otherwise); a stored
 *                             version reopened after a reload gets its xer from the source file kept with it (projects/sourceXer.js)
 *   parity                    { state: 'passed'|'failed'|'rejected'|'loop'|'unknown', mismatches, rev, reason } → strip badge
 *   an                        per-area state bag: an[area] (survives tab switches, not reloads)
 *   setAn(area, patch|fn)     merge into an[area]; fn form gets the previous bag (functional setState)
 *   toast(text)               show the header toast
 *   showInGantt(ids, label)   open the Gantt filtered to those activity ids (codes), with a clear-filter chip
 *   selection / select(id)    the Gantt's selected activity id (null = none) and its setter; stays on the current tab
 *   refAgent(ids)             open the Agent tab with those activity ids added to the composer as reference chips
 *   proposeEdits({ summary, edits, kind, scenarioName })  post a pending agent proposal card (Accept / Reject); false if refused
 *   pushUpdate(kind, title, detail)   add an entry to the Updates feed (null in tests)
 *   modelChat                 { name, chat(system, messages) → { text } } of the connected model provider, or null (Reports › Rewrite with model)
 *   store                     projects store { api, rows, open(row), reload(), openId, saveOpen(), importNext() } or null (F34–F36, F46);
 *                             saveOpen / importNext: Save current as version, Import a version file… (WF-T04, state/projects.js)
 * }
 * Parity builders publish their result with setAn('parity', { result: { state, mismatches, rev } }).
 * An open XER is checked here directly (parityFor, cached on the text), so the badge is right on every tab.
 *
 * Analysis dates for the open project (parity area, F01), callable from any area:
 *   import { analysisDates } from './parity/api.ts';
 *   const d = analysisDates(ctx, { unit: 60000 });   // 60000 = minute CPM, 1000 = seconds
 *   d.source   'xer' | 'project' | 'demo' | null     (xer = the imported P6 file with all its options)
 *   d.parity   { state, mismatches, reason }         use d.rows as the truth only when state === 'passed'
 *   d.rows     [{ code, name, calName, status, ES, EF, LS, LF (UTC ms), TF (units), TFh, TFwd, critical }]
 *   d.byCode   Map(code → row) · d.finish (ms) · d.net / d.res for the raw analysis CPM
 * Cached per project and source text; the demo returns source 'demo' and no rows (screens use ctx.demo).
 */
export function makeAnalysisContext({ calc, tab, subState, go, v, E, project, cpm, p6Cpm, healthCpm, healthOpts, plan, order, orderRule, spiderLevel, startDate, datasetKey, realMeta, source, an, setAn, toast, store, showInGantt, pushUpdate, selection, select, refAgent, proposeEdits, modelChat, openDemo, loadDemoInputs: loadDemo, commit, undo, canUndo }: any = undefined) {
  const sub = subOf(tab, subState);
  const isDemo = datasetKey === 'construction' || !project;
  const bags = an || {};
  const demoInputs = demoInputsState({ isDemo, store, retry: (bags.demoInputs || {}).retry || 0, load: loadDemo });
  const di = demoInputs.state === 'ok' ? demoInputs.inputs : null;
  const meta = isDemo
    ? { name: RIVERSIDE.name, rev: di ? di.rev : RIVERSIDE.rev, dataDate: di ? di.dataDate : RIVERSIDE.dataDate, source: RIVERSIDE.source }
    : { name: '—', rev: '—', dataDate: '—', source: '—', ...(realMeta || {}) };
  const pr = bags.parity && bags.parity.result;
  const stored = !(source && source.xer) ? storedSourceFor(store, isDemo) : null;
  if (stored && stored.xer) source = { kind: 'XER', name: (source && source.name) || stored.name || '', ...(source || {}), xer: stored.xer };
  const xp = !isDemo && source && source.xer ? parityFor(source.xer) : null;
  const tooBig = !xp && stored && stored.truncated ? { state: 'unknown', mismatches: null, reason: 'the source file was too large to keep with this version: ' + stored.reason + '. Import it again to check parity.' } : null;
  // a Spider source drives the dates (state/spider.js): its parity is the in-app Spider parity (analysis/parity/spiderParity.ts), not P6's
  const spp = !xp && !isDemo && source && source.spider && project ? spiderParityState(project) : null;
  const spiderState = !spp ? null : spp.state === 'passed' ? 'passed' : spp.state === 'failed' ? 'failed' : 'unknown';
  const parity = spp ? { rev: meta.rev, state: spiderState, mismatches: spp.mismatches, reason: spiderState === 'unknown' ? 'Spider parity: ' + spp.state : null }
    : xp ? { rev: meta.rev, state: xp.state, mismatches: xp.mismatches, reason: xp.reason || null }
    : tooBig ? { rev: meta.rev, ...tooBig }
    : pr ? { rev: meta.rev, ...pr }
    : isDemo ? { ...RIVERSIDE.parity } : { state: 'unknown', mismatches: null, rev: meta.rev };
  return {
    tab, sub: sub ? sub.key : null, area: sub ? sub.area : null, go,
    v, E, project: project || null, cpm: cpm || null, p6Cpm: p6Cpm || null, healthCpm: healthCpm || null, healthOpts: healthOpts || null, plan: plan || null,
    order: order || null, orderRule: orderRule || 'LST', spiderLevel: spiderLevel || null, startDate,
    demo: RIVERSIDE, isDemo, meta, demoInputs,
    retryDemoInputs: () => setAn && setAn('demoInputs', (p: any) => ({ retry: (p.retry || 0) + 1 })),
    source: source || null, parity, calc: calc || '', an: bags, setAn, toast, store: store || null,
    showInGantt: showInGantt || null, pushUpdate: pushUpdate || null,
    selection: selection || null, select: select || null, refAgent: refAgent || null, proposeEdits: proposeEdits || null,
    modelChat: modelChat || null, openDemo: openDemo || null,
    commit: commit || null, undo: undo || null, canUndo: !!canUndo,
  };
}

// WF-T03 app glue of the plain answers (agent/answers.js holds the route table and the texts). state/agentChat.js agentSend calls answerTurn
// before the rule parser's query match; agentDecide hands an action proposal (set baseline, export to P6) to actionDecide. Every number comes
// from the app's own calculation: the chat's query answers (app.agentAnswerQuery), the Validation checks (dcma.js runHealth), the Earned value
// maths (workspace/logic/eva.js), the period update (agent/update/periodUpdate.js), as-planned vs as-built (analysis/forensics/asBuilt.ts),
// the look-ahead (agent/lookaheadChat.js) and the TIA fragnet engine (agent/analysisLive.js fragnetAnswer). Nothing here edits the schedule:
// set baseline is a proposal applied only by the planner's Accept (wsCommit, one undo step); export opens the Export to P6 dialog.
//
// Contract
//   answerTurn(app, msg, deps?) -> Promise<{ key, tool, reply } | null>   deps.revs: [{ key, label, project, startDate }] oldest first (tests)
//   actionDecide(app, msgT, accept, prop, by) -> void | Promise (log_events) by 'planner' only; anything else holds the card
//   factsOf(app) -> { p, startDate, ddIso, dataDate, rev, name }            what every answer cites (the version on screen, its data date)
// Refusals: a route with nothing to answer from returns null (the turn goes on as before); a failing calculation answers with its reason.
import * as Agent from './agent.js';
import { routeAnswer, routeOf, reviewText, evmText, evmIds, updateText, cpChangeText, tooFewVersions, varianceText, withSource, finishExtra, sourceLine, wantsFinish } from './answers.ts';
import { answerKey } from './followUp.ts';
import { runHealth, dcmaSummary, dcmaHealthScore, schemeLabel } from './dcma.js';
import { loopBlock } from '../analysis/quality/integrity.ts';
import { isoOf } from '../workspace/logic/projectProps.js';
import { baselineOf, withNamedBaseline } from '../workspace/logic/versions.js';
import { finishDayOf, actFinishDay } from '../util/finishDay.js';
import { dmy, daysBetweenIso } from '../analysis/forensics/rev.ts';
import { toolGate } from './tiers.ts';
import { bestEffort } from '../util/safe.ts';
import { canEditNow, cannotEditReason } from '../workspace/logic/appOps.js';
import { boardsOf } from '../dashboard/board.js';
import { PROGRESS_KEYS } from './progressChat.ts';
import { CLAIM_KEYS, CLAIM_MODULE } from './claims.ts';
import { FILE_KEYS } from './filesChat.js';
import { PLAN_KEYS, applyPlanOp } from './planChat.ts';

export interface AppFacts {
  p: Record<string, any>;
  startDate: string;
  ddIso: string;
  dataDate: string;
  rev: string;
  name: string;
}

export interface AnswerTurnDeps {
  revs?: Array<Record<string, any>>;
  key?: string;
}

const isWork = (a: Record<string, any>): boolean => a.kind !== 'LOE' && a.kind !== 'WBS';
const md = (parts: ReadonlyArray<string | { b: string }> | null | undefined): string => (parts || []).map((x) => (typeof x === 'string' ? x : '**' + x.b + '**')).join('');
const screen = (label: string, to: string[]) => ({ kind: 'screen', label, to });
const group = (label: string, ids: string[]) => (ids.length ? [{ label, count: ids.length, ids }] : []); // the thread's match list (agent/steps.js buildMatchGroups)

// what every answer cites: the version on screen and its data date
export function factsOf(app: Record<string, any>): AppFacts {
  const p = app.project, c = app.state.datasetKey === 'custom' ? app._custom : null, startDate = app.state.startDate; // a built-in dataset is never the last import
  const ddIso = (c && c.meta && c.meta.dataDate ? String(c.meta.dataDate).slice(0, 10) : '') || isoOf(p.dataDate | 0, startDate); // an XER data date carries its time ('2025-01-27T08:00')
  const tag = app.agentProjectTag ? app.agentProjectTag() : {};
  return { p, startDate, ddIso, dataDate: dmy(ddIso), rev: (c && c.proj && c.proj.label) || tag.version || 'open schedule', name: (c && c.name) || p.name || '' };
}
// the saved versions of the open project, oldest first (the open one stands for its own version); TIA copies left out
async function revisionsOf(app: Record<string, any>, f: AppFacts, deps: AnswerTurnDeps): Promise<Array<Record<string, any>>> {
  if (deps.revs) return deps.revs;
  try {
    const { loadRevisions } = await import('../analysis/forensics/revisions.ts');
    return (await loadRevisions({ E: app.E, project: f.p, meta: { rev: f.rev, name: f.name }, startDate: f.startDate })).filter((r: any) => !r.tia);
  } catch (e) { bestEffort('chat answer: saved versions')(e); return []; }
}
// the baseline: the version F05 designates, else the first saved one; null with fewer than two versions (the chat's answers and costChat.js)
export function baselineRev(app: Record<string, any>, revs: ReadonlyArray<Record<string, any>>): { rev: Record<string, any>; why: string } | null {
  if (revs.length < 2) return null;
  const b = baselineOf(app.project), c = app._custom && app._custom.proj;
  const row = b && c ? (app.state.projRows || []).find((r: any) => r.id === c.id) : null, cut = row && row.cutoffs.find((x: any) => String(x.ver) === b!.version);
  const r = cut && revs.find((x) => x.key === cut.id);
  return r ? { rev: r, why: 'designated baseline' } : { rev: revs[0], why: 'first saved version' };
}
const planOf = (app: Record<string, any>) => (app.leveled && app.leveled.ok ? null : app.p6Cpm && app.p6Cpm()) || app.curSchedule();
const reply = (text: string, extra: Record<string, any> = {}) => ({ role: 'agent', text, chips: [], mode: 'rules', ...extra });
// the record agent/sources.js cites a whole reply by (module, version, data date), as it does for an analysis answer
const MODULE: Record<string, string> = { draft: 'Drafts (F198)', review: 'First review · CPM + Validation', evm: 'Earned value', saveversion: 'Projects · Save version', changed: 'Period update', cpchange: 'Period update', variance: 'As-planned vs as-built', lookahead: 'Look-ahead', critcount: 'CPM', finish: 'CPM', milestone: 'CPM · milestones', tia: 'Forensics · TIA', baseline: 'Baseline', export: 'Export to P6', p6back: 'Export to P6', print: 'Print preview (F47)', laxlsx: 'Look-ahead', mpp: 'Import', merge: 'Merge', subqa: 'Validation + Cleanse', fixlags: 'Cleanse', fixhard: 'Cleanse', cpreview: 'CPM · driving path', calendar: 'Calendars', uncoded: 'Activity codes', resload: 'Resource loading', template: 'Templates', newsched: 'New schedule', ...CLAIM_MODULE };
const srcRefs = (label: string, f: AppFacts, more: Array<Record<string, any>> = []) => [...more, { kind: 'source', label: `${label} · ${f.rev} · DD ${f.dataDate}` }];

const HANDLERS: Record<string, (app: Record<string, any>, msg: string, f: AppFacts, deps: AnswerTurnDeps) => Promise<Record<string, any> | null>> = {
  // WF-T11: contract notices, key dates, chronology, concurrency, accelerate vs LDs, prolongation, their claim schedule (agent/claimsApp.js)
  ...Object.fromEntries([...CLAIM_KEYS].map((k) => [k, async (app: Record<string, any>, msg: string, f: AppFacts, deps: AnswerTurnDeps) => (await import('./claimsApp.ts')).claimsReply(app, k, msg, { f, revs: deps.revs })])),
  async draft(app, msg) { return (await import('./draftChat.js')).draftReply(app, msg); }, // WF-T06: the draft and its Open chip (Drafts F198)
  async review(app, _msg, f, deps) {
    const p = f.p, cpm = app.cpmForView ? app.cpmForView() : app.baseline, sched = planOf(app), acts = p.activities.filter(isWork);
    const loop = loopBlock(p);
    let dcma: Record<string, any>;
    if (loop) dcma = { blocked: loop.text };
    else {
      const scheme = app.activeScheme ? app.activeScheme() : undefined, findings = runHealth(p, cpm, scheme, app.healthOpts ? app.healthOpts() : undefined), c = dcmaSummary(findings);
      const rank: Record<string, number> = { fail: 0, warn: 1 };
      const top = findings.filter((x: any) => x.status in rank).sort((a: any, b: any) => rank[a.status] - rank[b.status] || (b.metric || 0) - (a.metric || 0)).map((x: any) => ({ status: x.status, title: x.title, text: x.text, ids: x.ids || [] }));
      dcma = { label: schemeLabel(scheme), score: dcmaHealthScore(findings), pass: c.pass, warn: c.warn, fail: c.fail, top };
    }
    const S = cpm.ES || cpm.S, crit = acts.filter((a: any) => cpm.critical && cpm.critical.has(a.id) && a.status !== 'Complete').sort((a: any, b: any) => (S[a.id] || 0) - (S[b.id] || 0)).map((a: any) => a.id);
    const finIso = isoOf(finishDayOf(sched.makespan), f.startDate), revs = await revisionsOf(app, f, deps);
    const text = reviewText({ ...f, versions: revs.length, finish: dmy(finIso), finishCd: daysBetweenIso(f.ddIso, finIso),
      size: { acts: acts.length, milestones: acts.filter((a: any) => a.dur === 0).length, rels: acts.reduce((s: number, a: any) => s + (a.preds || []).length, 0), resources: (p.resources || []).length,
        complete: acts.filter((a: any) => a.status === 'Complete').length, active: acts.filter((a: any) => a.status === 'Active').length },
      critical: { ids: crit, span: app.span(sched), unit: app.unit() }, dcma });
    const ids = dcma.top ? [...new Set<string>(dcma.top.slice(0, 5).flatMap((x: any) => x.ids))].slice(0, 12) : [];
    return reply(text, { matches: group('Top issues', ids), refs: srcRefs('CPM + Validation', f, [screen('Validation · DCMA', ['valid'])]) });
  },
  async evm(app, msg, f, deps) {
    const [{ evaCompute }, revs] = await Promise.all([import('../workspace/logic/eva.js'), revisionsOf(app, f, deps)]);
    const b = baselineRev(app, revs);
    let r: Record<string, any>; try { r = evaCompute({ project: f.p, baseline: b ? b.rev.project : null, startDate: f.startDate }); } catch (e) { r = { ok: false, reason: (e instanceof Error && e.message) || String(e) }; }
    const cur = f.p.currency ? f.p.currency + ' ' : '';
    const money = (v: unknown) => (v == null || !Number.isFinite(Number(v)) ? '—' : cur + Number(v).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    const e = { ...f, ok: !!r.ok, reason: r.reason, ind: r.project, money, acts: r.ok ? r.activities : [], explain: /\b(?:why|explain|variance|contribut\w*|narrative|drivers?)\b/i.test(msg),
      basis: b ? `${b.rev.label} (${b.why})` : 'the open schedule itself (no second version saved)' };
    return reply(evmText(e), { matches: group('Largest variances', evmIds(e)), opens: [{ feature: 'F46' }], refs: srcRefs('Earned value', f) });
  },
  async changed(app, _msg, f, deps) { return periodAnswer(app, f, deps, false); },
  async cpchange(app, _msg, f, deps) { return periodAnswer(app, f, deps, true); },
  async variance(app, msg, f, deps) {
    const revs = await revisionsOf(app, f, deps), b = baselineRev(app, revs);
    if (!b && /\bslipp/i.test(msg)) return reply('**Finish slip:** the finish is not slipping (0 working days). No second version is saved yet.', { refs: srcRefs('Baseline', f) });
    if (!b && /\bdrove\b|\btop three\b/i.test(msg)) return reply('**Top drivers:** no activity is a driver yet, because no baseline is saved. Save a version, then ask which of the top three drove the slip.', { refs: srcRefs('Baseline', f) });
    if (!b) return tooFew(app, revs, f, ' The first saved version is read as the baseline unless one is set ("save this as the baseline").');
    const cur = revs[revs.length - 1];
    if (b.rev === cur) return reply(`The open version ${cur.label} is the baseline itself, so there is no variance to read. Open a later update, or set an earlier version as the baseline.`, { refs: srcRefs('Baseline', f) });
    const { asPlannedAsBuilt } = await import('../analysis/forensics/asBuilt.ts');
    const v = asPlannedAsBuilt(b.rev, cur);
    return reply(varianceText(v, `${b.rev.label} (${b.why})`, f), { matches: group('Slipped', v.slipped.slice(0, 10).map((x: any) => x.id)), opens: [{ feature: 'F112' }], refs: srcRefs('As-planned vs as-built', f) });
  },
  async lookahead(app, msg, f) {
    const { lookaheadReply } = await import('./lookaheadChat.ts');
    const r = lookaheadReply(app, msg);
    return r ? { ...r, matches: group('In the window', r.matches || []), refs: srcRefs('Look-ahead from the data date', f) } : null;
  },
  async critcount(app, msg, f, deps) {
    const cpm = app.cpmForView ? app.cpmForView() : app.baseline;
    const acts = (f.p.activities || []).filter((a: any) => cpm && cpm.critical && cpm.critical.has(a.id) && a.dur > 0);
    if (/\bfloat\b/i.test(msg) && /\b(?:those|the first one)\b/i.test(msg)) {
      const a0 = acts[0];
      const tf = a0 && cpm.TF ? cpm.TF[a0.id] : 0;
      return reply(withSource(`**Float of the first critical activity${a0 ? ' ' + a0.id : ''}:** total float ${tf == null ? 0 : tf}.`, 'CPM, critical = total float 0', f), { refs: srcRefs('CPM', f) });
    }
    const a = await app.agentAnswerQuery({ type: 'critical' });
    if (!wantsFinish(msg)) return reply(withSource(a.text, 'CPM, critical = total float 0', f), { refs: srcRefs('CPM', f) });
    const fin = (await HANDLERS.finish(app, msg, f, deps))!;
    const body = fin.text + '\n' + a.text;
    return reply(withSource(body.startsWith('**') ? body : '**Finish and critical count**\n' + body, 'CPM, critical = total float 0', f), { refs: srcRefs('CPM', f) });
  },
  async finish(app, _msg, f, deps) {
    const a = await app.agentAnswerQuery({ type: 'duration' }), sched = planOf(app), finIso = isoOf(finishDayOf(sched.makespan), f.startDate);
    const revs = await revisionsOf(app, f, deps), b = baselineRev(app, revs), cur = revs[revs.length - 1];
    const v: any = b && b.rev !== cur ? (await import('../analysis/forensics/asBuilt.ts')).asPlannedAsBuilt(b.rev, cur).completion : null;
    const extra = app.agentSpider && app.agentSpider() ? '' : '\n' + finishExtra({ ...f, finishCd: daysBetweenIso(f.ddIso, finIso), ...(v ? { baseFinish: dmy(v.before), baseLabel: b!.rev.label, baseWd: v.wd } : {}) });
    return reply(withSource(a.text + extra, 'CPM of the open schedule', f), { refs: srcRefs('CPM', f) });
  },
  async milestone(app, _msg, f, deps) {
    const revs = await revisionsOf(app, f, deps), b = baselineRev(app, revs), cur = revs[revs.length - 1];
    const ab = b && b.rev !== cur ? (await import('../analysis/forensics/asBuilt.ts')).asPlannedAsBuilt(b.rev, cur) : null;
    const byId = new Map<string, Record<string, any>>(ab ? ab.rows.map((x: any) => [x.id, x]) : []);
    const vs = (id: string) => { const x = byId.get(id); return x && x.plannedFinish ? ` · baseline ${app.fmtDate(daysBetweenIso(f.startDate, x.plannedFinish))} (${x.finishVar > 0 ? '+' : ''}${x.finishVar} wd)` : ''; };
    const sched = planOf(app), ms = f.p.activities.filter((a: any) => isWork(a) && a.dur === 0).sort((x: any, y: any) => (sched.F[x.id] || 0) - (sched.F[y.id] || 0));
    if (!ms.length) return reply(withSource('This schedule has no milestones (zero-duration activities), so there is no milestone table.', 'CPM of the open schedule', f));
    const rows = ms.slice(0, 20).map((a: any) => `- ${a.id} ${a.name}: ${a.status === 'Complete' ? 'actual' : 'forecast'} ${app.fmtDate(actFinishDay(a, sched.F[a.id] || 0))}${vs(a.id)}`);
    return reply(withSource(`**Milestone forecast** (${ms.length} milestone${ms.length === 1 ? '' : 's'}${b ? ', against the baseline ' + b.rev.label : ''}):\n${rows.join('\n')}${ms.length > 20 ? `\n- … ${ms.length - 20} more` : ''}`, 'CPM of the open schedule' + (b ? ', baseline ' + b.rev.label + ' (' + b.why + ')' : ''), f), { matches: group('Milestones', ms.slice(0, 20).map((a: any) => a.id)), refs: srcRefs('CPM', f) });
  },
  async tia(app, msg, f) {
    const L = await import('./analysisLive.ts');
    let events: Array<Record<string, any>> = [];
    try { events = (await import('../analysis/forensics/stores.ts')).tiaStoreFor({ E: app.E, meta: { name: f.name } }).events() || []; } catch (e) { bestEffort('chat answer: TIA events')(e); }
    const env = { schedule: app.schedule(), project: f.p, meta: { rev: f.rev, name: f.name, startDate: f.startDate, dataDate: f.dataDate } };
    const a = await L.fragnetAnswer(msg, env, { events, offPage: true });
    return reply(md(a.text) + (a.meta ? '\n\n' + a.meta : '') + '\n\n' + sourceLine('TIA fragnet engine (analysis/forensics/tia.js)', f), { matches: group('Fragnet and float used', a.ids || []), visual: a.visual,
      refs: srcRefs('Forensics · TIA', f, a.ref ? [screen(a.ref.label, a.ref.to)] : []) });
  },
  async baseline(app, _msg, f) {
    const act = app.projActive ? app.projActive() : null;
    if (!act) return reply('This schedule is not saved as a project version yet, so it cannot be the baseline. Save it in Projects first (Import to a project, or Save version), then ask again.', { refs: [screen('Projects · Save a version', ['projects', 'home'])] });
    const cur = baselineOf(f.p), to = `${act.project.code} ${act.cutoff.label}`;
    if (cur && cur.code === act.project.code && cur.version === String(act.cutoff.ver)) return reply(`${to} is already the baseline. Nothing to change.`, { refs: srcRefs('Baseline (F05)', f) });
    const action = { kind: 'baseline', code: act.project.code, ver: String(act.cutoff.ver), label: to };
    return reply(`Proposal: set **${to}** (data date ${f.dataDate}) as the project baseline. Variance, Compare and Earned value then measure against it. Nothing changes until you Accept; Undo takes it back.`, {
      proposal: actionProposal(action, `Set ${to} as the baseline`, 'baseline', cur ? `${cur.code} v${cur.version}` : 'none', to) });
  },
  async saveversion(app, _msg, f) {
    if (!app.projSaveOpen) return null;
    const a = app.projActive ? app.projActive() : null;
    return reply(a ? `Proposal: save the open schedule as the next version of **${a.project.code}** (now ${a.cutoff.label}, data date ${f.dataDate}). Nothing is written until you Accept.`
      : `Proposal: save **${f.name || 'the open schedule'}** as a project, its first version dated by the data date ${f.dataDate}. Nothing is written until you Accept.`, { proposal: saveProposal(app, f) });
  },
  async export(app, msg, f) { return (await import('./filesApp.js')).exportReply(app, msg, f); }, // WF-T18: the round-trip check first, then the export_xer proposal
};
// fewer than two versions: say so plainly and offer the action (WF-T04 projSaveOpen: a version of the open project, or a new project dated by its data date)
function tooFew(app: Record<string, any>, revs: ReadonlyArray<Record<string, any>>, f: AppFacts, more = '') {
  const text = tooFewVersions(revs.filter((r) => r.key !== 'open').length, (revs[0] || {}).label || f.rev) + more, refs = [screen('Projects · Import a version file', ['projects', 'home'])];
  return app.projSaveOpen ? reply(text, { refs, proposal: saveProposal(app, f) }) : reply(text.replace(/Accept below to save the open schedule as a version now, or i/, 'I'), { refs });
}
const saveProposal = (app: Record<string, any>, f: AppFacts) => { const a = app.projActive ? app.projActive() : null; return actionProposal({ kind: 'save_version' }, a ? `Save ${a.project.code} as a new version` : `Save ${f.name || 'the open schedule'} as a project`, 'version', a ? a.cutoff.label : 'not saved', a ? 'next version' : 'new project, dated ' + f.dataDate); };
function actionProposal(action: Record<string, any>, summary: string, field: string, before: string, after: string) {
  return { id: 'ac' + Date.now(), status: 'pending', summary, action, editCount: 1, matches: [], edits: [{ raw: true, activityId: '—', activityName: summary, field, before, after }] };
}

async function periodAnswer(app: Record<string, any>, f: AppFacts, deps: AnswerTurnDeps, cp: boolean) {
  const revs = await revisionsOf(app, f, deps);
  if (revs.length < 2) return cp ? reply('**Critical path:** it has not changed. Only one version is saved, so there is no earlier critical path to compare. Save a version, then ask again.') : tooFew(app, revs, f);
  const prev = revs[revs.length - 2], cur = revs[revs.length - 1], b = baselineRev(app, revs)!;
  const [{ runUpdate }, D] = await Promise.all([import('./update/periodUpdate.ts'), import('../analysis/forensics/diff.ts')]);
  let u: Record<string, any>; try { u = runUpdate({ baseline: b.rev, previous: prev, current: cur }); } catch (e) { return reply(`The period update between ${prev.label} and ${cur.label} could not run: ${(e instanceof Error && e.message) || String(e)}.`, { warn: true }); }
  if (cp) return reply(cpChangeText(u, prev.label, cur.label, f), { refs: srcRefs('Period update', f, [screen('Risk · Paths', ['risk', 'paths'])]) });
  let diff: { total: number; redFlags: number; top: string[] } | null = null;
  try { const d = D.diffRevisions(prev, cur); diff = { total: d.total, redFlags: d.redFlags, top: Object.entries(d.counts).filter(([, n]) => Boolean(n)).sort((x, y) => Number(y[1]) - Number(x[1])).slice(0, 4).map(([c, n]) => n + ' ' + D.CAT_LABEL[c].toLowerCase()) }; } catch (e) { bestEffort('chat answer: compare')(e); }
  return reply(updateText(u, prev.label, cur.label, diff, f), { refs: srcRefs('Period update', f, [screen('Forensics · Compare', ['forensics', 'compare'])]) });
}

export async function answerTurn(app: Record<string, any>, msg: string, deps: AnswerTurnDeps = {}): Promise<{ key: string; tool: string; reply: Record<string, any> } | null> {
  const forced = deps.key && routeOf(deps.key) ? deps.key : null;
  const key = forced || answerKey(app.state && app.state.agent && app.state.agent.msgs, msg, routeAnswer, (k) => !!routeOf(k));
  // a named activity / WBS ("when does #B finish", "forecast finish of milestone Handover") keeps the chat's own answer for it (q:when, Spider-aware)
  if ((key === 'finish' || key === 'milestone') && (Agent.matchQuery(app.project, msg, {}) || Agent.collectChips(app.project, msg).length)) return null;
  const hasActs = !!((app.project && app.project.activities || []).length);
  if (!key || !app.project || (key !== 'newsched' && (!hasActs || !app.baseline))) return null;
  if (hasActs && Agent.resolveEditIntent(app.project, msg).kind !== 'unknown') return null; // an edit stays an edit
  if (key === 'evm' && /\b(?:red|amber|green)\b/i.test(msg) && boardsOf((app.project.ext || {}).DASH).pages.some((pg: any) => (pg.widgets || []).length)) return null; // "why is SPI red" on a dashboard tile is the dashboard's to explain
  const f = factsOf(app), r = FILE_KEYS.has(key) ? await import('./filesApp.js').then((m) => m.filesReply(app, key, msg, f)) : PROGRESS_KEYS.has(key) ? await import('./progressApp.ts').then((m) => m.progressReply(app, key, msg, f)) : PLAN_KEYS.has(key) ? await import('./planApp.ts').then((m) => m.planReply(app, key, msg, f)) : await HANDLERS[key](app, msg, f, deps); // WF-T13 progress answers
  if (r && key === 'review') import('../onboarding/checklist.js').then((m) => m.tickChecklist('health'), bestEffort('setup checklist: the health item stays unticked')); // WF-T20 day one
  return r ? { key, tool: routeOf(key)!.tool, reply: { ...r, record: { v: 1, key, module: MODULE[key] || 'Progress', q: msg, rev: f.rev, dataDate: f.dataDate, ids: [], state: 'ok' } } } : null;
}

export function actionDecide(app: Record<string, any>, msgT: number, accept: boolean, prop: Record<string, any>, by = 'planner'): void | Promise<any> {
  const set = (status: string) => app.setState((s: any) => ({ agent: { ...s.agent, msgs: s.agent.msgs.map((m: any) => (m.t === msgT ? { ...m, proposal: { ...m.proposal, status } } : m)) } }));
  const say = (text: string, warn = false) => app.agentPush({ role: 'agent', text, chips: [], mode: 'rules', ...(warn ? { warn: true } : {}) });
  if (by !== 'planner') { say('This needs your own Accept: an agent or an automatic apply never sets a baseline or exports.', true); return; }
  if (!accept) { set('rejected'); say('Proposal rejected. Nothing changed.'); return; }
  const a = prop.action;
  if (a.kind === 'merge_sub') return import('./filesApp.js').then((m) => m.mergeDecide(app, a, set, say)); // WF-T18: a subcontractor schedule merged, one undo step
  if (a.kind === 'export_xer') {
    if (!toolGate('export_xer', by).ok || !app.openXerDialog) { say('Export is not available here.', true); return; }
    set('accepted'); app.openXerDialog(); say('The Export to P6 dialog is open: it checks the version before you download it.'); return;
  }
  if (a.kind === 'save_version') {
    set('accepted');
    Promise.resolve(app.projSaveOpen()).then(async (r) => {
      say(r ? 'Saved. Ask "what changed since last update" once the next update is in.' : 'Nothing was saved (the reason is on screen).', !r);
      if (r && a.rebaseline) { await new Promise((res) => app.setState((s: any) => s, res)); const m = await HANDLERS.baseline(app, '', factsOf(app), {}); if (m) app.agentPush(m); } // WF-T12: a closed period offers the rebaseline, its own Accept
    }, bestEffort('chat: save version'));
    return;
  }
  if (a.kind === 'log_events') return logEvents(app, a.events, set, say);
  if (a.kind === 'ct_patch') return import('./claimsApp.ts').then((m) => m.ctPatch(app, a, set, say)); // WF-T11: notice periods / entries / key dates into the Contract tab record
  if (a.kind === 'plan_fix') { // WF-T17: a calendar or activity codes from the chat, one commit (re-solved, one undo step)
    if (!canEditNow(app)) { say(`Not applied: ${cannotEditReason()}. Nothing changed.`, true); return; }
    const r = app.wsCommit(applyPlanOp(app.project, a.fix), prop.summary);
    if (!r || !r.ok) { say(`Not applied: ${(r && r.error) || 'the schedule could not be changed'}. Nothing changed.`, true); return; }
    set('accepted'); say(`${prop.summary}: applied and re-scheduled. Undo takes it back.`); return;
  }
  if (a.kind === 'open_template') { set('accepted'); return import('./planApp.ts').then((m) => m.openTemplate(app, a)).then((t: string) => say(t), (e: unknown) => { set('pending'); say(`Not opened: ${(e instanceof Error && e.message) || String(e)}. Nothing was created.`, true); }); } // WF-T17: a template preview opens as a new project
  if (a.kind === 'baseline') {
    const r = app.wsCommit(withNamedBaseline(app.project, 'project', { code: a.code, version: a.ver, storage: 'local' }), 'Set baseline');
    if (!r || !r.ok) { say(`Not set: ${(r && r.error) || 'the schedule could not be changed'}. Nothing changed.`, true); return; }
    set('accepted'); say(`${a.label} is now the baseline. Undo takes it back.`);
  }
}

// WF-T10: the delay events read from the paperwork go into the delay event log (the TIA event library the EoT letter reads) in one write and
// one undo step (state/history.js histSide): Undo removes exactly these events, Redo puts them back. An id taken since the proposal gets the next free one.
async function logEvents(app: Record<string, any>, list: ReadonlyArray<Record<string, any>> | null | undefined, set: (s: string) => void, say: (t: string, w?: boolean) => void): Promise<void> {
  if (!canEditNow(app)) { say(`Not logged: ${cannotEditReason()}. Nothing changed.`, true); return; }
  let st: Record<string, any>; try { st = (await import('../analysis/forensics/stores.ts')).tiaStoreFor(app.analysisCtx(app.renderVals())); } catch (e) { bestEffort('chat: delay event log')(e); say('Not logged: the delay event log cannot be opened here. Nothing changed.', true); return; }
  const { nextEventId } = await import('../analysis/forensics/tia.js'), have: Array<Record<string, any>> = st.events() || [], add: Array<Record<string, any>> = [];
  for (const ev of list || []) { if (have.some((e) => e.from && ev.from && e.from.file === ev.from.file && e.from.quote === ev.from.quote)) continue; add.push({ ...ev, id: [...have, ...add].some((e) => e.id === ev.id) ? nextEventId([...have, ...add]) : ev.id }); }
  if (!add.length) { set('accepted'); say('These events are already in the delay event log (Forensics · TIA). Nothing changed.'); return; }
  const ids = add.map((e) => e.id), without = () => (st.events() || []).filter((e: any) => !ids.includes(e.id));
  if (!st.saveEvents([...have, ...add])) { say('Not logged: the version is read-only or storage is full. Nothing changed.', true); return; }
  if (app.histSide) app.histSide('Accept', { undo: () => st.saveEvents(without()), redo: () => st.saveEvents([...without(), ...add]) });
  set('accepted');
  say(`Logged ${ids.join(', ')} in the delay event log (Forensics · TIA): ${add.map((e) => `${e.id} ${e.title}${e.date ? ' (' + dmy(e.date) + ')' : ''}`).join('; ')}. Undo takes ${ids.length === 1 ? 'it' : 'them'} back as one step. "Draft the EoT notice letter" cites the latest event.`);
}

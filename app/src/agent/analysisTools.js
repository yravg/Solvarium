// F39 agent tools for the analysis areas. Every answer cites its source (module, revision, run
// settings) and carries a reference chip to the screen it came from. Edits come back as proposals
// and are never applied here. Every answer carries a record (T-61-04) and every proposal with a
// schedule passes the logic guards (T-61-08) before it is offered.
// env: { schedule (agent/scheduleApi.js), project, meta{name,rev,dataDate,startDate}, parity, F (pack.facts), sim (pack.simFacts),
//        crash [{id,maxCutWd,slope}] (Time–Cost inputs), monthly (forensics runPeriod result or null),
//        isDemo, demo (RIVERSIDE) }
import { crashLeastCost, trace } from '../analysis/reports/pack.js';
import { isoAdd, dmy } from '../analysis/reports/portfolio.js';
import { MONTHLY, TIA_FOOT, EOT_REGISTER } from '../analysis/forensics/demo.js';
import { DEMO_SSI, DEMO_PROPOSED } from '../analysis/risk/demo.js';
import { registerTotals } from '../analysis/forensics/eot.js';
import { MODULES } from '../analysis/reports/collect.js';
import { diffRevisions, CAT_LABEL } from '../analysis/forensics/diff.js';
import { runGuards, guardFindings } from '../analysis/quality/integrity.js';
import { proposeCleanse, applyProposals } from '../analysis/quality/cleanse.js';
import { expandTemplate } from '../analysis/risk/uncertainty.js';
import { proposeRisks, validateRisk, acceptProposal, CATEGORIES as RISK_CATEGORIES } from '../analysis/risk/register.js';
import { scopeLessons, lessonLine } from './brain.js';
import { docRisks, kbFacts } from './docRisks.js';
import { buildGrounding } from './models.js';
import { cpaHelp } from '../cpa/help.js';

// T-61-06: one intent per delivered module (phases 4 to 9). The schedule-changing ones come first so
// "cleanse to lift the quality score" is a cleanse, not a quality read-out.
export const ANALYSIS_INTENTS = [
  // CPA-030: a question about a CPA add-in (why / how ... fragnet, tie-in, field sheet, refused row) is help, never an edit; "fragnet: ..." stays the action
  { key: 'cpahelp', module: 'Add-ins · Help', re: /^\s*(?:why|how|what|when|which|can|does|do|is)\b(?![^?]*:)[^?]*\b(?:fragnet|tie[- ]?ins?|tied|field (?:progress|sheet)|progress sheet|refused rows?|eot notice)\b/i },
  // T-39-10: the 'Fix open ends' preset runs the cleanse open-end and lead rules, so it lands as a cleanse proposal
  { key: 'openends', module: 'Assurance · Cleanse', re: /\bfix\s+(?:the\s+)?(?:open\s+ends?|housekeeping)\b/i },
  { key: 'cleanse', module: 'Assurance · Cleanse', re: /\bcleanse\b|clean up the (?:schedule|logic)/i },
  // WF-T03: an EoT / TIA question that is not a summary runs the fragnet engine too (it asks for the event when the question gives none);
  // "summarise the delay analysis" / "EoT register" / "TIA result" stay the saved-findings read-out ('forensic' below)
  { key: 'fragnet', module: 'Forensics · TIA', re: /\bfragnet|^(?!.*\b(?:summar\w*|register|findings?|half[- ]step|reports?|results?|windows?)\b).*\b(?:eot|tia|extension of time|time[- ]impact|entitle(?:ment|d)?)\b/i },
  { key: 'uncertainty', module: 'Risk · Uncertainty', re: /uncertainty|three[- ]point (?:ranges?|template)/i },
  // US-RR01: AI-assisted risk identification. "risk drivers" stays the Exposure read-out (riskdrivers below).
  { key: 'risks', module: 'Risk · Register', re: /\bidentify\s+(?:the\s+|any\s+|new\s+|possible\s+)?risks?\b(?!\s+drivers?)|\brisk\s+identification\b|\bpropose\s+(?:new\s+)?risks?\b|\bwhat\s+(?:could|might)\s+go\s+wrong\b/i },
  { key: 'progress', module: 'Projects · Progress', re: /(?:record(?:ing)?|update|apply|commit) progress|progress (?:update|round)/i },
  { key: 'diff', module: 'Forensics · Compare', re: /forensic diff|\bdiff\b|what changed|compare (?:update|rev)/i },
  { key: 'guards', module: 'Assurance · Logic guards', re: /logic (?:check|guard)s?|\bloops?\b/i },
  { key: 'forensic', module: 'Forensics · Delay analysis', re: /\btia\b|half[- ]step|\beot\b|extension of time|delay analysis|delay claims?|forensic (?:findings?|summary|result)/i },
  { key: 'report', module: 'Reports · Pack', re: /report pack|narrative|which reports|ready (?:to|for) (?:report|issue)|issue (?:the )?report/i },
  { key: 'monthly', module: 'Reports · Monthly', re: /\bmonthly\b|this month'?s? (?:metrics|report)|spi\s?\(?t\)?|month[- ]end/i },
  { key: 'riskdrivers', module: 'Risk · Exposure', re: /risk drivers?|top drivers?|tornado|criticality|biggest risks?|what puts the finish at risk/i },
  { key: 'pdate', module: 'Risk · Monte Carlo', re: /\bp\s?(50|80|90)\b|confidence|probabilit/i },
  { key: 'costcurve', module: 'Time–Cost · Curve', re: /cost curve|time\W{0,3}cost|least[- ]duration|cost of (?:finishing|recover)|what does (?:it|acceleration) cost/i },
  { key: 'crash', module: 'Time–Cost · Crash', re: /\bcrash|least[- ]cost|compress/i },
  // T-28-11: the health scorecard composite, cited with the version and data date it was read from
  { key: 'health', module: 'Assurance · Scorecard', re: /\bhealth\s+(?:score|scorecard|report)\b|\bscorecard\b/i },
  { key: 'quality', module: 'Assurance · DCMA', re: /\bscore\b|quality|dcma/i },
  { key: 'trace', module: 'Reports · Trace', re: /\btrace\b|why\b.*\b([A-Z]+\d+)\b|what drives|driving/i },
];
export const detectAnalysisIntent = (q) => (ANALYSIS_INTENTS.find(i => i.re.test(q)) || {}).key || null;
const MODULE = Object.fromEntries(ANALYSIS_INTENTS.map(i => [i.key, i.module]));
// Presets: one question per module; the Agent tab lists them as the Analysis group.
export const ANALYSIS_PRESETS = [
  { key: 'pdate', label: 'P80 finish', q: 'What is the P80 finish?' },
  { key: 'quality', label: 'Quality score', q: 'What is the schedule quality score?' },
  { key: 'health', label: 'Health score', q: 'What is the health score?' },
  { key: 'guards', label: 'Logic guards', q: 'Run the logic checks' },
  { key: 'diff', label: 'Forensic diff', q: 'Run a forensic diff of the last two revisions' },
  { key: 'monthly', label: 'Monthly metrics', q: 'Show the monthly metrics' },
  { key: 'trace', label: 'Trace an activity', q: 'Trace {act}' },
  { key: 'riskdrivers', label: 'Risk drivers', q: 'What are the top risk drivers?' },
  { key: 'forensic', label: 'Delay analysis', q: 'Summarise the delay analysis' },
  { key: 'costcurve', label: 'Cost curve', q: 'What does the time-cost curve say?' },
  { key: 'report', label: 'Report pack', q: 'Which reports are ready for the pack?' },
  { key: 'crash', label: 'Crash to least cost', q: 'Crash to least cost' },
  { key: 'cleanse', label: 'Cleanse', q: 'Cleanse the schedule' },
  { key: 'openends', label: 'Fix open ends', q: 'Fix open ends' },
  { key: 'uncertainty', label: 'Uncertainty template', q: 'Apply the uncertainty template' },
  { key: 'risks', label: 'Identify risks', q: 'Identify risks' },
  { key: 'fragnet', label: 'Insert a fragnet', q: 'Insert a fragnet for the latest delay event' },
  { key: 'cpahelp', label: 'Add-in help', q: 'Why is the fragnet tied to the predecessors?' },
  { key: 'progress', label: 'Record progress', q: 'Record progress for this period' },
];
export const presetQuestion = (pr, project) => pr.q.replace('{act}', ((project && project.activities.find(a => a.dur > 0)) || {}).id || 'A1');

const parityNote = (p) => (p && p.state === 'passed' ? 'parity passed' : 'parity not passed');

// F43 read-out of one measured period (same shape for the demo MONTHLY and runPeriod)
const MONTHLY_KEYS = ['spit', 'neg', 'crit', 'fin', 'score'];
const fmtMetric = (m) => (m.v == null ? '—' : m.kind === 'date' ? dmy(m.v) : m.kind === 'x2' ? m.v.toFixed(2) : m.kind === 'score' ? m.v.toFixed(1) : String(m.v));
function monthlyAnswer(run, rev, parity) {
  const T = run.this, period = run.periods[run.at];
  const parts = MONTHLY_KEYS.map(k => T.metrics.find(m => m.key === k)).filter(Boolean).map(m => m.label + ' ' + fmtMetric(m));
  return { text: [`${period.label} (${T.cur} against ${T.base}): `, { b: parts.join(' · ') }, '.'], meta: `Monthly · ${run.periods.length} periods · ${rev} · ${parity}`, ref: { to: ['reports', 'monthly'], label: 'Reports · Monthly · ' + period.label } };
}

const DEMO = {
  monthly: (q, env) => monthlyAnswer(MONTHLY, env.demo.rev, 'parity passed'),
  pdate: (q, env) => ({ text: ['The P80 finish is ', { b: env.demo.risk.p80 }, '.'], meta: `scenario Base · 5,000 iterations · seed 42 · ${env.demo.rev} · parity passed`, ref: { to: ['risk', 'results'], label: 'Risk · Simulation results · ' + env.demo.rev } }),
  riskdrivers: (q, env) => ({ text: ['Top risk drivers: ', { b: DEMO_SSI.slice(0, 3).map(r => r[0].split(' ')[0] + ' ' + Math.round(r[2] * 100) + '%').join(' · ') }, ' of the finish variance.'], meta: `Monte Carlo · 5,000 iterations · seed 42 · ${env.demo.rev} · parity passed`, ref: { to: ['risk', 'exposure'], label: 'Risk · Exposure · ' + env.demo.rev }, ids: DEMO_SSI.slice(0, 3).map(r => r[0].split(' ')[0]) }),
  forensic: (q, env) => ({ text: ['M060 slipped ', { b: '+5 wd' }, ` (2 from progress, 3 from revisions); the TIA explains ${TIA_FOOT.explained} of ${TIA_FOOT.observed} wd, and the EoT register holds ${EOT_REGISTER.milestones.reduce((s, m) => s + m.claims.length, 0)} claims.`], meta: `Half-step · TIA · EoT register · ${env.demo.rev}`, ref: { to: ['forensics', 'halfstep'], label: 'Forensics · Half-step · ' + env.demo.rev } }),
  costcurve: (q, env) => ({ text: ['Least-cost finish ', { b: env.demo.timeCost.leastCost }, `, least-duration finish ${env.demo.timeCost.leastDuration}, ${env.demo.timeCost.crashCandidates} crash candidates.`], meta: `Time–Cost · ${env.demo.rev}`, ref: { to: ['timecost', 'crash'], label: 'Time–Cost · Crash · ' + env.demo.rev } }),
  report: (q, env) => ({ text: ['All ', { b: MODULES.length + ' of ' + MODULES.length + ' analyses' }, ' are saved for this revision; the narrative is ready for review.'], meta: `Reports · ${env.demo.rev}`, ref: { to: ['reports', 'reports'], label: 'Reports · ' + env.demo.rev } }),
  crash: (q, env) => ({
    proposal: {
      title: 'Crash to least cost', cuts: [{ id: 'A1220', name: 'MEP second fix', wd: 2 }, { id: 'A1230', name: 'Fit-out', wd: 1 }, { id: 'A1260', name: 'Commissioning', wd: 1 }],
      summary: ['Finish 06/12 → ', { b: '02/12/2024 17:00' }, ' (−4 wd) · least-cost step 4 of 7 · cost at step from '], placeholder: 'placeholder rate', demo: true,
    },
    ref: { to: ['timecost', 'crash'], label: 'Time–Cost · step log · ' + env.demo.rev },
  }),
  quality: (q, env) => ({ text: ['Schedule quality scores ', { b: String(env.demo.quality.score) }, ` (${env.demo.quality.level}): ${env.demo.quality.dcma.pass} checks pass, ${env.demo.quality.dcma.warn} warn, ${env.demo.quality.dcma.fail} fail.`], meta: `DCMA 14 · ${env.demo.rev} · parity passed`, ref: { to: ['assurance', 'quality'], label: 'Assurance · Quality · ' + env.demo.rev } }),
  trace: (q, env) => ({ text: ['A1220 MEP second fix drives the most: ', { b: '1 check failed, 1 of 5 wd slip, 38% of exposure' }, '.'], meta: `Trace · ${env.demo.rev}`, ref: { to: ['reports', 'trace'], label: 'Reports · Trace · A1220' }, traceId: 'A1220' }),
  diff: (q, env) => ({ text: ['rev 06 → rev 07: ', { b: '14 changes' }, ' (2 red flags): 6 durations, 4 relationships, 3 progress, 1 calendar.'], meta: `Compare · MIP 3.3 · ${env.demo.rev}`, ref: { to: ['forensics', 'compare'], label: 'Forensics · Compare · rev 06 → rev 07' }, ids: ['A1220', 'A1230', 'A1190'] }),
  guards: (q, env) => ({ text: ['Logic guards: ', { b: 'no loops' }, ', 2 warnings (1 open end, 1 out-of-sequence).'], meta: `Logic guards · ${env.demo.rev}`, ref: { to: ['assurance', 'quality'], label: 'Assurance · Quality · ' + env.demo.rev }, ids: ['A1240', 'A1190'] }),
  // Mock edits (T-61-02): the demo shows each proposal kind; nothing can be accepted on demo data.
  openends: (q, env) => DEMO.cleanse(q, env),
  cleanse: (q, env) => mock('Cleanse', [['A1240', 'External works', 'open end', '—', 'link to A1290, FS 0'], ['A1100', 'Slab curing', 'lag', 'FS+7', 'insert A1100-L Wait · 7 wd']], 'Finish 06/12 → ', '06/12/2024 17:00', ' (0 wd) · 2 cleanse fixes', ['assurance', 'cleanse']),
  fragnet: (q, env) => mock('Insert fragnet', [['EV-03', 'Late steel delivery', 'fragnet', '—', '8 wd before A1120']], 'Finish 06/12 → ', '16/12/2024 17:00', ' (+8 wd) · TIA prospective', ['forensics', 'tia']),
  risks: (q, env) => ({ text: ['Identified ', { b: DEMO_PROPOSED.length + ' risk proposals' }, ` from the schedule structure (${DEMO_PROPOSED.map(r => r.kind).join(', ')}). `, RISK_RULES_ONLY], meta: `Risk · Register · ${env.demo.rev} · deterministic (rules + lessons) · parity passed`, ref: RISK_REF, ids: [...new Set(DEMO_PROPOSED.flatMap(r => r.acts))] }),
  uncertainty: (q, env) => mock('Uncertainty template', [['A1050', 'Piling', 'range', '9 wd', 'O 8.1 · ML 9 · P 12.6'], ['A1120', 'Steel erection', 'range', '9 wd', 'O 8.1 · ML 9 · P 12.6']], 'Deterministic finish 06/12 → ', '06/12/2024 17:00', ' (0 wd) · O 90% · P 140%', ['risk', 'inputs']),
  progress: (q, env) => mock('Record progress', [['A1190', 'Plastering & linings', '% complete', '40%', '75%'], ['A1220', 'MEP second fix', 'actual start', '—', '14/10/2024']], 'Finish 06/12 → ', '04/12/2024 17:00', ' (−2 wd) · data date 15/10/2024', ['projects', 'portfolio']),
};
function mock(title, rows, pre, fin, post, to) {
  return { proposal: { title, rows: rows.map(([id, name, what, before, after]) => ({ id, name, what, before, after })), summary: [pre, { b: fin }, post], demo: true }, ref: { to, label: MODULE_LABEL(to) + ' · demo' } };
}
const MODULE_LABEL = (to) => to.map(x => x[0].toUpperCase() + x.slice(1)).join(' · ');

// Answer states (T-61-03): state 'unavailable' when the analysis cannot answer yet (the text says what to run first);
// state 'parity-fail' when the open revision failed the P6 parity check (the answer stands, with a warning);
// a crash proposal carries basis { rev, makespan } and expires when the open revision or its finish moves.
const na = (key, text, ref) => ({ key, state: 'unavailable', text, ...(ref ? { ref } : {}) });
export function answerAnalysis(q, env) { return finishAnswer(q, answerCore(q, env), env); }
function finishAnswer(q, a0, env) {
  const a = a0 && guardProposal(withRecord(q, a0, env));
  if (!a || env.isDemo || a.state === 'unavailable' || !env.parity || env.parity.state !== 'failed') return a;
  const n = env.parity.mismatches;
  return { ...a, state: 'parity-fail', warn: `Parity failed on ${env.meta.rev}${n ? ' (' + n + ' mismatches)' : ''}: check the figures against P6 before quoting them.` };
}
// T-61-04 answer record: what every answer cites. parity is 'pass' | 'fail' | 'not checked'.
export const parityOf = (env) => (env.isDemo ? 'pass' : !env.parity || !env.parity.state ? 'not checked' : env.parity.state === 'passed' ? 'pass' : env.parity.state === 'failed' ? 'fail' : 'not checked');
const boldOf = (parts) => ((parts || []).find(x => x && typeof x === 'object' && x.b) || {}).b || null;
export function withRecord(q, a, env) {
  const P = a.proposal;
  const ids = a.ids || (a.traceId ? [a.traceId] : P ? (P.cuts || P.rows || []).map(c => c.id) : []);
  const meta = env.isDemo ? { rev: env.demo.rev, dataDate: env.demo.dataDate } : env.meta || {};
  return { ...a, record: { v: 1, key: a.key, module: MODULE[a.key], q, rev: meta.rev || '—', dataDate: meta.dataDate || '—', parity: parityOf(env), ids: [...new Set(ids)].slice(0, 10), headline: a.state === 'unavailable' ? null : boldOf(a.text) || (P ? boldOf(P.summary) : null), state: a.state || 'ok', demo: !!env.isDemo } };
}
// T-61-08 logic guard: a proposal that would leave a loop in the schedule is never offered; other guard
// findings are counted on the proposal so the card can say so.
export function guardProposal(a) {
  if (!a || !a.proposal || !a.proposal.project) return a;
  const g = runGuards(a.proposal.project);
  if (g.loops.length) return { key: a.key, record: { ...a.record, state: 'blocked' }, state: 'blocked', text: ['The proposal would create a logic loop (', { b: [...g.loops[0], g.loops[0][0]].join(' → ') }, '), so it is not offered.'], ref: a.ref };
  const warnings = guardFindings(g).filter(f => f.status === 'Warning').length;
  return { ...a, proposal: { ...a.proposal, guard: { loops: 0, warnings } } };
}
// AGT-001: the chat hands over the typed schedule API (env.schedule, agent/scheduleApi.js); the Reports screen hands over the engine
const solve = (env, project = env.project) => env.schedule.cpm(project);
const finishOf = (env, project, meta) => { const c = solve(env, project); return c.ok ? { t: c.makespan, label: dmy(isoAdd(meta.startDate, Math.max(0, c.makespan - 1))) } : null; };
// Pick the two revisions a question names ("Update 3 against Update 4"), else the last two.
export function pickRevisions(q, revs) {
  const named = [...String(q).matchAll(/\b(update|rev(?:ision)?)\s*0*(\d+)/gi)].map(m => revs.find(r => new RegExp('\\b' + m[1].slice(0, 3) + '\\w*\\s*0*' + m[2] + '\\b', 'i').test(r.label || '')) || m[0]);
  if (named.length >= 2) return named.slice(0, 2);
  return revs.slice(-2);
}

// A proposal made on another revision, or on a schedule whose finish has since moved, is expired: never accept it.
export function proposalExpired(proposal, env) {
  const b = proposal && proposal.basis;
  if (!b || !env.project) return null;
  if (b.rev !== env.meta.rev) return `Made on ${b.rev}; ${env.meta.rev} is open now. Ask again.`;
  const c = solve(env);
  return c.ok && c.makespan !== b.makespan ? 'The schedule changed since this proposal. Ask again.' : null;
}
// T-28-11: the scorecard composite the Scorecard screen shows (env.sc, same model), cited with version and data date.
function healthAnswer(env) {
  const key = 'health', m = env.sc;
  const meta = env.isDemo ? { rev: env.demo.rev, dataDate: env.demo.dataDate } : env.meta || {};
  const ref = { to: ['assurance', 'scorecard'], label: 'Assurance · Scorecard · ' + meta.rev };
  if (!m || m.empty) return { key, text: ['Open a project with activities first; the scorecard has nothing to score.'], ref };
  if (m.blocked) return { key, text: ['Not scored: the logic loops. Break the loop, then ask again.'], ref };
  const c = m.counts, n = m.cards.length;
  return {
    key, ids: [...new Set(m.cards.filter(k => k.result === 'fail').flatMap(k => k.ids || []))],
    text: ['The health scorecard reads ', { b: `${m.score == null ? '—' : m.score.toFixed(1)} · ${m.maturity ? m.maturity.code + ' ' + m.maturity.name : 'not rated'}` }, `: ${c.pass} of ${n} headline checks pass, ${c.warn} warn, ${c.fail} fail. ${m.narrative.head}`],
    meta: `Scorecard · ${meta.rev} · DD ${meta.dataDate} · ${env.isDemo ? 'parity passed' : parityNote(env.parity)}`, ref,
  };
}
// Answer one analysis question. Returns null when the message is not an analysis question.
function answerCore(q, env) {
  const key = detectAnalysisIntent(q);
  if (!key) return null;
  if (key === 'health') return healthAnswer(env);
  if (key === 'cpahelp') { // CPA-030 / CPA-031: the add-in help pages with numbered sources, else a Community post draft the person previews
    const h = cpaHelp({ question: q });
    if (h.answered) return { key, text: [h.answer + ' ', ...h.sources.flatMap((s, i) => [{ b: '[' + (i + 1) + ']' }, ' ' + s.title + (i < h.sources.length - 1 ? ' · ' : '')])], meta: 'Add-in help · ' + h.sources.map(s => s.plugin).filter((x, i, a) => a.indexOf(x) === i).join(', ') };
    return { key, text: ['No help page answers this. A Community post is drafted for ', { b: h.post.channel }, ': "' + h.post.title + '". Nothing is posted until you press Send in Community.'], post: h.post };
  }
  if (env.isDemo) return { key, ...DEMO[key](q, env) };
  const { meta, F, sim } = env;
  if (!env.project) return { key, text: ['Open a project first.'] };
  const p = env.project;
  if (key === 'diff') {
    const revs = env.revs || [];
    if (revs.length < 2) return na(key, ['Only one version (', { b: meta.rev }, ') of this project is saved, so there is nothing to compare yet. Say "save version" to save the open schedule as a version (you Accept it), or import the next update file in Projects; then ask again.'], { to: ['projects', 'home'], label: 'Projects · Save a version' });
    const [A, B] = pickRevisions(q, revs);
    const miss = [A, B].find(r => typeof r === 'string');
    if (miss) return na(key, ['No saved revision is called ', { b: miss }, '. Saved: ' + revs.map(r => r.label).join(', ') + '.'], { to: ['forensics', 'compare'], label: 'Forensics · Compare' });
    let d; try { d = diffRevisions(A, B); } catch (e) { return { key, text: ['Cannot compare: ' + e.message] }; }
    const top = Object.entries(d.counts).filter(([, n]) => n).sort((x, y) => y[1] - x[1]).slice(0, 4).map(([c, n]) => n + ' ' + CAT_LABEL[c].toLowerCase());
    return { key, text: [`${d.base} → ${d.compare}: `, { b: d.total + ' changes' }, ` (${d.redFlags} red flags)${top.length ? ': ' + top.join(', ') : ''}.`], meta: `Compare · ${d.mip} · ${d.base} → ${d.compare} · ${parityNote(env.parity)}`, ref: { to: ['forensics', 'compare'], label: `Forensics · Compare · ${d.base} → ${d.compare}` }, ids: d.changedIds };
  }
  if (key === 'guards') {
    const f = guardFindings(runGuards(p)), loops = f.filter(x => x.status === 'Blocked'), warn = f.length - loops.length;
    const by = {}; for (const x of f) if (x.status === 'Warning') by[x.guard] = (by[x.guard] || 0) + 1;
    return { key, text: ['Logic guards: ', { b: loops.length ? loops.length + ' loop' + (loops.length > 1 ? 's' : '') + ' (scoring blocked)' : 'no loops' }, `, ${warn} warning${warn === 1 ? '' : 's'}${warn ? ' (' + Object.entries(by).map(([k, n]) => n + ' ' + k).join(', ') + ')' : ''}.`], meta: `Logic guards · ${meta.rev} · ${parityNote(env.parity)}`, ref: { to: ['assurance', 'quality'], label: 'Assurance · Quality · ' + meta.rev }, ids: f.flatMap(x => x.ids) };
  }
  if (key === 'risks') return riskAnswer(env, identifyRisks({ ...env, facts: env.facts || kbFacts() }), null);
  if (key === 'cleanse' || key === 'openends') {
    const only = key === 'openends', title = only ? 'Fix open ends' : 'Cleanse';
    const cpm = solve(env, p);
    if (!cpm.ok) return { key, text: ['The schedule does not solve: ' + cpm.error] };
    const { props } = proposeCleanse(p, cpm, { startDate: meta.startDate, rules: only ? new Set(['open', 'leads']) : undefined });
    if (!props.length) return { key, text: [only ? 'No open ends or leads to fix: schedule housekeeping looks clean.' : 'Nothing to cleanse: no open ends, leads, long lags, hard constraints, high float or long durations.'], ref: { to: ['assurance', 'cleanse'], label: 'Assurance · Cleanse' } };
    const np = applyProposals(p, props).project, b = finishOf(env, p, meta), a = finishOf(env, np, meta);
    if (!a) return { key, text: ['The cleansed schedule does not solve; review the fixes one by one in Cleanse.'], ref: { to: ['assurance', 'cleanse'], label: 'Assurance · Cleanse' } };
    return { key, proposal: { title, rows: props.map(x => ({ id: x.title.split(' ')[0], name: x.title, what: x.tag, before: '', after: x.detail })), summary: [`Finish ${b.label} → `, { b: a.label + ' 17:00' }, ` (${a.t - b.t >= 0 ? '+' : '−'}${Math.abs(a.t - b.t)} d) · ${props.length} cleanse fixes`], project: np, props, basis: { rev: meta.rev, makespan: b.t } }, ref: { to: ['assurance', 'cleanse'], label: 'Assurance · Cleanse · ' + meta.rev } };
  }
  if (key === 'uncertainty') {
    const ranges = expandTemplate(p), ids = Object.keys(ranges);
    if (!ids.length) return na(key, ['No activity is long enough for the uncertainty template (3 wd or more, not complete). Enter ranges by hand in Risk · Inputs.'], { to: ['risk', 'inputs'], label: 'Risk · Inputs' });
    const b = finishOf(env, p, meta);
    const byId = new Map(p.activities.map(x => [x.id, x]));
    return { key, proposal: { title: 'Uncertainty template', review: true, ranges, rows: ids.map(id => ({ id, name: byId.get(id).name, what: 'range', before: ranges[id].ml + ' wd', after: `O ${ranges[id].o} · ML ${ranges[id].ml} · P ${ranges[id].p}` })), summary: ['Deterministic finish stays ', { b: (b ? b.label : '—') + ' 17:00' }, ` · ${ids.length} ranges · O 90% · P 140%`] }, ref: { to: ['risk', 'inputs'], label: 'Risk · Inputs · ' + meta.rev } };
  }
  if (env.live) return { key, ...env.live };
  // reached only when analysisLive.js cannot load (single-file build offline)
  if (key === 'fragnet' || key === 'progress') return na(key, ['Open ' + MODULE[key] + ' first.'], { to: key < 'g' ? ['forensics', 'tia'] : ['projects', 'portfolio'], label: MODULE[key] });
  if (key === 'pdate') {
    if (!sim) return na(key, ['No simulation has run on ', { b: meta.rev }, '; run one before quoting P-dates.'], { to: ['risk', 'results'], label: 'Risk · Simulation results' });
    const m = /p\s?(50|90)/i.exec(q); const lvl = m ? 'p' + m[1] : 'p80';
    return { key, text: [`The ${lvl.toUpperCase()} finish is `, { b: sim[lvl] }, '.'], meta: `${sim.stamp.mode === 'post' ? 'post-mitigation' : 'scenario Base'} · ${sim.iterations.toLocaleString('en-GB')} iterations · seed ${sim.seed} · ${meta.rev} · ${parityNote(env.parity)}`, ref: { to: ['risk', 'results'], label: 'Risk · Simulation results · ' + meta.rev } };
  }
  if (key === 'monthly') {
    if (!env.monthly) return na(key, ['Fewer than two versions of this project are saved, so there is no period to measure yet. Say "save version" to save the open schedule as a version (you Accept it), or import the next month\'s update file in Projects; then ask again.'], { to: ['reports', 'monthly'], label: 'Reports · Monthly' });
    if (env.monthly.error) return { key, text: ['Could not measure this period: ' + env.monthly.error] };
    return { key, ...monthlyAnswer(env.monthly, meta.rev, parityNote(env.parity)) };
  }
  if (key === 'quality') {
    if (!F || !F.ok) return { key, text: ['The schedule does not solve: ' + (F && F.error)] };
    return { key, text: ['Schedule quality scores ', { b: String(F.score) }, `: ${F.sum.pass} of ${F.findings.length} DCMA checks pass, ${F.sum.warn} warn, ${F.sum.fail} fail.`], meta: `DCMA · ${meta.rev} · ${parityNote(env.parity)}`, ref: { to: ['assurance', 'quality'], label: 'Assurance · Quality · ' + meta.rev } };
  }
  if (key === 'trace') {
    const id = (/\b([A-Z]+\d+)\b/.exec(q) || [])[1];
    const t = id && F && F.ok ? trace(env.project, meta, F, sim, id) : null;
    if (!t) return { key, text: ['Name an activity ID to trace, for example "trace ', { b: (env.project.activities.find(a => a.dur > 0) || {}).id || 'A1' }, '".'] };
    return { key, text: [`${t.id} ${t.name}: `, { b: `${t.checks} checks failed${t.slipWd != null ? ', ' + t.slipWd + ' wd slip' : ''}${t.share != null ? ', ' + Math.round(t.share * 100) + '% criticality share' : ''}` }, '.'], meta: `Trace · ${meta.rev}`, ref: { to: ['reports', 'trace'], label: 'Reports · Trace · ' + t.id }, traceId: t.id };
  }
  if (key === 'riskdrivers') {
    if (!sim || !sim.crit.length) return na(key, ['No simulation has run on ', { b: meta.rev }, '; run one to rank the risk drivers.'], { to: ['risk', 'results'], label: 'Risk · Simulation results' });
    const top = sim.crit.filter(([, v]) => v > 0).slice(0, 5), by = new Map(p.activities.map(x => [x.id, x]));
    return { key, ids: top.map(([id]) => id), text: ['Most often critical: ', { b: top.map(([id, v]) => id + ' ' + Math.round(v * 100) + '%').join(' · ') || 'none' }, top.length ? ' (' + top.map(([id]) => (by.get(id) || {}).name).filter(Boolean).slice(0, 3).join(', ') + ').' : '.'], meta: `Monte Carlo · ${sim.iterations.toLocaleString('en-GB')} iterations · seed ${sim.seed} · ${meta.rev} · ${parityNote(env.parity)}`, ref: { to: ['risk', 'exposure'], label: 'Risk · Exposure · ' + meta.rev } };
  }
  if (key === 'forensic' || key === 'report') {
    const fnd = env.findings;
    if (!fnd) return na(key, ['Save this project as a version in Projects, then run the analyses, before asking for a summary.'], { to: ['projects', 'home'], label: 'Projects · Save a version' });
    if (key === 'report') return { key, text: [fnd.found.length ? 'Saved for the pack: ' : 'Nothing is saved yet for the pack. ', { b: fnd.found.map(f => f.module).join(', ') || 'no analyses' }, fnd.missing.length ? `; not run: ${fnd.missing.join(', ')}.` : '.'], meta: `Reports · ${meta.rev} · ${parityNote(env.parity)}`, ref: { to: ['reports', 'reports'], label: 'Reports · ' + meta.rev } };
    const lines = fnd.found.filter(f => f.module !== 'Monte Carlo').flatMap(f => f.lines.map(l => l.text));
    const tot = env.eot ? registerTotals(env.eot) : null;
    if (!lines.length && !(tot && tot.claims)) return na(key, ['No half-step, TIA or EoT result is saved on ', { b: meta.rev }, '. Run one in Forensics first.'], { to: ['forensics', 'halfstep'], label: 'Forensics · Half-step' });
    return { key, text: [{ b: lines.length + ' saved finding' + (lines.length === 1 ? '' : 's') }, ': ' + lines.join(' ') + (tot && tot.claims ? ` EoT register: ${tot.claims} claims, ${tot.claimed} wd claimed, ${tot.awarded} wd awarded.` : '')], meta: `Forensics · ${meta.rev} · ${parityNote(env.parity)}`, ref: { to: ['forensics', 'halfstep'], label: 'Forensics · Half-step · ' + meta.rev } };
  }
  if (key === 'costcurve') {
    const cr = (env.crash || []).filter(c => c.slope != null && c.maxCutWd > 0);
    if (!cr.length) return na(key, ['Crash slopes are not set for this project. Enter crash limits and cost slopes in Time–Cost first.'], { to: ['timecost', 'crash'], label: 'Time–Cost · Crash' });
    const r = crashLeastCost({ solveCPM: (q) => solve(env, q) }, p, cr);
    if (!r.ok) return { key, text: ['Cannot read the curve: ' + r.error] };
    const d = (t) => dmy(isoAdd(meta.startDate, Math.max(0, t - 1)));
    return { key, ids: r.cuts.map(c => c.id), text: [`Finish ${d(r.before)}; the full crash reaches `, { b: d(r.after) + ' (−' + (r.before - r.after) + ' d)' }, ` for ${Math.round(r.cost * 10) / 10} in ${r.steps.length} steps.`], meta: `Time–Cost · ${meta.rev} · ${parityNote(env.parity)}`, ref: { to: ['timecost', 'crash'], label: 'Time–Cost · Crash · ' + meta.rev } };
  }
  // crash
  const crash = (env.crash || []).filter(c => c.slope != null && c.maxCutWd > 0);
  if (!crash.length) return na(key, ['Crash slopes are not set for this project. Enter crash limits and cost slopes in Time–Cost before asking for a least-cost crash.'], { to: ['timecost', 'crash'], label: 'Time–Cost · Crash' });
  const r = crashLeastCost({ solveCPM: (q) => solve(env, q) }, env.project, crash);
  if (!r.ok) return { key, text: ['Cannot crash: ' + r.error] };
  if (!r.steps.length) return { key, text: ['No crashable activity on the critical path shortens the finish.'], ref: { to: ['timecost', 'crash'], label: 'Time–Cost · Crash' } };
  const d = (t) => dmy(isoAdd(meta.startDate, Math.max(0, t - 1)));
  return {
    key, proposal: { title: 'Crash to least cost', cuts: r.cuts, summary: [`Finish ${d(r.before)} → `, { b: d(r.after) + ' 17:00' }, ` (−${r.before - r.after} d) · ${r.steps.length} least-cost steps · cost ${Math.round(r.cost * 10) / 10}`], project: r.project, basis: { rev: meta.rev, makespan: r.before } },
    ref: { to: ['timecost', 'crash'], label: 'Time–Cost · step log · ' + meta.rev },
  };
}

// T-61-05 / T-61-10: analysis answers are saved as lessons (kind 'analysis', with their record) so the
// knowledge network links them to their activities and module. The next run of the same analysis on
// the same project is compared with the latest earlier one.
export function analysisLesson(tag, record, session = null) {
  return { kind: 'analysis', project: tag.project, version: tag.version || record.rev, session, request: record.q, summary: record.module + ' · ' + (record.headline || record.state),
    impact: record.headline || record.state, record, nodes: [...record.ids.map(id => 'a:' + tag.project + '/' + id), 'n:' + record.module.toLowerCase()] };
}
export const earlierRuns = (lessons, project, key) => lessons.filter(l => l.kind === 'analysis' && l.project === project && l.record && l.record.key === key && l.record.headline);
export function compareEarlier(record, earlier) {
  const e = earlier[earlier.length - 1];
  if (!e || !record.headline) return null;
  const when = new Date(e.when).toISOString().slice(0, 10);
  const same = e.record.headline === record.headline && e.record.rev === record.rev;
  return { lesson: e, text: same ? `Same as the earlier run on ${when} (${e.record.rev}).` : `Earlier run on ${when} (${e.record.rev}): ${e.record.headline} → now ${record.headline} (${record.rev}).` };
}

// ---------------------------------------------------------------- Risk · identification (US-RR01, 'Identify risks')
// Three layers, strongest first: (a) the rule generators of the register (proposeRisks: 16 structural conditions),
// (b) history on the same scope (accepted lessons, earlier register decisions across versions, DCMA and drag findings),
// (c) when a model provider is connected, extra rows and rewordings the model proposes. The model never writes
// anything: its reply is parsed and checked by rules (activities must exist, probability a fraction 0..1,
// O <= ML <= P) and every row stays a proposal until the planner accepts it (acceptRiskRows, the only write path,
// which the Register's Accept uses). With no model the result is deterministic: same schedule, lessons and history
// give the same rows in the same order.
// env: the analysis env plus optional { lessons (brain list), projectCode, riskHistory [{ version, rows, decided }],
//      register (open rows of this version), decided ({ text: 'accepted' | 'rejected' } this session), sim, brain }
export const RISK_RULES_ONLY = 'Deterministic: structural rules and earlier lessons only; no model is connected.';
const RISK_REF = { to: ['risk', 'register'], label: 'Open in Register' };
export const RISK_MODEL_KIND = 'model suggestion';
export const RISK_MODEL_MAX = 5;
const MODEL_DEFAULT = { category: 'Schedule logic', prob: 25, o: 1, ml: 3, p: 6 }; // editable placeholders, like the rule rows
const clip = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
const overlap = (a, b) => (a || []).some(x => (b || []).includes(x));
const figuresOk = (r) => Number.isFinite(r.prob) && r.prob >= 0 && r.prob <= 100 && [r.o, r.ml, r.p].every(Number.isFinite) && r.o >= 0 && r.o <= r.ml && r.ml <= r.p;

// → { ok, rows, rule, lessons, cpm } | { ok: false, error }. Pure: reads the schedule and the history, writes nothing.
export function identifyRisks(env) {
  const p = env.project;
  const cpm = env.cpm || solve(env, p);
  if (!cpm.ok) return { ok: false, error: cpm.error };
  const res = env.sim && env.sim.crit ? { crit: Object.fromEntries(env.sim.crit) } : null;
  const base = proposeRisks(p, cpm, res);
  const code = env.projectCode || (env.meta && env.meta.code) || (env.meta && env.meta.name) || '';
  const byId = new Map(p.activities.map(a => [a.id, a]));
  // DCMA and drag findings the agent already grounds on: the register's own DCMA / drag proposals name the activities
  const grounded = new Map();
  for (const r of base) if (r.kind === 'drag' || r.kind === 'DCMA') for (const id of r.acts) grounded.set(id, [...(grounded.get(id) || []), { kind: r.kind === 'drag' ? 'drag' : 'dcma', label: r.title }]);
  const hist = [...(env.riskHistory || []), ...(env.decided ? [{ version: (env.meta && env.meta.rev) || 'this session', rows: [], decided: env.decided }] : [])];
  const lessonsAll = env.lessons || [];
  const seen = new Map();
  const rows = base.map((r, i) => {
    const evidence = [{ kind: 'structure', label: r.kind }];
    for (const id of r.acts) for (const g of grounded.get(id) || []) if (!(g.label === r.title) && !evidence.some(e => e.label === g.label)) evidence.push(g);
    const ls = scopeLessons(lessonsAll, { code, activities: r.acts.map(id => byId.get(id)).filter(Boolean) });
    for (const l of ls) { evidence.push({ kind: 'lesson', id: l.id, session: l.session || null, label: lessonLine(l) }); seen.set(l.id, l); }
    let accepted = 0, rejected = false, suggest = null;
    for (const h of hist) {
      for (const d of (h.rows || [])) {
        if (d.source !== r.kind || !overlap(d.acts, r.acts) || !(d.status === 'accepted' || d.status === 'closed')) continue;
        accepted++;
        evidence.push({ kind: 'decision', label: `Accepted before as ${d.id} in ${h.version}${d.status === 'closed' ? ' (closed)' : ''}` });
        if (figuresOk(d)) suggest = { source: 'history', prob: d.prob, o: d.o, ml: d.ml, p: d.p, note: `figures settled on ${d.id} in ${h.version}` };
      }
      if (h.decided && h.decided[r.text] === 'rejected') { rejected = true; evidence.push({ kind: 'decision', label: `Rejected in ${h.version}` }); }
    }
    const inReg = (env.register || []).find(d => d.status !== 'closed' && d.source === r.kind && overlap(d.acts, r.acts));
    const state = inReg ? 'in-register' : rejected ? 'rejected-before' : 'new';
    const weight = (inReg ? -50 : rejected ? -100 : 0) + 2 * ls.length + 2 * accepted + evidence.filter(e => e.kind === 'drag' || e.kind === 'dcma').length;
    return { ...r, origin: 'rule', status: 'proposed', state, ...(inReg ? { inRegister: inReg.id } : {}), evidence, ...(suggest ? { suggest } : {}), weight, i };
  }).sort((a, b) => b.weight - a.weight || a.i - b.i).map(({ i, ...r }) => r);
  // (d) risks stated in the documents of the knowledge base (docRisks): creates and register updates, each estimate cited, unknown ones as questions
  const doc = docRisks(env.facts, { project: p, register: env.register || [] });
  return { ok: true, rows: [...rows, ...doc.rows], rule: rows.length, lessons: [...seen.values()], cpm, ...(doc.rows.length ? { questions: doc.questions } : {}) };
}

// Model reply → checked rows. text = the model's reply (JSON object, optionally fenced). Never throws; what the rules
// refuse is listed in `refused` with the reason, the planner sees the count. toolArgs (a propose_edits call) never
// reach the register: that tool changes the schedule, not the register.
export function checkRiskFigures(f) {
  const prob = Number(f.probability), o = Number(f.optimistic), ml = Number(f.most_likely), p = Number(f.pessimistic);
  if (f.probability == null && f.optimistic == null && f.most_likely == null && f.pessimistic == null) return { absent: true };
  if (!Number.isFinite(prob) || prob < 0 || prob > 1) return { why: 'probability must be a fraction between 0 and 1' };
  if (![o, ml, p].every(Number.isFinite) || o < 0) return { why: 'impact must be zero or more working days' };
  if (!(o <= ml && ml <= p)) return { why: 'impact needs O ≤ ML ≤ P' };
  return { figures: { prob: Math.round(prob * 1000) / 10, o: Math.round(o), ml: Math.round(ml), p: Math.round(p) } };
}
const jsonOf = (t) => {
  const s = String(t || ''), fence = /```(?:json)?\s*([\s\S]*?)```/.exec(s), body = fence ? fence[1] : s, i = body.indexOf('{'), j = body.lastIndexOf('}');
  if (i < 0 || j < i) return null;
  try { return JSON.parse(body.slice(i, j + 1)); } catch { return null; }
};
export function parseModelRisks(text, project, ruleRows) {
  const out = { rows: [], wording: {}, refused: [], unreadable: false };
  const j = jsonOf(text);
  if (!j || typeof j !== 'object') { out.unreadable = true; return out; }
  const live = new Map(project.activities.filter(a => a.status !== 'Complete').map(a => [a.id.toLowerCase(), a.id]));
  const list = Array.isArray(j.risks) ? j.risks : [];
  list.slice(0, 3 * RISK_MODEL_MAX).forEach((m, k) => {
    const tag = 'M-' + String(out.rows.length + 1).padStart(2, '0');
    m = m && typeof m === 'object' ? m : {};
    const title = clip(m.title, 120), body = clip(m.text || m.description, 400);
    const acts = [...new Set((Array.isArray(m.activity_ids) ? m.activity_ids : []).map(x => live.get(String(x).toLowerCase())).filter(Boolean))];
    if (!title) { out.refused.push({ what: 'row ' + (k + 1), why: 'no title' }); return; }
    if (!acts.length) { out.refused.push({ what: title, why: 'names no activity of this schedule' }); return; }
    const dup = ruleRows.find(r => r.title.toLowerCase() === title.toLowerCase() || (r.acts.length === acts.length && r.acts.every(a => acts.includes(a)) && r.kind !== 'drag'));
    if (dup) { out.refused.push({ what: title, why: 'repeats ' + dup.id }); return; }
    if (out.rows.some(r => r.title.toLowerCase() === title.toLowerCase())) { out.refused.push({ what: title, why: 'repeated' }); return; }
    if (out.rows.length >= RISK_MODEL_MAX) { out.refused.push({ what: title, why: `more than ${RISK_MODEL_MAX} model rows` }); return; }
    const cat = RISK_CATEGORIES.find(c => c.toLowerCase() === String(m.category || '').toLowerCase());
    const fig = checkRiskFigures(m);
    if (fig.why) out.refused.push({ what: title, why: fig.why + ' (figures not shown)' });
    out.rows.push({
      id: tag, origin: 'model', kind: RISK_MODEL_KIND, ...MODEL_DEFAULT, category: cat || MODEL_DEFAULT.category, title, text: body || title, acts, status: 'proposed', state: 'new',
      evidence: [{ kind: 'model', label: RISK_MODEL_KIND }], ...(fig.figures ? { suggest: { source: 'model', ...fig.figures, note: 'suggested by the model, not applied' } } : {}), weight: 0,
    });
  });
  for (const w of Array.isArray(j.rewrites) ? j.rewrites : []) {
    const r = w && ruleRows.find(x => x.id === w.id);
    if (!r) continue;
    const title = clip(w.title, 120) || r.title, body = clip(w.text, 400) || r.text;
    if (title === r.title && body === r.text) continue;
    const kept = r.acts.filter(id => (r.title + ' ' + r.text).includes(id));
    const lost = kept.filter(id => !(title + ' ' + body).includes(id));
    if (lost.length) { out.refused.push({ what: r.id, why: 'rewording dropped ' + lost.join(', ') }); continue; }
    out.wording[r.id] = { title, text: body };
  }
  return out;
}

// What the model is told: the shared grounding, the rule-based rows it must not repeat, and the reply contract.
export function riskBrief(env, res) {
  const g = buildGrounding({ project: env.project, message: 'Identify risks', projectCode: env.projectCode || '', brain: env.brain || null, lessons: res.lessons.slice(0, 5), cpm: res.cpm });
  const have = res.rows.map(r => `${r.id} | ${r.kind} | ${r.acts.join(' ')} | ${r.title}${r.evidence.length > 1 ? ' | ' + r.evidence.slice(1).map(e => e.label).join('; ') : ''}`).join('\n');
  return g.system + '\n\n' + [
    '--- TASK: RISK IDENTIFICATION ---',
    'Identify ADDITIONAL schedule risks for the risk register. Reply with ONE JSON object and nothing else:',
    '{"risks":[{"title":"...","text":"...","activity_ids":["A7"],"category":"Resource","probability":0.3,"optimistic":1,"most_likely":3,"pessimistic":7}],"rewrites":[{"id":"P-01","title":"...","text":"..."}]}',
    `Rules: at most ${RISK_MODEL_MAX} risks; activity_ids only from ACTIVITIES; probability is a fraction from 0 to 1; impact in working days with optimistic <= most_likely <= pessimistic; figures are suggestions the planner may overrule; do not repeat a RULE-BASED PROPOSAL; a rewrite only rephrases a proposal and must keep its activity ids.`,
    'You cannot edit the register or the schedule. Every row is a proposal the planner accepts or rejects.',
    '--- RULE-BASED PROPOSALS ---', have || '(none)',
  ].join('\n');
}

const stateTag = { 'in-register': 'already in the register', 'rejected-before': 'rejected before', new: 'proposed' };
const figLine = (r) => `${r.prob}% · O/ML/P ${r.o}/${r.ml}/${r.p} wd${r.suggest ? ` · suggested ${r.suggest.prob}% · ${r.suggest.o}/${r.suggest.ml}/${r.suggest.p} wd (${r.suggest.source === 'model' ? 'model' : 'history'}, not applied)` : ''}`;
const rowLine = (r) => `- **${r.id}** ${r.wording ? r.wording.title + ' (reworded; original: ' + r.title + ')' : r.title} (${r.acts.join(', ')}) · ${stateTag[r.state] || r.state} · ${figLine(r)} · ${r.origin === 'model' ? RISK_MODEL_KIND : 'rule: ' + r.kind}${r.evidence.filter(e => e.kind === 'drag' || e.kind === 'dcma').map(e => ' · also: ' + e.label).join('')}${r.evidence.filter(e => e.kind === 'lesson').length ? ` · ${r.evidence.filter(e => e.kind === 'lesson').length} earlier lesson${r.evidence.filter(e => e.kind === 'lesson').length > 1 ? 's' : ''}` : ''}${r.evidence.filter(e => e.kind === 'decision').map(e => ' · ' + e.label.toLowerCase()).join('')}`;

// model = null (deterministic) | { name, rows, wording, refused, unreadable, error }
function riskAnswer(env, res, model) {
  const key = 'risks', meta = env.isDemo ? { rev: env.demo.rev, dataDate: env.demo.dataDate } : env.meta || {};
  if (!res.ok) return { key, text: ['The schedule does not solve: ' + res.error] };
  const rows = [...res.rows.map(r => (model && model.wording[r.id] ? { ...r, wording: model.wording[r.id] } : r)), ...(model ? model.rows : [])];
  const mode = model && !model.error ? 'rules + lessons + model' : 'deterministic (rules + lessons)';
  const metaLine = `Risk · Register · ${meta.rev || '—'} · DD ${meta.dataDate || '—'} · ${mode} · ${parityNote(env.parity)}`;
  if (!rows.length) return { key, text: ['No risk proposals: no structural condition (near-critical float, constraints, resources, open ends, large lags and the rest) was found on ', { b: meta.rev || 'this revision' }, '. ', model && !model.error ? 'The model proposed nothing the rules accept. ' : RISK_RULES_ONLY], meta: metaLine, ref: RISK_REF, risks: { ...res, rows, model, deterministic: !(model && !model.error) } };
  const ruleRows = rows.filter(r => r.origin === 'rule'), modelRows = rows.filter(r => r.origin === 'model'), docRows = rows.filter(r => r.origin === 'document'), nUpd = docRows.filter(r => r.state === 'update').length, asks = res.questions || [];
  const shown = [...ruleRows.slice(0, Math.max(3, 8 - modelRows.length)), ...modelRows, ...docRows], earlier = res.lessons.slice(0, 5);
  const nIn = rows.filter(r => r.state === 'in-register').length, nRej = rows.filter(r => r.state === 'rejected-before').length;
  const notes = [];
  if (model && model.error) notes.push(`Model unavailable (${model.error}); the deterministic result is shown.`);
  else if (model) {
    notes.push(`Model ${model.name || ''} added ${model.rows.length} row${model.rows.length === 1 ? '' : 's'} and reworded ${Object.keys(model.wording).length}; its figures are suggestions, checked by rules (O ≤ ML ≤ P, probability 0–1), and nothing is applied until you accept.`.replace('Model  ', 'Model '));
    if (model.unreadable) notes.push('The model reply could not be read, so nothing from it is shown.');
    if (model.refused.length) notes.push(`Refused by the rules (${model.refused.length}): ${model.refused.slice(0, 4).map(x => `${x.what} — ${x.why}`).join('; ')}.`);
  } else notes.push(RISK_RULES_ONLY);
  const text = ['Identified ', { b: rows.length + ' risk proposal' + (rows.length === 1 ? '' : 's') }, `: ${rows.filter(r => r.origin === 'rule').length} from the schedule structure${docRows.length ? `, ${docRows.length - nUpd} from documents${nUpd ? `, ${nUpd} register update${nUpd === 1 ? '' : 's'}` : ''}` : ''}${model && !model.error ? `, ${model.rows.length} from the model` : ''}${earlier.length ? `, ${earlier.length} earlier lesson${earlier.length === 1 ? '' : 's'} on this scope` : ''}${nIn ? `; ${nIn} already in the register` : ''}${nRej ? `; ${nRej} rejected before` : ''}.\n\n`,
    shown.map(r => (r.origin === 'document' ? `- **${r.id}** ${r.text}` : rowLine(r))).join('\n'), rows.length > shown.length ? `\n- … ${rows.length - shown.length} more in the Register` : '',
    asks.length ? `\n\nQuestions (${asks.length}), not guessed:\n` + asks.map(q => '- ' + q.text).join('\n') : '',
    earlier.length ? '\n\nEarlier on this scope:\n' + earlier.map(l => '- ' + lessonLine(l)).join('\n') : '',
    '\n\n' + notes.join(' '), '\n\nFigures are editable placeholders. Nothing enters the register until you Accept a row there.'];
  return { key, text, meta: metaLine, ref: RISK_REF, ids: [...new Set(rows.flatMap(r => r.acts))], risks: { ...res, rows, model, deterministic: !(model && !model.error) } };
}

// Model-assisted answer: the deterministic answer first, then one model call (ask(system, messages) → { toolArgs, text },
// e.g. modelStore.chat bound to the ready provider). A failing or unreadable model leaves the deterministic rows.
export async function answerRisksWithModel(q, env, ask, name = '') {
  const a = answerAnalysis(q, env);
  if (!a || a.key !== 'risks' || !a.risks || !a.risks.ok || typeof ask !== 'function' || env.isDemo) return a;
  const res = a.risks;
  let model;
  try {
    const out = await ask(riskBrief(env, res), [{ role: 'user', content: q }]);
    model = { name, ...parseModelRisks(out && out.text, env.project, res.rows), error: null, ignoredToolCall: !!(out && out.toolArgs) };
  } catch (e) { model = { name, rows: [], wording: {}, refused: [], unreadable: false, error: String((e && e.message) || e).slice(0, 120) }; }
  return finishAnswer(q, riskAnswer(env, res, model), env);
}

// The only write path: turns chosen proposal rows into register rows (the Register's Accept does the same through
// acceptProposal). Suggested figures and the model's wording apply only for the ids named in useSuggested / useWording.
// → { register, accepted: [new ids], refused: [{ id, error }] }; the input register is not modified.
export function acceptRiskRows(register, rows, { actIds = null, useSuggested = [], useWording = [] } = {}) {
  let reg = register; const accepted = [], refused = [];
  for (const r of rows) {
    const q = { ...r };
    if (r.suggest && useSuggested.includes(r.id)) Object.assign(q, { prob: r.suggest.prob, o: r.suggest.o, ml: r.suggest.ml, p: r.suggest.p });
    if (r.wording && useWording.includes(r.id)) Object.assign(q, { title: r.wording.title, text: r.wording.text });
    const next = acceptProposal(reg, q), row = next[next.length - 1], err = validateRisk(row, actIds);
    if (err) { refused.push({ id: r.id, error: err }); continue; }
    reg = next; accepted.push(row.id);
  }
  return { register: reg, accepted, refused };
}

// Register rows of the other saved versions of this project, in version order, for the history layer. api = the Projects
// store ({ loadRecords(cid, kind) }), cutoffs = [{ id, label }]; skip = the open version (its rows are env.register).
export function riskHistoryFrom(api, cutoffs, { skip = null } = {}) {
  return (cutoffs || []).filter(c => c.id !== skip).map(c => {
    let rows = []; try { rows = (api && api.loadRecords(c.id, 'risk')) || []; } catch { rows = []; }
    return { version: c.label || String(c.id), rows };
  });
}

// Eval cases for the analysis tools (run by test:agent on the demo env).
export const ANALYSIS_EVAL = [
  { q: 'What is the P80 finish?', key: 'pdate' },
  { q: 'Crash to least cost', key: 'crash' },
  { q: 'What is the schedule quality score?', key: 'quality' },
  { q: 'Trace A1220', key: 'trace' },
  { q: 'Show the monthly metrics', key: 'monthly' },
  { q: 'Run a forensic diff of Update 3 against Update 4', key: 'diff' },
  { q: 'Run the logic checks', key: 'guards' },
  { q: 'Cleanse the schedule to lift the quality score', key: 'cleanse' },
  { q: 'Apply the uncertainty template', key: 'uncertainty' },
  { q: 'Identify risks', key: 'risks' },
  { q: 'What could go wrong with this schedule?', key: 'risks' },
  { q: 'Insert a fragnet for EV-03', key: 'fragnet' },
  { q: 'What are the top risk drivers?', key: 'riskdrivers' },
  { q: 'Summarise the TIA and half-step results', key: 'forensic' },
  { q: 'Which reports are ready for the pack?', key: 'report' },
  { q: 'What does the time-cost curve say?', key: 'costcurve' },
  { q: 'Record progress for this period', key: 'progress' },
  { q: 'Add 3 days lag after every #Piling activity', key: null },
];

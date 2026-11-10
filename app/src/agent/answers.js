// WF-T03 "answer, do not point": plain questions on the open schedule get the number or the analysis in the thread, with where it came from,
// instead of the generic help or "open screen X". This file is the pure part: the route table and the answer texts. The app glue (reading the
// open schedule, the saved versions, the earned value) is agent/answersApp.js, loaded on demand by state/agentChat.js agentSend.
//
// Contract
//   ANSWER_ROUTES  [{ key, tool, test(msg) -> bool }]   checked in order, the first match wins. `tool` is the agent/tiers.js tool the turn gates on.
//   routeAnswer(msg) -> route key | null                 pure, wording only; the glue may still return null (nothing to answer from)
//   examplesFor(project, cpm) -> [string]                help / fallback examples with ids of the OPEN project (never fixed ids)
//   reviewText / evmText / updateText / cpChangeText / varianceText -> markdown   each takes the facts the glue read; numbers are never computed here
//                                                                                beyond counting and sorting what it is given
// Adding a route (for example wf-drafts' "draft the weekly email"): add one row to ANSWER_ROUTES (key, tool, test), add one case to
// ANSWER_CASES in agent/evalset.js, and one handler under the same key in answersApp.js HANDLERS. Nothing else changes.
// Refusals: nothing throws; a question the route table does not know returns null.
import { parseLookahead } from '../analysis/lookahead/lookahead.js';
import { dmy } from '../analysis/forensics/rev.js';
import { draftIntent } from '../analysis/drafts/drafts.js';
import { PROGRESS_ROUTES } from './progressChat.js';
import { reviewIntent } from '../analysis/drafts/reviewDrafts.js';
import { CLAIM_ROUTES } from './claims.js';
import { FILE_ROUTES } from './filesChat.js';
import { PLAN_ROUTES } from './planChat.js';

const ASK_FOR = /^\s*(?:where\b(?!\s+(?:are|do|is|stand)\s+(?:we|our)\b)|how\s+(?:do|can|to)|which\s+(?:screen|window|tab|menu)|open)\b/i; // 'where are we / where is our' asks for the status, not the screen // a "where is / how do I" question is the catalogue's (HUB-021)
const EOT = /\b(?:eot|tia|extension\s+of\s+time|time[- ]impact|entitle(?:ment|d)?|delay\s+(?:event|claim|impact))\b/i;
const EOT_SUMMARY = /\b(?:summar\w*|register|findings?|half[- ]step|reports?|results?|windows?|log|letters?|minutes|site\s+instructions?|paperwork)\b/i;
// "etc" is an English word too: only the cost figure when it stands as a figure ("the ETC", "EAC and ETC", "ETC?")
const EVM = /\b(?:cpi|spi(?!\s?\(?t\b)|eac|bac|vac|tcpi|earned\s+value|cost\s+performance|schedule\s+performance\s+index|estimate\s+(?:at|to)\s+complet\w*)\b|(?:\bthe\s+|,\s*|\band\s+|^\s*)etc\b(?!\s*\.)|\b(?:cost|schedule)\s+(?:and|&)\s+(?:cost|schedule)\s+variance\b|\bwhy\s+is\s+(?:the\s+)?(?:cpi|spi|cost)\b|\bvariance\s+explanation\b|\bexplain\s+the\s+(?:cost|schedule)\s+variance\b/i;
const REVIEW = /^\s*(?:please\s+|can\s+you\s+|could\s+you\s+)?(?:analy[sz]e|review|assess|audit|check|look\s+(?:at|over))\b[^?.!]{0,30}\b(?:schedule|programme|program|project|plan|xer|file|update)\b|\bfirst\s+(?:review|look)\b|\breview\s+(?:of\s+)?(?:this|the|my)\s+(?:schedule|programme|plan)\b/i;
const REVIEW_NOT = /\b(?:dcma|logic|loops?|quality|health|float|resources?|baseline|cost|evm|delay|risks?)\b/i;
const CHANGED = /\bwhat(?:'s|\s+has|\s+have)?\s+changed\b|\bchanges?\s+since\b|\bsince\s+(?:the\s+)?(?:last|previous)\s+(?:update|month|period|week|version|revision|submission)\b|\bwhat\s+moved\b|\bwhy\s+did\s+the\s+finish\s+move\b/i;
const CP_CHANGE = /\bcritical\s+path\b[^?.!]{0,40}\b(?:change[sd]?|moved?|shift(?:ed)?|differ\w*)\b|\b(?:change[sd]?|moved?|shift(?:ed)?)\b[^?.!]{0,30}\bcritical\s+path\b|\b(?:joined|left)\s+the\s+critical\s+path\b/i;
const VARIANCE = /\bslipp(?:ed|ing|age)\b|\bvariance\b[^?.!]{0,25}\bbaseline\b|\b(?:against|vs\.?|versus|compared\s+(?:to|with))\s+(?:the\s+)?baseline\b|\bbehind\s+(?:the\s+)?baseline\b/i;
const CRIT_COUNT = /\bhow\s+many\b[^?.!]{0,30}\bcritical\b|\bnumber\s+of\s+critical\b|\bcount\s+(?:of\s+)?(?:the\s+)?critical\b/i;
const MILESTONE = /\bmilestones?\b[^?.!]{0,60}\b(?:finish|forecast|complete|completion|date)\b|\b(?:finish|forecast|completion|date)\b[^?.!]{0,40}\bmilestones?\b/i;
const FINISH = /\b(?:what|when)(?:'s|\s+is|\s+will\s+be)?\b[^?.!]{0,30}\b(?:project\s+|forecast\s+|planned\s+|current\s+|scheduled\s+)?(?:finish|completion|end)(?:\s+date)?\b|\bwhen\s+(?:do|does|will|are)\s+(?:we|the\s+(?:project|job|works?|schedule))\s+(?:finish|complete|end|be\s+(?:done|finished|complete))\b|\bforecast\s+finish\b/i;
const BASELINE = /\b(?:save|set|make|mark|keep|freeze|use)\b[^?.!]{0,30}\bas\s+(?:the\s+|a\s+|our\s+|new\s+)?baseline\b|\bset\s+(?:the\s+|a\s+)?baseline\b|\bbaseline\s+(?:it|this|now)\b/i;
const SAVE_VERSION = /^\s*(?:please\s+)?(?:save|keep|store|file)\b[^?.!]{0,25}\b(?:as\s+(?:a\s+|the\s+)?(?:new\s+|next\s+)?)?(?:version|update|revision)\b/i;
const EXPORT_XER = /\bexport\b[^?.!]{0,30}\b(?:xer|p6|primavera)\b|\b(?:save|download|write)\b[^?.!]{0,25}\b(?:as|to)\s+(?:an?\s+)?(?:xer|p6)\b/i;

export const ANSWER_ROUTES = [
  ...FILE_ROUTES, // WF-T18 (agent/filesChat.js): back to P6 with the round-trip check, print the Gantt, Excel look-ahead, .mpp, merge; first, so "print the Gantt" is not a draft
  // WF-T06: "write the weekly status email", "draft the EoT notice": a draft from the open schedule (agent/draftChat.js, Drafts F198); first, so
  // "milestone forecast table for the monthly report" is the table, not the milestone answer
  // WF-T12: also the monthly progress report, "review this update" (the review comments register), "answer these comments", "close the period"
  // and the baseline submission package (analysis/drafts/reviewDrafts.js reviewIntent, the same draft handler)
  { key: 'draft', tool: 'q', test: (m) => !!(reviewIntent(m) || draftIntent(m)) && !ASK_FOR.test(m) },
  // WF-T11: contract notices, key dates, chronology, concurrency, accelerate vs LDs, prolongation, their claim schedule (agent/claims.js); before
  // 'tia' and 'review', so "prolongation cost of the EoT" and "review their claim schedule" are these answers
  ...CLAIM_ROUTES,
  // an EoT / TIA question: with an event described it runs the fragnet engine, without one it asks for the missing pieces in one line
  { key: 'tia', tool: 'analysis', test: (m) => EOT.test(m) && !EOT_SUMMARY.test(m) && !ASK_FOR.test(m) && !/\bfragnet/i.test(m) }, // "fragnet: ..." keeps its own door (analysisTools)
  { key: 'export', tool: 'propose', test: (m) => EXPORT_XER.test(m) },
  { key: 'saveversion', tool: 'propose', test: (m) => SAVE_VERSION.test(m) && !/\bbaseline\b/i.test(m) },
  { key: 'baseline', tool: 'propose', test: (m) => BASELINE.test(m) && !/\?\s*$/.test(m) },
  ...PROGRESS_ROUTES, // WF-T13 (agent/progressChat.js): due but not reported, request sheets, rules of credit, data date move, out-of-sequence; before 'finish'
  { key: 'review', tool: 'q', test: (m) => REVIEW.test(m) && !REVIEW_NOT.test(m) },
  { key: 'evm', tool: 'q', test: (m) => EVM.test(m) && !ASK_FOR.test(m) },
  { key: 'lookahead', tool: 'q', test: (m) => !!parseLookahead(m) },
  { key: 'cpchange', tool: 'q', test: (m) => CP_CHANGE.test(m) && !/^\s*compare\b/i.test(m) },
  { key: 'changed', tool: 'q', test: (m) => CHANGED.test(m) },
  { key: 'milestone', tool: 'q', test: (m) => MILESTONE.test(m) },
  { key: 'variance', tool: 'q', test: (m) => VARIANCE.test(m) },
  { key: 'critcount', tool: 'q', test: (m) => CRIT_COUNT.test(m) },
  { key: 'finish', tool: 'q', test: (m) => FINISH.test(m) && !ASK_FOR.test(m) && !/\bstart\b|\bp\s?\d{2}\b|probabil|confiden/i.test(m) }, // a P80 finish is the risk answer
  ...PLAN_ROUTES, // WF-T17 (agent/planChat.js): pre-submission QA, lag / constraint fixes, driving path review, calendars, codes, crews, templates, new schedule
];
// "Open the look-ahead", "where is the TIA", "how do I export": a navigation request is the catalogue's (opens the window), never an answer route
export const routeAnswer = (msg) => { const m = String(msg || ''); if (ASK_FOR.test(m)) return null; return (ANSWER_ROUTES.find(r => r.test(m)) || {}).key || null; };
export const routeOf = (key) => ANSWER_ROUTES.find(r => r.key === key) || null;

// ------------------------------------------------------------------ help examples with the open project's ids
const isMs = (a) => a.dur === 0 && a.kind !== 'LOE' && a.kind !== 'WBS';
export function examplesFor(project, cpm) {
  const acts = (project && project.activities) || [];
  const work = acts.filter(a => a.dur > 0 && a.kind !== 'LOE' && a.kind !== 'WBS' && a.status !== 'Complete');
  const crit = cpm && cpm.critical instanceof Set ? work.find(a => cpm.critical.has(a.id)) : null;
  const a = crit || work[0], ms = acts.filter(isMs), m = cpm && cpm.F ? ms.slice().sort((x, y) => (cpm.F[y.id] || 0) - (cpm.F[x.id] || 0))[0] : ms[ms.length - 1];
  // the first example is an edit: agentSend quotes examples[0] when an edit needs a clearer scope
  return [a && `Double the duration of #${a.id}`, 'Analyze this schedule', m && `When does #${m.id} finish?`, a && `What is the total float of #${a.id}?`, 'How many activities are critical?', 'What is the finish date?', 'What is the CPI?', 'What changed since last update?',
    'Show the 3-week look-ahead', 'Which activities slipped against the baseline?', 'Run DCMA checks', 'Fix open ends', 'Level the schedule'].filter(Boolean);
}

// the construction demo's own examples (its WBS and codes), as state/agentChat.js agentExamples listed them
export const CONSTRUCTION_EXAMPLES = [
  'When is #Superstructure planned to start?',
  'Add inspection activity 5 days after #drainage activities',
  'Add 20% to the duration of all #Piling activities',
  'Productivity of all #Piling is down 20%',
  "I need to add an activity called 'Inspect equipment' to each child of the WBS #Construction. It takes 2 days, and goes between 'Bulk excavation' and 'Piling'.",
  'Why is the start of Excavation in Building 2 starting so late?',
  'Show the driving path',
  'Show me #Piling activities for next month',
  'What activities do I need to accelerate to get #A16 2 weeks earlier?',
  'Apply modes sample',
  'Compare critical path',
  'Export schedule summary PDF',
  'Show schedule summary',
  'Show schedule assurance',
  'Fix open ends',
  'Show critical path',
  'Run DCMA checks',
  'Level resources',
];

// ------------------------------------------------------------------ formatting
const n3 = (v) => (v == null || !Number.isFinite(+v) ? '—' : (+v).toFixed(3));
const sg = (n) => (n == null ? '—' : n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0');
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const list = (xs, n = 6) => xs.slice(0, n).join(', ') + (xs.length > n ? ` and ${xs.length - n} more` : '');
export const sourceLine = (what, f) => `Source: ${what} · ${f.rev || 'open schedule'} · data date ${f.dataDate || '—'}.`;

// ------------------------------------------------------------------ PLAN-01 first review
/** f: { name, rev, dataDate (dmy), size: { acts, milestones, rels, resources, complete, active }, critical: { ids, span, unit },
 *       finish (dmy), finishCd (calendar days from the data date), dcma: { label, score, pass, warn, fail, top: [{ status, title, text, ids }] } | { blocked }, openEnds } */
export function reviewText(f) {
  const s = f.size, c = f.critical, d = f.dcma;
  const chain = c.ids.length > 6 ? `${c.ids.slice(0, 3).join(' → ')} → … → ${c.ids.slice(-2).join(' → ')}` : c.ids.join(' → ');
  const issues = d && !d.blocked ? d.top.slice(0, 5).map((x, i) => `  ${i + 1}. ${x.status.toUpperCase()} ${x.title}: ${x.text}${x.ids.length ? ' (' + list(x.ids, 5) + ')' : ''}`) : [];
  const next = [];
  if (d && d.blocked) next.push('break the logic loop first (the Quality board lists it), then ask again');
  if (d && !d.blocked && d.top.some(x => /logic|open|successor|predecessor|lead/i.test(x.title))) next.push('say "fix open ends" for a repair proposal (Accept / Reject)');
  next.push('say "run DCMA checks" for the full table', 'say "show the 3-week look-ahead" for the coming work');
  if (f.versions < 2) next.push('save this schedule as a version so the next update can be compared ("what changed since last update")');
  return [
    `**First review of ${f.name || 'the open schedule'}** · read-only, nothing was changed`,
    `- **Size:** ${plural(s.acts, 'activity', 'activities')} (${plural(s.milestones, 'milestone')}), ${plural(s.rels, 'relationship')}, ${plural(s.resources, 'resource')}; ${s.complete} complete, ${s.active} in progress.`,
    d && d.blocked ? `- **Logic and DCMA:** not scored: the logic loops (${d.blocked}).`
      : `- **Logic and DCMA:** ${d.label} score ${d.score}/100: ${d.pass} pass · ${d.warn} warn · ${d.fail} fail.`,
    `- **Critical path:** ${plural(c.ids.length, 'activity', 'activities')}${c.ids.length ? ' (' + chain + ')' : ''}; length ${c.span} ${c.unit}.`,
    `- **Finish vs data date:** finish ${f.finish}, ${f.finishCd} calendar days after the data date ${f.dataDate}.`,
    issues.length ? `- **Top issues:**\n${issues.join('\n')}` : '- **Top issues:** none: every check passes.',
    `- **Next steps:** ${next.join('; ')}.`,
    '',
    sourceLine('CPM of the open schedule and the Validation checks (' + (d && d.label ? d.label : 'DCMA') + ')', f),
  ].join('\n');
}

// ------------------------------------------------------------------ CONTROL-01 / CONTROL-13 earned value
/** f: { ok, reason, ind (eva.js indicators), money (v -> text), basis, acts: [{ id, name, cv, sv, cpi, spi }], explain: bool, rev, dataDate, p (the open project: its ext.costReport is cited as the ACWP source) } */
export function evmText(f) {
  if (!f.ok) {
    const why = { 'no-cost': 'no activity carries a budget (no cost, no resource rate), so there is nothing to earn', 'baseline-unsolved': 'the baseline does not solve' }[f.reason] || f.reason;
    return `CPI, SPI and EAC cannot be computed on this schedule: ${why}. Load costs (an XER with costs, or rates on the resources) and ask again.\n\n` + sourceLine('Earned value (eva.js)', f);
  }
  const x = f.ind, m = f.money, lines = [];
  const noProgress = !(x.bcwp > 0);
  lines.push(`**Earned value at the data date ${f.dataDate}:** CPI **${n3(x.cpi)}** · SPI **${n3(x.spi)}** · EAC **${m(x.eac)}** · BAC ${m(x.bac)} · ETC ${x.eac == null || x.acwp == null ? '—' : m(x.eac - x.acwp)}.`);
  lines.push(`- BCWS (PV) ${m(x.bcws)} · BCWP (EV) ${m(x.bcwp)} · ACWP (AC) ${x.acwp == null ? '—' : m(x.acwp)} · CV ${x.cv == null ? '—' : m(x.cv)} · SV ${m(x.sv)} · VAC ${x.vac == null ? '—' : m(x.vac)} · TCPI ${n3(x.tcpi)}.`);
  if (noProgress) lines.push(x.bcws > 0 ? '- No progress is recorded at the data date, so nothing is earned yet: SPI is 0 until work is statused.' : '- Nothing is planned before the data date and no progress is recorded, so SPI is not defined yet.');
  if (x.noActual) lines.push('- No actual cost is loaded, so CPI, EAC, ETC and VAC are not available.' + (x.spi != null ? ' SPI and SV stand.' : ''));
  const cr = f.p && f.p.ext && f.p.ext.costReport; // WF-T08: the actual cost a cost report loaded in chat (agent/costActuals.js applyCostFix)
  if (cr && cr.file && !x.noActual) lines.push(`- **ACWP source:** cost report ${cr.file}${cr.sheet ? ' (sheet ' + cr.sheet + ')' : ''}, loaded in chat: ${plural(cr.rows || 0, 'row')}, ${m(cr.total)}; activities it does not name keep their own actual cost.`);
  const worst = (k) => f.acts.filter(a => a[k] != null && a[k] < 0).sort((a, b) => a[k] - b[k]);
  const cv = worst('cv'), sv = worst('sv'), n = f.explain ? 5 : 3;
  if (cv.length) lines.push(`- **Largest cost overruns (CV):** ${cv.slice(0, n).map(a => `${a.id} ${a.name} ${m(a.cv)}${a.cpi != null ? ' (CPI ' + n3(a.cpi) + ')' : ''}`).join(' · ')}.`);
  if (f.explain || !cv.length) if (sv.length) lines.push(`- **Largest schedule slips (SV):** ${sv.slice(0, n).map(a => `${a.id} ${a.name} ${m(a.sv)}${a.spi != null ? ' (SPI ' + n3(a.spi) + ')' : ''}`).join(' · ')}.`);
  if (f.explain) { // WF-T14 (CONTROL-13): the WBS that drive the CV (its activities' EV and AC summed, as eva.js sums a phase) and the cause the activities carry
    const by = new Map();
    for (const a of f.acts) { const o = by.get(a.phase) || by.set(a.phase, { name: a.phase || '(no WBS)', ev: 0, ac: 0 }).get(a.phase); o.ev += a.bcwp || 0; o.ac += a.acwp || 0; }
    const wbs = [...by.values()].filter(w => w.ac > 0 && w.ev - w.ac < 0).sort((a, b) => (a.ev - a.ac) - (b.ev - b.ac));
    if (wbs.length) lines.push(`- **Worst WBS by CV:** ${wbs.slice(0, 3).map(w => `${w.name} ${m(w.ev - w.ac)} (CPI ${n3(w.ev / w.ac)})`).join(' · ')}.`);
    const notes = (f.p && f.p.ext && f.p.ext.U04 && f.p.ext.U04.notes) || {}, last = (id) => { const l = notes[id] || []; const t = l.length ? String(l[l.length - 1].text || '').replace(/\s+/g, ' ').trim() : ''; return t.length > 140 ? t.slice(0, 139) + '…' : t; };
    if (cv.length) lines.push(`- **Cause fields** (activity notes, P6 notebooks): ${cv.slice(0, 3).map(a => `${a.id}: ${last(a.id) ? '"' + last(a.id) + '"' : 'none recorded'}`).join(' · ')}.`);
  }
  if (f.explain && (cv.length || sv.length)) lines.push(`- **For the narrative:** ${x.cpi != null && x.cpi < 1 ? `cost is over budget (CPI ${n3(x.cpi)}), driven most by ${cv.slice(0, 2).map(a => a.id).join(' and ') || '—'}` : 'cost is on or under budget'}; ${x.spi != null && x.spi < 1 ? `work is behind plan (SPI ${n3(x.spi)}), most on ${sv.slice(0, 2).map(a => a.id).join(' and ') || '—'}` : 'work is on or ahead of plan'}.`);
  lines.push('', `Basis: baseline ${f.basis}. ` + sourceLine('Earned value (eva.js, the Earned value window F46)', f));
  return lines.join('\n');
}
export const evmIds = (f) => (f.ok ? f.acts.filter(a => (a.cv != null && a.cv < 0) || (a.sv != null && a.sv < 0)).sort((a, b) => (a.cv ?? 0) - (b.cv ?? 0)).slice(0, 5).map(a => a.id) : []);

// ------------------------------------------------------------------ UPDATE-01 / UPDATE-07 the period update between the last two versions
/** u: periodUpdate.js runUpdate result; prev / cur: version labels (older -> newer); diff: { total, redFlags, top: [text] } | null */
export function updateText(u, prev, cur, diff, f) {
  return [`**What changed: ${prev} → ${cur}** (older → newer)`, ...u.narrative.map(s => '- ' + s),
    ...(diff ? [`- Compare: ${diff.total} changes (${diff.redFlags} red flags)${diff.top.length ? ': ' + diff.top.join(', ') : ''}.`] : []),
    '', sourceLine('Period update (agent/update/periodUpdate.js) on the saved versions ' + prev + ' and ' + cur, f)].join('\n');
}
export function cpChangeText(u, prev, cur, f) {
  const c = u.critical;
  return [`**Critical path: ${prev} → ${cur}** (older → newer)`,
    `- Joined the critical path: ${c.added.length ? list(c.added, 8) : 'none'}.`,
    `- Left the critical path (done or float gained): ${c.dropped.length ? list(c.dropped, 8) : 'none'}.`,
    `- Newly near-critical (float 1 to 5 working days): ${u.nearCritical.length ? list(u.nearCritical, 8) : 'none'}.`,
    `- Forecast finish ${u.finish.movePrev ? `moved ${sg(u.finish.movePrev)} working days` : 'unchanged'} since ${prev}.`,
    '', sourceLine('Period update (agent/update/periodUpdate.js) on the saved versions ' + prev + ' and ' + cur, f)].join('\n');
}
export const tooFewVersions = (n, label) => `${n ? `Only one version (${label}) of this project is saved` : 'This schedule is not saved as a project version yet'}, so there is nothing to compare yet. Accept below to save the open schedule as a version now, or import the next update file (Projects, Import a version file); then ask again.`;

// ------------------------------------------------------------------ UPDATE-05 variance against the baseline
/** v: asBuilt.js asPlannedAsBuilt result; baseLabel names the baseline and why it was picked */
export function varianceText(v, baseLabel, f, max = 10) {
  const c = v.completion, s = v.slipped;
  return [`**Variance against the baseline ${baseLabel}** → ${v.cur}`,
    `- Completion ${dmy(c.before)} → ${dmy(c.after)}: ${sg(c.wd)} working days (${sg(c.cd)} calendar days).`,
    `- ${s.length} of ${v.rows.length} activities finish later than the baseline${s.length ? ':' : '.'}`,
    ...s.slice(0, max).map(r => `  - ${r.id} ${r.name}: finish ${dmy(r.plannedFinish)} → ${dmy(r.builtFinish)}, ${sg(r.finishVar)} wd${r.state === 'actual' ? ' (actual)' : r.state === 'started' ? ' (started, forecast finish)' : ' (forecast)'}`),
    ...(s.length > max ? [`  - … ${s.length - max} more in As-planned vs as-built (F112).`] : []),
    '', sourceLine('As-planned vs as-built (analysis/forensics/asBuilt.js, AACE MIP 3.1 / 3.2)', f)].join('\n');
}

// ------------------------------------------------------------------ number answers: the chat's own query answer plus where it came from
export const withSource = (text, what, f) => `${text}\n\n${sourceLine(what, f)}`;
export const finishExtra = (f) => `Data date ${f.dataDate}; the finish is ${f.finishCd} calendar days after it.` + (f.baseFinish ? ` Baseline ${f.baseLabel} finish ${f.baseFinish} (${sg(f.baseWd)} working days).` : '');

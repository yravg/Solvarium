// WF-T12 drafts of the monthly report and the owner's-rep review cycle, beside the nine WF-T06 drafts (drafts.js): the full monthly progress
// report (CONTROL-02), the review comments register of a contractor's update (CONTROL-19, UPDATE-10), the response to the client's review
// comments (UPDATE-15, PLAN-19), the baseline submission package cover (PLAN-15) and the month-end close record (CONTROL-20). Same rules as
// drafts.js: every number carries a citation [n] to the calculation it came from (listed under "Sources"), what the schedule cannot know is
// a visible "[to fill: ...]", a fact it does not hold is named under "Not in the schedule". Pure, deterministic, nothing is sent.
//
// Contract: REVIEW_KINDS  [{ id, wf, title, formats }];  ALL_KINDS = [...drafts.js KINDS, ...REVIEW_KINDS];  anyKindOf(id) -> kind | null
// Contract: reviewIntent(text) -> REVIEW_KINDS id | null   (checked before drafts.js draftIntent: "monthly progress report" is the full report,
//   "the MPR schedule section" stays drafts.js 'mpr-section')
// Contract: reviewDraft(kind, facts, opts) -> { ok, value: { kind, title, text, formats, toFill, sources } } | { ok: false, code, error }
//   facts = facts.js draftFacts(...).value; opts per kind:
//     mpr               { risks?: [risk register rows] }   the 'mpr-section' draft extended with progress this period, changes, risks
//     review-register   { review?: review.js reviewRegister(...).value }
//     comment-response  { comments?: { file, sheet, rows: comments.js mapComments rows }, fixes?: { [no]: summary }, acts?: { [id]: actFact } }
//     period-close      { bac?: { base, cur, baseLabel } }
//     baseline-package  {}
//     risk-workshop     { candidates?: register.js proposeRisks rows of the open version, risks?: [risk register rows] }   WF-T16 (CLAIMS-16): the
//                       schedule's own risk conditions as a list for the workshop; probability, impact and owner are left to fill (the
//                       register.js figures are placeholders, not estimates). Without candidates it says how to get them (the chat fills them)
// Contract: actFacts(rev, ids) -> { [id]: { start, finish, tf, dur, status } }   dates as the screens print them (util/finishDay.js)
import { dcmaTally } from '../../agent/dcma.js';
import { KINDS, draft, draftIntent, fmtDate } from './drafts.ts';
import { HANDOVER_KIND } from './handover.ts';
import { MISSING } from './facts.ts';
import { prep, tfWd, isDone } from '../forensics/rev.ts';
import { isoAddDays } from '../../util/dates.ts';
import { finishDayOf } from '../../util/finishDay.js';
import { COMMENT_ASK } from './comments.ts';

export const REVIEW_KINDS: any = [
  { id: 'mpr', wf: 'CONTROL-02', title: 'Monthly progress report', formats: ['docx', 'pdf', 'pptx'] },
  { id: 'review-register', wf: 'CONTROL-19', title: 'Review comments register', formats: ['xlsx', 'docx'] },
  { id: 'comment-response', wf: 'UPDATE-15', title: 'Response to review comments', formats: ['xlsx', 'docx'] },
  { id: 'baseline-package', wf: 'PLAN-15', title: 'Baseline submission package', formats: ['docx', 'pdf'] },
  { id: 'period-close', wf: 'CONTROL-20', title: 'Month-end close record', formats: ['docx', 'xlsx'] },
  { id: 'risk-workshop', wf: 'CLAIMS-16', title: 'Risk workshop candidate list', formats: ['xlsx', 'docx'] }, // WF-T16
];
export const ALL_KINDS: any = [...KINDS, ...REVIEW_KINDS, HANDOVER_KIND];
export const anyKindOf: any = (id: any = undefined) => ALL_KINDS.find((k: any) => k.id === id) || null;
export const isReviewKind: any = (id: any = undefined) => REVIEW_KINDS.some((k: any) => k.id === id);

/** Source labels of the facts these drafts add, by key ({v} open version, {p} previous version). */
const MORE_SRC: Record<string, any> = {
  review: 'Review of {v} against {p} (analysis/drafts/review.js: forensic compare diff.js MIP 3.3, engine CPM float, period update, health checks)',
  risk: 'Risk register of {v} (Risk, Register, F26)',
  conditions: 'Risk conditions of the schedule {v}: engine CPM floats, links, durations, constraints, resources and DCMA checks (analysis/risk/register.js proposeRisks)',
  comments: 'Comment register {file}',
  acts: 'Engine CPM of {v}: dates, durations and total float of the activities each comment names',
  bac: 'Budget at completion from earned value (workspace/logic/eva.js evaCompute, F46): {b} and {v} each against itself',
};
const MORE_MISSING: Record<string, any> = { risk: 'No risk register is saved for this version: add the key risks in Risk, Register (F26).' };

// ---------------------------------------------------------------- wording
const INTENTS: any = [
  ['comment-response', (t: any = undefined) => COMMENT_ASK.test(t) || /\bwhich\s+comments\s+need\b/i.test(t) || /\bcomments?\b[^.?!]{0,40}\bschedule\s+changes?\b/i.test(t)],
  ['period-close', (t: any = undefined) => /\b(?:freeze|close|lock)\b[^.?!]{0,25}\b(?:month|period|update|cut-?off)\b|\bmonth[- ]end\s+close\b|\bperiod\s+close\b|\btutup\s+periode\b/i.test(t)],
  ['baseline-package', (t: any = undefined) => /\bcover\s+narrative\b/i.test(t) || /\bbaseline\b[^.?!]{0,30}\b(?:submission|package|submittal|approval)\b|\b(?:submission|submittal|approval)\s+package\b/i.test(t)],
  ['review-register', (t: any = undefined) => /\baccept\b[^.?!]{0,40}\bcomment\s+on\b/i.test(t) || /\bfirst\s+comment\b/i.test(t) || /\bwhat do i send back to them\b/i.test(t) || /\breview\b[^.?!]{0,40}\b(?:update|submission|resubmission|contractor'?s?)\b|\b(?:review\s+)?comments?\s+(?:register|log)\b|\bowner'?s?\s+review\b|\btinjau\w*\b[^.?!]{0,30}\bupdate\b/i.test(t)],
  ['mpr', (t: any = undefined) => draftIntent(t) === 'mpr-section' && !/\bsection\b|\bbagian\b/i.test(t)], // drafts.js reads it as an MPR request; the whole report unless a section is named
  ['risk-workshop', (t: any = undefined) => WORKSHOP.test(t)], // WF-T16: agent/riskChat.js routes the same wording without the word draft
];
const ASK_FOR: any = /^\s*(?:where|how\s+(?:do|can|to)|which\s+(?:screen|window|tab|menu)|open)\b/i;
export const WORKSHOP: any = /\bworkshop\b[^.?!]{0,60}\brisks?\b|\brisks?\b[^.?!]{0,60}\bworkshop\b|\bcandidate\s+risks?\b|\brisk\s+(?:candidates|long[- ]?list)\b|\blokakarya\s+risiko\b/i;
export function reviewIntent(text: any = undefined) {
  const t: any = String(text || '');
  if (!t.trim() || ASK_FOR.test(t)) return null;
  for (const [id, test] of INTENTS) if (test(t)) return id;
  return null;
}

// ---------------------------------------------------------------- writer (the drafts.js conventions; `seed` continues a base draft's numbering)
const cell: any = (v: any = undefined) => String(v == null ? '' : v).replace(/\|/g, '/').replace(/\r?\n/g, ' ');
const tableMd: any = (cols: any = undefined, rows: any = undefined) => ['| ' + cols.map(cell).join(' | ') + ' |', '|' + cols.map(() => '---').join('|') + '|', ...rows.map((r: any) => '| ' + cols.map((_: any = undefined, i: any = undefined) => cell(r[i])).join(' | ') + ' |')];
const plural: any = (n: any = undefined, one: any = undefined, many: any = undefined) => n + ' ' + (n === 1 ? one : many || one + 's');
const names: any = (xs: any = undefined, n: any = 6) => xs.slice(0, n).map((x: any) => x.name + ' (' + x.id + ')').join(', ') + (xs.length > n ? ' and ' + (xs.length - n) + ' more' : '');
const money: any = (x: any = undefined) => (x == null ? 'n/a' : (Math.round(x * 100) / 100).toLocaleString('en-US'));
const sg: any = (n: any = undefined) => (n == null ? 'n/a' : n > 0 ? '+' + n : String(n));

function writer(f: any = undefined, extra: any = {}, seed: any = { used: [] as any[], fills: [] as any[], notes: [] as any[] }) {
  const src: any = { ...f.src, ...extra }, used = seed.used.slice(), fills = seed.fills.slice(), miss: any[] = [], lines: any[] = [];
  return {
    lines,
    c: (k: any = undefined) => { let i: any = used.indexOf(k); if (i < 0) { used.push(k); i = used.length - 1; } return '[' + (i + 1) + ']'; },
    fill: (what: any = undefined) => { if (!fills.includes(what)) fills.push(what); return '[to fill: ' + what + ']'; },
    miss: (k: any = undefined) => { if (!miss.includes(k)) miss.push(k); },
    out: (...xs: any[]) => { lines.push(...xs); },
    end(kind: any, title: any) {
      const out: any = [...lines, ...(used.length ? ['', '## Sources', ...used.map((k: any, i: any) => '- [' + (i + 1) + '] ' + (src[k] || k))] : [] as any[])];
      const notes: any = [...seed.notes];
      for (const x of [...miss.map(k => MISSING[k] || MORE_MISSING[k]).filter(Boolean), ...fills.filter((x: any) => !seed.fills.includes(x)).map((x: any) => 'To fill: ' + x + '.')]) if (!notes.includes(x)) notes.push(x);
      if (notes.length) out.push('', '## Not in the schedule', ...notes.map((x: any) => '- ' + x));
      const k: any = anyKindOf(kind);
      return { ok: true, value: { kind, title, text: out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n', formats: k.formats, toFill: fills.slice(), sources: used.map((x: any) => src[x] || x) } };
    },
  };
}
const fillSrc: any = (f: any = undefined, s: any = undefined, more: any = {}) => Object.fromEntries(Object.entries(s).map(([k, v]: any = undefined) => [k, v.replace('{v}', f.version).replace('{p}', f.prevLabel || 'none').replace('{b}', f.baseLabel || f.version).replace('{file}', more.file || 'attached in chat')]));

// a base draft of drafts.js split into its body lines, its source keys (in [n] order) and its notes, to extend under the same numbering
function split(base: any = undefined, f: any = undefined) {
  const text: any = base.text, sAt = text.indexOf('\n## Sources\n'), nAt = text.indexOf('\n## Not in the schedule\n');
  const end: any = [sAt, nAt].filter(i => i >= 0).sort((a: any = undefined, b: any = undefined) => a - b)[0];
  const body: any = (end == null ? text : text.slice(0, end)).split('\n');
  const inv: any = new Map(Object.entries(f.src).map(([k, v]: any = undefined) => [v, k]));
  const notes: any = nAt >= 0 ? text.slice(nAt).split('\n').slice(2).filter((l: any) => l.startsWith('- ')).map((l: any) => l.slice(2)) : [] as any[];
  return { body, used: base.sources.map((l: any) => inv.get(l) || l), fills: base.toFill.slice(), notes };
}

// ---------------------------------------------------------------- the five drafts
const GEN: Record<string, any> = {
  mpr(f: any, o: any) {
    const base: any = draft('mpr-section', f);
    if (!base.ok) return base;
    const b: any = split(base.value, f), w = writer(f, fillSrc(f, MORE_SRC), b);
    const cut: any = b.body.findIndex((l: any) => /^## \d+\. Issues and actions/.test(l));
    const body: any = (cut >= 0 ? b.body.slice(0, cut) : b.body).map((l: any = undefined, i: any = undefined) => (i === 0 && l.startsWith('# ') ? l.replace(/: schedule section of the monthly progress report/, ': monthly progress report') : l));
    let n: any = body.filter((l: any) => /^## \d+\./.test(l)).length;
    w.out(...body, '', '## ' + (++n) + '. Progress this period');
    const r: any = f.recent, when = r.since ? 'since ' + r.since : 'in the last ' + r.days + ' days';
    w.out(r.finished.length ? 'Completed ' + when + ' ' + w.c('status') + ': ' + names(r.finished, 10) + '.' : 'No activity finished ' + when + ' ' + w.c('status') + '.');
    w.out(r.started.length ? 'Started ' + when + ' ' + w.c('status') + ': ' + names(r.started, 10) + '.' : 'No activity started ' + when + ' ' + w.c('status') + '.');
    if (f.period && f.period.floatErosion.length) w.out('Float lost this period ' + w.c('period') + ': ' + f.period.floatErosion.slice(0, 5).map((e: any) => e.name + ' ' + e.from + ' to ' + e.to + ' wd').join(', ') + '.');
    w.out('', '## ' + (++n) + '. Changes since the previous update');
    if (f.changes) {
      const ch: any = f.changes, parts = [];
      if (ch.added.length) parts.push('added ' + names(ch.added)); if (ch.removed.length) parts.push('removed ' + names(ch.removed));
      if (ch.duration.length) parts.push('duration changed on ' + ch.duration.slice(0, 5).map((d: any) => d.name + ' (' + d.from + ' to ' + d.to + ' d)').join(', '));
      if (ch.logic.length) parts.push('links changed on ' + names(ch.logic));
      w.out((parts.length ? 'Since ' + f.prevLabel + ': ' + parts.join('; ') : 'No activity was added or removed and no open duration or link changed since ' + f.prevLabel) + ' ' + w.c('changes') + '.');
    } else { w.miss('prev'); w.out('Changes since the previous update cannot be listed: there is no earlier saved version.'); }
    w.out('', '## ' + (++n) + '. Risks');
    const risks: any = (o.risks || []).filter((x: any) => x && x.status !== 'closed' && x.status !== 'proposed');
    if (risks.length) {
      const top: any = [...risks].sort((x: any = undefined, y: any = undefined) => (y.prob || 0) * (y.ml || 0) - (x.prob || 0) * (x.ml || 0) || String(x.id).localeCompare(String(y.id))).slice(0, 8);
      w.out(plural(risks.length, 'open risk is', 'open risks are') + ' on the register ' + w.c('risk') + '; the ' + top.length + ' with the largest probability times most-likely impact:', '',
        ...tableMd(['ID', 'Risk', 'Probability (%)', 'Impact ML (wd)', 'Activities', 'Owner', 'Mitigation'], top.map((x: any) => [x.id, x.title, x.prob, x.ml == null ? '' : x.ml, (x.acts || []).join(' '), x.owner || '', x.mitigation || ''])));
    } else { w.miss('risk'); w.out('Key risks and mitigations: ' + w.fill('key risks, owners and mitigations') + '.'); }
    w.out('', '## ' + (++n) + '. Issues and actions', w.fill('issues, actions, owners and dates'));
    return w.end('mpr', 'Monthly progress report');
  },
  'review-register'(f: any, o: any) {
    const w: any = writer(f, fillSrc(f, MORE_SRC)), R = o.review;
    if (!R) {
      w.miss('prev');
      w.out('# ' + f.name + ': review comments register', '', 'There is no accepted earlier update to review ' + f.version + ' against. Drop the previous update with this one, or save it as a version (Projects), then ask again.');
      return w.end('review-register', 'Review comments register');
    }
    const c: any = R.counts;
    w.out('# ' + f.name + ': review of ' + R.cur + ' against ' + R.prev, '',
      'Review of the update ' + R.cur + ' (data date ' + fmtDate(R.curDd) + ') against the accepted update ' + R.prev + ' (data date ' + fmtDate(R.prevDd) + ') ' + w.c('review') + '.',
      plural(R.rows.length, 'finding') + ': ' + c.high + ' high, ' + c.medium + ' medium, ' + c.low + ' low ' + w.c('review') + '.',
      'Suggested status: ' + R.status.label + ' (rule: ' + R.status.rule + ') ' + w.c('review') + '. Reviewer\'s decision: ' + w.fill('status code, reviewer and date') + '.', '', '## Findings by category');
    w.out(...(R.byCat.length ? tableMd(['Category', 'Findings'], R.byCat) : ['No finding: the update matches the accepted one apart from progress ' + w.c('review') + '.']));
    if (R.rows.length) w.out('', '## Comments register', ...tableMd(['No.', 'Category', 'Activity ID', 'Activity', 'Finding', 'Evidence', 'Severity', 'Contractor response'], R.rows.map((r: any) => [r.no, r.cat, r.id, r.name, r.finding, r.evidence, r.severity, ''])));
    w.out('', 'The contractor answers each row in the last column; the narrative should explain every logic, duration and finish change listed here.');
    return w.end('review-register', 'Review comments register');
  },
  'comment-response'(f: any, o: any) {
    const w: any = writer(f, fillSrc(f, MORE_SRC, { file: o.comments ? o.comments.file + (o.comments.sheet ? ' (sheet ' + o.comments.sheet + ')' : '') : '' }));
    w.out('# ' + f.name + ': response to review comments, ' + f.version);
    const C: any = o.comments;
    if (!C || !C.rows.length) {
      w.out('', 'No comment register is attached. Attach the client\'s comment sheet or letter in the chat and ask "answer these comments": each comment is mapped to the activities it names and a response table is drafted here.');
      return w.end('comment-response', 'Response to review comments');
    }
    const fixes: any = o.fixes || {}, acts = o.acts || {}, nFix = C.rows.filter((r: any) => fixes[r.no]).length, nMap = C.rows.filter((r: any) => r.acts.length).length;
    w.out('', 'Responses to the ' + plural(C.rows.length, 'comment') + ' of ' + C.file + ' ' + w.c('comments') + ', answered on ' + f.version + ' at the data date ' + fmtDate(f.ddIso) + ' ' + w.c('dd') + '.',
      nMap + ' of ' + C.rows.length + ' name an activity of the schedule; the schedule facts per activity are read from the engine CPM ' + w.c('acts') + '. ' + (nFix ? nFix + ' carry a schedule change the rules can apply: each is proposed in the chat and changes nothing until it is accepted.' : 'None states a change the rules can apply directly.'), '');
    const now: any = (r: any = undefined) => r.acts.slice(0, 2).map((a: any) => { const x: any = acts[a.id]; return x ? a.id + ': ' + fmtDate(x.start) + ' to ' + fmtDate(x.finish) + ', ' + x.dur + ' d' + (x.tf == null ? '' : ', float ' + x.tf + ' wd') + (x.status ? ', ' + x.status : '') : a.id; }).join('; ');
    w.out(...tableMd(['No.', 'Comment', 'Activities', 'Schedule now', 'Response', 'Revision action'], C.rows.map((r: any) => [r.no, r.text, r.acts.map((a: any) => a.id).join(', ') || 'none named', now(r),
      fixes[r.no] ? 'Agreed: ' + fixes[r.no] : r.acts.length ? w.fill('response to each comment') : 'No activity named: ' + w.fill('response to each comment'), fixes[r.no] ? 'Changed in the revised schedule (proposal accepted in chat)' : w.fill('action taken or reason for no change')])));
    w.out('', '## Next steps', '- Accept or reject each proposed change in the chat (one Accept per change, Undo takes it back).', '- Save the revised schedule as the next version (say "save version") and compare it with the submitted one ("what changed since last update").', '- Send this table with the revised schedule: ' + w.fill('transmittal reference'));
    return w.end('comment-response', 'Response to review comments');
  },
  'baseline-package'(f: any, o = {}) {
    const w: any = writer(f, fillSrc(f, MORE_SRC)), c = f.counts;
    w.out('# ' + f.name + ': baseline submission package', '', 'To: ' + w.fill('client\'s representative') + '. Transmittal: ' + w.fill('transmittal number and date') + '.', '',
      'We submit the baseline schedule ' + f.version + ', data date ' + fmtDate(f.ddIso) + ' ' + w.c('dd') + ', for approval under ' + w.fill('contract clause for the programme') + '.', '', '## 1. Package contents',
      '- Native schedule file (.xer): say "export to XER" in the chat (the export dialog checks the version first).', '- Gantt chart (PDF): print it from the Gantt view.',
      '- Schedule quality report: the health summary below; the full table from Validation, DCMA.', '- Basis of schedule: Drafts, Basis of schedule.', '- This cover.', '', '## 2. Key facts',
      '- ' + plural(c.total, 'activity', 'activities') + ', of which ' + plural(c.milestones, 'milestone') + ' ' + w.c('cpm') + '.',
      '- Forecast completion ' + fmtDate(f.finish.iso) + ' (' + f.finish.name + ') ' + w.c('cpm') + '.',
      '- ' + (f.critical.length ? plural(f.critical.length, 'open activity', 'open activities') + ' on the critical path (total float 0 or less) ' + w.c('cpm') + ': ' + names(f.critical, 6) + '.' : 'No open activity has zero or negative total float ' + w.c('cpm') + '.'));
    // UX-003 tally family: the canonical clause lists every bucket and states the true total; an unscoreable set is said plainly.
    if (f.health && (f.health.pass || 0) + (f.health.warn || 0) + (f.health.fail || 0) > 0) {
      w.out('- Schedule health: ' + dcmaTally(f.health) + '; score ' + f.health.score + ' of 100 ' + w.c('health') + (f.health.fails.length ? '. Failing: ' + f.health.fails.map((x: any) => x.title).join(', ') : '') + '.');
    } else if (f.health) w.out('- Schedule health: no DCMA check could be scored on this version ' + w.c('health') + '.');
    else w.miss('health');
    w.out('', '## 3. Key milestones');
    if (f.milestones.length) {
      if (!f.milestones.some((m: any) => m.contract)) w.miss('contract');
      w.out('Forecast of each milestone ' + w.c('cpm') + (f.milestones.some((m: any) => m.contract) ? ' against the contract date ' + w.c('contract') : '') + ':', '',
        ...tableMd(['ID', 'Milestone', 'Forecast', 'Contract', 'vs contract (cd)'], f.milestones.map((m: any) => [m.id, m.name, fmtDate(m.forecast), m.contract ? fmtDate(m.contract) : '', m.varConCd == null ? '' : sg(m.varConCd)])));
    } else w.out('No milestones (zero-duration activities) in this schedule ' + w.c('cpm') + '.');
    if ((o as any).cover) w.out('', '## Cover narrative', 'Cover narrative: this package asks for approval of ' + f.version + ' as the baseline. Forecast completion is ' + fmtDate(f.finish.iso) + ' (' + f.finish.name + ').');
    w.out('', '## 4. Approval requested', 'We ask for approval of this schedule as the baseline. Once approved it is saved as the baseline version (say "save this as the baseline" in the chat, Accept).', '', 'Yours faithfully,', w.fill('name and position'));
    return w.end('baseline-package', 'Baseline submission package');
  },
  'period-close'(f: any, o: any) {
    const w: any = writer(f, fillSrc(f, MORE_SRC));
    w.out('# ' + f.name + ': month-end close, data date ' + fmtDate(f.ddIso), '', '## 1. Period record',
      '- Version closed: ' + f.version + ', data date ' + fmtDate(f.ddIso) + ' ' + w.c('dd') + '.',
      '- Forecast completion ' + fmtDate(f.finish.iso) + ' (' + f.finish.name + ') ' + w.c('cpm') + '.');
    if (f.period) { const m: any = f.period.finish.movePrev; w.out('- ' + (m ? 'The forecast finish moved ' + plural(Math.abs(m), 'working day') + ' ' + (m > 0 ? 'later' : 'earlier') + ' since ' + f.prevLabel : 'The forecast finish is unchanged since ' + f.prevLabel) + ' ' + w.c('period') + '.'); }
    else w.miss('prev');
    w.out('- Activities: ' + f.counts.complete + ' of ' + f.counts.total + ' complete, ' + f.counts.active + ' in progress ' + w.c('status') + '.');
    if (f.period && f.period.progress.planPct != null) w.out('- Duration-weighted progress ' + f.period.progress.actualPct + '% actual against ' + f.period.progress.planPct + '% planned ' + w.c('period') + '.');
    w.out('', '## 2. BAC bridge');
    const B: any = o.bac;
    if (B && B.cur != null) {
      w.out('Budget at completion before and after the period ' + w.c('bac') + ':', '', ...tableMd(['Item', 'Amount'], [['BAC of ' + (B.baseLabel || 'the current baseline'), B.base == null ? 'n/a' : money(B.base)],
        ['Approved changes this period', w.fill('approved change orders and amounts')], ['BAC of ' + f.version, money(B.cur)], ['Difference', B.base == null ? 'n/a' : money(B.cur - B.base)]]));
    } else { w.miss('evm'); w.out('No cost is loaded on the activities, so the BAC bridge cannot be stated.'); }
    w.out('', '## 3. Close steps (each one needs your Accept in the chat)', '- Save this schedule as the period\'s version: Accept the proposal in the chat.',
      '- Rebaseline after approved changes: then say "set this as the baseline" and Accept; variance, compare and earned value measure against it from then on.', '- Change orders included: ' + w.fill('approved change order numbers'));
    return w.end('period-close', 'Month-end close record');
  },
  'risk-workshop'(f: any, o: any) {
    const w: any = writer(f, fillSrc(f, MORE_SRC)), c = o.candidates;
    w.out('# ' + f.name + ': risk workshop, candidate risks from the schedule ' + f.version + ', data date ' + fmtDate(f.ddIso), '');
    if (!c) { w.out('Ask Skedy "risk candidates for the workshop" with the schedule open: the chat fills this list from the schedule and opens it here.'); return w.end('risk-workshop', 'Risk workshop candidate list'); }
    w.out('## 1. Candidates', c.length ? plural(c.length, 'condition') + ' of the schedule that can delay the finish ' + w.c('conditions') + '. Each row is a starting point for the workshop to accept, reword or reject; probability, impact and owner are the workshop\'s to set.' : 'The schedule shows none of the risk conditions the rules look for ' + w.c('conditions') + '. Start the workshop from the lessons learned and the method statements.', '');
    if (c.length) w.out(...tableMd(['No', 'Candidate risk', 'Category', 'What the schedule shows', 'Activities', 'Probability (%)', 'Impact O / ML / P (wd)', 'Owner', 'Decision'],
      c.map((x: any = undefined, i: any = undefined) => [i + 1, x.title, x.category || '', x.text, (x.acts || []).join(' '), '', '', '', ''])));
    const open: any = (o.risks || []).filter((x: any) => x && x.status !== 'closed');
    w.out('', '## 2. Already in the register');
    if (open.length) w.out(plural(open.length, 'open risk is', 'open risks are') + ' on the register ' + w.c('risk') + ': ' + open.slice(0, 12).map((x: any) => x.id + ' ' + x.title).join('; ') + (open.length > 12 ? '; and ' + (open.length - 12) + ' more' : '') + '. Review them before adding new ones.');
    else { w.miss('risk'); w.out('No risk is on the register yet.'); }
    w.out('', '## 3. After the workshop', '- Enter the accepted rows in Risk, Register (or attach the filled workbook in the chat and say "load these risks"), then ask for the P80 finish.', '- Facilitator and date: ' + w.fill('facilitator, attendees and date'));
    return w.end('risk-workshop', 'Risk workshop candidate list');
  },
};

export function reviewDraft(kind: any = undefined, facts: any = undefined, opts: any = {}) {
  if (!isReviewKind(kind)) return { ok: false, code: 'unknown-kind', error: 'Unknown draft: ' + kind + '.' };
  if (!facts || !facts.src) return { ok: false, code: 'no-facts', error: 'Open a schedule first: there are no schedule facts to write from.' };
  return GEN[kind](facts, opts || {});
}

/** Dates, duration and float of the named activities in one version, as the screens print them. */
export function actFacts(rev: any = undefined, ids: any = undefined) {
  const r: any = prep(rev), out: any = {};
  for (const id of ids || []) {
    const a: any = r.byId.get(id);
    if (!a || r.cpm.F[id] == null) continue;
    const fin: any = isoAddDays(r.startDate, finishDayOf(r.cpm.F[id])), start = a.dur === 0 ? fin : isoAddDays(r.startDate, r.cpm.S[id]);
    out[id] = { start, finish: fin, dur: a.dur, tf: isDone(a) ? null : tfWd(r, id), status: isDone(a) ? 'complete' : a.status === 'Active' ? 'in progress' : 'not started' };
  }
  return out;
}

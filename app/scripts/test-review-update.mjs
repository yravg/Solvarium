// WF-T12 monthly report and the owner's-rep review of an update: the review comments register (analysis/drafts/review.js) of a hand-built
// update against the accepted one (each row checked against the hand-made change), the five review-cycle drafts (reviewDrafts.js: cited,
// deterministic, missing facts named), the client comment register read from a sheet and a letter (comments.js), the chat glue
// (agent/draftChat.js draftReply / commentsReply: wording, proposals, Drafts chip) and the xlsx export of the register. Synthetic data only.
// Usage: npm run test:review-update
import assert from 'node:assert/strict';
import { unzipSync, strFromU8 } from 'fflate';
import * as E from '../src/engine/engine.js';
import { reviewRegister } from '../src/analysis/drafts/review.js';
import { readComments, mapComments, COMMENT_ASK } from '../src/analysis/drafts/comments.js';
import { REVIEW_KINDS, ALL_KINDS, reviewIntent, reviewDraft, actFacts } from '../src/analysis/drafts/reviewDrafts.js';
import { draftFacts } from '../src/analysis/drafts/facts.js';
import { toModel, draftIntent } from '../src/analysis/drafts/drafts.js';
import { build } from '../src/workspace/logic/reportFormats.js';
import { draftReply, commentsReply, buildDraft } from '../src/agent/draftChat.js';
import { routeAnswer } from '../src/agent/answers.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

// ---- a Mon-Fri road job, day 0 = Mon 15 Jul 2024 (F exclusive: last working day = F - 1)
// Update 1 (accepted, data date day 7 = Mon 22 Jul): A1000 done 15-19 Jul; the rest not started.
// Update 2 (contractor's, data date day 14 = Mon 29 Jul), hand-made changes against Update 1:
//   A1000 actual start moved 0 -> 1 (an actual changed)            A1020 Drainage complete, actual finish day 16 (exclusive: last day Tue 30 Jul, after the data date)
//   A1030 Pavement 10 -> 15 d (duration)                           link A1020 -> A1030 FS -> SS (logic type)
//   A1050 Signage deleted (its link to A1090 goes too)            A1060 Road markings added (A1030 -> A1060 -> A1090)
//   A1040 Landscaping started day 10 while A1020 finished day 16 (out of sequence)
const L = (id, type = 'FS', lag = 0) => ({ id, type, lag });
const cal = { Std: E.makeCalendar('Std', 'Std', [1, 1, 1, 1, 1, 0, 0], 0, 300) };
const act = (id, name, dur, preds, x = {}) => ({ id, name, dur, preds, cal: 'Std', req: {}, wbs: 'Road', ...x });
const proj = (dd, acts) => ({ key: 'syn', name: 'Synthetic road', unit: 'd', horizon: 300, defaultCal: 'Std', resources: [], dataDate: dd, calendars: cal, activities: acts });
const u1 = proj(7, [
  act('A1000', 'Mobilise', 5, [], { status: 'Complete', actStart: 0, actFinish: 5 }), act('A1010', 'Earthworks', 10, [L('A1000')]), act('A1020', 'Drainage', 5, [L('A1000')]),
  act('A1030', 'Pavement', 10, [L('A1010'), L('A1020')]), act('A1040', 'Landscaping', 2, [L('A1020')]), act('A1050', 'Signage', 3, [L('A1030')]),
  act('A1090', 'Completion', 0, [L('A1030'), L('A1040'), L('A1050')]),
]);
const u2 = proj(14, [
  act('A1000', 'Mobilise', 5, [], { status: 'Complete', actStart: 1, actFinish: 5 }), act('A1010', 'Earthworks', 10, [L('A1000')], { status: 'Active', actStart: 7, remain: 6 }),
  act('A1020', 'Drainage', 5, [L('A1000')], { status: 'Complete', actStart: 7, actFinish: 16 }),
  act('A1030', 'Pavement', 15, [L('A1010'), L('A1020', 'SS')]), act('A1040', 'Landscaping', 2, [L('A1020')], { status: 'Active', actStart: 10, remain: 1 }),
  act('A1060', 'Road markings', 2, [L('A1030')]), act('A1090', 'Completion', 0, [L('A1030'), L('A1040'), L('A1060')]),
]);
const rev = (label, project) => ({ label, project, startDate: '2024-07-15' });
const R1 = rev('Update 1', u1), R2 = rev('Update 2', u2);

console.log('review register: Update 2 against Update 1');
const R = reviewRegister({ previous: R1, current: R2 });
ok(R.ok, 'register built');
const V = R.value, has = (cat, id, re) => V.rows.some(r => r.cat === cat && r.id === id && (!re || re.test(r.finding + ' ' + r.evidence)));
eq([V.prev, V.cur, V.prevDd, V.curDd], ['Update 1', 'Update 2', '2024-07-22', '2024-07-29'], 'labels and data dates, older -> newer');
ok(has('Actual after the data date', 'A1020', /actual finish 30\/07\/2024, data date 29\/07\/2024/), 'A1020 actual finish Tue 30 Jul after the data date Mon 29 Jul');
ok(has('Actual date changed', 'A1000', /Actual start: 15\/07\/2024 08:00 → 16\/07\/2024 08:00/), 'A1000 actual start moved 15 -> 16 Jul');
ok(has('Activity deleted', 'A1050', /Signage|Deleted/), 'A1050 Signage deleted');
ok(has('Activity added', 'A1060'), 'A1060 Road markings added');
ok(has('Logic change', 'A1030', /A1020 → A1030.*Type: FS → SS/), 'link A1020 -> A1030 retyped FS -> SS');
ok(has('Logic change', 'A1090', /A1050 → A1090/) && has('Logic change', 'A1090', /A1060 → A1090/), 'A1050 -> A1090 deleted, A1060 -> A1090 added');
ok(has('Duration change', 'A1030', /Original duration: 10 d → 15 d/), 'A1030 original duration 10 -> 15 d');
ok(has('Out of sequence (retained logic)', 'A1040', /actual start 25\/07\/2024; predecessor A1020 finished 30\/07\/2024/), 'A1040 started Thu 25 Jul (day 10), A1020 finished Tue 30 Jul');
// hand: Update 1 finish = A1000 done day 5 -> A1010 10 d (days 7..18 wd: Mon 22 Jul .. Fri 2 Aug) -> A1030 10 d Mon 5 .. Fri 16 Aug -> A1050 3 d
//   Mon 19 .. Wed 21 Aug -> A1090 reads Wed 21 Aug. Update 2: A1010 6 d remain from Mon 29 Jul = .. Mon 5 Aug -> A1030 15 d Tue 6 .. Mon 26 Aug ->
//   A1060 2 d Tue 27 .. Wed 28 Aug -> A1090 reads Wed 28 Aug: +5 working days
const fm = V.rows.find(r => r.cat === 'Finish moved');
ok(fm && fm.id === 'A1090' && /21\/08\/2024 → 28\/08\/2024 \(\+5 wd\)/.test(fm.evidence) && fm.severity === 'high', 'finish moved 21 Aug -> 28 Aug, +5 wd, high: ' + (fm && fm.evidence));
ok(V.rows.every((r, i) => r.no === i + 1 && r.id && r.finding && r.evidence), 'every row numbered, with an activity id, a finding and evidence');
eq(V.status.label, 'Revise and resubmit', 'high findings -> suggested status Revise and resubmit');
eq(V.counts.high, V.rows.filter(r => r.severity === 'high').length, 'counts add up');
eq(reviewRegister({ previous: R1, current: R2 }), R, 'deterministic');
const same = reviewRegister({ previous: R1, current: rev('Update 1b', JSON.parse(JSON.stringify(u1))) }).value;
ok(same.rows.length === 1 && same.rows[0].cat === 'Scheduling option' && /did not move forward/.test(same.rows[0].finding), 'an unchanged copy: only "the data date did not move forward"');
eq(reviewRegister({ previous: null, current: R2 }).code, 'two-versions', 'one version: refused with its reason');

console.log('the five review-cycle drafts');
const F = draftFacts({ revisions: [R1, R2] }).value, solo = draftFacts({ revisions: [R2] }).value;
function checkCited(text, label) { // as test-drafts.mjs: every number outside tables, headings and the closing lists carries a citation that resolves
  const body = text.split(/\n## Sources\n/)[0].split(/\n## Not in the schedule\n/)[0];
  const nSrc = (text.split(/\n## Sources\n/)[1] || '').split('\n').filter(l => /^- \[\d+\]/.test(l)).length;
  for (const l of body.split('\n')) {
    const s = l.replace(/\[to fill:[^\]]*\]/g, '').replace(/^#+ .*/, '').replace(/^\|.*/, '').replace(/\bUpdate \d\b/g, 'Update'); // a version label is a name, not a number
    if (/\d/.test(s.replace(/\[\d+\]/g, ''))) ok(/\[\d+\]/.test(s), label + ': cited: ' + l.slice(0, 70));
    for (const m of l.matchAll(/\[(\d+)\]/g)) ok(+m[1] >= 1 && +m[1] <= nSrc, label + ': [' + m[1] + '] resolves');
  }
}
const opts = { mpr: { risks: [{ id: 'R01', title: 'Late asphalt supply', prob: 40, ml: 6, acts: ['A1030'], owner: 'Procurement', mitigation: 'Second plant', status: 'accepted' }] },
  'review-register': { review: V }, 'comment-response': {}, 'baseline-package': {}, 'period-close': { bac: { base: 1000, cur: 1250, baseLabel: 'Update 1' } } };
for (const k of REVIEW_KINDS) for (const [fx, label] of [[F, 'two versions'], [solo, 'one version']]) {
  const d = reviewDraft(k.id, fx, fx === F ? opts[k.id] : {});
  ok(d.ok && d.value.text.length > 100, k.id + ' (' + label + ') drafts');
  ok(!/undefined|NaN|\[object/.test(d.value.text), k.id + ' (' + label + '): no undefined / NaN');
  eq(reviewDraft(k.id, fx, fx === F ? opts[k.id] : {}).value.text, d.value.text, k.id + ': deterministic');
  checkCited(d.value.text, k.id + ' (' + label + ')');
}
eq(ALL_KINDS.length, 18, 'nine WF-T06 drafts + five WF-T12 drafts + the WF-T15 steering deck + the WF-T11 claim pack + the WF-T16 risk workshop list + the WF-T20 hand-over note');
const mpr = reviewDraft('mpr', F, opts.mpr).value.text;
ok(mpr.startsWith('# Synthetic road: monthly progress report, 29 Jul 2024'), 'MPR title');
for (const h of ['1. Overall status', '2. Earned value', '3. Key milestones', '4. Critical path', '5. Look-ahead', '6. Schedule quality', '7. Progress this period', '8. Changes since the previous update', '9. Risks', '10. Issues and actions'])
  ok(mpr.includes('\n## ' + h + '\n'), 'MPR section ' + h);
ok(/\| R01 \| Late asphalt supply \| 40 \| 6 \| A1030 \| Procurement \| Second plant \|/.test(mpr), 'MPR risk row from the register');
ok(/Since Update 1: added Road markings \(A1060\); removed Signage \(A1050\); duration changed on Pavement \(10 to 15 d\)/.test(mpr), 'MPR changes since the previous update');
ok(/Forecast completion is 28 Aug 2024 \(Completion\) \[\d\]/.test(mpr), 'MPR forecast completion 28 Aug (the review agrees)');
ok(reviewDraft('mpr', solo, {}).value.text.includes('No risk register is saved for this version'), 'MPR without a register says so');
const reg = reviewDraft('review-register', F, opts['review-register']).value.text;
ok(reg.includes('Suggested status: Revise and resubmit (rule: ') && reg.includes('| No. | Category | Activity ID | Activity | Finding | Evidence | Severity | Contractor response |'), 'register: status and table');
const xm = toModel(reg, 'xlsx');
eq(xm.sections.map(s => s.heading), ['Findings by category', 'Comments register', 'Text'], 'register Excel: a sheet per table plus Text');
eq(xm.sections[1].rows.length, V.rows.length, 'every register row in the sheet');
const xl = build(xm, 'xlsx', 'review'), z = unzipSync(xl.bytes), xs = Object.keys(z).filter(k => /sharedStrings|sheet\d/.test(k)).map(k => strFromU8(z[k])).join('');
ok(xl.name.endsWith('.xlsx') && xs.includes('Out of sequence (retained logic)') && xs.includes('A1040'), 'xlsx holds the register rows');
const pc = reviewDraft('period-close', F, opts['period-close']).value.text;
ok(pc.includes('| BAC of Update 1 | 1,000 |') && pc.includes('| BAC of Update 2 | 1,250 |') && pc.includes('| Difference | 250 |'), 'BAC bridge 1,000 + changes = 1,250');
ok(reviewDraft('period-close', F, {}).value.text.includes('BAC bridge cannot be stated'), 'no cost: no BAC bridge, said plainly');
const bp = reviewDraft('baseline-package', F).value.text;
ok(bp.includes('## 1. Package contents') && bp.includes('"export to XER"') && /\| A1090 \| Completion \| 28 Aug 2024 \|/.test(bp), 'baseline package: contents and milestone forecast');

console.log('client comments: a sheet and a letter');
const sheet = { name: 'Comments Rev A.xlsx', sheets: [{ name: 'Register', rows: [['Client review comments, Update 2'], ['No.', 'Activity', 'Comment', 'Required action'],
  ['1', 'A1030', 'Pavement duration of 15 days is not justified', 'Change the duration of A1030 to 12 days'], ['2', '', 'Explain why Drainage finished after the data date', ''],
  ['3', '', 'Signage was deleted without explanation', 'Reinstate or explain'], ['4', '', 'General: add the weather allowance to the narrative', '']] }] };
const C = readComments(sheet);
eq([C.file, C.sheet, C.rows.length, C.rows[0]], ['Comments Rev A.xlsx', 'Register', 4, { no: '1', text: 'Pavement duration of 15 days is not justified', actText: 'A1030', action: 'Change the duration of A1030 to 12 days' }], 'sheet: header found under a title row, 4 comments');
const M = mapComments(C.rows, u2);
eq(M.map(r => r.acts.map(a => a.id)), [['A1030'], ['A1020'], [], []], 'mapped by the activity column, else names in the text (Drainage); Signage is not in Update 2');
const letter = { name: 'Comments letter.pdf', kind: 'document', text: 'Dear Sir,\nOur comments on Update 2:\n1. Pavement A1030 duration of 15 days is not justified.\n2) Drainage A1020 actual finish is after the data date,\nplease correct.\nC-03: Explain the new activity A1060.\nYours faithfully' };
eq(readComments(letter).rows.map(r => [r.no, r.text]), [['1', 'Pavement A1030 duration of 15 days is not justified.'], ['2', 'Drainage A1020 actual finish is after the data date, please correct.'], ['C-03', 'Explain the new activity A1060.']], 'letter: numbered comments, a wrapped line joined');
eq(readComments({ name: 'x.xlsx', sheets: [{ name: 'S', rows: [['ID', 'Name', 'Duration'], ['A1', 'x', '3']] }] }), null, 'a task table is not a comment register');
for (const q of ['answer these comments', 'Respond to the client comments', 'draft the comment response sheet', 'address the review comments please']) ok(COMMENT_ASK.test(q), 'asks for responses: "' + q + '"');
const fx = { '1': 'Set the duration of A1030 to 12 days' }, acts = actFacts(R2, ['A1030', 'A1020']);
eq(acts.A1030, { start: '2024-08-06', finish: '2024-08-26', dur: 15, tf: 0, status: 'not started' }, 'A1030 now: Tue 6 Aug .. Mon 26 Aug, 15 d, float 0');
const cr = reviewDraft('comment-response', F, { comments: { file: C.file, sheet: C.sheet, rows: M }, fixes: fx, acts }).value.text;
ok(cr.includes('| 1 | Pavement duration of 15 days is not justified | A1030 | A1030: 6 Aug 2024 to 26 Aug 2024, 15 d, float 0 wd, not started | Agreed: Set the duration of A1030 to 12 days |'), 'response row 1: the fix and the schedule now');
ok(cr.includes('| 4 | General: add the weather allowance to the narrative | none named |'), 'response row 4: no activity named');
checkCited(cr, 'comment-response with comments');

console.log('chat wording');
const want = { 'write the monthly progress report': 'mpr', 'Draft the February MPR': 'mpr', 'Review this update': 'review-register', "review the contractor's monthly update against last month": 'review-register',
  'Review this submission': 'review-register', 'answer these comments': 'comment-response', 'freeze this month': 'period-close', 'close the period': 'period-close', 'month-end close': 'period-close',
  'Prepare the baseline submission package for the client': 'baseline-package' };
for (const [q, k] of Object.entries(want)) { eq(reviewIntent(q), k, '"' + q + '"'); eq(routeAnswer(q), 'draft', 'routes to the draft answer: "' + q + '"'); }
for (const q of ['Draft the MPR schedule section', 'milestone forecast table for the monthly report', 'Review this schedule', 'Analyze this schedule', 'Save this as the baseline', 'What changed since last update?', 'Explain the cost and schedule variance for the report', 'where is the monthly report'])
  eq(reviewIntent(q), null, 'not a WF-T12 draft: "' + q + '"');
const chat100 = { 'Prepare the baseline approval package: freeze the baseline, export the XER, the PDF Gantt and the DCMA report.': 'baseline-package', 'Put the cover narrative in it too.': 'baseline-package', 'The contractor sent update 5 with the narrative PDF. Review it for me: what do I accept, comment on or reject?': 'review-register', 'What is the first comment I should make?': 'review-register', 'What do I send back to them?': 'review-register', 'Which comments need schedule changes?': 'comment-response' };
for (const [q, k] of Object.entries(chat100)) eq(reviewIntent(q), k, 'chat-100: "' + q + '"');
eq(draftIntent('Draft the MPR schedule section'), 'mpr-section', 'the MPR section stays the WF-T06 draft');
eq(routeAnswer('Review this schedule'), 'review', 'a first review stays the first review');

console.log('chat glue (no store in node: the versions are passed in)');
const proposed = [];
const stub = (revs) => ({ project: revs[revs.length - 1].project, state: { startDate: '2024-07-15' }, renderVals: () => ({}), projSaveOpen: () => true, projActive: () => null,
  schedule: () => ({ propose: (p) => { proposed.push(p); return { ...p, impact: 'measured' }; } }),
  analysisCtx: () => ({ E, project: revs[revs.length - 1].project, meta: { name: 'Synthetic road', rev: revs[revs.length - 1].label }, startDate: '2024-07-15', isDemo: false }) });
const inputs = { revisions: [R1, R2], contract: [], events: [], risks: [] };
const b1 = buildDraft('review-register', inputs);
ok(b1.ok && b1.value.review.rows.length === V.rows.length && b1.value.text === reg.replace(/\n$/, '') + '\n', 'buildDraft: the register of the last two versions (the window path)');
const hit = async (q, re) => { const r = await draftReply(stub([R2]), q); ok(r && /^(Draft|\*\*)/.test(r.text) && re.test(r.text), q + ' :: ' + (r && r.text || '').slice(0, 200)); return r; };
const pack = await hit('Prepare the baseline approval package: freeze the baseline, export the XER, the PDF Gantt and the DCMA report.', /baseline|Baseline/);
ok(/DCMA|XER|xer|Gantt|gantt|package|Package/.test(pack.text), 'PLAN-15 also names the package contents');
await hit('Put the cover narrative in it too.', /narrative|Narrative|cover|Cover|draft|Draft/);
await hit('The contractor sent update 5 with the narrative PDF. Review it for me: what do I accept, comment on or reject?', /Accept|Review|Comment|Reject/);
await hit('What is the first comment I should make?', /Comment|Accept|review|Review|[0-9]/);
await hit('What do I send back to them?', /Accept|Comment|Reject|comment|review|Review/);
await hit('Which comments need schedule changes?', /change|Change|comment|Comment|[0-9]|activit|Activit/);
const solo1 = await draftReply(stub([R2]), 'Review this update');
ok(solo1.template === 'draft' && solo1.text.includes('There is no accepted earlier update to review Update 2 against'), 'one version: the reply says how to get the previous one (no dead end)');
const close = await draftReply(stub([R2]), 'freeze this month');
ok(close.proposal && close.proposal.action.kind === 'save_version' && close.proposal.status === 'pending' && /set this as the baseline/.test(close.text), 'close the period: save-version proposal (Accept) and the rebaseline step');
eq(close.opens, [{ feature: 'F198', props: { kind: 'period-close', eventId: null } }], 'opens the close record in Drafts');
const nocmt = await commentsReply(stub([R2]), 'answer these comments', [{ name: 'notes.xlsx', sheets: [{ name: 'S', rows: [['a', 'b']] }] }]);
eq(nocmt, null, 'no comment register in the files: falls through to the file read-out');
const cmt = await commentsReply(stub([R1, R2]), 'answer these comments', [sheet]);
ok(cmt && cmt.tool === 'propose' && cmt.reply.proposal && cmt.reply.proposal.impact === 'measured', 'comment 1 is proposed (impact measured by schedule().propose)');
const pe = proposed[proposed.length - 1].edits || [];
ok(pe.length && pe.every(e => e.activityId === 'A1030'), 'the proposal edits A1030 only: ' + JSON.stringify(pe.map(e => [e.activityId, e.field, e.after])));
ok(cmt.reply.opens[0].feature === 'F198' && cmt.reply.opens[0].props.kind === 'comment-response' && cmt.reply.opens[0].props.text.includes('| 1 | Pavement duration'), 'the response table opens in Drafts with its text');
ok(/Comment 1 states a change the rules can apply/.test(cmt.reply.text), 'reply names the comment it proposes');
eq(u2.activities.find(a => a.id === 'A1030').dur, 15, 'nothing changed before Accept');

console.log(`\nreview-update: ${n} checks passed`);

// REV-01: the review and sign-off workflow core (src/analysis/review/workflow.js). Hand-worked cases, synthetic names only.
// Run: node scripts/test-review-workflow.mjs
import assert from 'node:assert/strict';
import * as W from '../src/analysis/review/workflow.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const at = (d, h = '08') => '2025-02-' + String(d).padStart(2, '0') + 'T' + h + ':00:00.000Z';
const must = (r) => { assert.ok(r.ok, r.error); return r; };

console.log('a document with an external party: 5 internal steps, then 6 external');
let r = must(W.create(W.emptyBook(), { docNo: 'PRJ-GEN-PLN-0001', title: '  Baseline  schedule narrative ', kind: 'document', discipline: 'Planning', type: 'Report', originator: 'CTR', party: 'CPY', due: '2025-02-20', subject: { kind: 'file', name: 'narrative.pdf', hash: 'h1' } }, 'A. Planner', at('03')));
let book = r.book; const id = r.item.id;
eq([id, r.item.docNo, r.item.title, W.current(r.item).rev, W.current(r.item).purpose, W.statusOf(r.item)], ['RV-0001', 'PRJ-GEN-PLN-0001', 'Baseline schedule narrative', 'A1', 'IFR', 'DRAFT'], 'RV-0001, Rev A1, issued for review, draft');
eq(W.current(r.item).steps.map(s => s.track[0] + ':' + s.label), ['i:Draft', 'i:Reviewer check', 'i:Lead check', 'i:Approval', 'i:Issue', 'e:Submitted in', 'e:Distributed', 'e:Reviewer', 'e:Focal Point', 'e:Approver', 'e:Transmittal'], 'the steps of the inspector, in order');
eq(W.nextStep(W.current(r.item)).label, 'Draft', 'the first open step is Draft');

console.log('refusals at creation');
for (const [f, by, why] of [[{ kind: 'document', title: 'x' }, '', /who/], [{ kind: 'memo', title: 'x' }, 'A', /Pick what/], [{ kind: 'document', title: ' ' }, 'A', /title/], [{ kind: 'document', title: 'x', due: '20/02/2025' }, 'A', /due date/], [{ kind: 'document', title: 'x', docNo: 'PRJ-GEN-PLN-0001' }, 'A', /already in the register/]])
  ok(why.test(W.create(book, f, by, at('03')).error), 'refused: ' + W.create(book, f, by, at('03')).error);

console.log('signing in order; the author cannot approve');
book = must(W.sign(book, id, 'A. Planner', at('03', '09'), { hash: 'h1' })).book;
eq(W.statusOf(book.items[0]), 'IN REVIEW', 'one signature: in review');
book = must(W.sign(book, id, 'B. Reviewer', at('04'), { hash: 'h1', note: 'two typos' })).book;
book = must(W.sign(book, id, 'C. Lead', at('05'), { hash: 'h1' })).book;
r = W.sign(book, id, 'A. Planner', at('06'), { hash: 'h1' });
eq(r, { ok: false, error: 'A. Planner prepared this revision and cannot sign Approval. Another person signs it.' }, 'the author is refused at Approval');
ok(/Say who/.test(W.sign(book, id, '  ', at('06')).error) && /No such review/.test(W.sign(book, 'RV-9999', 'X', at('06')).error), 'a signature needs a name and a review');
r = W.sign(book, id, 'D. Manager', at('06'), { hash: 'h2' });
ok(!r.ok && /file changed after Draft was signed/.test(r.error), 'the file changed mid-cycle: signing stops until a new revision');
book = must(W.sign(book, id, 'D. Manager', at('06'), { hash: 'h1' })).book;
eq(W.current(book.items[0]).steps.slice(0, 4).map(s => [s.state, s.by, s.at.slice(0, 10)]), [['done', 'A. Planner', '2025-02-03'], ['done', 'B. Reviewer', '2025-02-04'], ['done', 'C. Lead', '2025-02-05'], ['done', 'D. Manager', '2025-02-06']], 'each step keeps who and when');
eq(W.current(book.items[0]).steps[1].note, 'two typos', 'and its note');
eq(W.nextStep(W.current(book.items[0])).label, 'Issue', 'next is Issue');

console.log('a return needs a reason and closes the revision');
book = must(W.sign(book, id, 'A. Planner', at('07'), { hash: 'h1' })).book; // Issue: the author may issue
book = must(W.sign(book, id, 'E. DocControl', at('07', '10'))).book; // Submitted in
ok(/Give the reason/.test(W.giveBack(book, id, 'F. Client', at('10'), ' ').error), 'no reason, no return');
r = must(W.giveBack(book, id, 'F. Client', at('10'), 'Float path of area B is missing'));
book = r.book;
eq([W.statusOf(r.item), W.current(r.item).status, W.current(r.item).steps[6].state, W.current(r.item).ret.slice(0, 10)], ['RETURNED', 'returned', 'returned', '2025-02-10'], 'returned at Distributed on 10 Feb');
ok(/was returned/.test(W.sign(book, id, 'G', at('11')).error) && /cannot be returned/.test(W.giveBack(book, id, 'G', at('11'), 'again').error), 'a returned revision takes no signature and no second return');

console.log('revisions: A1 -> A2 after a return, -> B1 after an approval');
eq([W.nextRev('A1', false), W.nextRev('A9', false), W.nextRev('A2', true), W.nextRev('Z1', true), W.nextRev('', false)], ['A2', 'A10', 'B1', 'Z1', 'A1'], 'the revision ladder');
ok(/what changed/.test(W.revise(book, id, 'A. Planner', at('12'), {}).error), 'a revision says what changed');
r = must(W.revise(book, id, 'A. Planner', at('12'), { note: 'Area B float path added', subject: { kind: 'file', name: 'narrative.pdf', hash: 'h2' } }));
book = r.book;
eq([r.item.cycles.map(c => c.rev + ':' + c.status), W.current(r.item).subject.hash, W.statusOf(r.item)], [['A1:superseded', 'A2:open'], 'h2', 'DRAFT'], 'A1 is superseded, A2 is open on the new file');
ok(/still in review/.test(W.revise(book, id, 'A. Planner', at('12'), { note: 'x' }).error), 'no new revision while one is open');
const signers = ['A. Planner', 'B. Reviewer', 'C. Lead', 'D. Manager', 'A. Planner', 'E. DocControl', 'E. DocControl', 'F. Client', 'G. Focal', 'H. Approver', 'E. DocControl'];
signers.forEach((who, i) => { book = must(W.sign(book, id, who, at(String(13 + i)), { hash: 'h2' })).book; });
const done = book.items[0];
eq([W.statusOf(done), W.current(done).status, W.current(done).ret.slice(0, 10), W.nextStep(W.current(done))], ['APPROVED', 'approved', '2025-02-23', null], 'the eleventh signature approves A2 on 23 Feb');
ok(/approved and locked/.test(W.sign(book, id, 'X', at('24')).error) && /cannot be returned/.test(W.giveBack(book, id, 'X', at('24'), 'late comment').error), 'an approved revision is locked');
r = must(W.revise(book, id, 'A. Planner', at('25'), { note: 'Issued for construction', purpose: 'IFC' }));
eq([r.item.cycles.map(c => c.rev + ':' + c.status), W.current(r.item).purpose], [['A1:superseded', 'A2:approved', 'B1:open'], 'IFC'], 'after approval the next revision is B1; A2 stays approved');

console.log('revision history, overdue and the audit trail');
eq(W.history(done), [
  { rev: 'A2', purpose: 'IFR', note: 'Area B float path added', submit: '2025-02-12', ret: '2025-02-23', days: 11, status: 'approved', current: true },
  { rev: 'A1', purpose: 'IFR', note: '', submit: '2025-02-03', ret: '2025-02-10', days: 7, status: 'superseded', current: false }], 'newest first: A2 took 11 days, A1 7');
const open = must(W.create(W.emptyBook(), { title: 'x', kind: 'document', due: '2025-02-20' }, 'A', at('03'))).item;
eq([W.overdueDays(open, '2025-02-20'), W.overdueDays(open, '2025-03-01'), W.overdueDays(done, '2025-06-01'), W.overdueDays({ ...open, due: null }, '2025-03-01')], [0, 9, 0, 0], 'due 20 Feb: 9 days overdue on 1 Mar; approved or undated items are never overdue');
eq(done.audit.length, 1 + 6 + 1 + 1 + 11, 'one line per action: created, 6 signatures, the return, the revision, 11 signatures');
eq([done.audit[0].text, done.audit[7].text, done.audit[8].text, done.audit[19].text], ['Created PRJ-GEN-PLN-0001 · Rev A1 (IFR)', 'Returned at Distributed — Rev A1: Float path of area B is missing', 'Rev A2 issued (IFR): Area B float path added', 'Transmittal signed — Rev A2 · approved'], 'the trail reads as it happened');

console.log('baselines and schedule changes; no external party');
r = must(W.create(book, { title: 'Baseline BL2', kind: 'baseline', subject: { kind: 'version', name: 'DEMO.003', hash: 'v3', ref: 3 } }, 'A. Planner', at('03')));
book = r.book; const bl = r.item.id;
eq([bl, r.item.docNo, W.current(r.item).steps.map(s => s.label)], ['RV-0002', 'RV-0002', ['Prepared', 'Planning lead check', 'Project controls approval', 'Issue']], 'RV-0002: no party, internal steps only; the number doubles as the document number');
eq(W.approvedVersions(book), [], 'nothing approved names a version yet');
['A. Planner', 'C. Lead', 'D. Manager', 'A. Planner'].forEach((who, i) => { book = must(W.sign(book, bl, who, at(String(4 + i)), { hash: 'v3' })).book; });
eq(W.approvedVersions(book), [{ id: 'RV-0002', docNo: 'RV-0002', title: 'Baseline BL2', kind: 'baseline', rev: 'A1', version: '3', by: 'A. Planner', at: at('07') }], 'the approved baseline names version 3');
r = must(W.create(book, { title: 'Add inspection hold', kind: 'change', party: 'CPY', subject: { kind: 'proposal', name: '+2 d on the finish', hash: 'p1', ref: 'pg7' } }, 'A. Planner', at('08')));
book = r.book;
eq(W.current(r.item).steps.map(s => s.label + (s.approve ? '*' : '')), ['Proposed', 'Impact check', 'Approval*', 'Submitted in', 'Approver*'], 'a schedule change: proposed, impact check, approval, then the client');
eq(W.counts(book, '2025-03-01'), { total: 3, draft: 1, review: 0, returned: 0, approved: 2, overdue: 0 }, 'register counts');

console.log('remarks');
r = must(W.remark(book, bl, 'D. Manager', at('09'), '  Server sign-off  412 '));
ok(r.item.audit[r.item.audit.length - 1].text === 'Server sign-off 412' && W.statusOf(r.item) === 'APPROVED' && /needs a person/.test(W.remark(book, bl, 'D', at('09'), ' ').error), 'a remark adds one audit line and changes nothing else');

console.log('nothing is changed in place');
const b0 = W.emptyBook(), c0 = must(W.create(b0, { title: 'x', kind: 'document' }, 'A', at('03'))), frozen = JSON.stringify(c0.book);
must(W.sign(c0.book, 'RV-0001', 'A', at('04'))); W.giveBack(c0.book, 'RV-0001', 'B', at('04'), 'r');
ok(b0.items.length === 0 && JSON.stringify(c0.book) === frozen, 'every action returns a new book');

console.log('review workflow: ' + n + ' checks ok');

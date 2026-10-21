// XLG-118..119 Extraction review queue (src/analysis/xlg/fieldReview.js), board 50. Synthetic findings built here: 138 open in 7 queues,
// Aurora DPR-051 R3 vs Final (214 of 214 equal) that closes with no person, and R-0412 Heron 12 Jun weather standby 6.5 h vs 7.0 h.
import { QUEUES, reviewQueue, needsPerson, compareFields, autoClose, openBy, decide, downstream, recordValue } from '../src/analysis/xlg/fieldReview.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };
const throws = (fn) => { try { fn(); return false; } catch { return true; } };

const n = (k) => String(k).padStart(4, '0');
let seq = 500;
const mk = (queue, extra = {}) => ({ id: 'R-' + n(seq++), report: 'Kestrel DPR-' + seq, day: '2025-11-20', queue, field: 'f', a: { value: 1, source: 'PDF' }, b: null, impact: 0, ...extra });
const fields = (k, bump) => Object.fromEntries(Array.from({ length: k }, (_, i) => ['F' + i, i === 0 && bump ? 2 : i]));
const R0412 = { id: 'R-0412', report: 'Heron DPR', day: '2025-06-12', queue: 'Excel vs PDF', field: 'Weather standby h', impact: 0.5, unit: 'h WOW',
  a: { value: 6.5, source: 'Operator B layout', grade: 'A' }, b: { value: 7.0, source: 'Coded Table2', grade: 'A' },
  log: [{ at: '2025-06-13 08:12', text: 'Both twins received in the Heron folder' }, { at: '2025-06-13 08:13', text: 'Extracted: layout 6.5 h (A), Table2 7.0 h (A)' }] };
const auroraTwin = { id: 'R-0414', report: 'Aurora DPR-051', day: '2025-12-10', queue: 'Draft vs final', field: 'all fields', a: { value: 'R3', source: 'R3' }, b: { value: 'Final', source: 'Final' },
  fields: { a: fields(214), b: fields(214) } };
const findings = [
  ...Array.from({ length: 41 }, () => mk('Low confidence', { a: { value: '048', source: 'PDF', grade: 'C' } })),
  R0412, ...Array.from({ length: 11 }, (_, i) => mk('Excel vs PDF', { a: { value: 14, source: 'PDF' }, b: { value: 14 + (i + 1) / 10, source: 'xlsx' }, impact: (i + 1) / 10 })),
  auroraTwin, ...Array.from({ length: 9 }, () => mk('Draft vs final', { a: { value: 'R0', source: 'R0' }, b: { value: 'R1', source: 'R1' }, fields: { a: fields(30), b: fields(30, true) } })),
  ...Array.from({ length: 6 }, () => mk('Two DPRs same day', { a: { value: '0233', source: 'DPR' }, b: { value: '0234', source: 'DPR' } })),
  ...Array.from({ length: 3 }, () => mk('Duplicate report no.', { a: { value: '017', source: 'MOM' }, b: { value: '017', source: 'MOM' } })),
  ...Array.from({ length: 4 }, () => mk('Typo dates', { a: { value: '2026-12-24', source: 'xlsx' } })),
  ...Array.from({ length: 63 }, () => mk('OCR values', { a: { value: 22, source: 'scan', ocr: true, conf: 0.62 } })),
];
const before = JSON.stringify(findings);
const Q = reviewQueue(findings, { at: '2025-06-13 08:13' });

// --- XLG-118 queues, counts, sort, auto-close
ok(Q.openCount === 138 && Q.queues.map(q => q.count).join() === '41,12,9,6,3,4,63' && Q.queues.length === 7, '138 open in 7 queues: ' + Q.queues.map(q => `${q.name} ${q.count}`).join(', '));
ok(Q.closed.length === 1 && Q.closed[0].id === 'R-0414' && Q.log[0] === 'Auto-closed: Aurora DPR-051 R3 and Final, 214 of 214 equal', Q.log[0]);
ok(!Q.closed[0].decision && Q.closed[0].audit.at(-1).text.startsWith('Auto-closed'), 'the twin closes with no person and a log line');
const xp = Q.open.filter(f => f.queue === 'Excel vs PDF');
ok(xp.every((f, i) => i === 0 || Math.abs(xp[i - 1].impact) >= Math.abs(f.impact)) && Q.open[0].impact >= Q.open.at(-1).impact, 'sorted by impact, largest first');
ok(compareFields({ x: 7, y: 'a' }, { x: '7.0', y: 'a' }).equal === 2 && compareFields({ x: 6.5 }, { x: 7 }).diffs[0] === 'x', 'numbers compare by value, 7 equals 7.0');

// --- XLG-119 always needs a person
ok(needsPerson(findings.at(-1)) === 'OCR' && needsPerson(R0412) === '2 sources' && needsPerson({ ...mk('Low confidence'), text: true }) === 'text'
  && needsPerson({ ...mk('Low confidence'), signedFinal: true }) === 'final' && needsPerson(mk('Two DPRs same day')) === 'day', 'OCR, 2 sources, text, final and day each keep the item for a person');
const ocrTwin = { ...auroraTwin, id: 'R-9001', b: { ...auroraTwin.b, ocr: true } };
ok(reviewQueue([ocrTwin]).openCount === 1 && throws(() => autoClose(ocrTwin)) && throws(() => autoClose(R0412)), 'an equal twin read by OCR stays open; auto-close is refused on a person rule');

// --- XLG-119 decision R-0412 as B
const item = Q.open.find(f => f.id === 'R-0412');
const op = openBy(item, 'Planner, Contractor A', 'today 09:20');
ok(throws(() => decide(op, { choice: 'B', reason: ' ', by: 'Planner', at: 't' })) && throws(() => decide(op, { choice: 'correct', reason: 'x', by: 'Planner', at: 't' })), 'a decision without a reason, or a correction without a value, is refused');
const d = decide(op, { choice: 'B', reason: 'Vessel log shows anchors on bottom 05:30; standby starts there.', by: 'Planner, Contractor A', at: 'today 09:25' });
const rec = recordValue(d);
ok(d.status === 'Decided' && rec.value === 7.0 && rec.a === 6.5 && rec.b === 7.0, '12 Jun weather down-time set to 7.0 h, both values 6.5 and 7.0 kept');
ok(d.audit.length === 5 && d.audit.map(l => l.text).join(' | ').includes('Opened: Excel vs PDF, impact 0.5 h WOW') && d.audit[4].text.startsWith('Decision B (7) by Planner'), '5 audit lines: ' + d.audit.map(l => l.text.split(/[,:]/)[0]).join(' / '));
const ds = downstream(item, { toDateBefore: 179.5, startA: '12:30', startB: '12:30', charter: 'Heron June' });
ok(ds.logbook.A.toDate === 186 && ds.logbook.B.toDate === 186.5 && ds.charter.hours.B === 7 && ds.schedule.change === false, 'downstream: WOW to date 186.0 or 186.5 h, charter June hours, schedule no change');
ok(JSON.stringify(findings) === before && item.audit.length === 3 && !item.decision, 'findings and the queued item are never edited');
const rj = decide(op, { choice: 'reject', reason: 'Ask the vessel for a revision', by: 'Planner', at: 't' });
ok(rj.status === 'Rejected' && recordValue(rj) === null && rj.audit.at(-1).text.includes('day kept open'), 'reject keeps the day open and posts no value');
ok(throws(() => reviewQueue([{ ...R0412, queue: 'Other' }])) && QUEUES.length === 7, 'an unknown queue is refused');

console.log(`\nfield review: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;

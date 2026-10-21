// XLG-183..186 Exhibit C compliance (src/analysis/xlg/excChecks.js) on the synthetic PFDD pack (contractDemo.js): automatic checks C-01..C-15,
// manual checks with evidence C-16..C-22, the submission calendar from EFFECTIVE DATE / NTP, the 60-day look-ahead in contract format. Board 65.
import { PFDD } from '../src/analysis/xlg/contractDemo.js';
import { unzipSync, strFromU8 } from 'fflate';
import { writeXlsx } from '../src/analysis/quality/xlsx.js';
import { lookAheadSheet } from '../src/workspace/logic/xlgContract.js';
import { autoChecks, manualChecks, manualResult, attachEvidence, markPass, checkSummary, submissionCalendar, lookAhead } from '../src/analysis/xlg/excChecks.js';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('PASS  ' + msg); } else { fail++; console.log('FAIL  ' + msg); } };
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (want ' + JSON.stringify(b) + ')'}`);

// --- XLG-183
const auto = autoChecks(PFDD), c = (id, rows = auto) => rows.find((x) => x.id === id);
eq(auto.map((x) => x.id), Array.from({ length: 15 }, (_, i) => 'C-' + String(i + 1).padStart(2, '0')), 'C-01..C-15 run');
eq(checkSummary(auto), { pass: 11, warn: 2, fail: 2, open: 0, total: 15 }, '11 pass, 2 warn, 2 fail');
eq([c('C-11').result, c('C-11').value], ['fail', 'PD-03 gap 22 d (piles 2027-04-18, HO 2027-05-10)'], 'C-11 fails PD-03 at 22 d against 30 d');
eq([c('C-06').result, c('C-06').value], ['fail', '14 open ends (9 no successor, 5 no predecessor)'], 'C-06 fails with 14 open ends');
eq([c('C-10').result, c('C-15').result, c('C-10').value], ['warn', 'warn', 'KD9b not mapped'], 'C-10 and C-15 warn');
eq([c('C-09').value, c('C-14').value], ['Rev 53 · 0 d old at the data date', 'PD-02 last bay 2026-10-02 (≥ 2026-09-24)'], 'look-ahead age and last bay values');
eq(auto.every((x) => x.clause), true, 'every automatic check cites its ExC4 clause');
const bare = autoChecks({ ...PFDD, facts: { openEnds: { noSucc: 0, noPred: 0 } } });
eq([c('C-06', bare).result, c('C-01', bare).result, c('C-01', bare).value], ['pass', 'open', 'not in this schedule'], 'a fact the schedule does not carry stays open, never guessed');
ok(throws(() => autoChecks({ ...PFDD, auto: [{ id: 'C-99', kind: 'nope' }] }), /unknown check kind/), 'unknown kind refused');

// --- XLG-184
const man = manualChecks(PFDD);
eq(man.map((x) => [x.id, x.clause, x.result]), [['C-16', '39', 'open'], ['C-17', '40', 'pass'], ['C-18', '38', 'pass'], ['C-19', '32', 'open'], ['C-20', '56', 'warn'], ['C-21', '57', 'pass'], ['C-22', '35', 'pass']], 'C-16..C-22 cite their clause with their result');
const c20 = PFDD.manual.find((x) => x.id === 'C-20');
eq([c20.evidence.length, c('C-20', man).value, manualResult(markPass(c20, { by: 'planner', at: '2026-09-14' }))], [2, 'IR-PFDD-02 interface register rev 3 · 31 of 34 matched', 'warn'], 'C-20 holds two evidence files and stays warn with 31 of 34, even ticked');
const c16 = PFDD.manual.find((x) => x.id === 'C-16');
ok(throws(() => markPass(c16, { by: 'planner' }), /only with evidence/), 'no manual check passes without a file');
eq(manualResult(markPass(attachEvidence(c16, { name: 'histograms.pdf', by: 'planner', at: '2026-09-14' }), { by: 'planner', at: '2026-09-14' })), 'pass', 'C-16 passes once a file is attached and ticked');
eq(manualResult(attachEvidence(c16, { name: 'histograms.pdf' })), 'open', 'evidence without a tick stays open');
ok(throws(() => attachEvidence(c16, { name: ' ' }), /file name/), 'evidence without a name refused');
eq(checkSummary([...auto, ...man]), { pass: 15, warn: 3, fail: 2, open: 2, total: 22 }, 'pack: 15 pass, 3 warn, 2 fail, 2 open of 22');

// --- XLG-185
const sub = submissionCalendar(PFDD), s = (id) => sub.find((x) => x.id === id);
eq([s('EPS-P2').due, s('EPS-P2').status, s('EPS-P2').days, s('IR-P2').due, s('IR-P2').status, s('IR-P2').days], ['2026-09-09', 'late', 5, '2026-09-09', 'late', 5], 'E/P/S DWTS and interface register Phase 2 due 09 Sep 2026, late 5 d');
eq([s('DWTS-P2').due, s('DWTS-P2').status, s('DWTS-P2').days], ['2026-10-09', 'due', 25], 'full DWTS due 09 Oct 2026, in 25 d');
eq([s('LA-R53').due, s('LA-R53').basis, s('LA-R53').status], ['2026-09-14', 'weekly', 'submitted'], 'weekly look-ahead due 14 Sep, submitted');
eq([s('LA-P2').due, s('DWTS-P1').due, s('WBS-L4').due, s('WBS-L4').status], ['2026-08-17', '2025-11-23', '2025-10-01', 'approved'], 'NTP2 + 7, NTP1 + 60, ED + 30');

// --- XLG-186
const la = lookAhead(PFDD);
eq([la.from, la.to, la.rows.length, la.overdue], ['2026-09-14', '2026-11-12', 11, 2], 'window 14 Sep-12 Nov 2026 lists 11 rows, 2 overdue');
eq(la.rows.map((r) => r.cat + ':' + r.status), ['a:completed', 'b:completed', 'c:completed', 'd:open', 'e:open', 'f:completed', 'g:overdue', 'h:open', 'i:overdue', 'i:open', 'j:open'], 'categories a-k with open / overdue / completed');
eq([la.emptyCats, la.rows[6].remarks], [['k'], 'IF-08, 19, 27 open'], 'category k empty, remarks kept');
ok(!la.rows.some((r) => r.activity === 'MDDR rev 4' || r.activity === 'Jacket PD-05 fabrication start'), 'finished non-early work and work after the window stay out');

const sheet = strFromU8(unzipSync(writeXlsx([lookAheadSheet(la, 'PFDD 60-day look-ahead')]))['xl/worksheets/sheet1.xml']);
ok(sheet.includes('<pageSetup paperSize="9" orientation="landscape"/>') && (sheet.match(/<row /g) || []).length === 4 + 11, 'look-ahead exports as one A4 landscape sheet: title, window, blank, header and 11 rows');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

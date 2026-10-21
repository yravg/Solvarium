// XLG-167..170, 172, 173 CD register (src/analysis/xlg/cdRegister.js) on the synthetic PFCC contract (contractDemo.js): register of 18 CDs and
// 9 NTPs, NTP register with the chain and the broken interval, key dates, scope tree with struck items, the four bases, the terms of one CD,
// extension lines and the append-only history. Hand-computed from the design boards 61 / 62.
import { PFCC } from '../src/analysis/xlg/contractDemo.js';
import { cdBook, cdRegister, ntpRegister, keyDates, scopeTree, strikeEffect, basesTable, cdTerms, cdHistory, addHistory, defaultDriver } from '../src/analysis/xlg/cdRegister.js';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('PASS  ' + msg); } else { fail++; console.log('FAIL  ' + msg); } };
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (want ' + JSON.stringify(b) + ')'}`);

// --- XLG-167 register
const reg = cdRegister(PFCC), row = (k) => reg.rows.find((r) => r.key === k);
eq([reg.cds, reg.ntps], [18, 9], 'PFCC lists 18 CDs and 9 NTPs');
eq([row('E#5/CD2').required, row('E#5/CD2').stated, row('E#5/CD2').delta], ['2026-07-31', '2026-03-03', 150], 'NTP#5 CD2 required 31 Jul 2026, stated 03 Mar 2026, +150');
eq([row('E#5/CD2').forecast, row('E#5/CD2').status, row('E#5/CD2').days], ['2026-09-22', 'late', -53], 'NTP#5 CD2 forecast 22 Sep 2026 by the driver, late 53 d');
eq([row('E#5/CD2').maps.spider, row('E#5/CD2').maps.p6, row('E#5/CD2').ldRef, row('E#5/CD2').platforms], ['HO-PC26', 'A2650', 'Art. 16.2', 'PC-21..26'], 'NTP#5 CD2 maps to HO-PC26 / A2650, LD Art. 16.2');
const want = {
  'E#1/CD1': ['2025-05-20', 0], 'E#1/CD2': ['2025-08-11', 0], 'E#2/CD2': ['2025-11-16', 0], 'E#4/CD2': ['2026-01-03', 16], 'E#3/CD2': ['2026-04-10', 54],
  'E#5/CD1': ['2026-05-08', 150], 'E#6/CD1': ['2026-07-29', 92], 'E#6/CD2': ['2026-09-01', 92], 'F#1/CD1': ['2027-02-18', 0], 'F#1/CD2': ['2027-03-08', 0],
  'F#2/CD1': ['2027-03-12', 0], 'F#2/CD2': ['2027-03-22', 0], 'F#3/CD1': ['2027-04-18', 0], 'F#3/CD2': ['2027-05-20', 0],
};
for (const [k, [req, d]] of Object.entries(want)) eq([row(k).required, row(k).delta], [req, d], `${k} required and delta`);
eq([row('E#4/CD2').stated, row('E#3/CD2').stated, row('E#6/CD2').stated], ['2025-12-18', '2026-02-15', '2026-06-01'], 'stated CD2 of E#4, E#3, E#6');
eq([row('E#1/CD1').status, row('E#1/CD1').actual, row('F#2/CD2').status, row('F#2/CD2').days, row('F#1/CD1').status, row('F#1/CD1').days], ['achieved', '2025-05-16', 'late', -4, 'float', 6], 'achieved, late and float states');
eq(defaultDriver(PFCC), 'p6', 'driver defaults to the approved DWTS (P6 R14)');
eq(cdRegister(PFCC, { driver: 'airl' }).rows.find((r) => r.key === 'F#2/CD2').days, -10, 'another driver gives another lateness');
eq(cdRegister(PFCC, { forecasts: { 'F#2/CD2': '2027-03-20' } }).rows.find((r) => r.key === 'F#2/CD2').days, 2, 'a forecast handed in (open schedule) wins');

// --- XLG-169 NTP register + key dates
const ntps = ntpRegister(PFCC), n = (id) => ntps.find((r) => r.id === id);
eq(ntps.map((r) => r.chain), ['2024-03-08', '2024-06-26', '2024-09-08', '2024-11-15', '2025-02-26', '2025-05-29', '2025-07-13', '2025-08-12', '2025-09-11', '2025-10-11'], 'chain effective in sequence order (G#1 11 Oct 2025)');
eq(ntps.map((r) => r.delta), [0, 0, 16, 54, 152, 90, 0, 0, 0, null], 'NTP register delta chain - stated (E#5 +152)');
eq([n('E#3').gap, n('E#3').interval, n('E#3').next, n('E#3').flag], [5, 103, 'E#5', true], 'E#3 to E#5 stated 5 d apart, the campaign needs 103: flagged');
eq([n('E#1').flag, n('E#5').flag, n('E#6').flag], [false, false, false], 'intervals that hold are not flagged');
eq([n('G#1').issued, n('G#1').stated], [null, null], 'G#1 not issued: chain date only');
const kd = keyDates(PFCC), k = (id) => kd.find((r) => r.id === id);
eq([k('KD2').due, k('KD2').forecast, k('KD2').status, k('KD2').days, k('KD2').draft], ['2026-09-13', '2026-09-22', 'late', -9, true], 'KD2 due 13 Sep 2026, forecast 22 Sep: late 9 d, draft');
eq(kd.map((r) => r.due), ['2025-10-13', '2026-02-13', '2026-08-13', '2026-09-13', '2026-10-13'], 'key dates = NTP + months');
eq([k('KD1').status, k('KD8').status, k('KD8').days], ['achieved', 'float', 7], 'KD1 achieved, KD8 7 d float');

// --- XLG-168 scope tree + strike
const tree = scopeTree(PFCC, 'E#5'), pc = (id) => tree.platforms.find((p) => p.id === id);
eq(tree.platforms.map((p) => [p.id, p.days]), [['PC-21', 12], ['PC-22', 18], ['PC-23', 18], ['PC-24', 14], ['PC-25', 15], ['PC-26', 19]], 'E#5 platforms with their days');
eq(pc('PC-25').items.map((t) => [t.code, t.days, t.struck || null]), [['O', 15, null], ['T', 0, 'INS-39']], 'PC-25 riser struck by INS-39, kept visible at 0 d');
eq(pc('PC-21').part + '/' + pc('PC-22').part, 'first/further', 'first platform carries CD1');
eq(strikeEffect(PFCC, 'INS-39'), { line: 'INS-39', key: 'E#5/CD2', with: '2026-07-31', without: '2026-08-04', delta: -4 }, 'INS-39 changes NTP#5 CD2 by -4 d');
eq(strikeEffect(PFCC, 'INS-29').delta, -7, 'INS-29 (PC-04 topside reuse) -7 d on E#1 CD2');
ok(throws(() => strikeEffect(PFCC, 'INS-99'), /unknown line/), 'unknown line refused');

// --- XLG-172 bases + XLG-173 terms and lines
const bt = basesTable(PFCC), br = (id) => bt.rows.find((r) => r.ntp === id).values;
eq(bt.bases.map((b) => b.id + (b.contract ? '*' : '')), ['initial', 'ins12', 'opt1', 'opt2*'], 'four bases, Option 2 the contract basis');
eq([br('E#5').initial, br('E#5').ins12, br('E#5').opt1, br('E#5').opt2], ['2026-06-14', '2026-06-22', '2026-03-03', '2026-07-31'], 'NTP#5 CD2 14 Jun / 22 Jun / 03 Mar / 31 Jul 2026');
eq(bt.rows.map((r) => r.delta), [0, 0, 16, 54, 150, 92], 'bases table delta Opt 2 - stated');
eq([br('E#4').initial, br('E#4').ins12, br('E#3').initial, br('E#3').ins12, br('E#6').initial, br('E#6').ins12], ['2026-04-12', '2025-12-26', '2026-02-21', '2026-03-27', '2026-07-30', '2026-08-18'], 'E#4 / E#3 / E#6 initial and INS-12');
eq(cdBook(PFCC).find((b) => b.id === 'E#2').effective, '2024-06-26', 'NTP#2 effective 26 Jun 2024 (08 Mar + 110)');
const t = cdTerms(PFCC, 'E#5/CD2');
eq([t.from, t.base, t.cd1, t.required, t.stated, t.delta, t.differs, t.statedEffective], [{ id: 'E#3', effective: '2024-11-15', interval: 103 }, '2026-04-26', '2026-05-08', '2026-07-31', '2026-03-03', 150, 'effective', '2024-09-27'], 'NTP#5 CD2 terms: chain from E#3, EDATE 26 Apr, CD1 08 May, +150 from the effective date');
eq(t.terms.reduce((s, x) => s + x.days, 0), 96, 'NTP#5 terms sum 12 + 84');
const e6 = cdRegister(PFCC).rows.find((r) => r.key === 'E#6/CD2'), withEot = { ...PFCC, lines: PFCC.lines.map((l) => (l.id === 'EOT-11' ? { ...l, status: 'approved' } : l)) };
eq([e6.required, cdRegister(withEot).rows.find((r) => r.key === 'E#6/CD2').required], ['2026-09-01', '2026-09-19'], 'EOT-11 stays out until approved (then 19 Sep 2026)');
eq(cdRegister({ ...PFCC, basis: 'opt1' }).rows.find((r) => r.key === 'E#5/CD2').required, '2026-03-03', 'basis Option 1 gives the stated date');
ok(throws(() => cdRegister({ ...PFCC, basis: 'nope' }), /unknown basis/), 'unknown basis refused');
ok(throws(() => cdTerms(PFCC, 'E#5'), /not a CD key/), 'bad CD key refused');

// --- XLG-170 history
const h = cdHistory(PFCC, 'E#5/CD2');
eq([h.length, h[0].source, h[4].source], [5, 'NTP#5 letter OB-NTP-E5', 'Dispute D-02'], 'NTP#5 CD2 lists its 5 entries');
const added = addHistory([], { cd: 'E#5/CD2', date: '2026-09-15', source: 'INS-44', change: 'PC-23 cold cut removed', effect: '-3 d' });
const h6 = cdHistory(PFCC, 'E#5/CD2', added);
eq([h6.length, h6[5].source, JSON.stringify(h6.slice(0, 5)) === JSON.stringify(h)], [6, 'INS-44', true], 'a new INS adds a 6th entry, the first 5 unchanged');
eq(cdHistory(PFCC, 'E#5/CD2', addHistory([], { cd: 'E#5/CD2', date: '2024-10-01', source: 'letter', change: 'x' }))[1].source, 'letter', 'entries list in date order');
ok(throws(() => addHistory([], { cd: 'E#5/CD2', date: '2026-09-15', source: '', change: 'x' }), /source document/), 'an entry without its source document is refused');
ok(PFCC.history.length === 5, 'the model history is not edited');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

// WF-T08 (CONTROL-06 / CONTROL-13): an accounting cost report becomes actual cost (ACWP): agent/costActuals.js (header, mapping, spread, apply),
// agent/costChat.js (the chat turn and its proposal), agent/fileRole.js (a cost report is context, not a schedule or a progress return) and the
// chat's CPI answer (agent/answers.js evmText cites the report). Synthetic workbook only, built here. Hand counts on the construction demo:
//   rates LAB 220, EXC 600, PIL 1400, CRP 260, STL 340, MEP 310 -> BAC A2 3,300 · A3 8,880 · A4 14,880 · A5 13,020 · A14 6,800 · project 222,870
//   progress set here: A2 Complete, A3 Complete, A4 Active 4 of 8 wd left (50 %), A5 Active 5 of 7 left (28.57 %)
//   BCWP = 3,300 + 8,880 + 14,880 x 0.50 + 13,020 x 0.2857 = 3,300 + 8,880 + 7,440 + 3,719.814 = 23,339.814
//   A2 carries an imported actual of 3,000 before the report (ACWP before = 3,000)
// Usage: npm run test:cost-actuals
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { writeXlsx } from '../src/analysis/quality/xlsx.js';
import { readDsvBook } from '../src/io/xlsxDsvBook.ts';
import { refFromBook } from '../src/workspace/logic/chatRefs.js';
import { amountOf, costSheet, mapCostReport, costChanges, applyCostFix } from '../src/agent/costActuals.ts';
import { costChatTurn } from '../src/agent/costChat.ts';
import { fileRole, sheetKind, refusal } from '../src/agent/fileRole.js';
import { evaCompute } from '../src/workspace/logic/eva.js';
import { evmText } from '../src/agent/answers.ts';
import { scheduleApi } from '../src/agent/scheduleApi.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };
const near = (a, b, m) => ok(Math.abs(a - b) < 1e-6, `${m} (${a} = ${b})`);
const u8 = (x) => new Uint8Array(x instanceof ArrayBuffer ? x : x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength));
const book = (name, sheets) => { const b = u8(writeXlsx(sheets)); return { bytes: b, ref: refFromBook(name, b.length, readDsvBook(b)) }; };

const base = E.datasets.construction();
const P = { ...base, activities: base.activities.map(a => ({ ...a, ...({ A2: { status: 'Complete', actCost: 3000 }, A3: { status: 'Complete' }, A4: { status: 'Active', remain: 4 }, A5: { status: 'Active', remain: 5 } }[a.id] || {}) })) };
const START = '2024-07-01';
const ev0 = evaCompute({ project: P, startDate: START }).project;
near(ev0.bac, 222870, 'fixture: BAC of the construction demo');
near(ev0.bcwp, 23339.814, 'fixture: BCWP by hand');
near(ev0.acwp, 3000, 'fixture: ACWP before = the imported 3,000 on A2');

console.log('amountOf');
ok(amountOf('9,100.00') === 9100 && amountOf('(1,200.50)') === -1200.5 && amountOf('1.234,50') === 1234.5 && amountOf('£ 900') === 900 && amountOf(250) === 250, 'amounts as accounting writes them: thousands commas, (negative), 1.234,50, currency signs');
ok(amountOf('—') === null && amountOf('') === null && amountOf('n/a') === null && amountOf(null) === null, 'a cell with no number is null, never 0');

const REPORT = [['Cost report · period 07 (synthetic)'], [],
  ['Cost Code', 'Description', 'Budget', 'Committed', 'Actual to Date (GBP)'],
  ['A2', 'Mobilise & site setup', 3300, 0, 3500],
  ['CC-310', 'Site clearing', 8880, 1000, '9,100.00'],
  ['GRD', 'Groundworks & foundations', 112000, 2500, 8000],
  ['SUP', 'Superstructure', 26200, 0, 400],
  ['A14', 'Steel frame A', 6800, 0, 400],
  ['ZZ-900', 'Site insurance', 0, 0, 1200],
  ['', 'Total', 156380, 3500, 22600]];
const R = book('cost-report-p07.xlsx', [{ name: 'Period 07', rows: REPORT }]);

console.log('recognised by its headers');
const cs = costSheet(R.ref.sheets[0].rows);
ok(cs && cs.head === 1 && cs.actual === 4 && cs.budget === 2 && cs.committed === 3 && cs.keys[0] === 0 && cs.names[0] === 1, 'header row (after the title; the empty row is dropped): Cost Code (code), Description (name), Budget, Committed, "Actual to Date (GBP)" (actual cost)');
ok(sheetKind(R.ref.sheets[0].rows) === 'cost', 'sheetKind: a cost report, not a progress return ("Actual to date" is cost)');
ok(fileRole('cost-report-p07.xlsx', { bytes: R.bytes }) === 'table-context', 'fileRole: context for the chat, never imported as a schedule');
ok(/is a cost report, not a schedule.*bring in actual cost/.test(refusal('cost-report-p07.xlsx', { bytes: R.bytes })), 'refusal names the path that works: attach on Home, "bring in actual cost"');
const prog = [['Activity ID', '% Complete', 'Actual Start'], ['A2', 100, '2024-07-01']];
ok(costSheet(prog) === null && sheetKind(prog) === 'progress', 'a progress return (% Complete, Actual Start) stays a progress return');
ok(costSheet([['Code', 'Description', 'Actual'], ['A2', 'x', 5]]) === null, 'a bare "Actual" column with no budget or committed beside it is not read as cost');
ok(costSheet([['WBS', 'ACWP'], ['A2', 5]]) !== null && costSheet([['Account', 'Spent to date'], ['A2', 5]]) !== null, 'ACWP / "Spent to date" are cost columns on their own');

console.log('rows map to activities or WBS: by code, then by name');
const m = mapCostReport(P, R.ref.sheets[0].rows), row = (code) => m.rows.find(x => x.code === code);
ok(m.ok && m.rows.length === 6, 'six cost rows; the Total row and the title are skipped');
ok(row('A2').status === 'mapped' && row('A2').target.id === 'A2' && row('A2').target.by === 'activity id', 'A2 → activity A2 by its id');
ok(row('CC-310').target.id === 'A3' && row('CC-310').target.by === 'activity name' && row('CC-310').amount === 9100, 'CC-310 "Site clearing" → A3 by name, "9,100.00" read as 9,100');
ok(row('GRD').target.kind === 'wbs' && row('GRD').target.path === 'Groundworks & foundations' && row('GRD').target.by === 'WBS name', 'GRD "Groundworks & foundations" → that WBS by name');
// spread by earned value: A4 7,440 and A5 3,719.814 earn in that WBS (the rest 0) -> A4 = 8,000 x 7,440 / 11,159.814 = 5,333.42, A5 = the rest 2,666.58
ok(row('GRD').spread.basis.startsWith('earned value') && JSON.stringify(row('GRD').spread.acts) === JSON.stringify([['A4', 5333.42], ['A5', 2666.58]]), 'the WBS amount is shared by earned value: A4 5,333.42, A5 2,666.58 (by hand)');
ok(row('SUP').status === 'subtotal' && /subtotal of the 1 row/.test(row('SUP').why), 'SUP (Superstructure) with A14 listed inside it is read as a subtotal, not added twice');
ok(row('A14').target.id === 'A14' && row('ZZ-900').status === 'unmatched' && /no activity or WBS/.test(row('ZZ-900').why), 'A14 maps; ZZ-900 "Site insurance" is unmatched, with why');
ok(m.total === 22600 && m.mappedTotal === 21000 && m.unmatchedTotal === 1200 && m.committedTotal === 3500, 'totals: file 22,600 = mapped 21,000 + unmatched 1,200 + subtotal 400; committed 3,500');
const ch = costChanges(P, m.perAct);
ok(JSON.stringify(ch.map(c => [c.id, c.before, c.after])) === JSON.stringify([['A2', 3000, 3500], ['A3', 0, 9100], ['A4', 0, 5333.42], ['A5', 0, 2666.58], ['A14', 0, 400]]), 'changes: A2 3,000 → 3,500, A3 → 9,100, A4 → 5,333.42, A5 → 2,666.58, A14 → 400');

console.log('Accept writes a.actCost; Earned value reads it');
const fix = { kind: 'cost', acts: ch.map(c => [c.id, c.after]), source: { file: 'cost-report-p07.xlsx', sheet: 'Period 07', rows: 5, total: 21000 } };
const Q = applyCostFix(P, fix), ev1 = evaCompute({ project: Q, startDate: START }).project;
ok(Q.activities.find(a => a.id === 'A3').actCost === 9100 && Q.activities.find(a => a.id === 'A6') === P.activities.find(a => a.id === 'A6') && Q.ext.costReport.file === 'cost-report-p07.xlsx', 'applyCostFix: the five activities get actCost, the others are the same objects, ext.costReport cites the file');
ok(P.activities.find(a => a.id === 'A3').actCost === undefined, 'applyCostFix does not touch the project it is given');
near(ev1.acwp, 21000, 'ACWP after = 21,000');
near(ev1.cpi, 23339.814 / 21000, 'CPI after = 23,339.814 / 21,000 = 1.111');
near(ev1.eac, 21000 + (222870 - 23339.814) * 21000 / 23339.814, 'EAC after = 21,000 + (222,870 - 23,339.814) / CPI');

console.log('WBS codes, names, ambiguity and Performance Input facts');
const X = { ...P, wbsNames: { CIV: 'Civil works', 'CIV / FDN': 'Foundations', 'MEC / FDN': 'Machine foundations' },
  activities: P.activities.map(a => (a.id === 'A4' ? { ...a, wbs: 'CIV / FDN' } : a.id === 'A5' ? { ...a, wbs: 'MEC / FDN' } : a.id === 'A6' ? { ...a, wbs: 'CIV / DRN' } : a)) };
const mx = mapCostReport(X, [['WBS', 'WBS Name', 'Actual Cost'], ['CIV', '', 1000], ['FDN', '', 500], ['', 'Machine foundations', 300], ['CIV / FDN', '', 200]]);
ok(mx.rows[0].target.path === 'CIV' && mx.rows[0].target.by === 'WBS code', 'a WBS code (P6 short name) → that WBS node');
ok(mx.rows[1].status === 'unmatched' && /used by 2 WBS nodes/.test(mx.rows[1].why), 'FDN is the code of two nodes (CIV / FDN, MEC / FDN): unmatched, the reason names both');
ok(mx.rows[2].target.path === 'MEC / FDN' && mx.rows[2].target.by === 'WBS name', 'a WBS name kept by the P6 import (project.wbsNames) → its node');
ok(mx.rows[3].target.path === 'CIV / FDN' && mx.rows[0].status === 'subtotal', 'a full WBS path maps; CIV, with CIV / FDN listed inside it, becomes the subtotal');
const ar = { ...P, ext: { F34: { archive: [{ id: 1, rows: [{ id: 'A3', actualCost: 50 }] }] } } };
const ma = mapCostReport(ar, R.ref.sheets[0].rows);
ok(ma.rows.find(x => x.code === 'CC-310').status === 'kept' && ma.archived.includes('A3') && !ma.perAct.has('A3'), 'A3 holds Performance Input facts (Earned value reads those): its row is kept out, said why');
ok(mapCostReport(P, [['Activity ID', 'Duration'], ['A2', 5]]).reason === 'no-header' && mapCostReport({ activities: [] }, REPORT).reason === 'no-plan', 'refusals: no cost header, no schedule open');
const ms = mapCostReport(P, [['Activity ID', 'Description', 'Budget', 'Actual'], ['A1', 'Notice to proceed', 0, 100], ['A30', 'Handover', 0, 100]]);
ok(ms.perAct.get('A1') === 100, 'a milestone named by its id takes its own row');
const eq = mapCostReport({ ...P, resources: [] }, [['WBS', 'Actual cost'], ['Superstructure', 1000]]);
ok(eq.rows[0].spread.basis === 'equal shares' && eq.rows[0].spread.acts.every(([, v]) => v === 250), 'no budget and no progress in the WBS: equal shares over its 4 activities (250 each)');

console.log('the chat turn (agent/costChat.js) and the CPI answer');
const host = { E, project: P, state: { startDate: START }, attachProposalImpact: (x) => x };
const app = { project: P, E, state: host.state, schedule: () => scheduleApi(host) };
const t = await costChatTurn(app, { msg: 'bring in actual cost', refs: [R.ref] }, { revs: [] });
ok(t && t.tool === 'propose' && t.reply.proposal.kind === 'cost' && /^ac\d+$/.test(t.reply.proposal.id) && !('project' in t.reply.proposal), '"bring in actual cost" with the report attached → a cost proposal (no project copy kept)');
ok(JSON.stringify(t.reply.proposal.fix.acts) === JSON.stringify(fix.acts) && t.reply.proposal.edits.length === 5 && t.reply.proposal.edits[0].field === 'actual cost' && t.reply.proposal.edits[0].before === '£ 3,000.00' && t.reply.proposal.edits[0].after === '£ 3,500.00', 'the card: five actual-cost rows, before → after in the project currency');
const txt = t.reply.text;
// WF-T21: the baseline comes from answersApp.js baselineRev (one copy): none with one version, else the first saved one (no F05 designation here)
ok(/baseline: the open schedule itself \(no second version saved\)/.test(txt), 'one version: the earned value names the open schedule as its baseline');
{ const two = await costChatTurn(app, { msg: 'bring in actual cost', refs: [R.ref] }, { revs: [{ key: 'r1', label: 'Update 1', project: P }, { key: 'r2', label: 'Update 2', project: P }] });
  ok(/baseline: Update 1 \(first saved version\)/.test(two.reply.text), 'two versions, none designated: baseline Update 1 (first saved version), the label the CPI answer uses'); }
ok(/Mapped\*\* \(4 rows, £ 21,000\.00\)/.test(txt) && /Not matched\*\* \(1 row, £ 1,200\.00/.test(txt) && /ZZ-900/.test(txt), 'the reply shows the mapping and the unmatched row with its amount');
ok(/CPI 7\.780 → \*\*1\.111\*\*/.test(txt) && /ACWP £ 3,000\.00 → \*\*£ 21,000\.00\*\*/.test(txt), 'CPI before → after 7.780 → 1.111 (23,339.814 / 3,000 and / 21,000), ACWP 3,000 → 21,000');
ok(/Committed £ 3,500\.00 is read, not loaded/.test(txt) && /subtotal/.test(txt) && /one step/.test(txt), 'committed is read, not loaded; the subtotal row is said; Accept is one step');
ok((await costChatTurn(app, { msg: 'Use this cost report to update actual cost per WBS and tell me the CPI and EAC', refs: [R.ref] }, { revs: [] })).reply.proposal.kind === 'cost', 'CONTROL-06 wording ("use this cost report to update actual cost per WBS and tell me the CPI and EAC") → the same proposal');
ok(await costChatTurn(app, { msg: 'what is in the second sheet?', refs: [R.ref] }, { revs: [] }) === null, 'a question that does not ask to load the report is left to the file read-out');
ok(await costChatTurn({ ...app, project: Q }, { msg: 'what is the CPI?', refs: [R.ref] }, { revs: [] }) === null, 'once applied, "what is the CPI?" goes to the answer route (nothing left to load)');
const pre = await costChatTurn(app, { msg: 'what is the CPI?', refs: [R.ref] }, { revs: [] });
ok(pre && pre.reply.proposal && /CPI 7\.780 → \*\*1\.111\*\*/.test(pre.reply.text), 'asked for the CPI with the report not loaded yet: the proposal shows CPI now and after');
const money = (v) => '£ ' + (+v).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ans = evmText({ ok: true, ind: ev1, money, acts: [], explain: false, basis: 'the open schedule itself', rev: 'open schedule', dataDate: '01/07/2024', p: Q });
ok(/CPI \*\*1\.111\*\*/.test(ans) && /ACWP source:\*\* cost report cost-report-p07\.xlsx \(sheet Period 07\), loaded in chat: 5 rows, £ 21,000\.00/.test(ans), 'the CPI answer reads the new actuals (1.111) and cites the cost report as the ACWP source');
ok(!/ACWP source/.test(evmText({ ok: true, ind: ev0, money, acts: [], basis: 'x', rev: 'r', dataDate: 'd', p: P })), 'without a loaded cost report the answer has no ACWP source line');

console.log(`\n${n} checks passed`);

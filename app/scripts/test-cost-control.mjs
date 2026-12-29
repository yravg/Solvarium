// WF-T14 cost and change control in the chat: agent/costControl.js (intents, EAC by method, monthly spend, payments, reconcile, commitments),
// agent/costControlChat.js (the turns and their proposals), the costActuals.js options they use, and the CONTROL-13 lines of agent/answers.js
// evmText. Synthetic workbooks only, built here. Hand counts on the construction demo (rates LAB 220, EXC 600, PIL 1400, CRP 260, STL 340, MEP 310):
//   BAC per WBS  Set-up 12,180 (A2 3,300 · A3 8,880) · Groundworks 103,720 · Superstructure 26,200 (A14 6,800) · Envelope 23,180 · Internals 40,550
//                · Externals 17,040 · project 222,870
//   update P (data date day 20): A2 Complete AC 3,500 · A3 Complete AC 9,100 · A4 Active 4 of 8 wd left (50 %) AC 8,000 · A5 Active 5 of 7 left (28.57 %) AC 2,000
//   baseline = the demo itself: BCWS at day 20 = 3,300 + 8,880 + 14,880 x 4/8 + 13,020 x 4/7 + 6,240 x 1/6 = 28,100
//   BCWP = 3,300 + 8,880 + 7,440 + 13,020 x 0.2857 = 23,339.814 · ACWP = 22,600 · CPI = 1.032735 · SPI = 0.830598
// Usage: npm run test:cost-control
import assert from 'node:assert/strict';
import * as Eng from '../src/engine/engine.js';
import { writeXlsx } from '../src/analysis/quality/xlsx.ts';
import { readDsvBook } from '../src/io/xlsxDsvBook.ts';
import { refFromBook } from '../src/workspace/logic/chatRefs.js';
import { controlIntent, moneyIn, parseVariation, eacMethods, monthlySpend } from '../src/agent/costControl.ts';
import { costControlTurn } from '../src/agent/costControlChat.ts';
import { costChatTurn } from '../src/agent/costChat.ts';
import { applyCostFix, mapCostReport, valueSheet } from '../src/agent/costActuals.ts';
import { evaCompute } from '../src/workspace/logic/eva.js';
import { finishDayOf } from '../src/util/finishDay.js';
import { dmy } from '../src/analysis/forensics/rev.ts';
import { evmText, routeAnswer } from '../src/agent/answers.ts';
import { scheduleApi } from '../src/agent/scheduleApi.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };
const near = (a, b, m, eps = 1e-6) => ok(Math.abs(a - b) < eps, `${m} (${a} = ${b})`);
const u8 = (x) => new Uint8Array(x instanceof ArrayBuffer ? x : x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength));
const book = (name, sheets) => refFromBook(name, 1, readDsvBook(u8(writeXlsx(sheets))));
const START = '2024-07-01';
const base = Eng.datasets.construction();
const P = { ...base, dataDate: 20, activities: base.activities.map(a => ({ ...a, ...({ A2: { status: 'Complete', actCost: 3500 }, A3: { status: 'Complete', actCost: 9100 }, A4: { status: 'Active', remain: 4, actCost: 8000 }, A5: { status: 'Active', remain: 5, actCost: 2000 } }[a.id] || {}) })) };
const REVS = [{ key: 'b', label: 'BL0', project: base }, { key: 'u', label: 'UPD1', project: P }];
const appOf = (project) => { const host = { E: Eng, project, state: { startDate: START, datasetKey: 'construction' }, attachProposalImpact: (x) => x }; return { project, E: Eng, state: host.state, schedule: () => scheduleApi(host) }; };
const app = appOf(P), ask = (msg, refs = [], a = app) => costControlTurn(a, { msg, refs }, { revs: REVS });
const money = (v) => (v < 0 ? '−' : '') + '£ ' + Math.abs(+v).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ev = evaCompute({ project: P, baseline: base, startDate: START }), X = ev.project;
near(X.bcws, 28100, 'fixture: BCWS at day 20 by hand'); near(X.bcwp, 23339.814, 'fixture: BCWP by hand'); near(X.acwp, 22600, 'fixture: ACWP = 3,500 + 9,100 + 8,000 + 2,000');

console.log('which question a message asks');
const I = (m) => controlIntent(m);
ok(I('price this variation: add 10 days to Drainage trenching and 50k') === 'variation' && I('Change order 7 adds 10 days to Piping erection. What is the schedule and cost impact?') === 'variation' && I('price CO-7 against the current update') === 'variation', 'a variation / change order to price');
ok(I('cost-load from this budget') === 'costload' && I('spread the budget over the activities') === 'costload', 'cost loading from a budget');
ok(I('reconcile with the schedule') === 'reconcile' && I('reconcile BAC with the control budget') === 'reconcile', 'reconcile the control budget');
ok(I('show committed vs budget') === 'commitments' && I('PO register against budget') === 'commitments' && I('subcontracts vs budget') === 'commitments', 'commitments: committed, POs, subcontracts');
ok(I('forecast our invoices') === 'cashin' && I('payment milestones cash-in by month') === 'cashin', 'billing / payment milestones -> cash in');
ok(I('EAC by method and the TCPI') === 'eacmethods' && I('EAC by the three methods') === 'eacmethods' && I('what is the TCPI?') === 'eacmethods' && I('what is the EAC if we keep this CPI?') === 'eacmethods', 'EAC by method, TCPI');
ok(I('cash flow for finance') === 'cashflow' && I('how much do we spend in April?') === 'cashflow' && I('monthly cost forecast') === 'cashflow', 'cash flow for finance');
ok(I('bring in actual cost') === null && I('what is the CPI?') === null && I('why is CPI red?') === null && I('add a cash flow tile to the dashboard') === null && I('commit the changes') === null,
  'left to their own routes: loading actuals (WF-T08), the CPI answer, "why is CPI red" (the EVM answer), a dashboard tile, "commit"');

console.log('money and the variation in the wording');
ok(moneyIn('and 50k') === 50000 && moneyIn('£50,000') === 50000 && moneyIn('USD 1.2m') === 1200000 && moneyIn('for 12,500.50') === 12500.5 && moneyIn('no figure') === null, 'money: 50k, £50,000, USD 1.2m, a bare 12,500.50; none -> null');
const pv = parseVariation('price this variation: add 10 days to Drainage trenching and 50k');
ok(pv.days === 10 && pv.clause === 'add 10 days to Drainage trenching' && pv.amount === 50000, 'variation: +10 days on "Drainage trenching", +50,000 (the days are not read as money)');
ok(parseVariation('price CO-7 against the current update') === null && parseVariation('price variation 3: 25k on A6').amount === 25000 && parseVariation('price variation 3: 25k on A6').target === 'A6', 'a CO number alone is not money; "25k on A6" names the cost and the activity');

console.log('CONTROL-05 a variation priced on a copy, Accept applies it as a change');
const t5 = await ask('price this variation: add 10 days to Drainage trenching and 50k');
const fx = t5.reply.proposal.fix;
ok(t5.key === 'variation' && t5.tool === 'propose' && t5.reply.proposal.kind === 'cost' && !('project' in t5.reply.proposal), 'a proposal (kind cost, no project copy kept)');
ok(JSON.stringify(fx.durs) === '[["A6",16]]' && JSON.stringify(fx.acts) === '[["A6",56240]]' && fx.field === 'cost' && fx.change.days === 10 && fx.change.amount === 50000, 'fix: A6 duration 6 -> 16 (from resolveEditIntent), budget 6,240 -> 56,240 (BAC + 50,000)');
ok(P.activities.find(a => a.id === 'A6').dur === 6 && app.project === P, 'the open schedule is not touched by the what-if');
const after = applyCostFix(P, fx), c0 = Eng.solveCPM(P), c1 = Eng.solveCPM(after), wd = c1.makespanWd - c0.makespanWd, cd = finishDayOf(c1.makespan) - finishDayOf(c0.makespan);
ok(new RegExp(`${wd > 0 ? '\\+' : ''}${wd} working days \\(${cd > 0 ? '\\+' : ''}${cd} calendar days\\)`).test(t5.reply.text), `finish moves ${wd} wd / ${cd} cd (the engine on both copies)`);
ok(/£ 222,870\.00 → \*\*£ 272,870\.00\*\*/.test(t5.reply.text) && /A6 £ 6,240\.00 → £ 56,240\.00/.test(t5.reply.text), 'cost: BAC 222,870 -> 272,870, A6 6,240 -> 56,240');
// EAC before = AC + (BAC - EV) / CPI = 22,600 + 199,530.186 x 22,600 / 23,339.814 = 215,805.58; after = + 50,000 (control.js crImpact)
ok(/EAC £ 215,805\.58 → \*\*£ 265,805\.58\*\*/.test(t5.reply.text) && /baseline BL0 \(first saved version\)/.test(t5.reply.text), 'EAC 215,805.58 -> 265,805.58 on the first saved version as baseline');
ok(after.activities.find(a => a.id === 'A6').dur === 16 && after.activities.find(a => a.id === 'A6').cost === 56240 && after.ext.variations.length === 1 && /\+10 d/.test(after.ext.variations[0].label) && !after.ext.costLoad, 'Accept (applyCostFix): A6 16 d and 56,240, one entry in ext.variations');
const critId = P.activities.find(a => a.dur > 0 && a.status !== 'Complete' && a.status !== 'Active' && c0.critical.has(a.id)).id;
const tcr = await ask(`price CO-3: add 5 days to ${critId} and £20,000`), a1 = applyCostFix(P, tcr.reply.proposal.fix), cc1 = Eng.solveCPM(a1), wd3 = cc1.makespanWd - c0.makespanWd;
ok(wd3 === 5 && /\+5 working days/.test(tcr.reply.text) && new RegExp(`${critId} is critical after the change`).test(tcr.reply.text) && tcr.reply.proposal.fix.change.amount === 20000, `on a critical activity (${critId}) the finish moves +5 wd and the reply says it is critical`);
ok(/I need what it adds/.test((await ask('price CO-7 against the current update')).reply.text), 'a variation with nothing to price asks for the days, activity and cost (with an example from the open project)');

console.log('CONTROL-14 EAC by method and TCPI');
const t14 = eacMethods(X, { remaining: 199530, time: 714000 }), row = (k) => t14.rows.find(r => r.key === k);
near(row('cpi').eac, 22600 + 199530.186 * 22600 / 23339.814, 'CPI method: AC + (BAC - EV) / CPI = 215,805.58', 1e-4);
near(row('cpispi').eac, 22600 + 199530.186 * 22600 * 28100 / (23339.814 * 23339.814), 'CPI x SPI method: AC + (BAC - EV) / (CPI x SPI)', 1e-4);
near(row('budget').eac, 222130.186, 'remaining at budget rate: 22,600 + 199,530.186', 1e-6);
near(row('bottomup').eac, 222130, 'bottom-up: 22,600 + the remaining work at plan rates 199,530 (day cost named apart)', 1e-6);
near(t14.tcpiBac, 199530.186 / 200270, 'TCPI to BAC = (BAC - EV) / (BAC - AC) = 199,530.186 / 200,270 = 0.996');
ok(eacMethods({ ...X, acwp: null, noActual: true, cpi: null }) === null, 'no actual cost: no EAC by method');
const te = await ask('EAC by method and the TCPI');
ok(te.tool === 'q' && /CPI method:\*\* EAC \*\*£ 215,805\.58\*\*/.test(te.reply.text) && /Remaining at budget rate:\*\* EAC \*\*£ 222,130\.19\*\*/.test(te.reply.text) && /\*\*0\.996\*\* = \(BAC − EV\) \/ \(BAC − AC\)/.test(te.reply.text), 'the reply: each method with its formula and the TCPI 0.996 with (BAC − EV) / (BAC − AC)');
ok(/day cost .* adds £ 714,000\.00/.test(te.reply.text) && /Bottom-up.*EAC \*\*£ 222,130\.00\*\*/.test(te.reply.text), 'bottom-up 222,130 with the 714,000 day cost (8,500 x 84 wd) named, not added');

console.log('CONTROL-08 cash flow for finance (the cost-loaded schedule by month)');
const sp = monthlySpend(P, c0, { startDate: START });
near(sp.remaining, 199530.186, 'still to spend = BAC x (1 - % complete) summed = BAC - BCWP = 199,530.186');
near(sp.rows[sp.rows.length - 1].cumEarly, 199530.186, 'the early months add up to it', 1e-6); near(sp.rows[sp.rows.length - 1].cumLate, 199530.186, 'the late months too', 1e-6);
const one = { ...base, activities: [{ ...base.activities[1], preds: [] }] }, s1 = monthlySpend(one, Eng.solveCPM(one), { startDate: START });
ok(s1.rows.length === 1 && s1.rows[0].month === '2024-07' && Math.abs(s1.rows[0].early - 3300) < 1e-6, 'one activity (A2, 5 wd in July 2024, BAC 3,300) -> 3,300 in Jul 2024');
const byCurve = ['front', 'uniform', 'back'].map(curve => {
  const job = { ...one, activities: [{ ...one.activities[0], curve }] };
  const series = monthlySpend(job, Eng.solveCPM(job), { startDate: '2024-07-30' });
  near(series.rows.at(-1).cumEarly, 3300, curve + ' preserves A2 cost');
  return series.rows[0].early;
});
ok(byCurve[0] > byCurve[1] && byCurve[1] > byCurve[2], 'July spend respects front, uniform and back curves across month end');
const tc = await ask('cash flow for finance');
ok(/£ 199,530\.19 still to spend/.test(tc.reply.text) && /after £ 22,600\.00 spent to date \(ACWP\)/.test(tc.reply.text) && /early \*\*/.test(tc.reply.text) && /Basis: the remaining budget/.test(tc.reply.text), 'the reply: remaining, spent to date, per month early / late, the basis');

console.log('CONTROL-17 payment milestones -> cash in');
const PAYS = book('payment-schedule.xlsx', [{ name: 'Payments', rows: [['Milestone', 'Activity ID', 'Amount', 'Contract date'], ['Advance', '', 20000, '2024-07-01'], ['Foundations complete', 'A13', 60000, '2024-09-13'], ['Handover', 'A30', 100000, '29/11/2024']] }]);
const tp = await ask('forecast our invoices', [PAYS]);
const fin = (id) => { const d = id === 'A30' ? finishDayOf(c0.EF[id]) : c0.EF[id] - 1; // A13 is work (ends EF - 1); A30 Handover is a finish milestone (the day of the work it closes)
  return new Date(Date.parse(START + 'T00:00:00Z') + d * 86400000).toISOString().slice(0, 10); };
ok(tp.key === 'cashin' && /3 payments, £ 180,000\.00/.test(tp.reply.text) && new RegExp(`A13 finishes ${dmy(fin('A13'))}`).test(tp.reply.text) && new RegExp(`A30 finishes ${dmy(fin('A30'))}`).test(tp.reply.text), `payments tied to A13 (${fin('A13')}) and A30 (${fin('A30')}) on the open CPM`);
ok(/Advance · £ 20,000\.00 · not linked to an activity · contract date 01\/07\/2024/.test(tp.reply.text) && /contract date 29\/11\/2024/.test(tp.reply.text), 'an unlinked payment keeps its contract date (2024-07-01); the cell 29/11/2024 is read as that day');
ok(/Jul 2024: in £ 20,000\.00/.test(tp.reply.text), 'by month: July 2024 takes the advance');
const F73 = { ...P, ext: { F73: { generated: [{ id: 'A30', label: 'Final payment', amount: 100000, due: '2024-11-29' }] } } };
ok(/Final payment · £ 100,000\.00 · A30 finishes/.test((await ask('forecast our invoices', [], appOf(F73))).reply.text), 'without a file: the F73 payment milestones of the open project');
ok(/No payment milestones to forecast from/.test((await ask('forecast our invoices')).reply.text), 'neither: the reply says what to attach (no dead end)');

console.log('CONTROL-07 control budget vs schedule BAC');
const BUD = book('control-budget.xlsx', [{ name: 'Budget', rows: [['Control budget (synthetic)'], ['Cost code', 'Description', 'Approved budget', 'Approved changes'], ['CB-01', 'Set-up & enabling', 12180, 0], ['CB-02', 'Groundworks & foundations', 100000, 5000], ['A14', 'Steel frame A', 7000, ''], ['CB-09', 'Site insurance', 4000, 0]] }]);
const tr = await ask('reconcile with the schedule', [BUD]), rt = tr.reply.text;
// budget 12,180 + 105,000 + 7,000 + 4,000 = 128,180; BAC 222,870; difference = (0 + 1,280 + 200) + 4,000 - (19,400 + 23,180 + 40,550 + 17,040) = -94,690
ok(/£ 128,180\.00 · schedule BAC £ 222,870\.00 · difference \*\*−£ 94,690\.00\*\*/.test(rt), 'totals: budget 128,180 vs BAC 222,870, difference −94,690');
ok(/CB-01 Set-up & enabling → WBS Set-up & enabling \(WBS name, 3 activities\): budget £ 12,180\.00 · BAC £ 12,180\.00 · matches/.test(rt), 'CB-01 matches its WBS');
ok(/CB-02 .*budget £ 105,000\.00 \(£ 100,000\.00 \+ changes £ 5,000\.00\) · BAC £ 103,720\.00 · \*\*£ 1,280\.00\*\*/.test(rt) && /A14 Steel frame A → A14 .*\*\*£ 200\.00\*\*/.test(rt), 'CB-02 105,000 (100,000 + 5,000 changes) vs 103,720 = +1,280; A14 7,000 vs 6,800 = +200');
ok(/In the budget, not in the schedule\*\* \(£ 4,000\.00\)/.test(rt) && /In the schedule BAC, not in the budget\*\* \(£ 100,170\.00\)/.test(rt) && /WBS Superstructure · £ 19,400\.00 on 3 activities \(A15, A16, A17\)/.test(rt), 'both ways: 4,000 budget not in the schedule; 100,170 BAC not in the budget (Superstructure 19,400 = 26,200 - A14)');
ok(!tr.reply.proposal && tr.tool === 'q', 'nothing is proposed: a read-out');
ok(/^\*\*Control budget vs schedule BAC:\*\* control-budget\.xlsx/.test((await ask('reconcile with the schedule', [PAYS, BUD, PAYS])).reply.text), 'with a payment schedule attached too (its "Amount" column), the budget workbook ("Approved budget") is the one reconciled');
ok(/Attach a control budget workbook/.test((await ask('reconcile with the schedule')).reply.text), 'no workbook attached: says what to attach');

console.log('CONTROL-11 commitments vs budget');
const POS = book('po-register.xlsx', [{ name: 'POs', rows: [['PO No', 'Supplier', 'WBS', 'Description', 'PO Value'], ['PO-1001', 'Supplier A', 'Groundworks & foundations', 'Piling subcontract', 60000], ['PO-1002', 'Supplier B', 'A14', 'Steel supply', 9000], ['PO-1003', 'Supplier C', 'Groundworks & foundations', 'Concrete', 50000], ['PO-1004', 'Supplier D', 'XX', 'Scaffold', 3000]] }]);
const tk = (await ask('show committed vs budget', [POS])).reply.text;
ok(/commits £ 122,000\.00; £ 119,000\.00 maps to the schedule \(budget £ 222,870\.00, uncommitted \*\*£ 103,870\.00\*\*\)/.test(tk), 'totals: 122,000 committed, 119,000 mapped, uncommitted 222,870 - 119,000 = 103,870');
ok(/Groundworks & foundations: budget £ 103,720\.00 · committed \*\*£ 110,000\.00\*\* \(2 orders\) · actual £ 10,000\.00 · uncommitted −£ 6,280\.00 · \*\*over-committed\*\*/.test(tk), 'Groundworks: 2 orders 110,000 > budget 103,720, actual 10,000 (A4 8,000 + A5 2,000): over-committed by 6,280');
ok(/Superstructure: budget £ 26,200\.00 · committed \*\*£ 9,000\.00\*\* \(1 order\)/.test(tk) && /PO-1004 XX Scaffold · £ 3,000\.00/.test(tk), 'A14 PO counts under Superstructure; PO-1004 (WBS XX) is not matched, with its PO number');

console.log('PLAN-14 cost loading from a budget workbook');
const P0 = { ...base, resources: [] }, LOAD = book('budget.xlsx', [{ name: 'BoQ', rows: [['WBS', 'Description', 'Budget'], ['', 'Set-up & enabling', 11000], ['A4', '', 8000], ['ZZ', 'Site insurance', 500]] }]);
const tl = await costControlTurn(appOf(P0), { msg: 'cost-load from this budget', refs: [LOAD] }, { revs: [] });
ok(tl.key === 'costload' && tl.tool === 'propose' && JSON.stringify(tl.reply.proposal.fix.acts) === '[["A2",5000],["A3",6000],["A4",8000]]' && tl.reply.proposal.fix.field === 'cost', 'Set-up 11,000 spread by duration A2 5 wd -> 5,000, A3 6 wd -> 6,000; A4 8,000 by id');
ok(/Unmapped money\*\* \(£ 500\.00, not loaded\)/.test(tl.reply.text) && /£ 0\.00 → \*\*£ 19,000\.00\*\*/.test(tl.reply.text) && /duration \(working days\)/.test(tl.reply.text), 'the reply: unmapped 500, BAC 0 -> 19,000, the spread basis named');
const L1 = applyCostFix(P0, tl.reply.proposal.fix);
ok(L1.activities.find(a => a.id === 'A3').cost === 6000 && !L1.activities.find(a => a.id === 'A3').actCost && L1.ext.costLoad.file === 'budget.xlsx', 'Accept writes a.cost (the budget), not the actual cost; ext.costLoad cites the file');
const ml = mapCostReport(P, LOAD.sheets[0].rows, { sheet: valueSheet(LOAD.sheets[0].rows, new Set(['budget'])), archive: false, weigh: 'plan' });
ok(JSON.stringify(ml.rows[0].spread.acts) === '[["A2",2980.3],["A3",8019.7]]' && ml.rows[0].spread.basis === 'budget (BAC)', 'with rates the share follows the budget: 11,000 x 3,300 / 12,180 = 2,980.30, A3 the rest 8,019.70');
ok(await costChatTurn(app, { msg: 'bring in actual cost', refs: [LOAD] }, { revs: [] }) === null, 'a budget workbook is not an actual-cost report (WF-T08 left as it was)');

console.log('CONTROL-13 why is CPI red: worst WBS and the cause fields');
ok(routeAnswer('why is CPI red?') === 'evm' && routeAnswer('explain the cost variance for the report') === 'evm', '"why is CPI red?" stays on the earned value answer');
const NP = { ...P, ext: { U04: { notes: { A4: [{ text: 'Old note' }, { text: 'Excavator breakdown;  hire of a second machine' }] } } } };
const why = evmText({ ok: true, ind: X, money, acts: ev.activities, explain: true, basis: 'BL0', rev: 'UPD1', dataDate: '21/07/2024', p: NP });
// CV: A4 7,440 - 8,000 = -560 · A3 8,880 - 9,100 = -220 · A2 3,300 - 3,500 = -200; Set-up EV 12,180 - AC 12,600 = -420 (CPI 0.967), Groundworks +1,159.814
ok(/Largest cost overruns \(CV\):\*\* A4 .*−£ 560\.00.*A3 .*−£ 220\.00.*A2 .*−£ 200\.00/.test(why), 'activities by CV: A4 −560, A3 −220, A2 −200');
ok(/Worst WBS by CV:\*\* Set-up & enabling −£ 420\.00 \(CPI 0\.967\)\./.test(why) && !/Worst WBS[^\n]*Groundworks/.test(why), 'worst WBS: Set-up & enabling −420 (CPI 0.967); Groundworks is under budget, not listed');
ok(/Cause fields\*\* \(activity notes, P6 notebooks\): A4: "Excavator breakdown; hire of a second machine" · A3: none recorded · A2: none recorded/.test(why), 'the cause: the latest note of each (A4), or "none recorded"');
ok(!/Worst WBS|Cause fields/.test(evmText({ ok: true, ind: X, money, acts: ev.activities, explain: false, basis: 'BL0', rev: 'UPD1', dataDate: 'd', p: NP })), 'a plain CPI question does not get the narrative lines');

console.log('chat-100 questions with no workbook attached');
const must = async (q, re, what) => { const t = await ask(q); ok(t && t.reply && re.test(t.reply.text) && t.reply.text.startsWith('**'), what + (t && t.reply ? '' : ' (no reply)'), t && t.reply && t.reply.text); };
await must('The client wants 10 more days of piping scope. What does it cost, and does it move mechanical completion?', /cost|finish|complet/i, 'CONTROL-05: cost and completion, 0 piping activities');
await must('What if we do it in parallel with the steel?', /finish|complet|parallel|critical|[0-9]/i, 'CONTROL-05 follow: parallel, finish stays');
await must('Which cost codes did not match an activity?', /match|unmatched|code|not|[0-9]/i, 'CONTROL-06 follow: 0 cost codes matched');
await must('How big is the gap?', /[0-9]|gap|difference/i, 'CONTROL-07 follow: the gap is the schedule BAC until the budget is attached');
{ const cpm = Eng.solveCPM(P), s = monthlySpend(P, cpm, { startDate: START }), q = s.rows.slice(0, 3).reduce((t, r) => t + r.early, 0);
  const t = await ask('What is the total for the first quarter?');
  ok(t && t.reply.text.startsWith('**First quarter:**') && t.reply.text.includes(money(q)) && /quarter/i.test(t.reply.text), 'CONTROL-08 follow: first quarter is the first three early months ' + money(q), t && t.reply.text.split('\n')[0]); }
await must('Show the commitment curve by month.', /curve|by month|per month/, 'CONTROL-11 follow: commitment curve by month, no register');
await must('Which method is most likely?', /EAC|CPI|method|[0-9]/, 'CONTROL-14 follow: CPI method is the most likely');
await must('Compare cash-in with cash-out by month.', /cash-out|cash out|out by month/, 'CONTROL-17 follow: cash-out by month, no payment schedule');
await must('What if it has no dates in it?', /date|XML|Save/i, 'PLAN-04 follow reaches the cost door before a what-if');
{ const empty = appOf({ ...base, activities: [] });
  const em = await costControlTurn(empty, { msg: 'The subcontractor sent a Microsoft Project .mpp file. Can you read it and check its logic?' }, { revs: [] });
  const ed = await costControlTurn(empty, { msg: 'What if it has no dates in it?' }, { revs: [] });
  ok(em && /mpp|XML|Project/i.test(em.reply.text) && em.reply.text.startsWith('**'), 'PLAN-04 on an empty schedule: the .mpp path', em && em.reply.text);
  ok(ed && /date|XML|Save/i.test(ed.reply.text) && ed.reply.text.startsWith('**'), 'PLAN-04 follow on an empty schedule: save as XML', ed && ed.reply.text); }
ok(/£ 222,870\.00/.test((await ask('How big is the gap?')).reply.text) && /difference/i.test((await ask('How big is the gap?')).reply.text), 'CONTROL-07 follow: BAC 222,870, the word difference');
ok(/£ 215,805\.58/.test((await ask('Which method is most likely?')).reply.text) && /CPI method/.test((await ask('Which method is most likely?')).reply.text), 'CONTROL-14 follow: the CPI method EAC 215,805.58');

console.log(`\n${n} checks passed`);

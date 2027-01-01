// P1 funding / cash-flow control (PRD RCS-004, RCS-015, FIN-002, CST-004): the funding schedule by source and centre
// (workspace/logic/fundingSchedule.js), the cash-flow report (cashFlowReport.js: period table, cumulative, minimum balance, first negative
// period, shortfall, the derived Cash Flow centre, export rows, warnings) and the hook that turns the funding schedule into an F18 limit for the
// Spider leveller. Every expected number below is hand-computed.
// Spider facts used (PRD 8.1, 8.2, AT-054, AT-055, probe COST02): seven weekly funding NETs 11/05..22/06/2009; expense above funding in six weeks
// (17/05: 7,370 > 6,776; 21/06: 44,370 > 41,151); centres Custo Total 51,690, Financiamento -55,000, Fluxo de Caixa -3,310 (= Custo Total + Financiamento in
// Spider's sign, cost positive and money in negative); funding F1 on the data date and F2 on a later date, a successor starts EXACTLY on the funding date.
// Not proven against the owner's real exports: the gate below needs a Spider export with funding and SKIPs without one.
// Usage: npm run test:funding-cashflow
import assert from 'node:assert/strict';
import { existsSync, readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import * as FN from '../src/workspace/logic/finance.ts';
import * as FA from '../src/workspace/logic/fundingActs.ts';
import * as G from '../src/workspace/logic/costCentres.ts';
import * as FS from '../src/workspace/logic/fundingSchedule.ts';
import * as CR from '../src/workspace/logic/cashFlowReport.ts';
import { normalizeLimits, limitsForEngine, fundingInflows, stampInflows, atMs } from '../src/workspace/logic/limitUse.ts';
import * as E from '../src/engine/engine.js';
import { dayToIso, isoToMs } from '../src/workspace/logic/ctx.js';
import * as NW from '../src/analysis/parity/network.ts';
import * as RSC from '../src/analysis/parity/spiderRsc.ts';
import * as SP from '../src/io/spider.js';
import { makeApi } from '../src/workspace/api.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

// ---------------------------------------------------------------- 1. the House A series (AT-055)
{
  const ex = FN.houseAFunding(), r = CR.cashFlowReport(ex.funding, ex.expense, 'week');
  eq(r.rows.map(x => x.fundCum), [6776, 13596, 20496, 27346, 34271, 41151, 48051], 'cumulative funding');
  eq(r.rows.map(x => x.expCum), [7370, 14500, 22300, 30100, 37200, 44370, 47800], 'cumulative expense');
  eq(r.rows.map(x => x.balance), [-594, -904, -1804, -2754, -2929, -3219, 251], 'balance = cumulative funding - cumulative expense');
  eq(r.rows.map(x => x.net), [-594, -310, -900, -950, -175, -290, 3470], 'net per period = funding - expense');
  eq(r.rows.map(x => x.shortfall), [594, 904, 1804, 2754, 2929, 3219, 0], 'shortfall = cumulative expense above cumulative funding, else 0');
  eq(r.minBalance, { value: -3219, key: r.rows[5].key, label: r.rows[5].label, end: '2009-06-21' }, 'minimum balance -3,219 in the week ending 21/06');
  eq(r.firstNegative.end, '2009-05-17', 'first negative period: the week ending 17/05');
  eq(r.firstNegative.balance, -594, 'its balance'); eq(r.firstNegative.funding, 6776, '17/05: funding 6,776'); eq(r.firstNegative.expense, 7370, '17/05: expense 7,370');
  eq(r.shortfall.periods, 6, 'expense above funding in six weeks'); eq(r.shortfall.peak, 3219, 'peak shortfall 3,219');
  eq(r.shortfall.runs.map(x => x.from + '-' + x.to), ['0-5'], 'one run over weeks 1 to 6'); eq(r.shortfall.peakEnd, '2009-06-21', 'peak in the week ending 21/06');
  eq(r.totals, { funding: 48051, expense: 47800, balance: 251 }, 'totals; final balance +251');
  eq(r.centre, { funding: 48051, totalCost: 47800, cashFlow: 251, spider: -251 }, 'derived centre Cash Flow = funding - total cost; Spider sign is the negative');
  const rows = CR.cashFlowRows(r, ['Week ending', 'Funding', 'Expense', 'Net', 'Cum funding', 'Cum expense', 'Balance', 'Shortfall']);
  eq(rows[1], ['2009-05-17', 6776, 7370, -594, 6776, 7370, -594, 594], 'export row 1'); eq(rows.length, 1 + 7 + 1, 'header, seven periods, a total row');
  eq(rows[8], ['Total', 48051, 47800, 251, 48051, 47800, 251, 3219], 'total row: totals, final balance, peak shortfall');
}

// ---------------------------------------------------------------- 2. never short, recovering, empty
{
  const r = CR.cashFlowReport([{ date: '2024-07-01', amount: 100 }], [{ date: '2024-07-03', amount: 40 }], 'month');
  eq(r.minBalance.value, 60, 'never short: the minimum balance is the lowest positive one'); eq(r.firstNegative, null, 'no negative period'); eq(r.shortfall.periods, 0, 'no shortfall'); eq(r.shortfall.peak, 0, 'peak 0');
  eq(CR.cashFlowWarnings(r, { limited: false }), [], 'no warning without a shortfall');
  // funded again, then short again (weeks of 1, 8, 15 and 22 July 2024, Mondays)
  const f = [{ date: '2024-07-01', amount: 100 }, { date: '2024-07-15', amount: 100 }], e = [{ date: '2024-07-02', amount: 50 }, { date: '2024-07-09', amount: 80 }, { date: '2024-07-16', amount: 20 }, { date: '2024-07-23', amount: 90 }];
  const q = CR.cashFlowReport(f, e, 'week');
  eq(q.rows.map(x => x.balance), [50, -30, 50, -40], 'balance moves above and below zero'); eq(q.shortfall.runs.map(x => x.from + '-' + x.to), ['1-1', '3-3'], 'two separate runs');
  eq(q.minBalance.value, -40, 'minimum -40'); eq(q.minBalance.end, '2024-07-28', 'in the week ending 28/07'); eq(q.firstNegative.end, '2024-07-14', 'first negative week ends 14/07'); eq(q.shortfall.periods, 2, 'two weeks short');
  const w = CR.cashFlowWarnings(q, { limited: false });
  eq(w.map(x => x.kind), ['shortfall'], 'one warning'); eq([w[0].end, w[0].peak, w[0].periods, w[0].limited], ['2024-07-14', 40, 2, false], 'it names the first short week, the peak and the count');
  eq(CR.cashFlowWarnings(q, { limited: true })[0].limited, true, 'a funding limit in force is stated, the shortfall stays reported');
  const none = CR.cashFlowReport([], [], 'week');
  eq([none.rows.length, none.firstNegative, none.minBalance, none.shortfall.periods, none.totals], [0, null, null, 0, { funding: 0, expense: 0, balance: 0 }], 'empty input: no rows, nothing negative');
  eq(CR.cashFlowRows(none, ['a']), [['a']], 'an empty report exports its header only');
}

// ---------------------------------------------------------------- 3. the derived Cash Flow centre agrees with the cost centres (AT-054)
{
  const r = CR.cashFlowReport([{ date: '2009-05-11', amount: 55000 }], [{ date: '2009-05-11', amount: 51690 }], 'week');
  eq(r.centre.cashFlow, 3310, 'funding 55,000 - total cost 51,690 = +3,310 of cash'); eq(r.centre.spider, -3310, 'Fluxo de Caixa -3,310.00 in Spider sign (AT-054)');
}

// ---------------------------------------------------------------- 4. funding by source and by centre
{
  const start = '2024-07-01', fund = { tranches: [{ id: 'T1', date: '2024-07-29', amount: 10, act: null }] };
  const cost = { components: [{ id: 'F1', code: 'FND', name: 'Funding', funding: true }, { id: 'F2', code: 'EUR', name: 'Euro funding', funding: true }, { id: 'X', code: 'C1', name: 'Cost', funding: false }] };
  const calc = { lines: [{ comp: 'F1', daily: new Map([[0, -100], [14, -30]]) }, { comp: 'F2', daily: new Map([[2, -20]]) }, { comp: 'X', daily: new Map([[1, 70]]) }] };
  const fe = FA.fundingExpense(calc, cost, fund, dayToIso, start);
  eq(fe.funding.map(f => f.date + ':' + f.amount + ':' + (f.comp || f.tranche)), ['2024-07-29:10:T1', '2024-07-01:100:F1', '2024-07-15:30:F1', '2024-07-03:20:F2'], 'funding inflows keep their component or tranche');
  eq(fe.expense.length, 1, 'expense unchanged');
  // opt-in (Spider funding hook): a negative line is money in whichever component carries it, so Spider exports that keep the funding on the same component as the costs count.
  // The default path (F64 chart and tables, every non-Spider project) is unchanged: a credit line of an ordinary component is neither funding nor expense.
  const credit = { lines: [{ comp: 'X', daily: new Map([[1, 70], [5, -15]]), act: 'ACT' }] };
  const plain = FA.fundingExpense(credit, cost, { tranches: [] }, dayToIso, start);
  eq([plain.funding, plain.expense.map(f => f.amount)], [[], [70]], 'default: a negative line of a non-funding component is ignored, as before');
  const mixed = FA.fundingExpense(credit, cost, { tranches: [] }, dayToIso, start, true);
  eq(mixed.funding.map(f => f.date + ':' + f.amount + ':' + f.comp + ':' + f.act), ['2024-07-06:15:X:ACT'], 'opt-in: a negative line of a non-funding component is funding (and names its activity)'); eq(mixed.expense.map(f => f.amount), [70], 'its positive line stays expense');
  let cm = G.emptyCentres(); const a = G.addCentre(cm, { code: 'TRN', name: 'Tranches' }); cm = G.setMember(a.model, a.id, 'component', 'F1', true);
  const b = G.addCentre(cm, { code: 'FIN', name: 'Financiamento' }); cm = G.setMember(b.model, b.id, 'component', 'F2', true);
  const items = FS.tagFunding(fe.funding, cost, cm);
  eq(items.map(i => i.source + '/' + i.centre), ['TRANCHE/', 'FND/TRN', 'FND/TRN', 'EUR/FIN'], 'source = funding component code (or the tranche id), centre = the centre holding the component');
  const bySrc = FS.fundingByPeriod(items, 'week', 'source');
  eq(bySrc.groups, ['EUR', 'FND', 'TRANCHE'], 'sources sorted'); eq(bySrc.rows.map(r => r.end), ['2024-07-07', '2024-07-14', '2024-07-21', '2024-07-28', '2024-08-04'], 'five weeks, quiet ones filled');
  eq(bySrc.rows.map(r => r.total), [120, 0, 30, 0, 10], 'inflow per week'); eq(bySrc.rows.map(r => r.cum), [120, 120, 150, 150, 160], 'cumulative inflow');
  eq(bySrc.rows[0].by, { EUR: 20, FND: 100, TRANCHE: 0 }, 'week 1 by source'); eq(bySrc.rows[4].cumBy, { EUR: 20, FND: 130, TRANCHE: 10 }, 'cumulative by source in the last week');
  eq(bySrc.totalBy, { EUR: 20, FND: 130, TRANCHE: 10 }, 'totals by source'); eq(bySrc.total, 160, 'total');
  const byCen = FS.fundingByPeriod(items, 'week', 'centre');
  eq(byCen.groups, ['', 'FIN', 'TRN'], 'centres sorted; the empty name is funding with no centre'); eq(byCen.totalBy, { '': 10, FIN: 20, TRN: 130 }, 'totals by centre');
  eq(FS.fundingByPeriod([], 'week').rows, [], 'no funding, no rows');
  // the by-period total is the same series the cash-flow report uses
  eq(FS.fundingByPeriod(items, 'week').rows.map(r => r.total), CR.cashFlowReport(items, [], 'week').rows.map(r => r.funding), 'same buckets as the cash-flow report');
}

// ---------------------------------------------------------------- 5. the hook: the funding schedule as an F18 limit
{
  const items = [{ date: '2024-01-26', amount: 1000 }, { date: '2024-01-01', amount: 1000 }, { date: '2024-01-26', amount: 500 }];
  const lim = FS.fundingLimit(items, { id: 'FUND', fromIso: '2023-12-25', endIso: '2024-03-01' });
  eq(lim, { id: 'FUND', kind: 'funding', cumulative: true, periods: [{ from: '2023-12-25', to: '2024-01-01', cap: 0 }, { from: '2024-01-01', to: '2024-01-26', cap: 1000 }, { from: '2024-01-26', to: '2024-03-01', cap: 2500 }] }, 'cumulative caps: 0 before the first funding, 1,000, then 2,500 (same-day tranches add)');
  eq(normalizeLimits([lim]).length, 1, 'the F18 boundary check accepts it');
  eq(FS.fundingLimit(items, { id: 'F', fromIso: '2024-01-10', endIso: '2024-03-01' }).periods, [{ from: '2024-01-10', to: '2024-01-26', cap: 1000 }, { from: '2024-01-26', to: '2024-03-01', cap: 2500 }], 'funding before the start is available from the start');
  eq(FS.fundingLimit(items, { id: 'F', fromIso: '2024-01-01', endIso: '2024-01-20' }).periods, [{ from: '2024-01-01', to: '2024-01-20', cap: 1000 }], 'funding after the end is dropped');
  eq(FS.fundingLimit([], { id: 'F', fromIso: '2024-01-01', endIso: '2024-03-01' }), null, 'no funding, no limit');
  eq(FS.fundingLimit(items, { id: 'F', fromIso: 'x', endIso: '2024-03-01' }), null, 'a bad date gives no limit (never a half record)');
}

// ---------------------------------------------------------------- 5b. funding dated to the minute: a milestone at 10:00 opens the money at 10:00, not at midnight (rule R10: the successor starts EXACTLY on the funding date)
{
  const src = { activities: [{ Code: 'F2', AsapStart: '01/26/26  10:00:00' }, { Code: 'F1', AsapStart: '01/19/26  08:00:00' }, { Code: 'Z', Start: '01/20/26  09:30:00' }] };
  const st = stampInflows([{ date: '2026-01-26', amount: 1, act: 'F2' }, { date: '2026-01-19', amount: 1, act: 'F1' }, { date: '2026-01-27', amount: 1, act: 'F2' }, { date: '2026-01-20', amount: 1 }, { date: '2026-01-20', amount: 1, act: 'Z' }, { date: '2026-01-20', amount: 1, act: 'NONE' }], src);
  eq(st.map(i => i.at), ['2026-01-26T10:00', '2026-01-19T08:00', undefined, undefined, '2026-01-20T09:30', undefined], 'the time comes from the milestone start in the source when it falls on the funding date; else the date stands alone (a tranche has no time)');
  eq(stampInflows([{ date: '2026-01-26', amount: 1, act: 'F2' }], null).map(i => i.at), [undefined], 'no Spider source, no time');
  const lim = FS.fundingLimit([{ date: '2024-01-01', amount: 100, at: '2024-01-01T08:00' }, { date: '2024-01-08', amount: 100, at: '2024-01-08T10:00' }], { id: 'FUND', fromIso: '2024-01-01', endIso: '2024-02-01' });
  eq(lim.periods, [{ from: '2024-01-01', to: '2024-01-01T08:00', cap: 0 }, { from: '2024-01-01T08:00', to: '2024-01-08T10:00', cap: 100 }, { from: '2024-01-08T10:00', to: '2024-02-01', cap: 200 }], 'period boundaries carry the funding time');
  eq(normalizeLimits([lim]).length, 1, 'the boundary check accepts date-time boundaries'); eq(normalizeLimits([{ ...lim, periods: [{ from: '2024-01-01T25:00', to: '2024-02-01', cap: 1 }] }]).length, 0, 'a bad time is dropped');
  eq(atMs('2024-01-08T10:30') - atMs('2024-01-08'), 37800000, 'atMs: date plus time');
  eq(FS.fundingLimit([{ date: '2024-01-08', amount: 5, at: '2024-01-08T10:00' }], { id: 'F', fromIso: '2024-01-10', endIso: '2024-02-01' }).periods, [{ from: '2024-01-10', to: '2024-02-01', cap: 5 }], 'funding dated before the start still counts from the start');
}

// ---------------------------------------------------------------- 6. the Spider leveller honours the hook (probe COST02: the successor starts exactly on the funding date)
{
  const p2 = (v) => String(v).padStart(2, '0'), WK5 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], hc = Object.fromEntries(WK5.map(d => [d, '8']));
  const days = [2, 3, 4, 5, 6].flatMap(d => [['8:00', '12:00'], ['13:00', '17:00']].map(([s, f]) => ({ WeekCode: 'W5', DayNumber: String(d), Start: s, Fin: f })));
  const start = '01/01/24  08:00:00', d0 = SP.parseSpiderDate(start);
  const spj = {
    weeks: [{ Code: '0', Name: 'Blank' }, { Code: 'W5', Name: 'Mon-Fri', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', ...hc }], days,
    calendars: [{ Code: 'CAL', Name: 'Mon-Fri', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', Main: 'Main', WeekCode: 'W5', ...hc }], excepts: [], calendarsExcepts: [], resources: [], assigns: [],
    project: { Code: 'SYN', Name: 'Synthetic', CurTime: String(Math.floor(d0.getTime() / 1000)) }, obsCont: [{ Calen: 'CAL', AsapStart: start }],
    activities: ['A', 'B'].map(c => ({ Code: c, Name: c, Calen: 'CAL', DPH: 'Duration', DurPlan: '8' })), links: [],
  };
  const iso = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
  let res; const run = (limits) => { const net = NW.networkFromSpider(spj), r = res = RSC.solveSpiderRsc(net, RSC.readSpiderResourceModel(spj), limits ? { limits } : {}); const ix = {}; net.tasks.forEach((t, i) => { ix[t.code] = i; }); return (c) => iso(r.S[ix[c]]) + ' > ' + iso(r.F[ix[c]]) + ' ' + r.delay[ix[c]].kind; };
  // Hand calculation: A and B cost 100 each and need no resource. Funding 100 on Mon 1 Jan and 100 on Mon 8 Jan (two tranches). Cumulative caps: [1 Jan, 8 Jan) 100, [8 Jan, 1 Feb) 200.
  // A takes the first 100 and starts Mon 1 Jan; B would make 200 > 100 in week 1, jumps to the end of that period, Mon 8 Jan, where 200 <= 200: starts exactly on the funding date.
  const lim = FS.fundingLimit([{ date: '2024-01-01', amount: 100 }, { date: '2024-01-08', amount: 100 }], { id: 'FUND', fromIso: '2024-01-01', endIso: '2024-02-01' });
  const eng = { id: lim.id, use: { A: 100, B: 100 }, cumulative: lim.cumulative, periods: lim.periods.map(p => ({ from: isoToMs(p.from), to: isoToMs(p.to), cap: p.cap })) };
  const off = run(null), on = run([eng]);
  eq([off('A'), off('B')], ['2024-01-01 08:00 > 2024-01-01 17:00 logic', '2024-01-01 08:00 > 2024-01-01 17:00 logic'], 'no limit: both start Monday 1 Jan');
  eq([on('A'), on('B')], ['2024-01-01 08:00 > 2024-01-01 17:00 logic', '2024-01-08 08:00 > 2024-01-08 17:00 limit'], 'with the funding limit: B starts exactly on the second funding date, delay reason is the limit');
  eq(res.limitShort, undefined, 'enough funding: nothing is flagged');
  const engOf = (l, use) => ({ id: l.id, use, cumulative: l.cumulative, strict: l.kind === 'funding', periods: l.periods.map(p => ({ from: atMs(p.from), to: atMs(p.to), cap: p.cap })) });
  // the second funding arrives at 10:00 on Mon 8 Jan (a milestone at 10:00): B starts at 10:00, not at 08:00 two hours before the money is there
  const limT = FS.fundingLimit([{ date: '2024-01-01', amount: 100, at: '2024-01-01T08:00' }, { date: '2024-01-08', amount: 100, at: '2024-01-08T10:00' }], { id: 'FUND', fromIso: '2024-01-01', endIso: '2024-02-01' });
  const onT = run([engOf(limT, { A: 100, B: 100 })]);
  eq([onT('A').slice(0, 16), onT('B').slice(0, 16), onT('B').slice(-5)], ['2024-01-01 08:00', '2024-01-08 10:00', 'limit'], 'funding at 10:00: B starts at 10:00 on the funding date');
  // ASSUMED (Spider does not document this case): the money never covers an activity -> it is left at its earliest start, flagged (delay.limitShort, result.limitShort), never pushed years ahead
  const poor = FS.fundingLimit([{ date: '2024-01-01', amount: 100 }], { id: 'FUND', fromIso: '2024-01-01', endIso: '2024-02-01' });
  const onP = run([engOf(poor, { A: 100, B: 100 })]);
  eq([onP('A'), onP('B')], ['2024-01-01 08:00 > 2024-01-01 17:00 logic', '2024-01-01 08:00 > 2024-01-01 17:00 limit'], 'funding 100 for a cost of 200: B stays at its earliest start');
  eq(res.limitShort, ['B'], 'the activity the funding never covers is reported'); ok(res.delay.some(d => d && d.limitShort), 'and carries the flag on its delay');
  const nonCum = RSC.solveSpiderRsc(NW.networkFromSpider(spj), RSC.readSpiderResourceModel(spj), { limits: [{ id: 'M', use: { A: 5, B: 5 }, cumulative: false, periods: [{ from: isoToMs('2024-01-01'), to: isoToMs('2024-01-08'), cap: 5 }] }] });
  eq(nonCum.limitShort, undefined, 'a per-period (non cumulative) limit keeps its behaviour: jump to the period end, no flag');
}

// ---------------------------------------------------------------- 7. gate on REAL Spider exports (the probe pack: COST02 / COST04 / COMBO02, financing-constrained scheduling; SKIPs without it)
// AIRL_SPIDER_PROBES = the pack's exports folder (outside the repo, never copied). Input = the unlevelled export (v26_cpm); expected = the export Spider wrote with the
// cost component flagged use-in-scheduling: the successor waits for the second funding, delay reason "Cost component ...".
// spider_json is DERIVED by the pack's tools/to_spider_json.py (cost table named operCost); spider_json_native is Spider's own JSON (activitiesCosts). COST02 is gated on the
// derived file, COST04 and COMBO02 on the native one. The whole app path runs: spiderToProject -> F32 / F64 from the file -> fundingInflows -> fundingLimit -> limitsForEngine -> solveSpiderRsc.
{
  const PROBES = (process.env.AIRL_SPIDER_PROBES || 'E:/devReference/Spider Import/Grok files/Spider-Probes-Pack/Spider-Probes-Pack/exports').replace(/\\/g, '/').replace(/\/?$/, '/');
  const file = (probe, run, kind = 'spider_json') => PROBES + probe + '/' + run + '/' + kind + '/' + probe + '__' + run + '.json';
  const need = [file('COST02_level', 'v26_cpm'), file('COST02_level', 'v26_rsc_costcomp'), file('COST02_level', 'v26_rsc_cost'),
    file('COST04_res_cost_financing', 'v26_cpm', 'spider_json_native'), file('COST04_res_cost_financing', 'v26_rsc_costcomp', 'spider_json_native'),
    file('COMBO02_res_mat_cost', 'v26_cpm', 'spider_json_native'), file('COMBO02_res_mat_cost', 'v26_rsc_resmatcostcomp', 'spider_json_native')];
  if (need.some(x => !existsSync(x))) console.log('  - SKIP real-export gate: Spider probe pack not found (AIRL_SPIDER_PROBES)');
  else {
    const load = (probe, run, kind) => JSON.parse(readFileSync(file(probe, run, kind), 'utf8').replace(/^﻿/, ''));
    const levelled = (spj, flagged = true) => {
      if (flagged) spj.costs.forEach(c => { c.f_UseInSched = 'Yes'; }); // the flag as the costcomp export carries it
      const { project } = SP.spiderToProject(spj), cpm = E.solveCPM(project), ext = (id) => (project.ext || {})[id];
      const api = { project: () => project, cpm: () => cpm, app: { startUTC: () => Date.UTC(2026, 0, 19) }, ext };
      const lim = FS.fundingLimit(fundingInflows(api), { id: 'FUND', fromIso: '2026-01-19', endIso: '2027-01-19' });
      const [eng] = limitsForEngine([lim], api);
      const net = NW.networkFromSpider(spj), r = RSC.solveSpiderRsc(net, RSC.readSpiderResourceModel(spj), { limits: [eng] });
      return { net, r, lim, eng, at: (c) => net.tasks.findIndex(x => x.code === c) };
    };
    const TOL = 1800000, iso = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
    const startsMatch = (on, want, skip = []) => { const bad = []; want.tasks.forEach(tk => { if (!skip.includes(tk.code) && Math.abs(on.r.S[on.at(tk.code)] - tk.spider.ES) > TOL) bad.push(tk.code); }); return bad; };
    const dayDelay = (on, c) => { const d = on.r.delay[on.at(c)]; return d.kind + ':' + Math.round(d.delayMs / 86400000); };
    // COST02 (derived JSON)
    const want = NW.networkFromSpider(load('COST02_level', 'v26_rsc_costcomp')), on = levelled(load('COST02_level', 'v26_cpm'));
    eq(on.lim.periods.map(p => p.from + ':' + p.cap), ['2026-01-19:0', '2026-01-19T08:00:1000', '2026-01-26T08:00:2000'], 'the two funding tranches the importer read from the export (F1 on the data date at 08:00, F2 on 26/01 at 08:00), a cap of 0 before the first');
    eq(on.eng.use, { A: 1000, B: 1000 }, 'the draw per activity comes from the file (Fix 1000 on A and B; funding and milestones draw nothing)');
    eq(startsMatch(on, want), [], 'every activity start within 0.5 h of the Spider export (' + want.tasks.length + ' activities; finishes are not compared: the probe pack names its calendar tables calendarWeeks / calendarPeriods, which the importer does not read, so the day length differs by 1 h)');
    eq(dayDelay(on, 'B'), 'limit:7', 'B is held by the funding limit for 7 days, as the export says');
    // F2 moved to 26/01 10:00 in memory (Start, AsapStart and StartDir): the money is there at 10:00, so B starts at 10:00, not at 08:00
    const mid = load('COST02_level', 'v26_cpm'); mid.activities.filter(a => a.Code === 'F2').forEach(a => { a.Start = a.AsapStart = a.StartDir = '01/26/26  10:00:00'; });
    const late = levelled(mid); eq(late.lim.periods.map(p => p.from), ['2026-01-19', '2026-01-19T08:00', '2026-01-26T10:00'], 'the funding time is read from the milestone');
    eq(iso(late.r.S[late.at('B')]), '2026-01-26 10:00', 'B starts at 10:00 on the funding date (R10: exactly on it, no earlier)');
    // F2 cut to 500: 1,500 of funding for 2,000 of cost. ASSUMED (Spider does not document it): B is left at its earliest start after the first jump and reported, not pushed ten years out
    const poor = load('COST02_level', 'v26_cpm'); poor.operCost.filter(r => r.OperCode === 'F2').forEach(r => { r.Fix = r.Plan = r.Total = '-500'; });
    const lean = levelled(poor); eq([iso(lean.r.S[lean.at('B')]), lean.r.limitShort], ['2026-01-26 08:00', ['B']], 'insufficient funding: B stays at 26/01 and is reported as not covered');
    // COST04 (resource-driven cost with financing) and COMBO02 (resource + material + cost), Spider's native JSON
    const w4 = NW.networkFromSpider(load('COST04_res_cost_financing', 'v26_rsc_costcomp', 'spider_json_native')), o4 = levelled(load('COST04_res_cost_financing', 'v26_cpm', 'spider_json_native'));
    eq(startsMatch(o4, w4), [], 'COST04 native: every activity start within 0.5 h of the export'); eq(dayDelay(o4, 'B'), 'limit:7', 'COST04: B held by the funding limit for 7 days');
    const wc = NW.networkFromSpider(load('COMBO02_res_mat_cost', 'v26_rsc_resmatcostcomp', 'spider_json_native')), oc = levelled(load('COMBO02_res_mat_cost', 'v26_cpm', 'spider_json_native'));
    eq(startsMatch(oc, wc, ['B']), [], 'COMBO02 native: every start but B within 0.5 h of the export (B is not compared: the export moves it for a material / resource rule, outside this gap)');
    eq(dayDelay(oc, 'C'), 'limit:9', 'COMBO02: C held by the funding limit for 9 days');
    // the export written in Spider's "Total cost" mode carries no flag: the file alone does not switch the limit on (the app then draws nothing, and the F18 button says so)
    const off = levelled(load('COST02_level', 'v26_cpm'), false);
    console.log('  - OPEN: the "Total cost" export (v26_rsc_cost) holds the same delay but no flag; app draw ' + JSON.stringify(off.eng.use) + ' so it is not reproduced from the file alone');
  }
}

// ---------------------------------------------------------------- 8. the F64 Cash flow tab (server-rendered: the window is reachable from Reports > Cash flow with props.tab = 'cash')
{
  const here = dirname(fileURLToPath(import.meta.url)), tmp = mkdtempSync(join(here, '../node_modules/.sm-f64-'));
  try {
    const css = { name: 'css', setup(b) { b.onLoad({ filter: /.css$/ }, () => ({ contents: '', loader: 'js' })); } };
    const glob = { name: 'glob', setup(b) { b.onLoad({ filter: /.jsx?$/ }, a => { const t = readFileSync(a.path, 'utf8'); return t.includes('import.meta.glob(') ? { contents: t.replace(/import.meta.glob([^)]*)/g, '({})'), loader: a.path.endsWith('x') ? 'jsx' : 'js' } : undefined; }); } };
    const w64 = join(here, '../src/workspace/windows/F64Window.tsx').replace(/\\/g, '/');
    writeFileSync(join(tmp, 'entry.jsx'), `import React from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import W from ${JSON.stringify(w64)};
export default (api, props) => renderToStaticMarkup(React.createElement(W, { api, props }));`);
    await build({ entryPoints: [join(tmp, 'entry.jsx')], bundle: true, format: 'esm', platform: 'node', outfile: join(tmp, 'out.mjs'), jsx: 'automatic', plugins: [css, glob], external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'silent' });
    const render = (await import(pathToFileURL(join(tmp, 'out.mjs')).href)).default;
    await import('../src/i18n/ws/register.ts');
    const live = E.buildConstruction(), project = { ...live, ext: { F64: { tranches: [{ id: 'T1', name: 'Loan', act: null, date: '2024-07-15', amount: 1000 }], seq: 1 } } };
    const html = (props) => render(makeApi({ project, E, baseline: E.solveCPM(project), state: { role: 'planner', startDate: '2024-07-15' }, scenarios: [], cloneProject: (x) => x, saveScenarios() {}, setState() {}, wsSetExt() { return { ok: true }; } }), props);
    const cash = html({ tab: 'cash' });
    ok(/data-testid="f64-cash"/.test(cash) && /data-testid="f64-cash-csv"/.test(cash) && /data-testid="f64-cash-by-table"/.test(cash), 'Reports > Cash flow opens the Cash flow tab: KPIs, period table, funding by source / centre, CSV export');
    // MONEY-01: F64 cells carry the project currency code through the canonical formatter (a code-less project falls back to the house symbol).
    ok(/data-testid="f64-cash-row-2024-07-21"[^>]*><td[^>]*>[^<]*<\/td><td class="n">\u00a31,000<\/td><td class="n">\u00a345,800/.test(cash), 'first week: the 1,000 tranche against 45,800 of expense, labelled with the currency');
    ok(/role="alert" data-testid="f64-cash-warn"/.test(cash), 'the shortfall warning is shown when the expense runs ahead of the funding');
    ok(!/data-testid="f64-cash"/.test(html({})), 'without props the window opens on the Funding tab, as before');
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

console.log('funding / cash-flow: ' + n + ' checks passed');

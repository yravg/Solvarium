// XLG-32..39 the DSV Logbook and the Charter summary (src/analysis/xlg/dsvLog.js, boards 29 / 30) on the synthetic 1,880-row log of
// scripts/xlg-dsv-synth.mjs: start-only grid, the 24 h day check and its Fix, the type picker, log rows to schedule actuals, the charter
// lookup and Grey-area notes, hours and cost by category and month, allowances, the charter period and the values-only summary sheet.
import { deriveLog, lastDays, dayCheck, fixDays, breakdowns, typePicker, pickLists, logToSchedule, hoursBy, mapTypes, greyArea, charterTable,
  allowances, charterPeriod, charterSheet } from '../src/analysis/xlg/dsvLog.js';
import { tmin, fmtMin } from '../src/analysis/xlg/dsvTime.js';
import { dsvLog, CATEGORIES } from './xlg-dsv-synth.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('PASS  ' + msg); } else { fail++; console.log('FAIL  ' + msg); } };
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };
const h = (m) => m / 60;

const L = dsvLog();
const catMap = new Map(L.lookup.map((t) => [t.type, t.category]));
const catOf = (t) => catMap.get(t);
const D = deriveLog(L.rows, { end: L.end });

// ---- XLG-32 start-only grid
ok(L.rows.length === 1880, '1,880 log rows, 25-Oct-25 to 15-Feb-26');
const typedRow = [{ start: tmin('2026-02-15 21:00') }, { start: tmin('2026-02-16 01:30') }];
const g = deriveLog(typedRow, { end: tmin('2026-02-16 06:00') });
ok(g[0].end === tmin('2026-02-16 01:30') && g[0].dur === 270 && g[0].nextDay, "typing a Start fills the row above's End and Dur; midnight adds a day (00:00+1)");
ok(D.every((r, i) => !i || (r.day === D[i - 1].day ? r.band === D[i - 1].band : r.band !== D[i - 1].band)), 'rows zebra by day');
const v7 = lastDays(D);
ok(fmtMin(v7.from, { time: false }) === '09-Feb' && v7.rows.at(-1) === 1879 && D[v7.rows[0]].day === tmin('2026-02-09'), 'the view opens on the last 7 days (09-15 Feb)');
ok(lastDays(D, Infinity).rows.length === 1880, 'All 114 days is one click away');
ok(throws(() => deriveLog([{ start: 100 }, { start: 50 }], { end: 200 }), /after the next row/), 'a Start earlier than the row above is refused');

// ---- XLG-33 the day check
const dc = dayCheck(L.rows, { end: L.end });
ok(dc.days.length === 114 && dc.flagged.length === 17, `17 of 114 days not 24 h (${dc.flagged.length})`);
const day = (s) => dc.days.find((d) => d.day === tmin(s));
ok(h(day('2025-11-03').typedMin) === 25.5 && day('2025-11-03').cause === 'End two rows down', '03-Nov 25.5 h: End two rows down');
ok(h(day('2025-11-21').typedMin) === 26.5 && h(day('2025-11-22').typedMin) === 21.5 && day('2025-11-22').cause === 'no 00:00 split', '21 / 22-Nov 26.5 / 21.5: no 00:00 split');
ok(h(day('2026-01-06').typedMin) === 27 && h(day('2026-01-07').typedMin) === 21, '06 / 07-Jan 27.0 / 21.0');
ok(h(day('2026-02-14').typedMin) === 28 && h(day('2026-02-15').typedMin) === 20, '14 / 15-Feb 28.0 / 20.0');
ok(dc.flagged.every((d) => d.cause), 'every flagged day names its cause');
const fx = fixDays(L.rows, { end: L.end });
ok(fx.splits === 8 && fx.endFixed === 1, `Fix adds 8 splits and repairs 1 End formula (${fx.splits} / ${fx.endFixed})`);
const after = dayCheck(fx.rows, { end: L.end });
ok(after.flagged.length === 0 && h(after.days.reduce((s, d) => s + d.typedMin, 0)) === 2736, 'after Fix every day reads 24.0 h, 2,736 h');
const split = fx.rows.find((r) => r.split && r.start === tmin('2026-02-15 00:00'));
ok(split && split.type === 'Waiting on permit - CPY' && fx.rows.filter((r) => !r.split).every((r, i) => r.start === L.rows[i].start && r.desc === L.rows[i].desc), 'the split carries the type; typed Starts and descriptions untouched');
ok(L.rows.filter((r) => r.endRef === 2).length === 4, 'four End formulas point two rows down; three change nothing (before a zero-duration row)');
const bd = breakdowns(D, catOf);
const hpu = bd.find((b) => D[b.i].desc.startsWith('Dive system HPU'));
ok(hpu && D[hpu.close].desc === 'Bolt tensioning resumed at flange 2' && hpu.min === 120 && D[hpu.close].platform === D[hpu.i].platform, 'a breakdown closes only at an Operational row on the same location');
const open = breakdowns(deriveLog([{ start: 0, type: 'Breakdown - Crane', platform: 'PB-01' }, { start: 60, type: 'WOW', platform: 'PB-01' }, { start: 120, type: 'Bell run', platform: 'PB-02' }], { end: 240 }), catOf);
ok(open[0].close === null && open[0].min === 240, 'a breakdown with no Operational row at its location stays open');

// ---- XLG-34 type picker and structured fields
const tp = typePicker(L.lookup);
ok(tp.types.length === 38 && !tp.error && tp.types.every((t) => !/#REF/.test(t)), 'the type drop-down offers the 38 contract types (no #REF)');
ok(typePicker([{ type: '#REF!', category: '' }]).error, 'a list pointing to #REF is refused with a message');
const regs = { sealines: ['SL-01', 'SL-02', 'SL-03', 'SL-04', 'SL-05'].map((id) => ({ id })), platforms: ['PB-01', 'PB-02', 'PB-03', 'PB-04', 'PB-05', 'PB-06'],
  spools: [{ id: 'SP-04-01', sealine: 'SL-04' }, { id: 'SP-04-02', sealine: 'SL-04' }, { id: 'SP-02-02', sealine: 'SL-02' }] };
const pl = pickLists(regs);
ok(pl.sealines.length === 5 && pl.platforms.length === 6 && pl.spools('SL-04').join() === 'SP-04-01,SP-04-02', 'sealine / platform / spool pick from the registers');
ok(D.every((r) => CATEGORIES.some(([c]) => c === catOf(r.type))), 'each row colours by its charter category');

// ---- XLG-35 log rows to schedule actuals
const ls = logToSchedule(D, catOf, L.acts);
const a170 = ls.byAct.get(170);
ok(a170.rows.length === 3 && fmtMin(a170.aStart) === '14-Feb 02:00' && fmtMin(a170.aFinish) === '14-Feb 20:00' && h(a170.min) === 16, 'activity 170: 02:00 / 20:00 / 16.0 h over 3 log rows');
ok(h(a170.workMin) === 14 && h(a170.breakdownMin) === 2 && h(a170.plannedMin) === 12, '16 h = 14 work + 2 breakdown, against 12 planned');
ok(ls.linked === 1412 && ls.total === 1880, 'rows linked 1,412 of 1,880');
const byType = hoursBy(D, (r) => r.type);
ok(h(byType.get('Mobilisation')) + h(byType.get('Jetty trip')) === 136 && h(byType.get('Mobilisation')) === 72, 'Mob/Demob 136 h = mob 72 + jetty trips 64');
const byCat = hoursBy(D, (r) => catOf(r.type));
ok([...byCat.values()].reduce((a, b) => a + b, 0) === 2736 * 60, 'the live hours panel equals the log total 2,736 h');
ok(['Operational:1890', 'Weather:312', 'Standby (Operator):236', 'Standby (Contractor):98', 'Breakdown:64', 'Mob/Demob:136'].every((x) => { const [c, v] = x.split(':'); return h(byCat.get(c)) === +v; }), 'hours by category 1,890 / 312 / 236 / 98 / 64 / 136');

// ---- XLG-36 lookup and Grey area
const mt = mapTypes(L.lookup, CATEGORIES.map(([c]) => c));
ok(mt.unmapped.length === 0 && mt.byType.size === 38, 'all 38 types map to a category and an account');
ok(Object.values(mt.counts).join('/') === '21/2/6/3/4/2', 'types per category 21 / 2 / 6 / 3 / 4 / 2');
ok(mt.byType.get('Waiting on permit - CPY').category === 'Standby (Operator)' && mt.byType.get('Waiting on equipment - CTR').account === 'Contractor A', 'the category follows the type; Contractor standby is Contractor A');
const gr = greyArea(D);
ok(gr.rows.length === 6 && h(gr.min) === 9.5, 'Grey area: 6 rows, 9.5 h');
ok(gr.blocked && gr.missing.map((x) => x.sheetRow).join() === '1412,1655' && fmtMin(gr.missing[0].start) === '07-Jan 14:00', 'rows 1412 and 1655 have no note and block the claim');
ok(!greyArea(D.map((r) => (r.type === 'Grey area' ? { ...r, note: r.note || 'noted' } : r))).blocked, 'once noted, the claim is free');

// ---- XLG-37 hours and cost
const shares = Object.fromEntries(CATEGORIES);
const tb = charterTable(D, { lookup: L.lookup, rateDay: 48000, shares });
ok(tb.months.join() === '2025-10,2025-11,2025-12,2026-01,2026-02', 'months Oct to Feb');
const mt2 = tb.months.map((_, i) => h(Object.values(tb.cat).reduce((s, c) => s + c.byMonth[i], 0)));
ok(mt2.join('/') === '168/720/744/744/360' && h(tb.totalMin) === 2736, `month columns 168 / 720 / 744 / 744 / 360 add up to 2,736 h (${mt2.join('/')})`);
ok(tb.usd === 5142800 && tb.usdByMonth.join('/') === '331800/1367200/1371400/1393600/678800', `USD 5,142,800 at USD 48,000 a day (${tb.usdByMonth.join('/')})`);
ok(tb.cat.Operational.usd === 3780000 && tb.cat.Weather.usd === 561600 && tb.cat['Standby (Operator)'].usd === 401200 && tb.cat['Standby (Contractor)'].usd === 0, 'paid share per category: 100 / 90 / 85 / 0 %');
ok(tb.unpaid.usd === 196000 && tb.unpaid.byMonth.join('/') === '0/44000/72000/56000/24000', 'unpaid Contractor A: USD 196,000');
const feb = tb.perDay('2026-02');
ok(feb.length === 15 && feb.every((d) => Object.entries(d).filter(([k]) => k !== 'day').reduce((s, [, v]) => s + v, 0) === 1440), 'per-day stacked chart for February: every day 24 h');

// ---- XLG-38 allowances and charter period
const al = allowances(tb, { days: 114 });
ok(h(al.breakdown.used) === 64 && h(al.breakdown.allow) === 91.2, 'breakdown 64 of 91.2 h');
ok(h(al.standby.used) === 236 && h(al.standby.allow) === 288, 'Operator standby 236 of 288 h');
ok(charterPeriod(D, { onHire: tmin('2025-10-25 00:00') }).outsideMin === 0, 'no log hour outside on hire 25-Oct-25 00:00 to off hire (open)');
ok(h(charterPeriod(D, { onHire: tmin('2025-10-25 06:00'), offHire: tmin('2026-02-15 21:00') }).outsideMin) === 9, 'a later on hire or an earlier off hire shows the hours outside');

// ---- XLG-39 the summary sheet
const before = JSON.stringify(L.rows);
const sh = charterSheet(tb, { title: 'Charter summary · DSV Petrel', categories: CATEGORIES.map(([c]) => c) });
const flat = sh.flat();
ok(flat.every((v) => typeof v !== 'string' || !v.startsWith('=')), 'values only, no formula');
const claimH = sh.find((r) => r[0] === 'Claim hours'), claimU = sh.find((r) => r[0] === 'Claim USD');
ok(claimH.slice(1).join('/') === '14/118/188/160/68/548' && claimU.at(-1) === 962800 && claimU.slice(1, 6).join('/') === '23800/207200/331400/281600/118800', 'claim 548 h, USD 962,800, by month');
ok(tb.claim.min === 548 * 60 && tb.claim.usd === 962800, 'the claim equals Weather at 90 % plus Standby (Operator) at 85 %');
ok(JSON.stringify(L.rows) === before, 'the Logbook is unchanged');
ok(JSON.stringify(charterSheet(tb, { title: 'Charter summary · DSV Petrel', categories: CATEGORIES.map(([c]) => c) })) === JSON.stringify(sh), 'rewritten in place: the same run writes the same sheet');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

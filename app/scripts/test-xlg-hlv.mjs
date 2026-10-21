// XLG-60..79, XLG-165, XLG-166: the HLV book cores (analysis/xlg/hlv*.js, fieldIssue.js) on the synthetic HLV Aurora book (hlvSample.js);
// every assertion is a card's "Done when" number of canvas row 8 (boards 36-40), hand-computed in the comments.
import { toMin, DAY, fmt } from '../src/analysis/xlg/fieldTime.js';
import { alignCutoff, timescale, pairLegacyRows, closePeriod, moveWithLock, splitText, textOf, transitHours, isInterface, printPlan, hoursOf, CAL_247 } from '../src/analysis/xlg/hlvGantt.js';
import { liftRow, liftRegister, closePile, pileSteps, liftKpis } from '../src/analysis/xlg/hlvLifts.js';
import { counts, tick, delays, stepPlan, rollup, importRemainingWorks } from '../src/analysis/xlg/hlvHookup.js';
import { shiftHours, moveCut, checkMain, releaseBarge, transit, bargeScenario, vesselPool, fuelPlan } from '../src/analysis/xlg/hlvSimops.js';
import { vesselTime, wbsRows, weightedProgress, hlvTiles } from '../src/analysis/xlg/hlvDash.js';
import { fileName, checkIssue, changeLog, reissue, sheetName, contentHash } from '../src/analysis/xlg/fieldIssue.js';
import * as S from '../src/analysis/xlg/hlvSample.js';

let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) { pass++; console.log('PASS  ' + msg); } else { fail++; console.log('FAIL  ' + msg); } };
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };
const m = toMin, day = (s) => toMin(s) / DAY;

// --- XLG-60 midnight legacy file on the 06:00 report day
{
  const r = alignCutoff({ dataEnd: m('2026-02-01 00:00'), logbook: [{ start: m('2026-02-01 00:00'), end: m('2026-02-01 06:00') }] });
  ok(r.cutoff === m('2026-02-01 06:00') && r.gap.hours === 6 && r.status === 'filled', 'XLG-60 00:00 file -> cut-off 01 Feb 06:00, 6 h gap filled from the Logbook');
  const f = alignCutoff({ dataEnd: m('2026-02-01 00:00'), logbook: [{ start: m('2026-02-01 00:00'), end: m('2026-02-01 02:30') }] });
  ok(f.status === 'flagged' && f.missingHours === 3.5, 'XLG-60 part-covered gap is flagged, 3.5 h not reported');
  ok(alignCutoff({ dataEnd: m('2026-02-01 06:00') }).status === 'none', 'XLG-60 a file ending on the cut-off has no gap');
  const files = S.LEGACY_FILES.map(x => alignCutoff({ dataEnd: x.dataEnd, logbook: S.NIGHT_LOG }));
  ok(files.filter(x => x.status === 'flagged').length === 2 && files.every(x => x.cutoff % DAY === 360), 'XLG-60 campaign: 2 of 8 legacy files flagged "6 h not reported", every cut-off at 06:00');
}
// --- XLG-165 timescale: 6 h scale = 4 cells per day; a holiday shades only on a 5-day calendar
{
  const from = m('2026-01-30 06:00'), to = m('2026-02-06 06:00'), hol = day('2026-02-02');
  const t247 = timescale({ from, to, colMin: 360, cal: { ...CAL_247, holidays: [hol] } });
  ok(t247.perDay === 4 && t247.days.every(d => d.cells === 4) && t247.cols.length === 28, 'XLG-165 6 h columns: 4 cells per report day, 7 days = 28 columns');
  ok(t247.cols.filter(c => c.shaded).length === 0, 'XLG-165 HLV default 24/7 calendar shades nothing, holiday included');
  const t5 = timescale({ from, to, colMin: 360, cal: { name: '5-day', week: [1, 1, 1, 1, 1, 0, 0], holidays: [hol], continuous: false } });
  const shadedDays = [...new Set(t5.cols.filter(c => c.shaded).map(c => Math.floor(c.start / DAY)))];
  ok(shadedDays.includes(hol) && shadedDays.length === 3, 'XLG-165 5-day calendar shades Sat 31 Jan, Sun 01 Feb and the holiday Mon 02 Feb');
  ok(t247.cols.filter(c => c.midnight).length === 7 && t247.cols[0].reportStart && t247.cols[0].hour === '06' && t247.cols[0].dow === 'Fri', 'XLG-165 midnight marks, report day starts 06:00, day-name band');
  ok(throws(() => timescale({ from: from + 60, to, colMin: 360 }), /column edge/), 'XLG-165 refuses a window off the column edge');
}
// --- XLG-61 one row, three layers
const imp = pairLegacyRows(S.legacyRows());
{
  ok(imp.counts.plan === 352 && imp.counts.actual === 331 && imp.counts.forecast === 47, 'XLG-61 legacy 260201 book: 352 Plan + 331 Actual + 47 Forecast rows');
  ok(imp.activities.length === 370, 'XLG-61 the 260201 book gives 370 activities');
  ok(imp.logbook.length === 18 && imp.unpaired.length === 36 && imp.unpaired.filter(u => u.reason === 'actual-only').length === 18, 'XLG-61 18 actual-only rows to the Logbook, every unpaired row listed (36)');
  ok(imp.confirm.length === 6 && imp.confirm.every(c => c.text === 'Move-out'), 'XLG-61 6 pairs to confirm (repeated "Move-out")');
  const rsr = imp.activities.find(a => a.id === 'P5-HUC-RSR');
  ok(rsr.base.hours === 36 && rsr.actual.hours === 48 && rsr.forecast.hours === 18 && rsr.preds.length === 1, 'XLG-61 P5-HUC-RSR: base 36 h, actual 48 h, forecast 18 h (h/24 read), link rebuilt from its Q formula');
  ok(hoursOf('=6/24') === 6 && hoursOf(0.25) === 6 && hoursOf('six') === null, 'XLG-61 h/24 durations');
  ok(imp.notes.length === 1 && imp.links === 351, 'XLG-61 narrative row to notes, 351 links from the Q formulas');
}
// --- XLG-62 close period
{
  const acts = imp.activities, p110 = { dpr: 'DPR-110', from: m('2026-01-30 06:00'), to: m('2026-01-31 06:00'), closedAt: m('2026-01-31 07:12') };
  const c = closePeriod({ periods: [p110], dpr: 'DPR-111', from: m('2026-01-31 06:00'), to: S.CUTOFF, at: m('2026-02-01 07:40'), acts });
  ok(c.writes.length === 0 && c.periods.length === 2 && c.closedUntil === S.CUTOFF, 'XLG-62 closing DPR-111 pastes no values');
  ok(throws(() => closePeriod({ periods: c.periods, dpr: 'DPR-111', from: m('2026-01-31 06:00'), to: S.CUTOFF, at: 0, acts }), /already closed/), 'XLG-62 a closed period cannot close twice');
  ok(throws(() => closePeriod({ periods: [p110], dpr: 'DPR-113', from: m('2026-02-02 06:00'), to: m('2026-02-03 06:00'), at: 0, acts }), /must start/), 'XLG-62 periods close in order');
  const dsv = acts.find(a => a.id === 'P5-INT-DSV'), succ = { id: 'X-1', text: 'after the dives', base: { start: dsv.actual.finish, finish: dsv.actual.finish + 360 }, actual: null, forecast: null, preds: ['P5-INT-DSV'] };
  const lock = moveWithLock({ acts: [dsv, succ], closedUntil: S.CUTOFF, id: 'P5-INT-DSV', delta: 600 });
  ok(lock.refused[0] === 'P5-INT-DSV' && lock.moved.length === 0, 'XLG-62 an edit on a closed activity (P5-INT-DSV, actual finish 31 Jan 20:00) is refused');
  const open = { id: 'O-1', base: { start: m('2026-01-29 06:00'), finish: m('2026-01-30 06:00') }, preds: [] };
  const closed = { id: 'C-1', base: { start: m('2026-01-30 06:00'), finish: m('2026-01-31 06:00') }, actual: { start: m('2026-01-30 06:00'), finish: m('2026-01-31 06:00') }, preds: ['O-1'] };
  const free = { id: 'F-1', base: { start: m('2026-01-30 06:00'), finish: m('2026-01-30 12:00') }, preds: ['O-1'] };
  const mv = moveWithLock({ acts: [open, closed, free], closedUntil: S.CUTOFF, id: 'O-1', delta: 720 });
  const by = Object.fromEntries(mv.acts.map(a => [a.id, a]));
  ok(mv.refused.includes('C-1') && !by['C-1'].forecast && by['F-1'].forecast.start === m('2026-01-30 18:00'), 'XLG-62 an upstream edit moves the open successor 12 h and cannot move the closed date of C-1');
}
// --- XLG-63 bilingual text, transit, interface rows
{
  const a = { text: 'Stairways and gratings 楼梯与格栅' };
  ok(textOf(a, 'en') === 'Stairways and gratings' && textOf(a, 'local') === '楼梯与格栅' && textOf(a, 'both') === 'Stairways and gratings / 楼梯与格栅', 'XLG-63 EN / Local / Both switches the text column');
  ok(splitText('Campaign close-out').local === '', 'XLG-63 EN-only text has no local part');
  ok(transitHours(1620, 9) === 180, 'XLG-63 1,620 nm at 9 kn shows 180 h');
  ok(throws(() => transitHours(100, 0), /kn > 0/), 'XLG-63 refuses 0 kn');
  ok(isInterface(imp.activities.find(x => x.id === 'P5-INT-DSV') && { party: 'DSV Petrel' }, 'HLV Aurora') && !isInterface({}, 'HLV Aurora'), 'XLG-63 DSV Petrel row is an interface row');
}
// --- XLG-64 2WLA print preset
{
  const p = printPlan({ acts: imp.activities, windowFrom: m('2026-01-30 06:00'), days: 16 });
  ok(p.cols === 64 && p.pages.length === 3 && p.paper === 'A3 landscape', 'XLG-64 Print preview gives 3 A3 pages of 64 columns');
  ok(p.repeatRows === '1:3' && p.signOff.join('/') === 'Prepared/Checked/Acknowledged' && p.collapsed === 270, 'XLG-64 header rows 1-3 repeat, sign-off on every page, 270 rows done before the window collapse to one line');
}
// --- XLG-65..68 Lift Register and Pile Log
const reg = liftRegister({ lifts: S.lifts(), bars: S.liftBars() });
{
  const upn = reg.rows.find(r => r.id === 'JKT-UPN'), ts = reg.rows.find(r => r.id === 'TS-T05');
  ok(upn.hook === 1568.5 && upn.util === 92.3 && upn.flag && !upn.signOffNeeded, 'XLG-65 jacket upend (1,310 + 48) x 1.10 x 1.05 = 1,568.5 t, 92.3 % of 1,700 t, flagged and signed ENG-114');
  ok(ts.hook === 2196.8 && ts.util === 84.5 && !ts.flag, 'XLG-65 topside T-05 (1,840 + 62) x 1.10 x 1.05 = 2,196.8 t, 84.5 % of 2,600 t');
  const daf = liftRow({ ...S.lifts().find(l => l.id === 'TS-T05'), daf: 1.25 });
  ok(daf.hook === 2496.4 && daf.util === 96 && daf.flag && daf.signOffNeeded, 'XLG-65 DAF 1.10 -> 1.25 recomputes hook load 2,496.4 t and raises the 90 % flag (sign-off needed)');
  ok(throws(() => liftRow({ dry: 1, rig: 0, daf: 0.9, cont: 0, cap: 10 }), /daf/), 'XLG-65 refuses a DAF below 1');
  const p6 = S.piles().find(p => p.platform === 'PB-05' && p.pile === 'P6');
  ok(closePile({ ...p6, signOff: null }).error && closePile(p6).closed, 'XLG-66 refusal P6 at 97.4 m needs a sign-off reference before it closes (ENG-117 closes it)');
  ok(pileSteps(S.piles().filter(p => p.platform === 'PB-05')).length === 8 * 3 + 1, 'XLG-66 pile steps from the template: 3 per pile, re-strike only for P6');
  const scf = reg.rows.find(r => r.id === 'SCF-09');
  ok(!scf.barReady && scf.status === 'Planned' && scf.gate.bar === 'P5-HUC-SCF', 'XLG-67 the scaffolding lift without CoA keeps P5-HUC-SCF out of Ready');
  ok(ts.done === m('2026-01-29 16:45'), 'XLG-67 TS-T05 done time = P5-TS-LIFT actual finish 29 Jan 16:45');
  const moved = liftRegister({ lifts: S.lifts(), bars: { ...S.liftBars(), 'P5-TS-LIFT': { actualFinish: m('2026-01-29 18:00') } } }).rows.find(r => r.id === 'TS-T05');
  ok(moved.done === m('2026-01-29 18:00'), 'XLG-67 the done time follows the bar actual finish');
  const k = liftKpis({ lifts: S.lifts(), bars: S.liftBars(), piles: S.piles(), from: m('2026-01-31 06:00'), to: S.CUTOFF });
  ok(k.lifts === 3 && k.dryT === 10.4, 'XLG-68 DPR-111 shows 3 lifts, 10.4 t (6.2 + 2.4 + 1.8) on the dashboard');
  ok(k.lifted === 15 && k.total === 17 && k.piles === 32 && k.hPerPile === 14.6, 'XLG-68 15 of 17 lifted, piles 32 / 32, 14.6 h per pile');
}
// --- XLG-69..72 Hook-up tracker
const rw = importRemainingWorks(S.remainingWorks());
const p5 = { id: 'PB-05', rev: 'Rev.1', items: rw.items, coats: rw.coats, links: rw.links };
const CUT = day('2026-02-01');
{
  ok(rw.items.length === 20 && rw.coats.length === 6, 'XLG-72 the 260201 Rev.1 sheet gives 20 items and 6 coat rows');
  const ru = rollup(p5, { paintBar: 'P5-HUC-PNT', summary: 'P5-HUC' });
  ok(ru.summary.done === 51 && ru.summary.total === 83 && ru.summary.pct === 61, 'XLG-72 P5-HUC at 61 % (51 / 83 steps)');
  const b = Object.fromEntries(ru.bars.map(x => [x.bar, `${x.done}/${x.total}`]));
  ok(b['P5-HUC-STR'] === '24/26' && b['P5-HUC-RSR'] === '11/12' && b['P5-HUC-DECK'] === '8/12' && b['P5-HUC-PNT'] === '8/32' && b['P5-HUC-SCF'] === '0/1', 'XLG-72 roll-up per bar: STR 24/26, RSR 11/12, DECK 8/12, PNT 8/32 (Paint steps + coats), SCF 0/1');
  ok(rw.links.length === 5 && rw.confirm.length === 2, 'XLG-72 chained dates (=E9+3 ...) become 5 step links, 2 red fonts to confirm');
  const t = tick(p5, { no: 12, key: 'V' }, CUT);
  ok(t.platform.items.find(i => i.no === 12).steps.V.done === CUT && counts(t.platform).done === 52, 'XLG-69 a tick writes the cut-off date and the platform count moves to 52 / 83');
  ok(tick({ ...p5, frozen: true, rev: 'Rev.0' }, { no: 12, key: 'V' }, CUT).error, 'XLG-69 a frozen platform takes no tick');
  ok(/B\/P coat must be done/.test(tick(p5, { no: 'C4', key: 'C2' }, CUT).error || '') && tick(p5, { no: 'C4', key: 'BP' }, CUT).platform, 'XLG-70 coat C4 2nd coat cannot be ticked before its B/P coat');
  const dl = delays(p5, CUT);
  ok(dl.length === 4 && dl.map(x => x.ref).sort().join(',') === '10.N,17.O,6.N,C3.TOP', 'XLG-71 4 open steps past target at the cut-off: 6 NDT, 10 NDT, 17 Others, C3 top coat');
  const d10 = dl.find(x => x.ref === '10.N');
  ok(d10.delay === 1 && d10.holds.join(',') === '10.P,C4.BP', 'XLG-71 item 10 NDT +1 d holds up Paint and coat C4');
  const plan = stepPlan(p5, CUT);
  ok(plan.slice(0, 4).every(x => x.late && x.day === 1) && plan[4].late === false, 'XLG-71 the late steps come first in the plan, on day 01');
}
// --- XLG-73..75, 166 SIMOPS, barges, pool, fuel
{
  const sh = shiftHours({ matrix: S.matrix(), shifts: S.shifts() });
  ok(sh.rows.every(r => r.cuts === 10) && sh.cuts === 40 && sh.diveH === 28 && sh.liftH === 20 && sh.windowH === 48, 'XLG-73 10 cuts per shift, 40 cuts, 4 x 7 h = 28 h diving, 20 h lifting, 48 h window');
  const mv = shiftHours({ matrix: moveCut(S.matrix(), 'A1', 0, 'S2'), shifts: S.shifts() });
  ok(mv.rows[0].cuts === 9 && mv.rows[1].cuts === 11 && mv.diveH === 35 && mv.overflow.join() === 'S2', 'XLG-73 moving an A1 cut to S2: 9 / 11 cuts, S2 needs a second dive, total 35 h, S2 overflows its a-part');
  const cm = checkMain({ tasks: S.tasks(), shifts: S.shifts() });
  ok(cm.flagged.length === 1 && cm.flagged[0].id === 'P5-Jkt-04', 'XLG-74 Main task P5-Jkt-04 at 30 Jan 20:00 inside the S1 dive is flagged, no other Main task');
  const off = cm.flagged[0].offer;
  ok(off[0].from === m('2026-01-31 01:00') && off[0].to === m('2026-01-31 06:00') && off[1].from === m('2026-01-31 13:00') && off[1].to === m('2026-01-31 16:00'), 'XLG-74 offered the next b-parts: S1b 01:00-06:00 + S2b 13:00-16:00 (8 h)');
  const cb1 = S.barges().find(b => b.id === 'CB-1');
  ok(/4 sea-fastening points still welded/.test(releaseBarge(cb1).error) && releaseBarge(S.barges()[0]).barge.released, 'XLG-75 CB-1 with 4 welded points cannot be released');
  const tr = transit({ nm: 312, kn: 6.5, depart: m('2026-02-03 18:00') });
  ok(tr.hours === 48 && tr.arrive === m('2026-02-05 18:00'), 'XLG-75 DB-1 312 nm / 6.5 kn = 48 h, arrives 05 Feb 18:00');
  const sc = bargeScenario({ barges: S.barges(), campaignEnd: S.CAMPAIGN_END });
  ok(sc.from === 3 && sc.to === 2 && sc.offHire === 'CB-3' && sc.bargeDays === 9 && sc.finish === S.CAMPAIGN_END, 'XLG-75 the 3 -> 2 scenario: CB-3 off hire, 9 barge-days, finish unchanged 05 Feb 12:00');
  const pool = vesselPool(S.bookings());
  ok(pool.clashes.length === 1 && pool.clashes[0].vessel === 'HLV Aurora' && pool.clashes[0].from === m('2026-02-02 06:00'), 'XLG-166 HLV Aurora on Package 1 and Package 3 in the same week shows one clash');
  const fp = fuelPlan(S.fuel());
  ok(fp.bunker && fp.bunker.pct === 20 && fp.bunker.rob === 400 && fp.bunker.at === S.CAMPAIGN_END + 168 * 60, 'XLG-166 the fuel model asks for bunkering at 20 % (400 t), 168 h into the demob transit');
}
// --- XLG-76..77 dashboard
{
  const vt = vesselTime({ rows: S.timeRows(), cutoff: S.CUTOFF });
  const r = Object.fromEntries(vt.rows.map(x => [x.cls, x]));
  ok(vt.total === 2664 && vt.last24 === 24 && vt.utilisation === 64.3, 'XLG-76 vessel time 2,664 h to date, 24.0 h last 24 h, utilisation 64.3 %');
  ok(r.Productive.toDate === 1712 && r.WOW.toDate === 392 && r.WOW.last24 === 3 && r['Standby Operator'].last24 === 1.5 && r.Productive.last24 === 19.5, 'XLG-76 Productive 1,712 h (19.5 h last 24 h), WOW 392 h (3.0), Standby Operator 1.5 h last 24 h');
  const hu = rollup(p5, { paintBar: 'P5-HUC-PNT', summary: 'P5-HUC' }).summary;
  const cur = { id: 'PB-05', weight: 0.25, actual: { Launch: 1, Upend: 1, 'Set-down': 1, 'Pile stab': 1, Piling: 1, Grouting: 1, 'Pile cut': 1, Boatlanding: 1, 'Jacket survey': 1, Lift: 1 }, plan: { Launch: 1, Upend: 1, 'Set-down': 1, 'Pile stab': 1, Piling: 1, Grouting: 1, 'Pile cut': 1, Boatlanding: 1, 'Jacket survey': 1, Lift: 1, 'Hook-up': 1, 'Post-survey': 1 }, hookup: hu };
  const plats = ['PB-02', 'PB-03', 'PB-04'].map(id => ({ id, weight: 0.25, complete: true }));
  const w = weightedProgress(wbsRows({ platforms: plats, current: cur }));
  ok(w.weights === 1 && w.overall === 98.4 && w.plan === 99.6 && w.spi === 0.988, 'XLG-77 weights sum to 1.000, overall 98.4 %, plan 99.6 %, SPI 0.988');
  const w2 = weightedProgress(wbsRows({ platforms: plats, current: { ...cur, hookup: counts(tick(p5, { no: 12, key: 'V' }, CUT).platform) } }));
  ok(w2.overall > w.overall, `XLG-77 a tracker tick moves the overall % (${w.overall} -> ${w2.overall}, earned +0.020 / 83)`);
  ok(throws(() => weightedProgress([{ id: 'a', weight: 0.6, progress: 1, plan: 1 }]), /not 1.000/), 'XLG-77 weights not summing to 1.000 are refused');
  const tiles = hlvTiles({ wbs: w, hookup: { ...hu, late: 4, platform: 'PB-05' }, lifts: liftKpis({ lifts: S.lifts(), bars: S.liftBars(), piles: S.piles(), from: m('2026-01-31 06:00'), to: S.CUTOFF }), piles: { platforms: 4, platformsDone: 4, driven: 32, total: 32 }, time: vesselTime({ rows: S.timeRows(), cutoff: S.CUTOFF }), finish: { varDays: 1, forecast: '05 Feb 12:00', base: '04 Feb 12:00' }, punch: { open: 7, a: 2, b: 5 } });
  ok(tiles.length === 7 && tiles.every(t => t.readOnly && t.source && t.source.sheet), 'XLG-76 every tile opens the register or Logbook rows behind it and none can be typed');
}
// --- XLG-78..79 change log, reissue, file names
{
  const iss = S.issues(), log = changeLog(iss.map(x => ({ name: x.name, content: x.content })));
  ok(log.length === 8 && log[0].first && log[2].flag === 'identical to the issue before', 'XLG-78 one entry per legacy issue, 260127 R1 flagged identical to R0');
  const last = iss[7], r = reissue({ prevName: last.name, prev: last.content, next: JSON.parse(JSON.stringify(last.content)), reason: 'typo' });
  ok(r.refused && r.options.length === 1 && r.options[0] === 'keep', 'XLG-78 260201 R1 with an equal content hash offers only Keep R0');
  const r2 = reissue({ prevName: last.name, prev: last.content, next: { ...last.content, items: [...last.content.items, { no: 29 }] }, reason: 'item 29 added' });
  ok(!r2.refused && r2.name === 'P1-HLV_Aurora_2WLA_260201_R1.xlsx' && r2.entry.itemsAdded === 1, 'XLG-78 a reissue with a change and a reason gives R1 and its change-log entry');
  ok(contentHash({ b: 1, a: [1, 'x'] }) === contentHash({ a: [1, 'x'], b: 1 }), 'XLG-78 content hash ignores key order');
  ok(fileName({ project: 'P1', type: 'HLV', vessel: 'Aurora', kind: '2WLA', cutoff: S.CUTOFF, rev: 0 }) === 'P1-HLV_Aurora_2WLA_260201_R0.xlsx' && sheetName('Aurora', S.CUTOFF) === 'Aurora-Sch. 01-FEB', 'XLG-79 file name and sheet name from the cut-off and Rev');
  const checks = iss.map(x => checkIssue({ name: x.name, sheet: x.sheet, cutoffCell: x.cutoffCell }));
  ok(checks.filter(c => !c.pass).length === 1 && !checks[4].pass && /cut-off cell says 30 Jan/.test(checks[4].flags[0].msg), 'XLG-79 the 260129 file is flagged for its 30 Jan cut-off cell, the other 7 pass');
  ok(checkIssue({ name: 'P1-HLV_Aurora_2WLA_260201_R0.xlsx', sheet: 'Aurora-Sch. 01-FEB', cutoffCell: S.CUTOFF, dataDate: S.CUTOFF }).pass, 'XLG-79 260201 R0: name, sheet and data date agree');
  ok(!checkIssue({ name: 'Aurora book.xlsx' }).pass, 'XLG-79 a name outside the pattern is flagged');
}
console.log(fmt(S.CUTOFF) === '01 Feb 06:00' ? '' : 'fmt drift');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

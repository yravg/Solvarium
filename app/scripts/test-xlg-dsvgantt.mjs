// XLG-20..23 the DSV hourly Gantt (src/analysis/xlg/dsvGantt.js, board 26): 4 h columns on a 06:00 report day, the data-date line and
// scroll, A3 print titles, durations in three spellings, actual rows that never move, WBS colours, status codes, buffers, the shutdown window,
// summary AVERAGE vs duration-weighted, and links read from cell formulas. Hand-computed vectors and the synthetic book (scripts/xlg-dsv-synth.mjs).
import { parseDuration, fmtDuration, openView, timescale, scrollView, dataDateCheck, printSetup, decodeRows, summaryPct, locationColor, wbsColor,
  formulaLinks, parseFormula, placeHours } from '../src/analysis/xlg/dsvGantt.js';
import { tmin, fmtMin } from '../src/analysis/xlg/dsvTime.js';
import { dsvGanttSheets, CAMPAIGN_START } from './xlg-dsv-synth.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('PASS  ' + msg); } else { fail++; console.log('FAIL  ' + msg); } };
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };
const near = (a, b, e = 0.05) => Math.abs(a - b) <= e;

// ---- XLG-20 timescale and view
const DD = tmin('2026-02-14 06:00');
const v0 = openView({ dataDate: DD });
ok(v0 === tmin('2026-02-13 06:00'), `the view opens one report day before the data date: ${fmtMin(v0)}`);
const ts = timescale({ start: v0 });
ok(ts.perDay === 6 && ts.cols.length === 24 && ts.cols[0].hour === 6 && ts.cols[5].hour === 2 && ts.cols[6].newDay, '4 h columns, 06 10 14 18 22 02, a new day at 06:00');
ok(ts.cols.findIndex((c) => c.t === DD) === 6, 'the data-date line sits on column 6 (14-Feb 06:00)');
ok(ts.cols[0].weekday === 5 && ts.cols[6].weekday === 6, 'header weekdays: Fri 13 Feb, Sat 14 Feb');
ok(timescale({ start: tmin('2026-02-13 09:00') }).start === v0, 'a start inside a report day snaps back to its 06:00');
ok(scrollView(v0, 1).cols === 6 && scrollView(v0, -1).cols === -6 && scrollView(v0, 7).cols === 42 && scrollView(v0, -7).cols === -42, '+-1 d moves 6 columns, +-7 d 42');
ok(scrollView(v0, 7).start === tmin('2026-02-20 06:00'), '7 d forward starts 20-Feb 06:00');
ok(throws(() => timescale({ start: v0, intervalMin: 70 }), /divide a day/), 'an interval that does not divide a day is refused');
const chk = dataDateCheck({ start: CAMPAIGN_START, scrollDays: 125, dataDate: DD });
ok(chk.ok && chk.diffMin === 0, 'data date 14-Feb 06:00 = start 12-Oct-25 06:00 + scroll 125 d');
ok(!dataDateCheck({ start: CAMPAIGN_START, scrollDays: 122, dataDate: DD }).ok, 'a scroll offset 3 d off is marked');
const ps = printSetup({ sheet: 'DSV-Sch. 14-FEB', headerRows: [29, 33], taskCols: ['B', 'R'] });
ok(ps.paperSize === 8 && ps.orientation === 'landscape' && ps.titles === "'DSV-Sch. 14-FEB'!$B:$R,'DSV-Sch. 14-FEB'!$29:$33", 'the PDF prints on A3 and repeats the header rows and task columns');

// ---- XLG-21 durations, actuals, WBS, summary
ok(parseDuration('19h') === 1140 && parseDuration('0.79d') === 1140 && parseDuration('19:00') === 1140, '"19h", "0.79d" and "19:00" are the same 19 h');
ok(parseDuration('3h20m') === 200 && parseDuration('200m') === 200 && parseDuration('3.33h') === 200, '"3h20m", "200m" and "3.33h" are the same 3 h 20 min');
ok(fmtDuration(1140) === '19h' && fmtDuration(200) === '3h20m' && fmtDuration(45) === '45m', 'durations print in the book style');
ok(throws(() => parseDuration('19 hours'), /not a duration/) && throws(() => parseDuration(''), /not a duration/), 'a typed duration that does not read is refused');
const tasks = [
  { id: 'A', dur: 8 * 60, start: tmin('2026-02-13 06:00') },
  { id: 'B', dur: 12 * 60, aStart: tmin('2026-02-13 14:00'), aFinish: tmin('2026-02-14 02:00') },
  { id: 'C', dur: 12 * 60 },
];
const links = [{ from: 'A', to: 'B', type: 'FS', lagMin: 0 }, { from: 'B', to: 'C', type: 'FS', lagMin: 240 }];
const p1 = placeHours({ tasks, links });
const p2 = placeHours({ tasks: tasks.map((t) => (t.id === 'A' ? { ...t, start: t.start + 1440 } : t)), links });
ok(p1[1].start === p2[1].start && p1[1].finish === p2[1].finish && p2[0].start === p1[0].start + 1440, 'moving the predecessor a day leaves the row with actual dates where it is');
ok(p1[2].start === tmin('2026-02-14 06:00') && p1[2].finish === tmin('2026-02-14 18:00'), 'the successor starts at the actual finish + 4 h');
ok(throws(() => placeHours({ tasks, links: [...links, { from: 'C', to: 'A', type: 'FS', lagMin: 0 }] }), /cycle/), 'a cycle is refused');
ok(wbsColor(1) !== wbsColor(2) && wbsColor(2) !== wbsColor(3) && wbsColor(9) === wbsColor(3), 'the 3-level WBS colours by level');
// board 26 rows 201-214: summary 167 and its 13 rows (Progress as typed: 1e-05..3e-05 are codes, 177 blank)
const T = (no, text, loc, hr, progress, s) => ({ no, text, loc, level: 3, progress, start: tmin(s), end: tmin(s) + hr * 60 });
const block = [
  T(168, 'Diver survey SL-04 riser flange', 'PB-05', 8, 1, '2026-02-13 06:00'), T(169, 'Install spool 3 (CS) SL-04', 'PB-05', 12, 1, '2026-02-13 14:00'),
  T(170, 'Bolt tensioning flange 1500# R71', 'PB-05', 12, 0.33, '2026-02-14 02:00'), T(171, 'FLOAT / BUFFER to PB-05 SD', 'PB-05', 16, 0, '2026-02-14 14:00'),
  T(172, 'PB-05 shutdown window (SD)', 'PB-05', 24, 2e-5, '2026-02-15 06:00'), T(173, 'Leak test SL-04 spool 3 (Operator)', 'PB-05', 8, 3e-5, '2026-02-15 06:00'),
  T(174, 'Valve line-up by Operator', 'PB-05', 4, 3e-5, '2026-02-15 14:00'), T(175, 'Move to PB-04 (92.5m)', 'PB-04', 4, 0, '2026-02-15 22:00'),
  T(176, 'Fabricate spool 2 clamp on deck', 'PB-04', 16, 1e-5, '2026-02-14 06:00'), T(177, 'Diver decompression', 'PB-04', 12, null, '2026-02-16 02:00'),
  T(178, 'Remove temporary brace SL-03', 'PB-04', 8, 0, '2026-02-16 14:00'), T(179, 'Install spool 2 (CS) SL-03', 'PB-04', 16, 0, '2026-02-16 22:00'),
  T(180, 'Leak test SL-03 spool 2 (Operator)', 'PB-04', 8, 3e-5, '2026-02-17 14:00'),
];
const sp = summaryPct(block, DD);
ok(near(sp.average, 19.4), `summary 167: the sheet AVERAGE reads ${sp.average.toFixed(1)} % (want 19.4, codes counted as progress)`);
ok(near(sp.weighted, 22.2) && sp.minutes === 108 * 60, `summary 167 duration-weighted ${sp.weighted.toFixed(1)} % over ${sp.minutes / 60} h (want 22.2 % over 108 h; buffer and window out)`);
const withSummary = decodeRows([{ no: 167, text: 'SL-04 / SL-03 tie-ins', loc: 'PB-05 to PB-04', level: 2, progress: 0.194, start: block[0].start, end: block[12].end }, ...block], DD);
ok(withSummary.rows[0].kind === 'summary' && near(withSummary.rows[0].pct * 100, 22.2), 'the summary row shows the weighted % of the rows below it');

// ---- XLG-22 status, categories, buffers, windows on the 205-row 14-FEB sheet
const { cur, old } = dsvGanttSheets();
const dec = decodeRows(cur, DD);
ok(cur.length === 205 && dec.coded === 12, `the 14-FEB sheet: ${cur.length} rows, ${dec.coded} with a status code (want 205, 12)`);
const coded = dec.rows.filter((r) => ['fabrication', 'shutdown', 'operator', 'window'].includes(r.kind));
ok(coded.length === 12 && coded.every((r) => r.pct === 0), 'none of the 12 coded rows keeps its code as progress');
ok(coded.filter((r) => r.kind === 'fabrication').length === 3 && coded.filter((r) => r.kind === 'operator').length === 5
  && coded.filter((r) => r.kind === 'shutdown' || r.kind === 'window').length === 4, 'codes decode to 3 fabrication, 4 shutdown / delivery, 5 operator scope');
ok(dec.counts.complete === 188, `188 rows complete (got ${dec.counts.complete})`);
ok(dec.windows.length === 1 && dec.windows[0].text === 'PB-05 shutdown window (SD)' && dec.windows[0].snet === dec.windows[0].start && dec.windows[0].fnlt === dec.windows[0].end,
  'the PB-05 window is a band with SNET = its start and FNLT = its end');
const bdec = decodeRows(block, DD).rows;
ok(bdec.find((r) => r.no === 171).kind === 'buffer' && !bdec.find((r) => r.no === 171).weighted && !bdec.find((r) => r.no === 172).weighted, 'the FLOAT / BUFFER row and the window are out of the weights');
ok(bdec.find((r) => r.no === 177).kind === 'hold' && bdec.find((r) => r.no === 177).pct === 0, 'a blank Progress is Hold, by elapsed time (0 before its start)');
ok(bdec.find((r) => r.no === 170).bar === 'active' && bdec.find((r) => r.no === 168).bar === 'complete' && bdec.find((r) => r.no === 175).bar === 'planned', 'bars: complete, in progress, planned');
const pc = ['PB-01', 'PB-02', 'PB-03', 'PB-04', 'PB-05', 'PB-06'].map(locationColor);
ok(new Set(pc).size === 6 && locationColor('PB-05 to PB-04') === locationColor('PB-05') && locationColor('Transit') === '#8A8F98', 'one colour per platform, grey elsewhere');

// ---- XLG-23 links from cell formulas
ok(JSON.stringify(parseFormula('=MAX(O210,O211)').refs) === JSON.stringify([{ col: 'O', row: 210, lagMin: 0 }, { col: 'O', row: 211, lagMin: 0 }]), '=MAX(O210,O211) gives two references');
ok(parseFormula('=O208+4/24').refs[0].lagMin === 240 && parseFormula('=N204+TIME(4,0,0)').refs[0].lagMin === 240, 'a lag of 4/24 or TIME(4,0,0) is 4 h');
ok(parseFormula('=MIN(N202:N214)').summary && parseFormula('=MIN(N202:N214)').refs.length === 0, '=MIN(N202:N214) is a summary, no link');
const fl = formulaLinks({ rows: cur, older: { rows: old } });
ok(fl.tasks.length === 205 && fl.counts.formula === 168 && fl.counts.older === 31 && fl.counts.open === 6,
  `every task has a link source: ${fl.counts.formula} formula, ${fl.counts.older} older sheet, ${fl.counts.open} open start (want 168 / 31 / 6)`);
ok(fl.counts.links === 211 && fl.counts.FS === 186 && fl.counts.SS === 21 && fl.counts.FF === 4, `links ${fl.counts.links}: FS ${fl.counts.FS}, SS ${fl.counts.SS}, FF ${fl.counts.FF} (want 211: 186 / 21 / 4)`);
ok(fl.links.every((l) => /^=/.test(l.formula) && /^[NO]\d+$/.test(l.cell)), 'each of the 211 links names the formula and the cell it came from');
ok(fl.links.filter((l) => l.source === 'older').length === 31 && fl.links.filter((l) => l.source === 'older').every((l) => l.type === 'FS'), 'the 31 typed-over starts take their FS link from 31-JAN');
const mx = fl.links.filter((l) => /^=MAX\(O/.test(l.formula));
ok(mx.length === 16 && new Set(mx.map((l) => l.to)).size === 8, 'MAX = several predecessors: 8 cells give 16 FS links');
// a small sheet by hand: FS + lag, SS + lag, MAX FS + SS, FF from the end cell, own-row end formula ignored
const hand = [
  { no: 1, row: 10, text: 'a', loc: '' }, { no: 2, row: 11, text: 'b', loc: '', startF: '=O10+4/24', endF: '=N11+K11/24' },
  { no: 3, row: 12, text: 'c', loc: '', startF: '=N10+2/24' }, { no: 4, row: 13, text: 'd', loc: '', startF: '=MAX(O11,N12)', endF: '=MAX(N13+K13/24,O12)' },
];
const hl = formulaLinks({ rows: hand });
const sig = hl.links.map((l) => `${l.from}${l.type}${l.to}+${l.lagMin}`).join(' ');
ok(sig === '1FS2+240 1SS3+120 2FS4+0 3SS4+0 3FF4+0', `hand sheet links: ${sig}`);
ok(hl.tasks[0].source === 'open' && hl.counts.formula === 3, 'a typed start with no older sheet is an open start');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

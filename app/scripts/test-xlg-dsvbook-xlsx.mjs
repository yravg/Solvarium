// XLG-20..59 the DSV book read from a real .xlsx package (src/io/xlsxDsvBook.js): the synthetic book of xlg-dsv-synth.mjs written by
// xlg-dsv-xlsx.mjs and read back gives the same template tables and the same 12 health findings as the book model itself; shared formulas,
// date styles (1900 and 1904), hidden sheets, names, links, pivots, CF, validations, shapes and charts all come through; the trust-boundary
// checks refuse what is not a workbook and never read a personal-data sheet; dsvBookInputs.js turns the file into the core inputs by header.
import { readDsvBook, shiftFormula } from '../src/io/xlsxDsvBook.ts';
import { readTemplate, bookHealth } from '../src/analysis/xlg/bookHealth.ts';
import { MAX_UPLOAD_BYTES } from '../src/io/uploadGuard.ts';
import { tmin } from '../src/analysis/xlg/dsvTime.ts';
import { bookInputs } from '../src/analysis/xlg/dsvBookInputs.ts';
import { decodeRows } from '../src/analysis/xlg/dsvGantt.ts';
import { deriveLog } from '../src/analysis/xlg/dsvLog.ts';
import { dsvBook, dsvSteps, dsvSpools, dsvLog, dsvChain, chainSheet, DATA_DATE, PUNCH, SPOOL_MENTIONS } from './xlg-dsv-synth.mjs';
import { writeBookXlsx } from './xlg-dsv-xlsx.mjs';
import { holdBook, dropBook, heldBook, sheetDataDate, ganttModel, logModel, regModel, healthModel, revModel } from '../src/workspace/logic/dsvStore.ts';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('PASS  ' + msg); } else { fail++; console.log('FAIL  ' + msg); } };
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };

const model = dsvBook(), bytes = writeBookXlsx(model, { personal: 'Crew detail', activeTab: 0 }), B = readDsvBook(bytes);
const spools = dsvSpools(dsvSteps());

// ---- the package parts
ok(B.sheets.length === model.sheets.length && B.sheets.every((s, i) => s.name === model.sheets[i].name && !!s.hidden === !!model.sheets[i].hidden), 'every sheet in order, hidden flags kept');
ok(B.excluded.join() === 'Crew detail' && !B.sheets.some((s) => s.name === 'Crew detail') && !JSON.stringify(B).includes('X1234567'), 'a personal-data sheet is listed, never read');
ok(B.names.length === 418 + 210 && B.names.filter((n) => /#REF/.test(n.ref)).length === 418, 'defined names: 628, 418 #REF');
ok(B.links.length === 16 && B.links.every((l) => l.found === null) && B.links[0].target === 'Firm C cash-flow 1.xlsx', '16 external links, targets read, not checked');
ok(B.pivots.map((p) => `${p.name}:${p.cacheRows}`).join() === 'PivotTable1:12,PivotTable2:9', 'pivot tables with their cache record counts');
ok(B.charts.map((c) => c.title).join() === 'Progress by sealine,Inspection chart 3,Inspection chart 4' && B.charts[1].sheet === 'S-Curve', 'chart titles on their sheets');
ok(B.sheets[0].shapes.length === 5 && B.sheets[0].shapes[0] === 'Shutdown (01 - 03 Dec 2025)', 'drawing shapes as text');
const lg = B.sheets.find((s) => s.name === 'Logbook'), sp = B.sheets.find((s) => s.name === 'Spools');
ok(lg.validations.length === 1 && lg.validations[0].range === 'E4:E1883' && lg.validations[0].list === '#REF!', 'list validation read with its #REF');
ok(sp.cf.length === 3 && sp.cf[0].formula === '=#REF!>0' && sp.cf[1].formula === '=$A63="TBC"', 'conditional formats read');
ok(B.active === 'DSV-Sch. 14-FEB' && B.saved === tmin('2026-02-16 07:30'), 'active tab and saved moment');

// ---- cells: dates to minutes, formulas (shared ones expanded), #N/A kept
const mlg = model.sheets.find((s) => s.name === 'Logbook');
ok(lg.rows.length === mlg.rows.length && lg.rows[3][1] === mlg.rows[3][1] && lg.rows[3][0] === mlg.rows[3][0], 'Logbook rows, Date and Start as minutes');
ok(lg.rows.slice(3, -1).every((r, i) => r[2].f === mlg.rows[3 + i][2].f), 'every End formula, the shared ones expanded to their own row');
ok(lg.rows.filter((r) => r[4] && r[4].v === '#N/A').length === 6, 'the 6 #N/A cells keep their error text');
ok(shiftFormula('B5', 3, 0) === 'B8' && shiftFormula('$B$5+C5', 2, 1) === '$B$5+D7' && shiftFormula('VLOOKUP(E4,Pivot!$Y$9:$Z$46,2,FALSE)', 1, 0) === 'VLOOKUP(E5,Pivot!$Y$9:$Z$46,2,FALSE)'
  && shiftFormula('"A1"&LOG10(A1)', 1, 0) === '"A1"&LOG10(A2)', 'shared formula shift: relative parts move, $ parts, text and function names stay');
const B4 = readDsvBook(writeBookXlsx(model, { date1904: true }));
ok(B4.sheets.find((s) => s.name === 'Logbook').rows[3][1] === mlg.rows[3][1], 'a 1904 book gives the same minutes');

// ---- the same tables and findings as the model
const R = readTemplate(B), RM = readTemplate(model);
ok(R.missing.length === 0 && JSON.stringify(R) === JSON.stringify(RM), 'readTemplate of the file equals readTemplate of the model');
const F = bookHealth(B, R, { mentions: SPOOL_MENTIONS, spools }), FM = bookHealth(model, RM, { mentions: SPOOL_MENTIONS, spools });
const ids = (L) => L.map((f) => f.id + ':' + f.count).sort().join();
ok(ids(F) === ids(FM).replace('links:15', 'links:16') && F.find((f) => f.id === 'links').severity === 'warning', 'the same findings; links not checked (16) instead of dead (15)');

// ---- the file as core inputs (dsvBookInputs.js): every column by its header
const I = bookInputs(B, R), cur = chainSheet(dsvChain(), 11), L = dsvLog();
ok(I.gantt.rows.length === cur.length && I.gantt.startCol === 'N' && I.gantt.endCol === 'O' && JSON.stringify(decodeRows(I.gantt.rows, DATA_DATE).counts) === JSON.stringify(decodeRows(cur, DATA_DATE).counts),
  'the 14-FEB activity table as Gantt rows: 205 rows, Start N / Finish O, the same complete / active / planned counts');
const dl = deriveLog(I.log.rows, { end: I.log.end }), dm = deriveLog(L.rows, { end: L.end });
ok(dl.length === dm.length && dl.reduce((a, r) => a + r.dur, 0) === dm.reduce((a, r) => a + r.dur, 0) && I.log.lookup.length === 38, 'the Logbook rows give the same hours; 38 types in the lookup');
ok(I.spools.map((s) => s.id + s.kind + s.dry).join() === spools.map((s) => s.id + s.kind + s.dry).join(), 'the Spools register: IDs, removal kind and dry weight');
ok(JSON.stringify(I.punch) === JSON.stringify(PUNCH.map(({ ganttRow, ...p }) => p)), 'the Punch List items as typed (the Gantt row is linked later), dates as minutes');
const noSp = { ...model, sheets: model.sheets.filter((s) => s.name !== 'Spools') }, IN = bookInputs(noSp);
ok(IN.spools === null && IN.missing.some((m) => m.startsWith('spools')) && IN.gantt, 'a missing Spools sheet stays null and is named; the rest is read');

// ---- the window store (workspace/logic/dsvStore.ts): the sample until a book is imported, then the book where it has the table
const gs = ganttModel(), hs = healthModel();
ok(gs.src === 'sample' && gs.links.counts.links === 211 && hs.src === 'sample' && hs.F.length === 12, 'no book held: the sample Gantt (211 formula links) and its 12 findings');
let heard = 0; const off = (await import('../src/workspace/logic/dsvStore.ts')).onBook(() => heard++);
holdBook('DSV book.xlsx', bytes);
const gb = ganttModel(), lb = logModel(), rb = regModel({ punch: { 'P-01': { evidence: 'survey.pdf', by: 'R-1', at: tmin('2026-02-15') } } }), hb = healthModel();
ok(heard === 1 && gb.src === 'book' && gb.dec.rows.length === 205 && lb.src === 'book' && lb.D.length === dsvLog().rows.length, 'a held book feeds the Gantt and the Logbook; the windows hear it');
ok(gb.dataDate === tmin('2026-02-14 06:00') && gb.dataDateFrom === 'sheet' && gb.check === null, 'a held Gantt sheet takes its data date from its name, no sample scroll check', [gb.sheet, gb.dataDate]);
ok(sheetDataDate('DSV-Sch. 29-FEB', [{ start: tmin('2027-01-02') }]) === tmin('2028-02-29 06:00') && sheetDataDate('DSV-Sch.', [{ start: 0 }]) === null && sheetDataDate('Gantt', []) === null,
  '29-Feb waits for a leap year; a bare or foreign name has no data date');
ok(lb.charter === null && /#N\/A/.test(lb.charterError), 'a #N/A activity type stops the charter with its row named, never a guess');
ok(rb.src.spools === 'book' && rb.punchSum.open === 4 && rb.punchSum.closed === 1 && hb.src === 'book' && hb.F.find((f) => f.id === 'links').severity === 'warning', 'registers and health read the book; a saved close counts; links not checked');
ok(revModel().C.length === 12, 'the cut-off folder stays the sample (one book is not a folder)');
dropBook(); off();
ok(heldBook() === null && ganttModel().src === 'sample', 'Drop returns to the sample');
ok(throws(() => holdBook('x.xlsx', new Uint8Array([1, 2, 3])), /not an Excel workbook/) && heldBook() === null, 'a refused file is never held');

// ---- trust boundary
ok(throws(() => readDsvBook(new Uint8Array([1, 2, 3, 4])), /not an Excel workbook/), 'not a zip: refused');
ok(throws(() => readDsvBook(new Uint8Array(MAX_UPLOAD_BYTES + 1)), /larger than/), 'over the upload limit: refused before unzip');
ok(throws(() => readDsvBook(writeBookXlsx({ sheets: [] }).slice(0, 30)), /./), 'a cut package fails with an error, not a hang');

console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;

// WF-T13 progress from every source the site sends: daily reports (UPDATE-11), returns per discipline merged into one proposal and the request
// sheets (UPDATE-12), due but not reported (UPDATE-17), installed quantities and rules of credit (UPDATE-14, CONTROL-12), data date move
// (UPDATE-06), out-of-sequence clean-up (UPDATE-09) and site photos as evidence (UPDATE-18). Synthetic files only, built here. Expected values
// are worked out by hand on the construction demo: day 0 = Mon 01/07/2024, 5-day week; A2 Mobilise & site setup 5 wd (days 0-4),
// A3 Site clearing 6 wd (Mon 08/07 to Mon 15/07, days 7-14), A4 Bulk excavation — zone A 8 wd, all FS 0.
// Usage: npm run test:progress-sources
import assert from 'node:assert/strict';
import { zipSync, strToU8 } from 'fflate';
import * as E from '../src/engine/engine.js';
import { writeXlsx } from '../src/analysis/quality/xlsx.js';
import { parseCreditRule, creditPct, parseStepsDone, qtyPct, rowPct, withCreditRule, ruleFor } from '../src/analysis/progress/credit.js';
import { exifDate } from '../src/io/exifDate.js';
import { readContextFile } from '../src/agent/contextRead.js';
import { contextTurn, applyProgressFix } from '../src/agent/contextAnswer.js';
import { withIds } from '../src/agent/progressFiles.js';
import { sheetKind, fileRole } from '../src/agent/fileRole.js';
import { dueNotReported, requestSheets, REQUEST_HEAD, dataDateAsk, dataDateTurn, oosPlan, oosTurn, creditTurn, photoTurn, applyOp, disciplineOf, PROGRESS_KEYS } from '../src/agent/progressChat.js';
import { progressReply } from '../src/agent/progressApp.js';
import { routeAnswer } from '../src/agent/answers.js';
import { resolveEditIntent } from '../src/agent/agent.js';
import { outOfSequence } from '../src/analysis/forensics/oos.js';
import { calcEngineOptions } from '../src/workspace/logic/calcEngine.js';
import { grids } from '../src/io/importTemplates.js';
import { planBatch } from '../src/workspace/logic/homeDrop.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };
const u8 = (x) => new Uint8Array(x instanceof ArrayBuffer ? x : x.buffer ? x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength) : x);
const P = E.datasets.construction(), START = '2024-07-01', solve = (p) => E.solveCPM(p), ctx = { project: P, startDate: START, solve };
const A = (p, id) => p.activities.find(a => a.id === id);
const withActs = (p, patch) => ({ ...p, activities: p.activities.map(a => (patch[a.id] ? { ...a, ...patch[a.id] } : a)) });
const c0 = solve(P);
ok(c0.S.A2 === 0 && c0.S.A3 === 7 && c0.F.A3 === 15 && c0.S.A4 === 15 && A(P, 'A4').name === 'Bulk excavation — zone A', 'fixture: the construction demo as the hand counts assume');

console.log('rules of credit and quantities (analysis/progress/credit.js)');
const pip = parseCreditRule('piping: erect 60, weld 30, test 10');
ok(pip.ok && pip.key === 'piping' && pip.steps.map(s => s.name + s.w).join() === 'erect60,weld30,test10', 'piping: erect 60 / weld 30 / test 10 parses');
ok(creditPct(pip.steps, { erect: 1, weld: 0.5 }) === 75, 'erect done + weld half = 60 + 15 = 75 %');
ok(creditPct(pip.steps, parseStepsDone('erect, weld 50%', pip.steps).done) === 75 && creditPct(pip.steps, parseStepsDone('all', pip.steps).done) === 100, '"erect, weld 50%" = 75 %, "all" = 100 %');
ok(parseStepsDone('erect, paint', pip.steps).unknown.join() === 'paint', 'an unknown step is listed, not counted');
ok(!parseCreditRule('piping: erect 60, weld 30').ok && /add up to 90/.test(parseCreditRule('piping: erect 60, weld 30').reason), 'weights adding up to 90 are refused with the sum');
ok(!parseCreditRule('piping erect 60 weld 40').ok, 'no "key:" -> refused with the form to write');
ok(qtyPct(120, 300) === 40 && qtyPct(1, 3) === 33.3 && qtyPct(400, 300) === 100 && qtyPct(5, 0) === null, '120 of 300 = 40 %; 1 of 3 = 33.3 %; over the total caps at 100; no total -> null');
const Pq = withActs(P, { A4: { qty: 300 } });
ok(rowPct({ id: 'A4', qty: 150 }, Pq, A(Pq, 'A4')).pct === 50 && rowPct({ id: 'A4', qty: 90, qtyTotal: 120 }, P, A(P, 'A4')).pct === 75, 'installed of the planned quantity (150 / 300 = 50 %); of the sheet total (90 / 120 = 75 %)');
ok(rowPct({ id: 'A4', pct: 20, qty: 150 }, Pq, A(Pq, 'A4')) === null, 'a row that states its % keeps it');
const Pc = withCreditRule(P, 'mep', pip.steps);
ok(ruleFor(Pc, A(Pc, 'A21'), disciplineOf(Pc, A(Pc, 'A21'))).key === 'mep' && ruleFor(Pc, A(Pc, 'A4'), disciplineOf(Pc, A(Pc, 'A4'))) === null, 'the rule "mep" matches the Internals & MEP discipline only');

console.log('site photo dates (io/exifDate.js)');
function jpeg(date, le = true) { // SOI, APP1 Exif with IFD0 (ExifIFD pointer) and the Exif IFD (DateTimeOriginal)
  const t = [], w16 = (v) => (le ? t.push(v & 255, v >> 8) : t.push(v >> 8, v & 255)), w32 = (v) => (le ? t.push(v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24) : t.push(v >>> 24, (v >> 16) & 255, (v >> 8) & 255, v & 255));
  t.push(...(le ? [0x49, 0x49] : [0x4D, 0x4D])); w16(42); w32(8);
  w16(1); w16(0x8769); w16(4); w32(1); w32(26); w32(0); // IFD0 at 8: one entry, Exif IFD at 26
  w16(1); w16(0x9003); w16(2); w32(20); w32(44); w32(0); // Exif IFD at 26: DateTimeOriginal, 20 bytes at 44
  for (const ch of date + '\0') t.push(ch.charCodeAt(0));
  const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...t], len = body.length + 2;
  return new Uint8Array([0xFF, 0xD8, 0xFF, 0xE1, len >> 8, len & 255, ...body, 0xFF, 0xDA, 0, 2, 0xFF, 0xD9]);
}
ok(exifDate(jpeg('2024:07:18 14:30:00')) === '2024-07-18' && exifDate(jpeg('2024:07:18 14:30:00', false)) === '2024-07-18', 'DateTimeOriginal read (little- and big-endian TIFF)');
ok(exifDate(new Uint8Array([0xFF, 0xD8, 0xFF, 0xDA, 0, 2])) === null && exifDate(new Uint8Array([0x89, 0x50, 0x4E, 0x47])) === null && exifDate(jpeg('0000:00:00 00:00:00')) === null, 'no EXIF, a PNG, a blank date -> null');
const ph1 = await readContextFile(jpeg('2024:07:18 09:00:00'), 'A4_excavation.jpg', { lastModified: Date.parse('2024-07-20T10:00:00Z') });
const ph2 = await readContextFile(new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0, 0, 0, 0]), 'IMG_0007.png', { lastModified: Date.parse('2024-07-19T10:00:00Z') });
ok(fileRole('x.jpg') === 'photo' && ph1.ok && ph1.ref.kind === 'photo' && ph1.ref.date === '2024-07-18' && ph1.ref.dateFrom === 'exif', 'a JPEG is a photo reference dated by its EXIF date (not the file date)');
ok(ph2.ok && ph2.ref.date === '2024-07-19' && ph2.ref.dateFrom === 'file', 'a PNG without EXIF is dated by the file date');
const pb = planBatch(['update.xer', 'A4_excavation.jpg', 'dpr.pdf']);
ok(pb.schedule === 0 && pb.refs.join() === '1,2', 'a drop of a schedule + a photo + a report: the photo is a chat reference, not a second import');

console.log('UPDATE-18 photos as evidence (no % from a picture)');
const ptA = photoTurn(P, [ph1.ref, ph2.ref], 'attach these as progress evidence', START);
ok(ptA.proposal && ptA.proposal.fix.op === 'evidence' && ptA.proposal.fix.rows.length === 1 && ptA.proposal.fix.rows[0].id === 'A4' && ptA.proposal.fix.rows[0].date === '2024-07-18', 'A4_excavation.jpg -> evidence on A4 dated 18/07/2024 (EXIF)');
ok(/does not look at the pictures, so no % complete is read/.test(ptA.text) && /IMG_0007\.png/.test(ptA.text) && /Not matched/.test(ptA.text), 'the reply says no % is read and names the photo it could not match');
ok(!ptA.proposal.edits.some(e => /%/.test(e.field)), 'no % edit in the proposal');
const ptB = photoTurn(P, [ph2.ref], 'evidence for #A3', START);
ok(ptB.proposal.fix.rows[0].id === 'A3' && ptB.proposal.fix.rows[0].dateFrom === 'file', 'a photo without an id in its name goes to the one activity the message names');
const Pe = applyOp(P, ptA.proposal.fix);
ok(Pe.ext.evidence.length === 1 && Pe.ext.evidence[0].file === 'A4_excavation.jpg' && applyOp(Pe, ptA.proposal.fix).ext.evidence.length === 1 && P.ext === undefined, 'Accept keeps the evidence on the project (twice = once); the input is not mutated');
const ptC = contextTurn({ ...ctx, msg: 'attach these site photos', refs: [ph1.ref] });
ok(ptC && ptC.proposal && ptC.proposal.fix.op === 'evidence' && applyProgressFix(P, ptC.proposal.fix).ext.evidence.length === 1, 'contextTurn: a dropped photo -> the evidence proposal; applyProgressFix applies it');

console.log('UPDATE-11 daily reports: names, quantities, workbooks');
ok(withIds('Bulk excavation zone A started 16/07/2024', P).startsWith('A4 ') && withIds('A3 finished', P) === 'A3 finished', 'a line naming "Bulk excavation zone A" (dash dropped) gets A4; a line with an id keeps it');
ok(withIds('Bulk excavation started', P) === 'Bulk excavation started', 'a name two activities share (zone A / zone B) is not guessed');
const dprText = 'Daily progress report 16/07/2024\nMobilise & site setup completed 05/07/2024.\nSite clearing finished 15/07/2024.\nBulk excavation zone A started 16/07/2024, 120 of 300 m3 excavated.\nWeather fine.';
const dprDoc = { name: 'dpr-16-07.txt', kind: 'document', sheets: [], text: dprText };
const t1 = contextTurn({ ...ctx, msg: 'update progress from this', refs: [dprDoc] });
const ed = (t, id, field) => t.proposal.edits.find(e => e.activityId === id && e.field === field);
ok(t1.proposal && t1.proposal.kind === 'progress', 'a text DPR with "update progress from this" -> one progress proposal');
ok(ed(t1, 'A2', 'actual finish').after === '05/07/2024' && ed(t1, 'A3', 'actual finish').after === '15/07/2024' && ed(t1, 'A4', 'actual start').after === '16/07/2024', 'A2 finished 05/07, A3 finished 15/07, A4 started 16/07 (A4 matched by its name)');
ok(ed(t1, 'A4', '% complete (reported)').after === '40' && /40% \(120 of 300 m3\)/.test(t1.reply.text), '"120 of 300 m3" -> 40 % on A4, the quantity quoted');
const dprBook = { name: 'dpr.xlsx', kind: 'table', sheets: [{ name: 'DPR', rows: [['Daily progress report', '16/07/2024'], ['Work done today'], ['Site clearing finished 15/07/2024'], ['Bulk excavation zone A started 16/07/2024 120 of 300 m3']] }] };
const t2 = contextTurn({ ...ctx, msg: 'pull the actuals from the DPR', refs: [dprBook] });
ok(t2 && t2.proposal && ed(t2, 'A3', 'actual finish').after === '15/07/2024' && ed(t2, 'A4', '% complete (reported)').after === '40', 'a DPR kept as a workbook (free-text rows) is read line by line into the same proposal');

console.log('UPDATE-12 request sheets per discipline, returns merged');
const sheets = requestSheets(P, { startDate: START, statusDay: 0 });
ok(sheets.map(s => s.name + ':' + (s.rows.length - 4)).join() === 'Set-up & enabling:3,Groundworks & foundations:10,Superstructure:4,Envelope:3,Internals & MEP:7,Externals & handover:3', 'one sheet per top-level WBS with its open activities (3 + 10 + 4 + 3 + 7 + 3 = 30)');
ok(sheets[0].rows[3].join() === REQUEST_HEAD.join() && sheets[0].rows[4][0] === 'A1' && sheets[0].rows[5][2] === '01/07/2024 → 05/07/2024', 'header row, then the activities in planned order with their planned dates (A2 01/07 → 05/07)');
ok(requestSheets(withActs(P, { A2: { status: 'Complete', actStart: 0, actFinish: 5 } }), { startDate: START })[0].rows.length - 4 === 2, 'a complete activity is not requested again');
const filled = (s, fill) => ({ name: s.name, rows: s.rows.map(r => (fill[r[0]] ? r.map((c, j) => (fill[r[0]][REQUEST_HEAD[j]] != null && REQUEST_HEAD.includes(String(sheets[0].rows[3][j])) ? fill[r[0]][REQUEST_HEAD[j]] : c)) : r)) });
ok(sheetKind(filled(sheets[0], { A2: { '% Complete': 100 } }).rows) === 'progress', 'a filled request sheet reads back as a progress return');
const retSetup = filled(sheets[0], { A2: { 'Actual Start': '01/07/2024', 'Actual Finish': '05/07/2024', '% Complete': 100 }, A3: { 'Actual Start': '08/07/2024', '% Complete': 50 } });
const retGround0 = filled(sheets[1], { A4: { 'Installed qty': 90, 'Total qty': 360 } }), retGround = { ...retGround0, rows: [...retGround0.rows, ['A3', 'Site clearing (also in this return)', '', '', '', 60, '', '', '', '']] };
const rb1 = await readContextFile(u8(writeXlsx([{ ...retSetup, rows: retSetup.rows.map((r, i) => (i === 1 ? ['Status date', '12/07/2024'] : r)) }])), 'return-setup.xlsx');
const rb2 = await readContextFile(u8(writeXlsx([{ ...retGround, rows: retGround.rows.map((r, i) => (i === 1 ? ['Status date', '12/07/2024'] : r)) }])), 'return-groundworks.xlsx');
ok(rb1.ok && rb1.ref.kind === 'progress' && rb2.ok && rb2.ref.kind === 'progress', 'the returned workbooks are progress references');
const t3 = contextTurn({ ...ctx, msg: "these are this week's returns", refs: [rb1.ref, rb2.ref] });
ok(t3.proposal && t3.proposal.matches[0].ids.join() === 'A2,A3,A4', 'two discipline returns -> ONE proposal on A2, A3, A4');
ok(/2 progress returns merged/.test(t3.reply.text) && /A3 is reported in return-setup\.xlsx and in return-groundworks\.xlsx with different values/.test(t3.reply.text), 'the merge is said, and A3 reported twice with other values is named (the first kept)');
ok(ed(t3, 'A3', '% complete (reported)').after === '50' && ed(t3, 'A4', '% complete (reported)').after === '25' && /A4: 25 % from 90 of 360 installed/.test(t3.reply.text), 'A3 keeps 50 % (first return); A4 = 90 of 360 installed = 25 %');
ok(t3.proposal.summary === 'Progress as of 12/07/2024', 'status date from the sheets');

console.log('CONTROL-12 rules of credit from the chat and in a return');
const cr = creditTurn(P, 'set rules of credit for MEP: erect 60, weld 30, test 10');
ok(cr.proposal && cr.proposal.fix.op === 'credit' && cr.proposal.fix.key === 'mep' && applyOp(P, cr.proposal.fix).ext.credit.mep.length === 3, '"set rules of credit for MEP: ..." -> a proposal; Accept stores the rule on the project');
ok(!creditTurn(P, 'set rules of credit for MEP: erect 60, weld 30').proposal && /add up to 90/.test(creditTurn(P, 'set rules of credit for MEP: erect 60, weld 30').text), 'a rule that does not add up to 100 is refused, nothing proposed');
const stepRet = await readContextFile(u8(writeXlsx([{ name: 'MEP', rows: [['Status date', '12/07/2024'], ['Activity ID', 'Steps done'], ['A21', 'erect, weld 50%']] }])), 'mep-return.xlsx');
const t4 = contextTurn({ ...ctx, project: Pc, msg: 'update progress', refs: [stepRet.ref] });
ok(stepRet.ref.kind === 'progress' && t4.proposal && ed(t4, 'A21', '% complete (reported)').after === '75' && /rule of credit "mep"/.test(t4.reply.text), 'a "Steps done" return under the rule mep: A21 erect + weld 50 % = 75 %');
const t5 = contextTurn({ ...ctx, msg: 'update progress', refs: [stepRet.ref] });
ok(/A21: no rule of credit matches/.test(t5.reply.text), 'without a rule the reply says why no % is derived');

console.log('UPDATE-17 due but not reported');
const Pd = { ...withActs(P, { A2: { status: 'Complete', actStart: 0, actFinish: 5 } }), dataDate: 10 };
const due = dueNotReported(Pd, { statusDay: 10 });
ok(due.map(r => r.id + ':' + r.why).join() === 'A3:should have started' && due[0].discipline === 'Set-up & enabling' && due[0].planned === 7, 'data date Thu 11/07: A3 (planned start Mon 08/07) is due and unreported; A2 has its actuals; A4 is not due yet');
const due2 = dueNotReported({ ...withActs(P, { A2: { status: 'Complete', actStart: 0, actFinish: 5 }, A3: { status: 'Active', actStart: 7, remain: 1 } }), dataDate: 17 }, { statusDay: 17 });
ok(due2.map(r => r.id + ':' + r.why + ':' + r.planned).join() === 'A3:should have finished:8,A4:should have started:8,A5:should have started:8,A6:should have started:11', 'data date 18/07: A3 (started 08/07, 1 wd left) should have finished on day 8; A4 and A5 (FS on A3) due day 8; A6 (SS +3 on A4) due day 11');
const fakeApp = (p) => { const got = []; return { got, project: p, schedule: () => ({ propose: (x) => ({ ...x, impact: {} }) }), downloadBlob: (name, blob) => got.push({ name, blob }), exportBase: () => 'demo' }; };
const fx = (p) => ({ p, startDate: START, rev: 'open schedule', dataDate: '—' });
const rm = await progressReply(fakeApp(Pd), 'progmissing', 'what is due but not reported?', fx(Pd));
ok(/Due but not reported at 11\/07\/2024/.test(rm.text) && /\*\*Set-up & enabling\*\* \(1\)/.test(rm.text) && /A3 Site clearing: should have started \(planned start 08\/07\/2024\)/.test(rm.text) && rm.matches[0].ids.join() === 'A3', 'the chat answer: grouped by discipline, with ids and the planned date');
const rm0 = await progressReply(fakeApp(P), 'progmissing', 'what is overdue and unreported?', fx(P));
ok(/project start \(01\/07\/2024\), so nothing can be due yet/.test(rm0.text), 'data date = project start: says nothing can be due and how to ask with a date');
const app2 = fakeApp(P), rs = await progressReply(app2, 'progsheets', 'make progress request sheets per discipline', fx(P));
ok(app2.got.length === 1 && app2.got[0].name === 'demo-progress-request.xlsx' && /6 sheets/.test(rs.text), 'the request workbook is downloaded (one call), 6 sheets');
const back = grids(new Uint8Array(await app2.got[0].blob.arrayBuffer()));
ok(back.length === 6 && back[1].name === 'Groundworks & foundations' && back[1].grid[3][0] === 'Activity ID', 'the workbook reads back: 6 sheets, header on row 4');

console.log('UPDATE-06 move the data date and reschedule');
const ask = dataDateAsk('move the data date to Friday and reschedule (retained logic)', Pd, START);
ok(ask.day === 11 && ask.iso === '2024-07-12' && ask.logic === 'Retained logic', '"to Friday" from Thu 11/07 = Fri 12/07 (day 11); retained logic read');
ok(dataDateAsk('move the data date to Friday', { ...Pd, dataDate: 11 }, START).day === 18, 'on a Friday, "to Friday" is the next one (+7 days)');
ok(dataDateAsk('set the data date to 19/07/2024 with progress override', Pd, START).day === 18 && dataDateAsk('set the data date to 19/07/2024 with progress override', Pd, START).logic === 'Progress override', 'a written date and progress override');
ok(!!dataDateAsk('move the data date', Pd, START).error, 'no date -> asks for one, nothing assumed');
const dt = dataDateTurn(Pd, { startDate: START, day: 18, logic: 'Progress override' });
ok(dt.proposal && dt.proposal.fix.op === 'datadate' && dt.proposal.fix.day === 18 && dt.proposal.fix.logic === 'Progress override', 'proposal: data date 19/07/2024, progress override');
ok(/Move the data date 11\/07\/2024 → 19\/07\/2024/.test(dt.text) && /A3 \(should have started\)/.test(dt.text) && /A4 \(should have started\)/.test(dt.text), 'the reply lists the activities left with work before the new data date (A3, A4)');
const Pdd = applyProgressFix(Pd, dt.proposal.fix);
ok(Pdd.dataDate === 18 && calcEngineOptions(Pdd).progress === 'Progress override' && Pd.dataDate === 10, 'Accept: data date 18 and the progress logic set; the input is not mutated');
const fin0 = solve(Pd).makespan, fin1 = solve(Pdd).makespan;
ok(fin1 - fin0 === 8 && new RegExp(`\\+${fin1 - fin0} d`).test(dt.text), 'the finish moves +8 d (A3 pushed from day 10 to day 18 on the critical path) and the reply says so');
ok(/already there/.test(dataDateTurn(Pd, { startDate: START, day: 10, logic: null }).text) && !dataDateTurn(Pd, { startDate: START, day: 10, logic: null }).proposal, 'the same data date and logic: nothing to apply');

console.log('UPDATE-09 out-of-sequence clean-up');
const A1done = { status: 'Complete', actStart: 0, actFinish: 0 }; // the notice to proceed is given on day 0
const Po = { ...withActs(P, { A1: A1done, A2: { status: 'Active', actStart: 0, remain: 2 }, A3: { status: 'Active', actStart: 2, remain: 4 } }), dataDate: 4 };
ok(outOfSequence(Po).map(r => `${r.from}>${r.to}:${r.reason}`).join() === 'A2>A3:notFinished', 'fixture: A3 started (Wed 03/07) while A2 is unfinished: one out-of-sequence link');
const plan = oosPlan(Po);
ok(plan.fixes.length === 1 && plan.fixes[0].newType === 'SS' && plan.fixes[0].newLag === 2 && !plan.check.length, 'fix: A2 → A3 FS → SS +2 (A3 started 2 wd after A2 started)');
const ot = oosTurn(Po, { startDate: START }), Pof = applyProgressFix(Po, ot.proposal.fix);
ok(ot.proposal.fix.op === 'oos' && A(Pof, 'A3').preds[0].type === 'SS' && A(Pof, 'A3').preds[0].lag === 2 && outOfSequence(Pof).length === 0, 'Accept changes the link; the out-of-sequence check is then clean');
ok(/FS → \*\*SS \+2\*\*/.test(ot.text) && ot.proposal.edits[0].before === 'FS' && ot.proposal.edits[0].after === 'SS +2', 'the reply and the proposal show FS → SS +2');
const Pn = { ...withActs(P, { A1: A1done, A3: { status: 'Active', actStart: 2, remain: 4 } }), dataDate: 4 }, pn = oosPlan(Pn);
ok(!pn.fixes.length && pn.check.length === 1 && /A2 has no actual start/.test(pn.check[0].reason) && !oosTurn(Pn, { startDate: START }).proposal, 'A3 started with A2 not started: listed to check (the actuals look wrong), no link change proposed');
const Pf = { ...P, dataDate: 9 };
Pf.activities = withActs(P, { A1: A1done, A2: { status: 'Complete', actStart: 0, actFinish: 5 }, A3: { status: 'Active', actStart: 8, remain: 4, preds: [{ id: 'A2', type: 'FS', lag: 3 }] } }).activities;
const pf = oosPlan(Pf);
ok(pf.fixes.length === 1 && pf.fixes[0].newType === 'FS' && pf.fixes[0].newLag === 1, 'FS +3 but A3 started 1 wd after A2 finished (Fri 05/07 → Tue 09/07): FS +1');
ok(/No out-of-sequence progress/.test(oosTurn(P, { startDate: START }).text), 'a clean schedule says so');

console.log('chat-100 wordings answered from the open schedule (no file attached)');
const Q11 = 'The site sent daily progress reports as PDFs. Pull the actual starts and finishes for the weekly update.';
const Q11b = 'Which of them are not in the schedule yet?';
const Q12 = 'Cut-off is Thursday. Chase each discipline for its progress and list who has not returned it.';
const Q12b = 'Draft the chase email to the late ones.';
const Q06b = 'What about progress override instead?';
const Q14 = 'Progress is measured in installed quantities. Convert it to percent complete for the pour, 300 of 500 cubic metres done.';
const Q14b = 'Use the same rule for the steel tonnes.';
const Q17b = 'Put them in the update as a list.';
const Q09 = 'Find and fix the out-of-sequence progress before we resubmit the update.';
const Q09b = 'Fix the first one with a progress override.';
const Pa = withActs(P, { A2: { status: 'Complete', actStart: 0, actFinish: 4 } });
const r11 = await progressReply(fakeApp(Pa), 'progmissing', Q11, fx(Pa));
ok(/^\*\*/.test(r11.text) && /A2 Mobilise & site setup/.test(r11.text) && /actual start 01\/07\/2024/.test(r11.text) && /actual finish 05\/07\/2024/.test(r11.text) && /1 activity/.test(r11.text), 'UPDATE-11: A2 actual start day 0 = 01/07/2024, actual finish day 4 = 05/07/2024; one activity');
const r11b = await progressReply(fakeApp(Pa), 'progmissing', Q11b, fx(Pa));
ok(/^\*\*Not in the schedule yet/.test(r11b.text) && /29 activities/.test(r11b.text) && /- A3 Site clearing/.test(r11b.text) && !/- A2 /.test(r11b.text), 'UPDATE-11 follow: 29 work activities have no actual (30 − A2); A3 is listed, A2 is not');
const r12 = await progressReply(fakeApp(Pd), 'progmissing', Q12, fx(Pd));
ok(/^\*\*/.test(r12.text) && /Thursday 11\/07\/2024/.test(r12.text) && /not returned/.test(r12.text) && /Set-up & enabling/.test(r12.text) && /A3 Site clearing/.test(r12.text) && !/A4 /.test(r12.text), 'UPDATE-12: data date is already Thursday 11/07 (day 10); only A3 is due and not returned');
const r12b = await progressReply(fakeApp(Pd), 'progmissing', Q12b, fx(Pd));
ok(/^\*\*Draft chase email/.test(r12b.text) && /email/i.test(r12b.text) && /chase/i.test(r12b.text) && /Set-up & enabling/.test(r12b.text) && /A3 Site clearing/.test(r12b.text), 'UPDATE-12 follow: the chase email names the late discipline and A3');
const appMail = fakeApp(P);
appMail.state = { agent: { msgs: [{ role: 'user', text: Q12 }, { role: 'agent', text: 'listed' }, { role: 'user', text: Q12b }] } };
const rMail = await progressReply(appMail, 'progmissing', Q12b, fx(P));
ok(/Thursday 04\/07\/2024/.test(rMail.text) && /A2 Mobilise & site setup/.test(rMail.text) && /Set-up & enabling/.test(rMail.text) && !/A3 /.test(rMail.text), 'UPDATE-12 follow keeps Thursday from the previous sentence: Mon 01/07 + 3 d = Thu 04/07, only A2 is due');
const appOv = fakeApp(Pd);
appOv.state = { agent: { msgs: [{ role: 'user', text: 'Move the data date to Friday and reschedule, keeping the logic.' }, { role: 'agent', text: 'moved' }, { role: 'user', text: Q06b }] } };
const r06 = await progressReply(appOv, 'datadate', Q06b, fx(Pd));
ok(/^\*\*/.test(r06.text) && /12\/07\/2024/.test(r06.text) && /Progress override/.test(r06.text) && r06.proposal && r06.proposal.fix.op === 'datadate' && r06.proposal.fix.day === 11 && r06.proposal.fix.logic === 'Progress override', 'UPDATE-06 follow: Friday 12/07 (day 11) kept, logic switches to progress override');
const r14 = await progressReply(fakeApp(P), 'credit', Q14, fx(P));
ok(/^\*\*/.test(r14.text) && /60%/.test(r14.text) && /300 of 500/.test(r14.text) && /percent/i.test(r14.text) && /quantit/i.test(r14.text) && /no activity named pour/i.test(r14.text) && !r14.proposal, 'UPDATE-14: 300 / 500 = 60 percent; the construction demo has no pour activity and nothing is proposed');
const r14b = await progressReply(fakeApp(P), 'credit', Q14b, fx(P));
ok(/^\*\*/.test(r14b.text) && /tonne/i.test(r14b.text) && /percent/i.test(r14b.text) && /quantit/i.test(r14b.text) && /A14 Steel frame A/.test(r14b.text) && /A15 Steel frame B/.test(r14b.text) && /no tonne quantity/.test(r14b.text), 'UPDATE-14 follow: A14 and A15 are the steel activities; no tonne count is invented');
const r17 = await progressReply(fakeApp(Pd), 'progmissing', Q17b, fx(Pd));
ok(/^\*\*/.test(r17.text) && /\blist\b/i.test(r17.text) && /A3 Site clearing: should have started \(planned start 08\/07\/2024\)/.test(r17.text), 'UPDATE-17 follow: the due activities as a list, A3 planned start 08/07/2024');
const r09b = oosTurn(Po, { startDate: START, msg: Q09b });
ok(/^\*\*Progress override for the first out-of-sequence link/.test(r09b.text) && /A2 → A3/.test(r09b.text) && /Accept/.test(r09b.text) && r09b.proposal && r09b.proposal.fix.op === 'datadate' && r09b.proposal.fix.logic === 'Progress override' && r09b.proposal.fix.day === 4 && !r09b.proposal.fix.fixes, 'UPDATE-09 follow: progress override on the first link A2 → A3; Accept sets the logic at data date day 4 and does not rewrite the link');
ok(dataDateAsk(Q06b, Pd, START, 'Move the data date to Friday and reschedule, keeping the logic.').day === 11 && dataDateAsk(Q06b, Pd, START, 'Move the data date to Friday and reschedule, keeping the logic.').logic === 'Progress override', 'the earlier Friday is the date; the follow-up\'s progress override wins');
ok(!!dataDateAsk(Q06b, Pd, START).error, 'progress override with no date and no earlier sentence is not assumed');

console.log('chat routes (agent/answers.js) and edits stay edits');
const R = { 'what is due but not reported?': 'progmissing', 'What should have finished but has not been reported?': 'progmissing', 'what is overdue and unreported?': 'progmissing', 'show missing progress': 'progmissing',
  'make progress request sheets per discipline': 'progsheets', 'export the progress request sheet': 'progsheets', 'set rules of credit for piping: erect 60, weld 30, test 10': 'credit',
  'move the data date to Friday and reschedule (retained logic)': 'datadate', 'status as of 07/02/2025 with progress override': 'datadate', 'clean up out-of-sequence progress': 'oos', 'fix out of sequence before I submit': 'oos',
  [Q11]: 'progmissing', [Q11b]: 'progmissing', [Q12]: 'progmissing', [Q12b]: 'progmissing', [Q06b]: 'datadate', [Q14]: 'credit', [Q14b]: 'credit', [Q17b]: 'progmissing', [Q09]: 'oos', [Q09b]: 'oos',
  'What is the finish date?': 'finish', 'what changed since last update?': 'changed', 'update progress from this': null };
ok(routeAnswer('Set the durations from the BoQ quantities and productivity norms, in cubic metres per day.') !== 'credit' && routeAnswer('Set the durations from the BoQ quantities and productivity norms, in cubic metres per day.') !== 'progmissing', 'a BoQ duration question is not a progress quantity answer');
for (const [m, k] of Object.entries(R)) ok(routeAnswer(m) === k, `"${m}" -> ${k}`);
ok([...PROGRESS_KEYS].every(k => Object.values(R).includes(k)), 'every progress key has a route case');
for (const m of Object.keys(R).filter(m => R[m] && PROGRESS_KEYS.has(R[m]))) ok(resolveEditIntent(P, m, null, null, { startDate: START }).kind === 'unknown', `"${m}" is not read as a schedule edit`);

console.log(`\n${n} checks passed`);

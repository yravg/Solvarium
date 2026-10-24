// XLG-24..31 cut-offs from a folder of DSV books (board 27) and the revision diff with stable IDs (board 28), src/analysis/xlg/dsvRevisions.js.
// The synthetic 23-file folder (12 cut-offs, 06-FEB in 6 files with 3 states, the final file holding 4 cut-offs, 2 template fragments) and
// the synthetic activity chain of scripts/xlg-dsv-synth.mjs.
import { parseSheetName, fileStamp, sheetStats, readCutoffs, exportSheetName, finishTrend, similarity, matchSheets, pairKey, chainIds, revDiff,
  pickBaseline } from '../src/analysis/xlg/dsvRevisions.js';
import { fmtMin } from '../src/analysis/xlg/dsvTime.js';
import { dsvChain, chainSheet, dsvFolder, CUTOFFS, RENAMES, CAMPAIGN_START } from './xlg-dsv-synth.mjs';
import { writeFolderXlsx } from './xlg-dsv-xlsx.mjs';
import { holdFolder, revModel, dropBook } from '../src/workspace/logic/dsvStore.js';
import { bookToXlsx } from '../src/io/xlsxPatch.js';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('PASS  ' + msg); } else { fail++; console.log('FAIL  ' + msg); } };

const chain = dsvChain();
const sheets = CUTOFFS.map((_, i) => chainSheet(chain, i));

const files = dsvFolder(sheets);

const R = readCutoffs({ files, campaignStart: CAMPAIGN_START });
const C = R.cutoffs;
// ---- XLG-24 folder import
ok(R.filesRead === 23, `23 files read (${R.filesRead})`);
ok(C.length === 12 && C.every((c, i) => !i || c.dataDate > C[i - 1].dataDate), `exactly 12 cut-offs in date order (${C.length})`);
ok(C.map((c) => c.held.length).join(',') === '1,2,1,2,1,2,1,1,1,6,2,3', `files per cut-off 1,2,1,2,1,2,1,1,1,6,2,3 (${C.map((c) => c.held.length)})`);
ok(R.current === CUTOFFS[11].dataDate && C[11].sheet === 'DSV-Sch. 14-FEB' && C[11].kept === 'DSV_Petrel_Sch_260214_final.xlsx', 'the visible active sheet of the final book is the current revision');
ok(files.at(-1).sheets.filter((s) => parseSheetName(s.name)).length === 4, 'the final book holds 4 cut-offs');
ok(R.fragments.map((f) => f.sheet).sort().join('|') === 'Mech. Connector|Post-PSD', 'Mech. Connector and Post-PSD land as fragments');
ok(C.every((c, i) => c.tasks === CUTOFFS[i].tasks && c.done === CUTOFFS[i].done), 'tasks and done of every cut-off read from the kept sheet');
// ---- XLG-25 data date and year
ok(C.every((c, i) => c.dataDate === CUTOFFS[i].dataDate), 'every data date matches (Dec 2025, Jan / Feb 2026 from the 12-Oct-25 start)');
ok(fmtMin(C[0].dataDate, { year: true }) === '05-Dec-25 06:00' && C[0].sheet === 'DSV-Sch.', 'the bare "DSV-Sch." takes the file-name date 05-Dec-25');
ok(fmtMin(C[1].dataDate) === '13-Dec 18:50', 'the hhmm in the file name sets 13-Dec 18:50');
ok(parseSheetName('DSV-Sch. (20-Dec)').mon === 12 && parseSheetName('DSV-Sch. 03-JAN').day === 3 && parseSheetName('Post-PSD') === null, 'sheet names read: (20-Dec), 03-JAN; a template is not a cut-off');
ok(parseSheetName('DSV-Sch. 31-Feb') === null && parseSheetName('DSV-Sch. 31-APR') === null && parseSheetName('DSV-Sch. 29-Feb').day === 29, 'an impossible day (31-Feb, 31-Apr) is no cut-off; 29-Feb is');
ok(fileStamp('x_260206 (19).xlsx').d === 6 && fileStamp('x_251213_1850.xlsx').hhmm === 1130 && fileStamp('no date.xlsx') === null, 'file stamps read; a "(19)" suffix is not a date');
const marked = C.filter((c) => c.check.mark).map((c) => c.label);
ok(marked.join(',') === '27-Dec,16-Jan,31-Jan', `scroll offsets more than 1 d off are marked: ${marked}`);
// ---- XLG-26 duplicates
const feb6 = C[9];
ok(C.every((c) => c.kept), 'each cut-off names its kept file');
ok(feb6.states.length === 3 && feb6.states.map((s) => s.tasks).sort().join(',') === '187,190,193', '06-FEB shows 3 states 187 / 190 / 193');
ok(feb6.kept === 'DSV_Petrel_Sch_260206 (19).xlsx' && feb6.tasks === 193, 'kept: (19), the latest saved where 06-FEB is the active sheet');
ok(feb6.drafts.map((d) => d.label + ':' + d.tasks).join(',') === '06-Feb a:187,06-Feb b:190', `the other states are drafts 06-Feb a and b (${feb6.drafts.map((d) => d.label + ':' + d.tasks)})`);
ok(C.filter((c) => c.states.length > 1).length === 1, 'only 06-FEB was edited in place');
ok(exportSheetName(CUTOFFS[11].dataDate) === 'DSV-Sch. 2026-02-14', 'a revision exports as a new sheet named DSV-Sch. 2026-02-14');
// ---- XLG-27 finish trend
const tr = finishTrend(C);
ok(tr.points.length === 12 && tr.points.every((p, i) => p.finish === CUTOFFS[i].finish), 'the 12 forecast finishes plotted');
ok(fmtMin(tr.peak.finish) === '06-Mar 19:00' && fmtMin(tr.peak.dataDate, { time: false }) === '03-Jan', 'peak 06-Mar 19:00 at 03-Jan');
ok(fmtMin(tr.points[11].finish) === '28-Feb 10:00' && tr.points[0].done === 9 && tr.points[11].done === 188, 'now 28-Feb 10:00; tasks complete 9 to 188');

// ---- XLG-30 matching and stable IDs
const scores = RENAMES.map(([a, b]) => similarity(a, b));
ok(RENAMES.every(([, , d], j) => (d === 'auto' ? scores[j] >= 0.85 : scores[j] < 0.85 && scores[j] >= 0.5)), `rename scores in their bands: ${scores.map((s) => s.toFixed(2))}`);
const decisions = Object.fromEntries(RENAMES.filter((r) => r[2] === 'confirmed').map(([a, b]) => [pairKey(a, b), 'same']));
const ch = chainIds(sheets.map((rows) => rows.map((r) => ({ text: r.text }))), decisions);
const idByKey = new Map(), bad = [];
sheets.forEach((rows, s) => rows.forEach((r, y) => { const id = ch.ids[s][y]; if (idByKey.has(r.key) && idByKey.get(r.key) !== id) bad.push(r.key); idByKey.set(r.key, id); }));
ok(bad.length === 0 && new Set(idByKey.values()).size === idByKey.size, `one stable ID per activity across the 12 cut-offs (${bad.length} broken)`);
ok(sheets[0].every((r, y) => (sheets[11].some((q) => q.key === r.key) ? ch.ids[11].includes(ch.ids[0][y]) : true)), 'IDs from 05-DEC survive to 14-FEB');
const how = RENAMES.map(([, nw]) => { const a = chain.acts.find((x) => x.text2 === nw), y = sheets[a.renameAt].findIndex((r) => r.key === a.key); return ch.how[a.renameAt][y]; });
ok(how.join(',') === 'renamed,renamed,renamed,confirmed,confirmed,waiting,waiting,waiting,waiting', `pairs below 0.85 wait for a click unless confirmed: ${how}`);
const rej = { [pairKey(RENAMES[5][0], RENAMES[5][1])]: 'different' };
const m2 = matchSheets([{ text: RENAMES[5][0] }], [{ text: RENAMES[5][1] }], { decisions: rej });
ok(m2.pairs.length === 0 && m2.added.length === 1 && m2.removed.length === 1, 'a rejected pair stays added + removed');

// ---- XLG-28 / 29 the diff 31-JAN -> 14-FEB
const rowsOf = (i) => sheets[i].map((r) => ({ text: r.text, finish: r.end, progress: r.progress }));
const waitKeys = new Set();
ch.how.forEach((hw, s) => hw.forEach((h, y) => { if (h === 'waiting') waitKeys.add(sheets[s][y].key); }));
const waiting = new Set([...waitKeys].map((key) => idByKey.get(key)));
const D = revDiff({ left: rowsOf(8), right: rowsOf(11), leftIds: ch.ids[8], rightIds: ch.ids[11], base: rowsOf(0), baseIds: ch.ids[0], waiting });
const k = D.counts;
ok(k.added === 43 && k.removed === 14 && k.renamed === 9 && k.waiting === 4, `43 added, 14 removed, 9 renamed (4 waiting): ${k.added}/${k.removed}/${k.renamed}/${k.waiting}`);
ok(k.moved === 61 && k.progress === 41, `61 moved, 41 progress changed: ${k.moved}/${k.progress}`);
ok(k.same + k.renamed + k.removed === 176 && k.same + k.renamed + k.added === 205 && k.same === 153, `153 + 9 + 14 = 176, 153 + 9 + 43 = 205 (same ${k.same})`);
const demob = D.rows.find((r) => r.right && r.right.text === 'Demob to base');
ok(demob.dPrevH === 6 && demob.dBaseH === 135 && demob.slip === 'amber', `Δ prev and Δ base in hours: demob +${demob.dPrevH} h / +${demob.dBaseH} h, amber`);
ok(D.rows.every((r) => r.slip === (r.dPrevH == null || r.dPrevH <= 0 ? 'none' : r.dPrevH <= 24 ? 'amber' : 'red')), 'amber up to 24 h, red beyond');
ok(D.rows.filter((r) => r.left && r.right).length === 162 && D.rows.length === 162 + 43 + 14, 'every activity listed with its finish on both sides');
const moveTraps = D.traps.filter((t) => t.textOnly.text.startsWith('Move to PB-04'));
ok(moveTraps.some((t) => t.falseH === -412), `a text-only pair of "Move to PB-04" would show -412 h (${moveTraps.map((t) => t.falseH)})`);
ok(D.rows.filter((r) => r.right && r.right.text.startsWith('Move to PB-04')).every((r) => r.dPrevH !== -412), 'the ID pairs never show the -412 h shift');

// ---- XLG-31 baseline
const b0 = pickBaseline(C);
ok(b0.baseline.label === '05-Dec' && b0.stored === C[0].key, 'the baseline defaults to 05-DEC');
const named = pickBaseline(C, { name: 'Contract baseline', key: C[4].key });
ok(named.baseline === C[4] && named.name === 'Contract baseline' && pickBaseline(C, C[2].key).baseline === C[2], 'another cut-off or a named baseline can be picked');
const later = readCutoffs({ files: files.filter((f) => !f.name.includes('251213')), campaignStart: CAMPAIGN_START });
ok(pickBaseline(later.cutoffs, b0.stored).baseline.key === C[0].key, 'a later import never moves the stored baseline');

// ---- XLG-24 the same folder imported as 23 real .xlsx books (plus one that is not a workbook): every sheet read by its Task + Progress header
{
  const list = writeFolderXlsx(files);
  const got = holdFolder([...list, { name: 'notes.xlsx', bytes: new Uint8Array([1, 2, 3]) }]), V = revModel({}), S0 = revModel({}, null);
  ok(got.files.length === 23 && got.refused.length === 1 && got.refused[0].name === 'notes.xlsx', 'folder import: 23 books read, the file that is no workbook refused and named');
  ok(V.src === 'folder' && V.C.length === 12 && V.C.every((c, i) => c.label === C[i].label && c.dataDate === C[i].dataDate && c.held.length === C[i].held.length && c.kept === C[i].kept),
    `folder import: 12 cut-offs, same data dates, files and kept book as the folder model (${V.C.map((c) => c.label)})`);
  ok(V.C.every((c, i) => c.tasks === CUTOFFS[i].tasks && c.done === CUTOFFS[i].done), `folder import: tasks and done of every cut-off (${V.C.map((c) => c.done)})`);
  ok(V.R.fragments.map((f) => f.sheet).sort().join('|') === 'Mech. Connector|Post-PSD' && V.C[11].kept === 'DSV_Petrel_Sch_260214_final.xlsx', 'folder import: the fragments and the visible active sheet of the final book');
  ok(JSON.stringify(V.diff.counts) === JSON.stringify(S0.diff.counts) && V.confirm.length === S0.confirm.length, `folder import: the revision diff and the renames to confirm equal the sample (${JSON.stringify(V.diff.counts)})`);
  const blank = holdFolder([{ name: 'blank.xlsx', bytes: bookToXlsx({ sheets: [{ name: 'Notes', rows: [['hello']] }] }) }]);
  ok(blank.files.length === 0 && blank.refused.length === 1 && blank.refused[0].name === 'blank.xlsx' && revModel({}).src === 'sample', 'a book with no schedule sheet is refused and named; nothing is held', blank.refused);
  dropBook();
  ok(revModel({}).src === 'sample', 'Drop goes back to the sample folder');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

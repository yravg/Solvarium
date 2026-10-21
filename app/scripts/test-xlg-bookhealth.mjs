// XLG-58..59 the DSV book template reader and workbook health check (src/analysis/xlg/bookHealth.js, board 35) on the synthetic book model of
// scripts/xlg-dsv-synth.mjs: tables found by their anchors, the 12 findings with their counts and severities, Fix selected, Ignore with a
// reason, and the Solvarium Report sheet.
import { readTemplate, bookHealth, fixOps, decide, reportSheet } from '../src/analysis/xlg/bookHealth.js';
import { stepTable, dashKpis, dprBlock, dashboardCells, staleCheck } from '../src/analysis/xlg/dsvDash.js';
import { register } from '../src/analysis/xlg/dsvRegisters.js';
import { deriveLog } from '../src/analysis/xlg/dsvLog.js';
import { tmin } from '../src/analysis/xlg/dsvTime.js';
import { dsvBook, dsvSteps, dsvSpools, dsvLog, dsvDashSheet, SEALINES, CUTOFFS, PUNCH, DATA_DATE, SPOOL_MENTIONS } from './xlg-dsv-synth.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('PASS  ' + msg); } else { fail++; console.log('FAIL  ' + msg); } };
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };

const book = dsvBook();
const steps = dsvSteps(), spools = dsvSpools(steps);

// ---- XLG-59 template reader by anchors
const R = readTemplate(book);
ok(R.missing.length === 0, 'every anchor found');
ok(R.activities.rows.length === 205 && R.activities.sheet === 'DSV-Sch. 14-FEB' && R.activities.headerRow === 32, 'activity table: row 33 Task + Progress, 205 rows on the latest cut-off');
ok(R.log.rows.length === 1880 && R.log.end === dsvLog().end, 'Logbook header A3 to the Last Row sentinel: 1,880 rows');
ok(R.types.rows.length === 38 && R.types.range === 'Y9:Z46', "38 types under 'Category Drop Down List.' (Y9:Z46)");
ok(R.spools.rows.length === 36 && R.punch.rows.length === 5, 'Spools 36 rows to the totals line, Punch List 5 rows');
ok(R.shutdowns.length === 4 && R.dashBlocks.length === 5, '4 shutdown windows from shapes, 5 dashboard blocks');
ok(R.log.rows.filter((r) => r.endRef === 2).length === 4 && R.log.rows[0].start === dsvLog().rows[0].start, 'log rows read with their End formula offset');
// a moved table still reads: two rows inserted above the Logbook and the Pivot list
const moved = dsvBook(), lgm = moved.sheets.find((s) => s.name === 'Logbook'), pvm = moved.sheets.find((s) => s.name === 'Pivot');
lgm.rows.unshift([], []); pvm.rows.unshift([], [], []);
lgm.rows.forEach((row) => row.forEach((x) => { if (x && x.f && /^=B\d+$/.test(x.f)) x.f = '=B' + (+x.f.slice(2) + 2); }));
const RM = readTemplate(moved);
ok(RM.log.rows.length === 1880 && RM.log.headerRow === 4 && RM.types.range === 'Y12:Z49' && RM.log.rows.filter((r) => r.endRef === 2).length === 4, 'tables found by anchor text, not by address');
const noSentinel = dsvBook();
noSentinel.sheets.find((s) => s.name === 'Logbook').rows.pop();
ok(readTemplate(noSentinel).missing.some((m) => /Last Row/.test(m)) && !readTemplate(noSentinel).log, 'a missing anchor is listed, never guessed');

// ---- XLG-58 workbook health check
const L = dsvLog(), D = deriveLog(L.rows, { end: L.end }), cat = new Map(L.lookup.map((t) => [t.type, t.category])), catOf = (t) => cat.get(t);
const T = stepTable(steps, SEALINES), reg = register(spools, steps);
const K = dashKpis({ table: T, cutoff: CUTOFFS.at(-1), prevCutoff: CUTOFFS.at(-2), derived: D, catOf, logEnd: L.end });
const P = dprBlock({ derived: D, catOf, table: T, punch: PUNCH, dataDate: DATA_DATE, dueBy: tmin('2026-02-22') });
const dashStale = staleCheck(dsvDashSheet(steps), dashboardCells({ table: T, register: reg, kpis: K, dpr: P, dataDate: DATA_DATE }));
const F = bookHealth(book, R, { dashStale, mentions: SPOOL_MENTIONS, spools });
const by = Object.fromEntries(F.map((f) => [f.id, f]));
ok(F.length === 12, '12 findings');
ok(by.names.count === 418 && by.links.count === 15 && by.dropdown.count === '1 + 6' && by.days.count === 17 && by.end.count === 4 && by.variants.count === 6,
  '418 #REF names, 15 dead links, drop-down 1 + 6, 17 log days, 4 End formulas, 6 spool name variants');
ok(by.pivots.count === 2 && /21 of 1880/.test(by.pivots.where) && by.cf.count === 2 && by.dates.count === 9 && by.progress.count === '3 + 2' && by.leftovers.count === 3 && by.rownums.count === 205,
  '2 stale pivots (21 of 1,880), 2 CF rules, 9 typed dates, progress 3 + 2, 3 leftovers, 205 row number formulas');
const sev = F.reduce((a, f) => ({ ...a, [f.severity]: (a[f.severity] || 0) + 1 }), {});
ok(sev.error === 3 && sev.warning === 7 && sev.info === 2, '3 errors, 7 warnings, 2 info');
ok(F.slice(0, 3).every((f) => f.severity === 'error') && F.slice(-2).every((f) => f.severity === 'info'), 'worst first');
ok(by.dropdown.detail.suggest.length === 6 && by.dropdown.detail.suggest.every((s) => s.type === 'Decompression'), 'the 6 #N/A cells get the nearest type to confirm');
ok(by.cf.detail.rules.map((r) => r.formula).join() === '=#REF!>0,=$A63="TBC"', 'only the 2 broken rules: #REF and the empty row 63');
ok(by.leftovers.cells.some((c) => /Final Deliverables \(hidden\)/.test(c)) && by.leftovers.cells.some((c) => /2023-24 charter/.test(c)) && by.leftovers.cells.some((c) => /Inspection chart 3.*Inspection chart 4/.test(c)), 'leftovers: Final Deliverables, the 2023-24 charter block, inspection charts 3 and 4');
ok(by.leftovers.action === 'archive' && by.rownums.action === 'none', 'leftovers archive, row numbers need nothing');

const unk = dsvBook(); unk.links = unk.links.map((l) => ({ ...l, found: null }));
const lu = bookHealth(unk, readTemplate(unk), { dashStale, mentions: SPOOL_MENTIONS, spools }).find((f) => f.id === 'links');
ok(lu && lu.severity === 'warning' && lu.count === 16 && /not checked/.test(lu.title), 'links the browser cannot check: 16 listed as not checked, not as dead');

const back = dsvBook(), blg = back.sheets.find((s) => s.name === 'Logbook');
blg.rows[9][2] = { v: null, f: '=B2' }; blg.rows[12][2] = { v: null, f: '=B13' };
const RB = readTemplate(back), eb = bookHealth(back, RB, { mentions: SPOOL_MENTIONS, spools }).find((f) => f.id === 'end');
ok(RB.log.rows[6].endRef === 0 && RB.log.rows[9].endRef === 0 && eb.count === 6 && eb.cells.includes('C10') && eb.cells.includes('C13'), 'an End formula that reads its own row or one above is listed, not a crash');

// Fix selected changes only the 5 ticked findings
const fixable = F.filter((f) => f.action === 'fix').map((f) => f.id);
ok(fixable.join() === 'names,links,dropdown,end,cf', 'the 5 fixable findings');
const ops = fixOps(F, F.map((f) => f.id), R);
ok(ops.length === 418 + 15 + 1 + 6 + 4 + 2, 'Fix selected (5): 446 operations');
ok(ops.every((o) => ['deleteName', 'breakLink', 'validation', 'set', 'formula', 'deleteCf'].includes(o.op)), 'names, links, drop-down, End formulas and CF only');
ok(ops.filter((o) => o.op === 'set').every((o) => o.sheet === 'Logbook' && /^E\d+$/.test(o.ref) && /confirm/.test(o.note)), 'the only values set are the 6 #N/A types, marked to confirm');
ok(ops.find((o) => o.op === 'validation').list === "='Pivot'!$Y$9:$Y$46", 'the drop-down re-points to the 38 types');
const endOps = ops.filter((o) => o.op === 'formula');
ok(endOps.every((o) => o.f === `=B${+o.ref.slice(1) + 1}`), 'End formulas back to the next Start (=B[+1])');
ok(fixOps(F, ['names'], R).every((o) => o.op === 'deleteName') && fixOps(F, ['days', 'pivots', 'leftovers'], R).length === 0, 'an unticked finding writes nothing; Open / Refresh / Archive write nothing here');

// Ignore needs a reason; the report sheet lists every finding
ok(throws(() => decide(F, { days: { ignore: ' ' } }), /reason/), 'Ignore without a reason is refused');
const dec = decide(F, { days: { ignore: 'log split across two files on 17 Jan' }, names: { fixed: true } });
const rep = reportSheet(F, dec);
ok(rep.length === 13 && F.every((f, i) => rep[i + 1][1] === f.title && rep[i + 1][3] === String(f.count)), 'Solvarium Report lists every finding with its count');
ok(rep.find((r) => r[1] === 'Log days not 24 h')[6] === 'Ignored: log split across two files on 17 Jan' && rep.find((r) => r[1] === 'Broken defined names (#REF)')[6] === 'Fixed', 'decisions kept in the report');
ok(/\.\.\. 398 more$/.test(rep.find((r) => r[1] === 'Broken defined names (#REF)')[4]), 'long cell lists are cut with the remainder counted');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as RB from '../src/workspace/logic/rulebookEngine.ts';
import * as NB from '../src/workspace/logic/normBooks.ts';
import * as FG from '../src/workspace/logic/fragnets.ts';
import * as ST from '../src/workspace/logic/structures.ts';
import * as DT from '../src/workspace/logic/dataTransfer.ts';
import { rulesOf, creditPct } from '../src/analysis/progress/credit.ts';

let fails = 0;
const ok = (cond, msg, got) => {
  console.log((cond ? '  ✓ ' : '  ✗ ') + msg + (!cond && got !== undefined ? '  -> ' + JSON.stringify(got) : ''));
  if (!cond) fails++;
};
const section = (s) => console.log('\n' + s);

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..');

section('1. Clean-room EPCC Rule Book JSON counts & provenance');
const epcc = RB.getEpccRulebook();
ok(epcc.code === 'SOLV-EPCC-RB', 'Rule Book code is SOLV-EPCC-RB', epcc.code);
ok(epcc.books.length === 10, '10 reference books present', epcc.books.length);
ok(epcc.fragnets.length === 14, '14 fragnets present', epcc.fragnets.length);
const totalFragActs = epcc.fragnets.reduce((s, f) => s + f.items.length, 0);
ok(totalFragActs === 87, '87 total fragnet activities present', totalFragActs);
ok(epcc.rulesOfCredit.length === 13, '13 rules of credit present', epcc.rulesOfCredit.length);
ok(epcc.riskTemplate && epcc.riskTemplate.durationRanges.length === 8 && epcc.riskTemplate.riskEvents.length === 4, 'Monte Carlo risk template has 8 ranges & 4 discrete events');
const prodBook = epcc.books.find((b) => b.code === 'EPCC-PROD');
ok(prodBook && prodBook.rows.length === 12, 'EPCC-PROD has 12 productivity norms (2 benchmarks + 10 open defaults)', prodBook?.rows.length);
const weldRow = prodBook.rows.find((r) => r.key === 'WELD_CRW');
const pileRow = prodBook.rows.find((r) => r.key === 'PILE_SPD');
const openRows = prodBook.rows.filter((r) => r.ratePerDay === null);
ok(weldRow?.sourceKind === 'benchmark_assumption' && pileRow?.sourceKind === 'benchmark' && openRows.length === 10, 'provenance distinguishes benchmark_assumption, benchmark, and 10 open defaults');
ok(NB.validateBook(prodBook).length === 0, 'EPCC-PROD passes F48 normBooks validateBook gate', NB.validateBook(prodBook));

section('2. WASM compute: daily-rate norms (WELD_CRW, PILE_SPD) & open norm fill-in');
{
  const w2 = RB.computeNormDuration({ quantity: 1086.9, ratePerDay: 14, crews: 2, hoursPerDay: 10, crewSize: 11 });
  ok(w2.status === 'computed' && w2.durationDays === 39 && w2.manhours === 8580, 'WELD_CRW 2 crews: 1086.9 / (14*2) = 39 d, 8580 mh', w2);

  const w1 = RB.computeNormDuration({ quantity: 1086.9, ratePerDay: 14, crews: 1, hoursPerDay: 10, crewSize: 11 });
  ok(w1.durationDays === 78 && w1.manhours === 8580, 'WELD_CRW 1 crew: 78 d, 8580 mh', w1);

  const p1 = RB.computeNormDuration({ quantity: 5, ratePerDay: 2, crews: 1, hoursPerDay: null, crewSize: null });
  ok(p1.status === 'computed' && p1.durationDays === 3 && p1.manhours === null, 'PILE_SPD without hoursPerDay: ceil(5/2) = 3 d', p1);

  const baseProj = {
    name: 'Norm Test',
    defaultCal: 'wd5',
    calendars: { wd5: { name: '5d', workdays: [1, 2, 3, 4, 5], hoursPerDay: 8 } },
    resources: [],
    activities: [
      { id: 'A-WELD', name: 'Weld shell', dur: 10, qty: 1086.9, normKey: 'WELD_CRW', crews: 2, preds: [], req: {} },
      { id: 'A-PILE', name: 'Drive 5 piles', dur: 1, qty: 5, normKey: 'PILE_SPD', crews: 1, preds: [], req: {} },
      { id: 'A-CONC', name: 'Ring concrete', dur: 15, qty: 312.5, normKey: 'CONC_GNG', crews: 1, preds: [], req: {} },
    ],
    ext: {},
  };

  const r1 = RB.recalcProjectNormDurations(baseProj, prodBook);
  ok(r1.updatedCount === 2 && r1.openNormCount === 1, 'recalcProjectNormDurations updates 2 and reports 1 open norm', { u: r1.updatedCount, o: r1.openNormCount });
  ok(r1.project.activities[0].dur === 39 && r1.project.activities[0].manhours === 8580, 'A-WELD updated to 39 d & 8580 mh', r1.project.activities[0]);
  ok(r1.project.activities[1].dur === 3, 'A-PILE updated to 3 d', r1.project.activities[1]);
  ok(r1.project.activities[2].dur === 15, 'A-CONC left untouched while CONC_GNG is open', r1.project.activities[2]);

  const filledBook = {
    ...prodBook,
    rows: prodBook.rows.map((r) => (r.key === 'CONC_GNG' ? { ...r, ratePerDay: 25 } : r)),
  };
  const r2 = RB.recalcProjectNormDurations(baseProj, filledBook);
  ok(r2.updatedCount === 3 && r2.openNormCount === 0 && r2.project.activities[2].dur === 13, 'After entering 25 m3/day for CONC_GNG: 312.5 / 25 = 13 d', r2.project.activities[2]);
}

section('3. WBS template code preservation (replace, branch, duplicate branch, Data Transfer)');
{
  const fpuBook = epcc.books.find((b) => b.code === 'EPCC-WBS-FPU');
  const sphBook = epcc.books.find((b) => b.code === 'EPCC-WBS-SPH');
  const jetBook = epcc.books.find((b) => b.code === 'EPCC-WBS-JET');
  const pltBook = epcc.books.find((b) => b.code === 'EPCC-WBS-PLT');

  const pFpu = RB.createProjectFromWbsTemplate(fpuBook, { name: 'FPU Project' });
  ok(pFpu.ok && ST.mainTree(pFpu.project).nodes.some((n) => n.code === 'FPU3D.E.UT.PIPING'), 'FPU template preserves exact FPU3D.* codes in mainTree');

  const pSph = RB.createProjectFromWbsTemplate(sphBook, { name: 'Sphere Project' });
  ok(pSph.ok && ST.mainTree(pSph.project).nodes.some((n) => n.code === '1.3.1.3.2.1'), 'Sphere template preserves exact 1.3.1.3.2.1 code in mainTree');

  const pJet = RB.createProjectFromWbsTemplate(jetBook, { name: 'Jetty Project' });
  ok(pJet.ok && ST.mainTree(pJet.project).nodes.some((n) => n.code === 'CTJ.C.MJ.ZB.CIV.PIL.AX19'), 'Jetty template preserves exact CTJ.* codes in mainTree');

  const pPlt = RB.createProjectFromWbsTemplate(pltBook, { name: 'Platform Project' });
  ok(pPlt.ok && ST.mainTree(pPlt.project).nodes.some((n) => n.code === 'PXY.02.XM'), 'Platform template preserves exact PXY.* codes in mainTree');

  const branched = RB.applyWbsTemplateToProject(pFpu.project, pltBook, { mode: 'branch', parentCode: 'FPU3D' });
  ok(branched.ok && ST.mainTree(branched.project).nodes.some((n) => n.code === 'PXY.02.XM'), 'Branch insert preserves PXY.* codes under FPU3D');

  const dupBranch = RB.applyWbsTemplateToProject(branched.project, pltBook, { mode: 'branch', parentCode: 'FPU3D' });
  ok(dupBranch.ok && dupBranch.codeMap['PXY'] === 'B2-PXY' && ST.mainTree(dupBranch.project).nodes.some((n) => n.code === 'B2-PXY.02.XM'), 'Duplicate branch insert auto-prefixes collision-safe codes', dupBranch.codeMap['PXY']);

  const dtDoc = NB.bookToDoc(pltBook);
  const dtProj = { name: 'DT Test', activities: [], ext: {} };
  const dtRes = DT.transfer(dtProj, dtDoc, {
    table: 'phases',
    link: [{ from: 'CODE', to: 'CODE' }],
    fields: [{ from: 'CODE', to: 'CODE' }, { from: 'NAME', to: 'NAME' }, { from: 'PARENT', to: 'PARENT' }],
    method: 'complete',
  });
  ok(dtRes.counts.errors === 0 && dtRes.counts.added === 15 && ST.mainTree(dtRes.project).nodes.some((n) => n.code === 'PXY.02'), 'Data Transfer phases book preserves exact WBS code PXY.02', dtRes.counts);
}

section('4. One-action Rule Book load, credit + risk book round-trip, JSON import/export');
{
  const host = { name: 'EPCC Host', activities: [], resources: [], calendars: {}, ext: {} };
  const loaded = RB.loadRuleBookIntoProject(host, epcc);
  ok(loaded.ok && loaded.stats.booksAdded === 10 && loaded.stats.fragnetsAdded === 14 && loaded.stats.creditRulesMerged === 13, 'One-action load merges 10 books, 14 fragnets, 13 credit rules', loaded.stats);

  const loadedAgain = RB.loadRuleBookIntoProject(loaded.project, epcc);
  ok(loadedAgain.ok && loadedAgain.stats.booksAdded === 0 && loadedAgain.stats.booksUpdated === 10 && loadedAgain.project.ext.F48.books.length === 10, 'Idempotent re-load produces 0 duplicates', loadedAgain.stats);

  const credit = rulesOf(loaded.project);
  ok(Object.keys(credit).length === 13 && credit['sphere shell']?.length === 5, 'ext.credit populated and readable by credit.ts rulesOf');
  const pctVal = creditPct(credit['sphere shell'], { 'column erection': 1, 'petal aligning': 0.5 });
  ok(pctVal === 30, 'credit.ts creditPct works directly on loaded sphere shell rule (10 + 40*0.5 = 30%)', pctVal);

  const f66 = loaded.project.ext.F66;
  ok(f66 && f66.iterations === 3000 && f66.dist === 'tri' && f66.events.length === 4 && f66.rulebookRiskTemplate.durationRanges.length === 8, 'ext.F66 risk template loaded with 3000 iterations, 8 ranges, and 4 events');

  const creditBook = loaded.project.ext.F48.books.find((b) => b.kind === 'credit');
  const riskBook = loaded.project.ext.F48.books.find((b) => b.kind === 'risk');
  const parsedBooks = NB.parseBooks(NB.booksToJson([creditBook, riskBook, prodBook]));
  ok(parsedBooks.problems.length === 0 && parsedBooks.books.length === 3, 'credit, risk, and daily-rate productivity books round-trip cleanly via normBooks JSON', parsedBooks.problems);

  const parsedFrags = FG.parseLibrary(FG.libraryToJson(loaded.project.ext.F48.fragnets));
  ok(parsedFrags.problems.length === 0 && parsedFrags.fragnets.length === 14 && parsedFrags.fragnets[0].id === 'epcc-sphere-shell', 'fragnets round-trip via fragnets.ts preserving explicit IDs and provenance', parsedFrags.problems);

  const exportedJson = RB.exportRuleBookJson(loaded.project);
  const reimported = RB.importRuleBookJson(exportedJson);
  ok(reimported.ok && reimported.format === 'solvarium-rulebook' && reimported.bundle.books.length === 10 && reimported.bundle.fragnets.length === 14 && reimported.bundle.rulesOfCredit.length === 13, 'exportRuleBookJson -> importRuleBookJson full bundle round-trip');

  const stdRefImport = RB.importRuleBookJson(NB.booksToJson([creditBook, riskBook]));
  ok(stdRefImport.ok && stdRefImport.format === 'schedmate-reference-books' && stdRefImport.bundle.books.length === 2, 'importRuleBookJson accepts standard F48 schedmate-reference-books JSON');

  const stdFragImport = RB.importRuleBookJson(FG.libraryToJson(loaded.project.ext.F48.fragnets.slice(0, 2)));
  ok(stdFragImport.ok && stdFragImport.format === 'schedmate-fragnets' && stdFragImport.bundle.fragnets.length === 2, 'importRuleBookJson accepts standard F48 schedmate-fragnets JSON');
}

section('5. Clean-room banned-word audit across all Rule Book PR 1 files');
{
  const filesToScan = [
    'engine-rs/crates/solvarium-core/src/rulebook.rs',
    'engine-rs/crates/solvarium-core/tests/golden_rulebook_lock.rs',
    'engine-rs/crates/solvarium-wasm/src/lib.rs',
    'app/src/workspace/logic/epccRulebook.json',
    'app/src/workspace/logic/rulebookEngine.ts',
    'app/src/workspace/logic/normBooks.ts',
    'app/src/workspace/logic/fragnets.ts',
    'app/src/workspace/logic/dtTablesBooks.ts',
    'app/src/workspace/logic/refBooks.ts',
    'app/src/workspace/logic/structures.ts',
  ];
  const banned = [
    ['de', 'wi'].join(''),
    ['mur', 'wani'].join(''),
    ['4d ', 'integrators'].join(''),
    ['4d', 'i-'].join(''),
    ['kao', 'mbo'].join(''),
    ['ubr7s', '5sp0bc'].join(''),
    ['eu78o', '36heek'].join(''),
    ['8m9ud', 'zxvrak'].join(''),
    ['0opy2', 'qjd-ta'].join(''),
    ['-dy9k', 'sed7y8'].join(''),
    ['lnkd', '.in'].join(''),
    ['handoffs/', 'solvarium-rulebook'].join(''),
  ];
  const hits = [];
  for (const rel of filesToScan) {
    const content = fs.readFileSync(path.join(repoRoot, rel), 'utf8').toLowerCase();
    for (const word of banned) {
      if (content.includes(word)) hits.push(`${rel}: ${word}`);
    }
  }
  ok(hits.length === 0, 'ZERO banned strings across all 10 PR 1 files', hits);
}

console.log(fails ? `\nFAILED (${fails})` : '\nALL RULEBOOK ENGINE CHECKS PASSED');
process.exit(fails ? 1 : 0);

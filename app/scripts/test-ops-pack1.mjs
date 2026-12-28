import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, '..');

let pass = 0;
let fail = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log(`PASS  ${name}`);
    pass++;
  } catch (e) {
    console.error(`FAIL  ${name}: ${e && e.stack ? e.stack : e}`);
    fail++;
  }
}

const wasmPath = path.join(appDir, 'src', 'engine', 'wasm', 'pkg', 'solvarium_wasm_bg.wasm');
const wasmJsPath = path.join(appDir, 'src', 'engine', 'wasm', 'pkg', 'solvarium_wasm.js');
assert.ok(fs.existsSync(wasmPath), `WASM binary missing at ${wasmPath}; run node scripts/build-engine-wasm.mjs`);

const wasmMod = await import(wasmJsPath);
await wasmMod.default(fs.readFileSync(wasmPath));

const {
  exportSiteProgressSheetXlsx,
  parseSiteProgressSheetXlsx,
  applySiteProgressDiff,
  PROGRESS_SHEET_HEADERS,
} = await import('../src/io/progressSheetXlsx.ts');

const {
  CALC_PROFILES,
  attachRecordedDates,
  hasRecordedDates,
  buildRecordedDisplayData,
  compareRecordedVsCpm,
  getProjectCalcProfile,
  withProjectCalcProfile,
} = await import('../src/views/calcProfileTypes.ts');

await test('Rust WASM IFC 4.3 ADD2 lossless round-trip (tasks, durations, FS/SS/FF/SF, lags, WBS, milestones, calendars)', () => {
  const input = {
    projectName: 'Subsea Tieback 4D',
    projectCode: 'SUB-4D',
    startIso: '2026-07-06',
    dataDateIso: '2026-07-13',
    hoursPerDay: 8,
    defaultCal: 'wd5',
    calendars: [
      { id: 'wd5', name: '5-Day Onshore', workDays: [false, true, true, true, true, true, false], hoursPerDay: 8, holidays: ['2026-07-20'] },
      { id: 'all7', name: '7-Day Offshore', workDays: [true, true, true, true, true, true, true], hoursPerDay: 12, holidays: [] },
    ],
    activities: [
      { id: 'M01', name: 'FID Milestone', wbs: '1/1.1', dur: 0, isMilestone: true, pct: 100, status: 'Complete', cal: 'wd5', startIso: '2026-07-06', finishIso: '2026-07-06', preds: [] },
      { id: 'A10', name: 'Fabrication', wbs: '1/1.1', dur: 10, isMilestone: false, pct: 50, status: 'In Progress', cal: 'wd5', startIso: '2026-07-06', finishIso: '2026-07-17', remDur: 5, preds: [{ id: 'M01', type: 'FS', lag: 0 }] },
      { id: 'A20', name: 'Offshore Install', wbs: '1/1.2', dur: 6, isMilestone: false, pct: 0, status: 'Not Started', cal: 'all7', startIso: '2026-07-14', finishIso: '2026-07-19', preds: [{ id: 'A10', type: 'SS', lag: 3 }, { id: 'A10', type: 'FF', lag: -2 }] },
      { id: 'A30', name: 'Commissioning', wbs: '2', dur: 4, isMilestone: false, pct: 0, status: 'Not Started', cal: 'all7', startIso: '2026-07-20', finishIso: '2026-07-23', preds: [{ id: 'A20', type: 'SF', lag: 2 }] },
    ],
  };

  const written = JSON.parse(wasmMod.io_ifc43_export(JSON.stringify(input)));
  assert.equal(written.ok, true);
  assert.equal(written.schema, 'IFC4X3_ADD2');
  assert.equal(written.taskCount, 4);
  assert.equal(written.relCount, 4);
  assert.equal(written.calendarCount, 2);
  assert.ok(written.ifc.includes("FILE_SCHEMA(('IFC4X3_ADD2'));"));
  assert.ok(written.ifc.includes('IFCPROJECT('));
  assert.ok(written.ifc.includes('IFCWORKPLAN('));
  assert.ok(written.ifc.includes('IFCWORKSCHEDULE('));
  assert.ok(written.ifc.includes('IFCRELNESTS('));
  assert.ok(written.ifc.includes('IFCRELSEQUENCE('));
  assert.ok(written.ifc.includes('IFCWORKCALENDAR('));

  const parsed = JSON.parse(wasmMod.io_ifc43_parse(written.ifc));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.schema, 'IFC4X3_ADD2');
  assert.equal(parsed.projectName, 'Subsea Tieback 4D');
  assert.equal(parsed.activities.length, 4);
  assert.equal(parsed.activities[0].isMilestone, true);
  assert.equal(parsed.activities[0].dur, 0);
  assert.equal(parsed.activities[1].wbs, '1/1.1');
  assert.equal(parsed.activities[1].dur, 10);
  assert.equal(parsed.activities[1].pct, 50);
  assert.equal(parsed.activities[1].remDur, 5);
  assert.equal(parsed.activities[2].preds.length, 2);
  assert.deepEqual(parsed.activities[2].preds[0], { id: 'A10', type: 'SS', lag: 3 });
  assert.deepEqual(parsed.activities[2].preds[1], { id: 'A10', type: 'FF', lag: -2 });
  assert.deepEqual(parsed.activities[3].preds[0], { id: 'A20', type: 'SF', lag: 2 });
  assert.equal(parsed.calendars.length, 2);
  assert.deepEqual(parsed.calendars[0].holidays, ['2026-07-20']);
});

await test('Site Progress Sheet .xlsx export has locked ID columns + Metadata sheet and parses edits into diff & applies cleanly', () => {
  const project = {
    code: 'SITE-01',
    name: 'Jetty Upgrade',
    dataDate: 7,
    activities: [
      { id: 'A10', name: 'Piling', wbs: '1.1', dur: 10, pct: 20, status: 'In Progress', remDur: 8, actualStart: 0 },
      { id: 'A20', name: 'Pile Caps', wbs: '1.2', dur: 6, pct: 0, status: 'Not Started', remDur: 6 },
    ],
  };
  const cpm = { S: { A10: 0, A20: 10 }, F: { A10: 10, A20: 16 } };
  const exp = exportSiteProgressSheetXlsx(project, cpm, '2026-06-01');
  assert.equal(exp.rowCount, 2);
  assert.ok(exp.filename.endsWith('-site-progress.xlsx'));

  const entries = unzipSync(exp.bytes);
  assert.ok(entries['xl/worksheets/sheet1.xml']);
  assert.ok(entries['xl/worksheets/sheet2.xml']);
  const s1 = strFromU8(entries['xl/worksheets/sheet1.xml']);
  const styles = strFromU8(entries['xl/styles.xml']);
  assert.ok(s1.includes('<sheetProtection '), 'sheet1 must carry sheetProtection');
  assert.ok(styles.includes('locked="1"') && styles.includes('locked="0"'), 'styles must lock ID/planned columns and unlock editable columns');
  for (const h of PROGRESS_SHEET_HEADERS) {
    assert.ok(s1.includes(h), `header missing: ${h}`);
  }

  const unchanged = parseSiteProgressSheetXlsx(exp.bytes, project, '2026-06-01');
  assert.equal(unchanged.ok, true);
  assert.equal(unchanged.changes.length, 0);
  assert.equal(unchanged.unchangedCount, 2);

  let editedS1 = s1
    .replace('<c r="F2" s="3" t="inlineStr"><is><t>In Progress</t></is></c>', '<c r="F2" s="3" t="inlineStr"><is><t>Complete</t></is></c>')
    .replace('<c r="G2" s="3"><v>20</v></c>', '<c r="G2" s="3"><v>100</v></c>')
    .replace('<c r="I2" s="3"/>', '<c r="I2" s="3" t="inlineStr"><is><t>2026-06-10</t></is></c>')
    .replace('<c r="J2" s="3"><v>8</v></c>', '<c r="J2" s="3"><v>0</v></c>')
    .replace('<c r="K2" s="3"/>', '<c r="K2" s="3" t="inlineStr"><is><t>Signed off by QA</t></is></c>')
    .replace('</sheetData>', '<row r="4"><c r="A4" s="2" t="inlineStr"><is><t>UNKNOWN99</t></is></c><c r="G4" s="3"><v>50</v></c></row></sheetData>');
  const editedBytes = zipSync({ ...entries, 'xl/worksheets/sheet1.xml': strToU8(editedS1) });

  const diff = parseSiteProgressSheetXlsx(editedBytes, project, '2026-06-01');
  assert.equal(diff.ok, true);
  assert.equal(diff.changes.length, 1);
  assert.equal(diff.unchangedCount, 1);
  assert.deepEqual(diff.unknownIds, ['UNKNOWN99']);
  assert.equal(diff.changes[0].id, 'A10');
  assert.equal(diff.changes[0].patch.status, 'Complete');
  assert.equal(diff.changes[0].patch.pct, 100);
  assert.equal(diff.changes[0].patch.remDur, 0);
  assert.equal(diff.changes[0].patch.actualFinish, '2026-06-10');
  assert.equal(diff.changes[0].patch.siteNotes, 'Signed off by QA');

  const applied = applySiteProgressDiff(project, diff, '2026-06-01');
  const a10 = applied.activities[0];
  assert.equal(a10.status, 'Complete');
  assert.equal(a10.pct, 100);
  assert.equal(a10.remDur, 0);
  assert.equal(a10.actualFinishISO, '2026-06-10');
  assert.equal(a10.siteNotes, 'Signed off by QA');
});

await test('Dates as Recorded preservation, comparison, and Rust WASM Calculation Profiles (Solvarium vs P6 vs MS Project)', () => {
  const p6Def = JSON.parse(wasmMod.p6_profile_defaults('p6'));
  const mspDef = JSON.parse(wasmMod.p6_profile_defaults('msp'));
  assert.equal(p6Def.progressMode, 'Retained logic');
  assert.equal(p6Def.lagCal, 'rcal_Predecessor');
  assert.equal(mspDef.progressMode, 'Progress override');
  assert.equal(mspDef.lagCal, 'rcal_Successor');

  const DAY_MS = 86400000;
  const MIN_MS = 60000;
  const MON = 20458;
  const at = (d, h) => (MON + d) * DAY_MS + h * 60 * MIN_MS;
  const shift = [[8 * 60, 16 * 60]];
  const net = {
    dataDate: at(2, 8),
    unit: MIN_MS,
    options: {},
    cals: [
      { kind: 'pattern', week: [[], shift, shift, shift, shift, shift, []], exceptions: {} },
      { kind: 'pattern', week: [shift, shift, shift, shift, shift, shift, shift], exceptions: {} },
    ],
    tasks: [
      { code: 'A', taskType: 'task', status: 'Active', cal: 0, dur: 16 * 60, actStart: at(0, 8) },
      { code: 'B', taskType: 'task', status: 'Active', cal: 1, dur: 8 * 60, actStart: at(1, 8) },
    ],
    links: [{ from: 0, to: 1, type: 'FS', lag: 0 }],
  };
  const rP6 = JSON.parse(wasmMod.p6_solve_with_profile(JSON.stringify(net), JSON.stringify(p6Def)));
  const rMsp = JSON.parse(wasmMod.p6_solve_with_profile(JSON.stringify(net), JSON.stringify(mspDef)));
  assert.ok(rP6.RS[1] > rMsp.RS[1], `Expected P6 retained logic (${rP6.RS[1]}) > MSP progress override (${rMsp.RS[1]})`);

  const rawProj = {
    name: 'Imported P6',
    startDate: '2026-01-05',
    p6Exact: {
      v: 1,
      day0: '2026-01-05',
      rows: {
        A10: [0, 4 * DAY_MS],
        A20: [7 * DAY_MS, 11 * DAY_MS],
      },
    },
    activities: [
      { id: 'A10', name: 'Mob', dur: 5 },
      { id: 'A20', name: 'Work', dur: 5 },
    ],
  };
  const withRec = attachRecordedDates(rawProj, { day0: '2026-01-05' }, '2026-01-05', 'XER');
  assert.equal(hasRecordedDates(withRec), true);
  assert.equal(getProjectCalcProfile(withRec).profile, 'p6');

  const baseline = { S: { A10: 0, A20: 5 }, F: { A10: 5, A20: 10 }, makespan: 10 };
  const cmp = compareRecordedVsCpm(withRec, baseline);
  assert.equal(cmp.hasRecorded, true);
  assert.equal(cmp.shiftedCount, 1);

  const recDisplay = buildRecordedDisplayData(withRec, baseline);
  assert.equal(recDisplay.dateMode, 'recorded');
  assert.equal(recDisplay.S.A20, 7);

  const mspProj = withProjectCalcProfile(withRec, { profile: 'msp', dateMode: 'recalculated' });
  const prof = getProjectCalcProfile(mspProj);
  assert.equal(prof.profile, 'msp');
  assert.equal(prof.progressMode, CALC_PROFILES.msp.progressMode);
  assert.equal(mspProj.ext.F19.p6.progress, 'Progress override');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

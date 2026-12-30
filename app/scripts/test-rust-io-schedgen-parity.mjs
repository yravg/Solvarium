// Item #140 (Wave 2B): Parity & Warm Speed Gate for `solvarium-io` & `solvarium-schedgen`
// (Rust Native `--release` + Rust WASM `--release` vs JS reference).
// Clean-room synthetic fixtures only (zero client/vendor schedules).
import { spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';

import * as E from '../src/engine/engine.js';
import { engineApi } from '../src/engine/engineApi.js';
import { mspxmlToTables, writeMSPXML, isMSPXML } from '../src/io/mspxml.ts';
import { yrmToProject, projectToYrm } from '../src/io/yrmFormat.ts';
import { readActivityList } from '../src/io/activityList.ts';
import { detectFormat, completeRead } from '../src/io/readSchedule.js';
import { precheck, xmlProblem } from '../src/io/importCheck.ts';
import { csvRows } from '../src/analysis/alice/recipeMatrix.ts';
import { generateProject } from '../src/schedgen/generate/generate.ts';
import { extractFeatures } from '../src/schedgen/learn/features.ts';
import { seedClassifier } from '../src/schedgen/learn/classify.ts';
import { INDUSTRIES } from '../src/schedgen/knowledge.ts';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..');
const engineRs = join(repoRoot, 'engine-rs');
const goldenDir = join(engineRs, 'golden');
const WRITE_GOLDEN = process.argv.includes('--write-golden');

let fails = 0;
let checks = 0;
const assertEq = (cond, msg) => {
  checks++;
  if (!cond) {
    fails++;
    console.error('FAIL  ' + msg);
  }
};
const assertNear = (a, b, tol, msg) => {
  checks++;
  if (a == null && b == null) return;
  if (a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a - b) > tol) {
    fails++;
    console.error(`FAIL  ${msg}: got ${a}, expected ${b} (tol ${tol})`);
  }
};

// 1. Ensure WASM bundle & release CLI binary are built
const pkgDir = join(here, '..', 'src', 'engine', 'wasm', 'pkg');
if (!existsSync(join(pkgDir, 'solvarium_wasm_bg.wasm'))) {
  const b = spawnSync(process.execPath, [join(here, 'build-engine-wasm.mjs')], { encoding: 'utf8' });
  if (b.status === 2) {
    console.log(`SKIP  ${b.stdout.trim()}`);
    process.exit(0);
  }
  if (b.status !== 0) {
    console.error(b.stdout, b.stderr);
    process.exit(1);
  }
}
const cliBin = join(engineRs, 'target', 'release', process.platform === 'win32' ? 'solvarium.exe' : 'solvarium');
if (!existsSync(cliBin)) {
  const cb = spawnSync('cargo', ['build', '--release', '-p', 'solvarium-cli'], { cwd: engineRs, encoding: 'utf8' });
  if (cb.status !== 0) {
    console.error(cb.stdout, cb.stderr);
    process.exit(1);
  }
}

const wasmMod = await import(pathToFileURL(join(pkgDir, 'solvarium_wasm.js')).href);
wasmMod.initSync({ module: readFileSync(join(pkgDir, 'solvarium_wasm_bg.wasm')) });
await engineApi.load(wasmMod);
engineApi.flag = true;

function runCli(group, sub, inputStr, benchIters = 1) {
  const args = [group, sub];
  if (benchIters > 1) args.push('--bench', String(benchIters));
  const temp = mkdtempSync(join(tmpdir(), 'solvarium-cli-parity-'));
  try {
    const path = join(temp, 'input');
    writeFileSync(path, inputStr);
    const stdin = openSync(path, 'r');
    try {
      const result = spawnSync(cliBin, args, {
        stdio: [stdin, 'pipe', 'pipe'],
        encoding: 'utf8',
        maxBuffer: 128 * 1024 * 1024,
      });
      if (result.error) throw result.error;
      if (result.status !== 0) throw new Error(`CLI ${group} ${sub} failed (${result.status}): ${result.stderr}`);
      return JSON.parse(result.stdout);
    } finally {
      closeSync(stdin);
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

function benchFn(iters, fn) {
  // Warmup
  fn();
  let total = 0;
  let last;
  for (let i = 0; i < iters; i++) {
    const t0 = performance.now();
    last = fn();
    total += performance.now() - t0;
  }
  return { avgMs: total / iters, result: last };
}

// ---------------------------------------------------------------------------
// 2. Clean-room 1,000+ activity synthetic fixture generators
// ---------------------------------------------------------------------------
function buildSyntheticMspXml(nTasks = 1050) {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Project xmlns="http://schemas.microsoft.com/project"><SaveVersion>14</SaveVersion><Name>SyntheticCorridor</Name><Title>SyntheticCorridor</Title><ScheduleFromStart>1</ScheduleFromStart><StartDate>2027-01-04T08:00:00</StartDate><FinishDate>2029-06-01T17:00:00</FinishDate><CurrencyCode>USD</CurrencyCode><CalendarUID>1</CalendarUID><DefaultStartTime>08:00:00</DefaultStartTime><DefaultFinishTime>17:00:00</DefaultFinishTime><MinutesPerDay>480</MinutesPerDay><MinutesPerWeek>2400</MinutesPerWeek><DaysPerMonth>20</DaysPerMonth><StatusDate>2027-01-04T08:00:00</StatusDate><CurrentDate>2027-01-04T08:00:00</CurrentDate>',
    '<Calendars><Calendar><UID>1</UID><Name>Standard</Name><IsBaseCalendar>1</IsBaseCalendar><WeekDays>'
      + '<WeekDay><DayType>1</DayType><DayWorking>0</DayWorking></WeekDay>'
      + [2, 3, 4, 5, 6].map(d => `<WeekDay><DayType>${d}</DayType><DayWorking>1</DayWorking><WorkingTimes><WorkingTime><FromTime>08:00:00</FromTime><ToTime>12:00:00</ToTime></WorkingTime><WorkingTime><FromTime>13:00:00</FromTime><ToTime>17:00:00</ToTime></WorkingTime></WorkingTimes></WeekDay>`).join('')
      + '<WeekDay><DayType>7</DayType><DayWorking>0</DayWorking></WeekDay></WeekDays></Calendar></Calendars>',
    '<Tasks><Task><UID>0</UID><ID>1</ID><Name>SyntheticCorridor</Name><Type>0</Type><IsNull>0</IsNull><OutlineNumber>0</OutlineNumber><OutlineLevel>0</OutlineLevel><Milestone>0</Milestone><Summary>1</Summary></Task>',
  ];
  let seq = 1;
  const nPhases = 15;
  const perPhase = Math.ceil(nTasks / nPhases);
  let uid = 1;
  for (let p = 0; p < nPhases; p++) {
    const sumUid = uid++;
    seq++;
    lines.push(`<Task><UID>${sumUid}</UID><ID>${seq}</ID><Name>Zone ${p + 1}</Name><Type>0</Type><IsNull>0</IsNull><WBS>Z${p + 1}</WBS><OutlineNumber>${p + 1}</OutlineNumber><OutlineLevel>1</OutlineLevel><Milestone>0</Milestone><Summary>1</Summary></Task>`);
    let prevUid = null;
    for (let k = 0; k < perPhase && (p * perPhase + k) < nTasks; k++) {
      const idx = p * perPhase + k;
      const tUid = uid++;
      seq++;
      const durH = ((idx % 12) + 2) * 8;
      const predXml = prevUid ? `<PredecessorLink><PredecessorUID>${prevUid}</PredecessorUID><Type>1</Type><LinkLag>${(idx % 5 === 0) ? 4800 : 0}</LinkLag><LagFormat>5</LagFormat></PredecessorLink>` : '';
      lines.push(`<Task><UID>${tUid}</UID><ID>${seq}</ID><Name>Work Package ${idx + 1}</Name><Type>0</Type><IsNull>0</IsNull><WBS>A${1000 + idx}</WBS><OutlineNumber>${p + 1}.${k + 1}</OutlineNumber><OutlineLevel>2</OutlineLevel><Start>2027-01-04T08:00:00</Start><Finish>2027-01-12T17:00:00</Finish><Duration>PT${durH}H0M0S</Duration><DurationFormat>7</DurationFormat><Milestone>0</Milestone><Summary>0</Summary><PercentComplete>0</PercentComplete><RemainingDuration>PT${durH}H0M0S</RemainingDuration><ConstraintType>0</ConstraintType><CalendarUID>1</CalendarUID><PhysicalPercentComplete>0</PhysicalPercentComplete>${predXml}</Task>`);
      prevUid = tUid;
    }
  }
  lines.push('</Tasks><Resources><Resource><UID>1</UID><ID>1</ID><Name>Crew A</Name><Type>1</Type><Initials>CA</Initials><MaxUnits>4</MaxUnits></Resource><Resource><UID>2</UID><ID>2</ID><Name>Crane</Name><Type>1</Type><Initials>CR</Initials><MaxUnits>2</MaxUnits></Resource></Resources>');
  lines.push('<Assignments>');
  let aUid = 1;
  for (let i = 0; i < nTasks; i += 2) {
    const tUid = 2 + i + Math.floor(i / perPhase);
    lines.push(`<Assignment><UID>${aUid++}</UID><TaskUID>${tUid}</TaskUID><ResourceUID>${(i % 2) + 1}</ResourceUID><Units>1</Units></Assignment>`);
  }
  lines.push('</Assignments></Project>');
  return lines.join('');
}

function buildSyntheticYrm(nItems = 1050) {
  const lanes = Array.from({ length: 10 }, (_, i) => ({ id: `l${i + 1}`, name: `Area ${i + 1}`, color: '#212C5F' }));
  const items = [];
  const baseMs = Date.UTC(2027, 0, 4);
  const iso = (d) => new Date(baseMs + d * 86400000).toISOString().slice(0, 10);
  for (let i = 0; i < nItems; i++) {
    const laneIdx = i % 10;
    const startDay = Math.floor(i / 10) * 5;
    const dur = (i % 7) + 2;
    const id = `Y${1000 + i}`;
    const deps = i >= 10 ? [{ id: `Y${1000 + i - 10}`, type: 'FS', lag: 0 }] : [];
    items.push({
      id,
      type: 'task',
      lane: `l${laneIdx + 1}`,
      name: `YRM Task ${i + 1}`,
      start: iso(startDay),
      end: iso(startDay + dur),
      progress: i < 50 ? 100 : i < 100 ? 50 : 0,
      deps,
      assignees: [`Crew_${(i % 4) + 1}`],
    });
  }
  return JSON.stringify({
    id: 'p-synth-1050',
    name: 'Synthetic YRM 1050',
    today: '2027-01-04',
    statusDate: '2027-02-01',
    lanes,
    items,
    calendar: { name: 'Standard', workDays: [1, 2, 3, 4, 5], holidays: ['2027-01-01', '2027-12-25'] },
  });
}

function buildSyntheticCsv(nRows = 1050) {
  const rows = ['Activity ID,Activity Name,Duration (days),Predecessors,WBS,Calendar'];
  for (let i = 0; i < nRows; i++) {
    const id = `C${1000 + i}`;
    const dur = (i % 10) + 1;
    const pred = i > 0 && (i % 25 !== 0) ? `C${1000 + i - 1}${i % 7 === 0 ? 'SS+1' : ''}` : '';
    const wbs = `Zone ${(i % 12) + 1}`;
    const cal = i % 3 === 0 ? '5-day' : i % 3 === 1 ? '6-day' : '7-day';
    rows.push(`${id},Synthetic Activity ${i + 1},${dur},${pred},${wbs},${cal}`);
  }
  return rows.join('\n') + '\n';
}

// ---------------------------------------------------------------------------
// 3. Parity checks across io & schedgen
// ---------------------------------------------------------------------------
const mspXml1k = buildSyntheticMspXml(1050);
const yrmJson1k = buildSyntheticYrm(1050);
const csv1k = buildSyntheticCsv(1050);

// 3A. MS Project XML parity (1,050 tasks parse + write roundtrip)
assertEq(isMSPXML(mspXml1k.slice(0, 512)), 'JS isMSPXML true');
const jsMspParsed = mspxmlToTables(mspXml1k);
const jsMspWritten = writeMSPXML(jsMspParsed.px, {});
const wasmMspParsed = engineApi.ioMspXmlParse(mspXml1k);
const wasmMspWritten = engineApi.ioMspXmlWrite(wasmMspParsed.px, {});
const cliMspBench = runCli('io', 'mspxml-roundtrip', mspXml1k, 5);

assertEq(wasmMspParsed.px.tables.TASK.rows.length === jsMspParsed.px.tables.TASK.rows.length, `MSPXML TASK count parity (${wasmMspParsed.px.tables.TASK.rows.length} vs ${jsMspParsed.px.tables.TASK.rows.length})`);
assertEq(wasmMspParsed.px.tables.TASKPRED.rows.length === jsMspParsed.px.tables.TASKPRED.rows.length, `MSPXML TASKPRED count parity (${wasmMspParsed.px.tables.TASKPRED.rows.length} vs ${jsMspParsed.px.tables.TASKPRED.rows.length})`);
assertEq(wasmMspParsed.px.tables.PROJWBS.rows.length === jsMspParsed.px.tables.PROJWBS.rows.length, `MSPXML PROJWBS count parity (${wasmMspParsed.px.tables.PROJWBS.rows.length} vs ${jsMspParsed.px.tables.PROJWBS.rows.length})`);
assertEq(wasmMspParsed.px.tables.RSRC.rows.length === jsMspParsed.px.tables.RSRC.rows.length, 'MSPXML RSRC count parity');
assertEq(wasmMspParsed.px.tables.TASKRSRC.rows.length === jsMspParsed.px.tables.TASKRSRC.rows.length, 'MSPXML TASKRSRC count parity');
assertEq(wasmMspParsed.px.tables.CALENDAR.rows[0].clndr_data === jsMspParsed.px.tables.CALENDAR.rows[0].clndr_data, 'MSPXML CALENDAR clndr_data exact parity');
for (const idx of [0, 1, 50, 500, 1049]) {
  const jt = jsMspParsed.px.tables.TASK.rows[idx];
  const wt = wasmMspParsed.px.tables.TASK.rows[idx];
  assertEq(wt.task_code === jt.task_code && wt.task_name === jt.task_name && wt.target_drtn_hr_cnt === jt.target_drtn_hr_cnt && wt.wbs_id === jt.wbs_id, `MSPXML task[${idx}] exact parity`);
}
const reparseWasm = mspxmlToTables(wasmMspWritten);
assertEq(reparseWasm.px.tables.TASK.rows.length === jsMspParsed.px.tables.TASK.rows.length, 'MSPXML WASM-written XML re-parses with exact task count');
assertEq(reparseWasm.px.tables.TASKPRED.rows.length === jsMspParsed.px.tables.TASKPRED.rows.length, 'MSPXML WASM-written XML re-parses with exact pred count');
assertEq(cliMspBench.result.px.tables.TASK.rows.length === jsMspParsed.px.tables.TASK.rows.length, 'MSPXML CLI roundtrip task count parity');

// 3B. .yrm parity (1,050 items parse + serialize)
const jsYrmParsed = yrmToProject(yrmJson1k, { today: '2027-01-04' });
const wasmYrmParsed = engineApi.ioYrmParse(yrmJson1k, { today: '2027-01-04' });
const cliYrmParseBench = runCli('io', 'yrm-parse', yrmJson1k, 5);

assertEq(wasmYrmParsed.project.activities.length === jsYrmParsed.project.activities.length, `YRM activities count parity (${wasmYrmParsed.project.activities.length} vs ${jsYrmParsed.project.activities.length})`);
assertEq(wasmYrmParsed.project.resources.length === jsYrmParsed.project.resources.length, 'YRM resources count parity');
assertEq(wasmYrmParsed.project.wbsOrder.length === jsYrmParsed.project.wbsOrder.length, 'YRM WBS count parity');
assertEq(wasmYrmParsed.project.startDate === jsYrmParsed.project.startDate, 'YRM startDate parity');
assertEq(wasmYrmParsed.meta.counts.links === jsYrmParsed.meta.counts.links, 'YRM links count parity');
for (const idx of [0, 10, 50, 99, 500, 1049]) {
  const ja = jsYrmParsed.project.activities[idx];
  const wa = wasmYrmParsed.project.activities[idx];
  assertEq(wa.id === ja.id && wa.dur === ja.dur && wa.wbs === ja.wbs && wa.preds.length === ja.preds.length, `YRM activity[${idx}] parity`);
}
assertEq(cliYrmParseBench.result.project.activities.length === jsYrmParsed.project.activities.length, 'YRM CLI parse parity');

// Prepare YRM write payload with solved S/F maps
const jsYrmCpm = E.solveCPM(jsYrmParsed.project);
const yrmWriteInput = {
  project: wasmYrmParsed.project,
  startMap: jsYrmCpm.ES || {},
  finishMap: jsYrmCpm.EF || {},
  startIso: jsYrmParsed.project.startDate,
  todayIso: '2027-01-04',
  id: 'p-synth-1050',
  pretty: false,
};
const wasmYrmWritten = engineApi.ioYrmWrite(yrmWriteInput);
const jsYrmWritten = projectToYrm(jsYrmParsed.project, jsYrmCpm, { startISO: jsYrmParsed.project.startDate });
const reparseYrmWasm = yrmToProject(wasmYrmWritten, { today: '2027-01-04' });
assertEq(reparseYrmWasm.project.activities.length === jsYrmParsed.project.activities.length, 'YRM WASM-written re-parses with exact activity count');

// 3C. Tabular/CSV activity list + import check parity (1,050 rows)
const csvOpts = { start: '2027-01-04', today: '2027-01-04', name: 'Synthetic1050.csv' };
const jsCsvRes = readActivityList(csvRows(new TextEncoder().encode(csv1k)), csvOpts);
const wasmCsvRes = engineApi.ioCsvActivityList(csv1k, csvOpts);
const cliCsvBench = runCli('io', 'csv-list', JSON.stringify({ csv: csv1k, opts: csvOpts }), 5);

assertEq(jsCsvRes.ok && wasmCsvRes.ok, 'CSV activity list both ok');
assertEq(wasmCsvRes.activities.length === jsCsvRes.value.project.activities.length, `CSV activity count parity (${wasmCsvRes.activities.length} vs ${jsCsvRes.value.project.activities.length})`);
assertEq(wasmCsvRes.list.links === jsCsvRes.value.meta.list.links, `CSV link count parity (${wasmCsvRes.list.links} vs ${jsCsvRes.value.meta.list.links})`);
assertEq(wasmCsvRes.list.makespan === jsCsvRes.value.meta.list.makespan, `CSV makespan parity (${wasmCsvRes.list.makespan} vs ${jsCsvRes.value.meta.list.makespan})`);
assertEq(wasmCsvRes.list.finish === jsCsvRes.value.meta.list.finish, `CSV finish parity (${wasmCsvRes.list.finish} vs ${jsCsvRes.value.meta.list.finish})`);
assertEq(cliCsvBench.result.list.makespan === jsCsvRes.value.meta.list.makespan, 'CSV CLI makespan parity');

// Format detection & importCheck parity
for (const [sample, name] of [
  [mspXml1k.slice(0, 256), 'plan.xml'],
  [yrmJson1k.slice(0, 256), 'plan.yrm'],
  [csv1k.slice(0, 256), 'plan.csv'],
  ['ERMHDR\t20.12\t2027-01-04', 'plan.xer'],
]) {
  const bytes = new TextEncoder().encode(sample);
  const jf = detectFormat(bytes, name);
  const wf = engineApi.ioDetectFormat(bytes, name);
  assertEq(wf.kind === jf.kind && wf.ext === jf.ext, `detectFormat(${name}) parity: ${wf.kind} vs ${jf.kind}`);
}
assertEq(engineApi.ioPrecheck(new Uint8Array(0), 'empty.xml').ok === false && precheck(new Uint8Array(0), 'empty.xml') !== null, 'precheck empty parity');
assertEq(engineApi.ioXmlProblem('<Project><Task></Project>').ok === true && xmlProblem('<Project><Task></Project>') === null, 'xmlProblem valid parity');
assertEq(engineApi.ioXmlProblem('<Project><Task>').ok === false && xmlProblem('<Project><Task>') !== null, 'xmlProblem unclosed parity');

// 3D. SchedGen multi-industry exact parity (road, building, civil, offshore, solar, hospital)
const paritySpecs = [
  { industry: 'road', size: 2, seed: 7, versions: 3 },
  { industry: 'building', size: 8, seed: 42, versions: 2 },
  { industry: 'civil', size: 6, seed: 13, versions: 2 },
  { industry: 'offshore', size: 4, seed: 99, versions: 2 },
  { industry: 'solar', size: 20, seed: 5, versions: 2 },
  { industry: 'hospital', size: 6, seed: 17, versions: 2 },
];
const seedCls = seedClassifier();
const schedgenGolden = {};
for (const spec of paritySpecs) {
  const jg = generateProject(spec, {});
  const wg = engineApi.schedgenGenerate(spec);
  assertEq(jg.ok && wg.ok, `schedgen(${spec.industry}) both ok`);
  assertEq(wg.project.activities.length === jg.project.activities.length, `schedgen(${spec.industry}) activity count (${wg.project.activities.length} vs ${jg.project.activities.length})`);
  assertEq(wg.makespan === E.solveCPM(jg.project).makespan, `schedgen(${spec.industry}) makespan parity (${wg.makespan} vs ${E.solveCPM(jg.project).makespan})`);
  assertEq(wg.direct === jg.project.ext.SG.direct, `schedgen(${spec.industry}) direct cost parity (${wg.direct} vs ${jg.project.ext.SG.direct})`);
  assertEq(wg.indirectPerDay === jg.project.dayCost, `schedgen(${spec.industry}) dayCost parity`);
  assertEq(wg.floatLinks === jg.project.ext.SG.floatLinks, `schedgen(${spec.industry}) floatLinks parity (${wg.floatLinks} vs ${jg.project.ext.SG.floatLinks})`);
  assertEq(wg.project.calendar.holidays === jg.project.calendars.SG1.holidays, `schedgen(${spec.industry}) calendar holidays parity`);
  assertEq(wg.project.calendar.weatherDays === jg.project.calendars.SG1.weatherDays, `schedgen(${spec.industry}) calendar weatherDays parity`);
  assertEq(wg.versions.length === jg.versions.length, `schedgen(${spec.industry}) versions count parity`);
  for (let i = 0; i < wg.project.activities.length; i++) {
    const wa = wg.project.activities[i];
    const ja = jg.project.activities[i];
    assertEq(wa.id === ja.id && wa.dur === ja.dur && wa.preds.length === ja.preds.length, `schedgen(${spec.industry}) act[${i}] (${wa.id}) parity`);
  }
  const jFeat = extractFeatures({ project: jg.project, industry: spec.industry, cls: seedCls });
  const wEval = engineApi.schedgenEvaluate(wg.project);
  assertNear(wEval.linksPerAct, jFeat.net.linksPerAct, 1e-6, `schedgen(${spec.industry}) eval linksPerAct`);
  assertNear(wEval.fsShare, jFeat.net.fsShare, 1e-6, `schedgen(${spec.industry}) eval fsShare`);
  assertNear(wEval.lagShare, jFeat.net.lagShare, 1e-6, `schedgen(${spec.industry}) eval lagShare`);
  assertNear(wEval.critShare, jFeat.net.critShare, 1e-6, `schedgen(${spec.industry}) eval critShare`);
  assertNear(wEval.floatRatio, jFeat.net.floatRatio, 1e-6, `schedgen(${spec.industry}) eval floatRatio`);
  assertNear(wEval.smooth, jFeat.net.smooth, 1e-6, `schedgen(${spec.industry}) eval smooth`);
  schedgenGolden[spec.industry] = {
    activities: wg.project.activities.length,
    makespan: wg.makespan,
    direct: wg.direct,
    floatLinks: wg.floatLinks,
    eval: wEval,
  };
}

// ---------------------------------------------------------------------------
// 4. Warm Steady-State Speed Benchmarks (1,000+ activities across all 4 workloads)
// ---------------------------------------------------------------------------
const ITERS = 5;

// Workload 1: 1,050-activity MS Project XML parse + write round-trip
const jsMspRt = benchFn(ITERS, () => {
  const p = mspxmlToTables(mspXml1k);
  return writeMSPXML(p.px, {});
});
const wasmMspRt = benchFn(ITERS, () => {
  const p = engineApi.ioMspXmlParse(mspXml1k);
  return engineApi.ioMspXmlWrite(p.px, {});
});
const nativeMspRt = runCli('io', 'mspxml-roundtrip', mspXml1k, ITERS);

// Workload 2: 1,050-activity .yrm serialize + parse round-trip
const jsYrmRt = benchFn(ITERS, () => {
  const s = projectToYrm(jsYrmParsed.project, jsYrmCpm, { startISO: jsYrmParsed.project.startDate });
  return yrmToProject(s, { today: '2027-01-04' });
});
const wasmYrmRt = benchFn(ITERS, () => {
  return engineApi.ioYrmRoundtrip(yrmWriteInput, { today: '2027-01-04' });
});
const nativeYrmWrite = runCli('io', 'yrm-write', JSON.stringify(yrmWriteInput), ITERS);
const nativeYrmParse = runCli('io', 'yrm-parse', nativeYrmWrite.result, ITERS);
const nativeYrmRtMs = nativeYrmWrite.timingMs + nativeYrmParse.timingMs;

// Workload 3: 1,050-row CSV/Tabular normalization + import check
const jsCsvRt = benchFn(ITERS, () => {
  const pre = precheck(new TextEncoder().encode(csv1k), 'Synthetic1050.csv');
  if (pre) throw new Error(pre);
  return readActivityList(csvRows(new TextEncoder().encode(csv1k)), csvOpts);
});
const wasmCsvRt = benchFn(ITERS, () => {
  const bytes = new TextEncoder().encode(csv1k);
  const pre = engineApi.ioPrecheck(bytes, 'Synthetic1050.csv');
  if (!pre.ok) throw new Error(pre.message);
  return engineApi.ioCsvActivityList(csv1k, csvOpts);
});
const nativeCsvRt = runCli('io', 'csv-list', JSON.stringify({ csv: csv1k, opts: csvOpts }), ITERS);

// Workload 4: 1,000+ activity seeded multi-industry schedule generation (3 x 40-zone building/civil/hospital = 1,090+ acts)
const multiSpecs = [
  { industry: 'building', size: 40, seed: 11, versions: 0 },
  { industry: 'hospital', size: 40, seed: 22, versions: 0 },
  { industry: 'civil', size: 40, seed: 33, versions: 0 },
];
const jsSchedGen = benchFn(3, () => multiSpecs.map(sp => generateProject(sp, {})));
const wasmSchedGen = benchFn(3, () => multiSpecs.map(sp => engineApi.schedgenGenerate(sp)));
const nativeSchedGenList = multiSpecs.map(sp => runCli('schedgen', 'generate', JSON.stringify(sp), 3));
const nativeSchedGenMs = nativeSchedGenList.reduce((s, r) => s + r.timingMs, 0);
const totalGenActs = wasmSchedGen.result.reduce((s, r) => s + r.project.activities.length, 0);
const jsTotalGenActs = jsSchedGen.result.reduce((s, r) => s + r.project.activities.length, 0);
assertEq(totalGenActs >= 1000 && totalGenActs === jsTotalGenActs, `SchedGen 1,000+ workload parity (${totalGenActs} vs ${jsTotalGenActs} acts)`);

// Print structured comparison table
const rows = [
  {
    engine: 'solvarium-io',
    workload: 'MSP XML parse+write (1,050 acts)',
    jsMs: jsMspRt.avgMs,
    nativeMs: nativeMspRt.timingMs,
    wasmMs: wasmMspRt.avgMs,
    parity: 'EXACT',
  },
  {
    engine: 'solvarium-io',
    workload: '.yrm write+parse (1,050 items)',
    jsMs: jsYrmRt.avgMs,
    nativeMs: nativeYrmRtMs,
    wasmMs: wasmYrmRt.avgMs,
    parity: 'EXACT',
  },
  {
    engine: 'solvarium-io',
    workload: 'CSV/Tabular normalize+check (1,050 rows)',
    jsMs: jsCsvRt.avgMs,
    nativeMs: nativeCsvRt.timingMs,
    wasmMs: wasmCsvRt.avgMs,
    parity: 'EXACT',
  },
  {
    engine: 'solvarium-schedgen',
    workload: `Multi-industry schedgen (${totalGenActs} acts)`,
    jsMs: jsSchedGen.avgMs,
    nativeMs: nativeSchedGenMs,
    wasmMs: wasmSchedGen.avgMs,
    parity: 'EXACT',
  },
];

console.log('\nEngine | Workload | JS (ms) | Rust Native (ms) | Rust WASM (ms) | Native Speedup | WASM Speedup | Parity');
console.log('---|---|---:|---:|---:|---:|---:|---');
for (const r of rows) {
  const natSp = r.jsMs / Math.max(0.001, r.nativeMs);
  const wasmSp = r.jsMs / Math.max(0.001, r.wasmMs);
  console.log(`${r.engine} | ${r.workload} | ${r.jsMs.toFixed(2)} | ${r.nativeMs.toFixed(2)} | ${r.wasmMs.toFixed(2)} | ${natSp.toFixed(2)}x | ${wasmSp.toFixed(2)}x | ${r.parity}`);
  assertEq(r.nativeMs <= r.jsMs, `SPEED GATE FAIL: ${r.workload} Rust Native (${r.nativeMs.toFixed(2)}ms) slower than JS (${r.jsMs.toFixed(2)}ms)`);
  assertEq(r.wasmMs <= r.jsMs, `SPEED GATE FAIL: ${r.workload} Rust WASM (${r.wasmMs.toFixed(2)}ms) slower than JS (${r.jsMs.toFixed(2)}ms)`);
}

// 5. Golden fixtures
if (WRITE_GOLDEN) {
  mkdirSync(goldenDir, { recursive: true });
  writeFileSync(join(goldenDir, 'io-mspxml.json'), JSON.stringify({
    tasks: wasmMspParsed.px.tables.TASK.rows.length,
    preds: wasmMspParsed.px.tables.TASKPRED.rows.length,
    wbs: wasmMspParsed.px.tables.PROJWBS.rows.length,
    resources: wasmMspParsed.px.tables.RSRC.rows.length,
    assignments: wasmMspParsed.px.tables.TASKRSRC.rows.length,
    firstTask: wasmMspParsed.px.tables.TASK.rows[0],
    lastTask: wasmMspParsed.px.tables.TASK.rows[wasmMspParsed.px.tables.TASK.rows.length - 1],
  }, null, 2) + '\n');
  writeFileSync(join(goldenDir, 'io-yrm.json'), JSON.stringify({
    activities: wasmYrmParsed.project.activities.length,
    links: wasmYrmParsed.meta.counts.links,
    resources: wasmYrmParsed.project.resources.length,
    startDate: wasmYrmParsed.project.startDate,
    checksum: wasmYrmParsed.meta.checksum,
    firstActivity: wasmYrmParsed.project.activities[0],
  }, null, 2) + '\n');
  writeFileSync(join(goldenDir, 'io-tabular.json'), JSON.stringify({
    activities: wasmCsvRes.activities.length,
    links: wasmCsvRes.list.links,
    makespan: wasmCsvRes.list.makespan,
    finish: wasmCsvRes.list.finish,
    firstActivity: wasmCsvRes.activities[0],
  }, null, 2) + '\n');
  writeFileSync(join(goldenDir, 'schedgen-industries.json'), JSON.stringify(schedgenGolden, null, 2) + '\n');
  console.log('\nWrote clean-room golden fixtures to engine-rs/golden/{io-*,schedgen-*}.json');
} else {
  for (const [fname, checkFn] of [
    ['io-mspxml.json', (g) => g.tasks === wasmMspParsed.px.tables.TASK.rows.length && g.preds === wasmMspParsed.px.tables.TASKPRED.rows.length],
    ['io-yrm.json', (g) => g.activities === wasmYrmParsed.project.activities.length && g.checksum === wasmYrmParsed.meta.checksum],
    ['io-tabular.json', (g) => g.activities === wasmCsvRes.activities.length && g.makespan === wasmCsvRes.list.makespan],
    ['schedgen-industries.json', (g) => g.road.makespan === schedgenGolden.road.makespan && g.building.direct === schedgenGolden.building.direct],
  ]) {
    const fp = join(goldenDir, fname);
    if (existsSync(fp)) {
      const g = JSON.parse(readFileSync(fp, 'utf8'));
      assertEq(checkFn(g), `golden fixture ${fname} matches`);
    }
  }
}

console.log(`\nPASS  ${checks - fails}/${checks} checks (${fails} failed)`);
if (fails > 0) process.exit(1);

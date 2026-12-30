#!/usr/bin/env node
// Parity Swarm #53 — Stage 2 Wave 2:
// Verifies sync Node WASM auto-load, SOLV_ENGINE=js opt-out guard, golden outputs,
// WASM <-> native Rust `io_parity_cli` parity, malformed-input zero-panic checks,
// and WASM throughput across all retired Wave 1–4 `app/src/io/*` modules.

import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { zipSync, strToU8, strFromU8 } from 'fflate';

import { engineApi } from '../src/engine/engineApi.js';
import * as ioWasm from '../src/engine/ioWasmBridge.ts';

// Retired Wave 1–4 IO facades (all delegating to Rust/WASM via sync Node auto-load)
import { parsePlf, writePlf, writePlfBytes } from '../src/io/plf.ts';
import { parseRptText } from '../src/io/rptImport.ts';
import { decodeScnf, readScnf, writeScnf } from '../src/io/scnf.ts';
import { exifDate } from '../src/io/exifDate.ts';
import { readMetricXml } from '../src/io/acumenMetricsXml.ts';
import { ganttRows, dateCheck, ganttCsv } from '../src/io/pdfGantt.ts';
import { remapNames, parseDefinedNames, patchWorkbookXml } from '../src/io/xlsxNames.ts';
import { checkExport } from '../src/io/xerCheck.ts';
import { zipNames, safeUnzip } from '../src/io/safeZip.ts';
import { readXerArchive } from '../src/io/xerArchive.ts';
import {
  suggestFixForWarning,
  normalizeWarnings,
  buildSkippedAndChanged,
  buildImportLogText,
  buildImportErrorSummary,
} from '../src/io/importSummary.ts';
import { pptxParts, toPptx } from '../src/io/pptxWrite.ts';
import {
  exportSiteProgressSheetXlsx,
  parseSiteProgressSheetXlsx,
  applySiteProgressDiff,
} from '../src/io/progressSheetXlsx.ts';
import { addUserFields } from '../src/io/xerUdf.ts';
import { safeMemo } from '../src/io/p6Memo.ts';
import { readDocx } from '../src/io/fieldDocx.ts';
import { probeLayer, anchorMap, crossCheck, despeckle } from '../src/io/fieldPdf.ts';
import { buildSCurveSeries } from '../src/io/scurveXlsx.ts';
import { shiftFormula } from '../src/io/xlsxDsvBook.ts';
import { spiderOrg, spiderProgramme } from '../src/io/spiderOrg.ts';
import {
  grids,
  eotToWorkbook,
  eotFromWorkbook,
  benchmarkToWorkbook,
  benchmarkFromWorkbook,
} from '../src/io/importTemplates.ts';
import { csvToWorkbook, listWorkbookSheets } from '../src/io/xlsxGantt.js';
import {
  spiderFingerprint,
  spiderResourceFingerprint,
  projectToSpiderTabText,
  diffProjects,
} from '../src/io/spider.js';
import { xerToP6XML } from '../src/io/xerExport.ts';
import { digest as scenarioDigest } from '../src/io/scenarioDelivery/pack.ts';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..');
const pkgDir = join(here, '..', 'src', 'engine', 'wasm', 'pkg');

if (!existsSync(join(pkgDir, 'solvarium_wasm_bg.wasm'))) {
  const b = spawnSync(process.execPath, [join(here, 'build-engine-wasm.mjs')], { stdio: 'inherit' });
  if (b.status !== 0) {
    console.error('FAIL  build-engine-wasm.mjs failed');
    process.exit(1);
  }
}

let passed = 0;
let failed = 0;

function check(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    failed++;
    console.error(`FAIL  ${name}: ${err?.message || err}`);
  }
}

async function checkAsync(name, fn) {
  try {
    await fn();
    passed++;
  } catch (err) {
    failed++;
    console.error(`FAIL  ${name}: ${err?.message || err}`);
  }
}

// ---------------------------------------------------------------------------
// 0. Sync Node WASM auto-load & opt-out guard (NO manual engineApi.load!)
// ---------------------------------------------------------------------------
check('bridge: sync Node auto-load works without engineApi.load(), flag=false opts out cleanly', () => {
  assert.equal(ioWasm.isIoWasmReady(), true);
  engineApi.flag = false;
  assert.equal(ioWasm.isIoWasmReady(), false);
  assert.throws(() => parseRptText('TITLE Test'), /requires Rust\/WASM/);
  engineApi.flag = null;
  assert.equal(ioWasm.isIoWasmReady(), true);
});

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------
const samplePlf = '(0||Layout(Name|Classic\\7CGantt|Version|1)((1||Columns(Width|120)())))\0\r\n';
const sampleRpt = JSON.stringify({
  name: 'Critical Path',
  area: 'TASK',
  columns: ['id', 'name', 'dur', 'tf'],
  groupBy: 'wbs',
  sortBy: 'es',
});
const sampleScnf = '<Version>2</Version><ConfName>Site View</ConfName><Project><GantAct><Columns2>Code 100 -1 Name 220 -1 </Columns2><ScaleUnit>86400</ScaleUnit><ScaleBegin></ScaleBegin><ScaleEnd></ScaleEnd><Diags><DiagsNum>0</DiagsNum></Diags></GantAct></Project>';
const sampleMetricXml = `<?xml version="1.0" encoding="UTF-8"?>
<MetricLibrary version="1">
  <Group name="Schedule Quality" remarks="DCMA">
    <Metric name="Missing Logic" weight="10" formula="COUNT" highlight="true">
      <PrimaryFilter complete="false">
        <Expression left="NumberOfPredecessors" op="=" right="0"/>
      </PrimaryFilter>
      <Threshold min="0" name="Pass" color="#FF00AA00" fail="false"/>
      <Threshold min="5" name="Fail" color="#FFCC0000" fail="true"/>
    </Metric>
  </Group>
</MetricLibrary>`;
const samplePdfText = `[page 1]
A1010 Mobilise Site 5 2026-01-05 2026-01-09
A1020 Install Piles 10 2026-01-12 2026-01-23`;
const sampleWbXml = `<workbook><sheets><sheet name="Gantt" sheetId="1"/></sheets><definedNames><definedName name="BarStart">Gantt!$C$5</definedName></definedNames></workbook>`;
const sampleProject = {
  name: 'Offshore Platform Rev1',
  code: 'OPR1',
  defaultCal: 'STD',
  dataDate: 5,
  calendars: { STD: { id: 'STD', name: 'Standard', week: [1, 1, 1, 1, 1, 0, 0], day0: 0, horizon: 120 } },
  resources: [{ id: 'CRANE', name: 'Crane', cap: 2, rate: 150 }],
  activities: [
    { id: 'A10', name: 'Mobilise', dur: 5, cal: 'STD', wbs: 'W1', status: 'Complete', pct: 100, preds: [], req: { CRANE: 1 }, uf: { Chainage: 12.5, Zone: 'North' } },
    { id: 'A20', name: 'Lift Jacket', dur: 10, cal: 'STD', wbs: 'W1', status: 'Active', pct: 40, remain: 6, preds: [{ id: 'A10', type: 'FS', lag: 0 }], req: { CRANE: 2 }, uf: { Chainage: 25, Zone: 'North' } },
    { id: 'A30', name: 'Hook-up', dur: 8, cal: 'STD', wbs: 'W2', status: 'NotStart', pct: 0, preds: [{ id: 'A20', type: 'FS', lag: 1 }], req: { CRANE: 1 } },
  ],
};
const sampleProject2 = {
  ...sampleProject,
  activities: [
    sampleProject.activities[0],
    { ...sampleProject.activities[1], dur: 12 },
    sampleProject.activities[2],
    { id: 'A40', name: 'Commission', dur: 4, cal: 'STD', wbs: 'W2', status: 'NotStart', preds: [{ id: 'A30', type: 'FS', lag: 0 }], req: {} },
  ],
};
const sampleCpm = { ES: { A10: 0, A20: 5, A30: 16 }, EF: { A10: 5, A20: 15, A30: 24 }, makespan: 24 };
const sampleXer = [
  'ERMHDR\t20.12\t2026-01-05\tProject\tadmin\tAdmin\tdbxDatabaseNoName\tProject Management\tUSD',
  '%T\tPROJECT',
  '%F\tproj_id\tproj_short_name\tplan_start_date\tlast_recalc_date',
  '%R\t100\tOPR1\t2026-01-05 08:00\t2026-01-05 08:00',
  '%T\tPROJWBS',
  '%F\twbs_id\tproj_id\tproj_node_flag\twbs_short_name\twbs_name\tparent_wbs_id',
  '%R\t200\t100\tY\tOPR1\tOffshore Platform\t',
  '%T\tTASK',
  '%F\ttask_id\tproj_id\twbs_id\ttask_code\ttask_name\ttarget_drtn_hr_cnt\tstatus_code\tclndr_id',
  '%R\t1001\t100\t200\tA10\tMobilise\t40\tTK_Complete\t1',
  '%R\t1002\t100\t200\tA20\tLift Jacket\t80\tTK_Active\t1',
  '%T\tTASKPRED',
  '%F\ttask_pred_id\ttask_id\tpred_task_id\tproj_id\tpred_proj_id\tpred_type\tlag_hr_cnt',
  '%R\t5001\t1002\t1001\t100\t100\tPR_FS\t0',
  '%E',
].join('\r\n') + '\r\n';

const sampleZipBytes = zipSync({
  'a.txt': strToU8('hello world'),
  'dir/b.txt': strToU8('second file 12345'),
});
const sampleXerZipBytes = zipSync({
  'plan1.xer': strToU8(sampleXer),
});
const sampleDocxBytes = zipSync({
  'word/document.xml': strToU8(
    '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>HSE: All permits valid.</w:t></w:r></w:p><w:p><w:r><w:t>Progress: 40% complete.</w:t></w:r></w:p></w:body></w:document>',
  ),
});
const samplePptxModel = {
  title: 'Weekly Schedule Review',
  subtitle: 'Offshore Platform Rev1',
  sections: [
    {
      heading: 'Key Milestones',
      cols: ['ID', 'Name', 'Finish'],
      rows: [['A10', 'Mobilise', '2026-01-09'], ['A20', 'Lift Jacket', '2026-01-23']],
      note: 'On track',
    },
  ],
};
const sampleEotReg = {
  milestones: [
    {
      id: 'M1',
      name: 'Mechanical Completion',
      act: 'A30',
      contract: '2026-02-15',
      claims: [{ ev: 'Weather Delay', claimed: 5, awarded: 3, notice: 'N-001', noticeDays: 2, limitDays: 14 }],
    },
  ],
};
const sampleBenchEntries = [
  {
    label: 'Rev 1',
    rev: 'R01',
    sector: 'Industrial',
    contractor: 'D&B',
    added: '2026-01-10',
    values: { logic: 0.05, hard: 0.02, neg: 0, float: 0.1, lags: 0.04, nonfs: 0.12, dur: 0.06, density: 1.8, score: 88 },
  },
];
const sampleCsvBytes = strToU8('Task,Start,End,Progress\nMobilise,2026-01-05,2026-01-09,100\nLift Jacket,2026-01-12,2026-01-23,40\n');
const sampleSpiderExport = {
  users: [{ Code: 'U1', Name: 'Lead Planner', RightCode: 'Admin', RightName: 'Administrator', Notify: 'Yes' }],
  accessRights: [{ Code: 'Admin', Name: 'Administrator' }],
  areas: [{ Code: 'AR1', Name: 'Deck' }],
  areasParams: [{ AreaCode: 'AR1', Code: 'WBS', f_Cond: '=', f_Bound: 'W1' }],
  pbs: [{ Code: 'P1', Name: 'Main Programme' }],
  pbsCont: [{ StructCode: 'P1', Code: 'N1', Name: 'Phase 1', Level: 1 }],
  pbsObjects: [{ StructCode: 'P1', ObjCode: 'OPR1', ParentCode: 'N1' }],
};

// ---------------------------------------------------------------------------
// 1. Wave 1 Golden & Round-Trip Checks (WASM-only facades)
// ---------------------------------------------------------------------------
check('W1 plf: parsePlf + writePlf + writePlfBytes round-trip', () => {
  const doc = parsePlf(samplePlf);
  assert.equal(doc.kind, 'paren');
  assert.equal(writePlf(doc), samplePlf);
  assert.equal(strFromU8(writePlfBytes(doc)), samplePlf);
});

check('W1 rptImport: parseRptText', () => {
  const r = parseRptText(sampleRpt, 'Fallback');
  assert.equal(r.ok, true);
  assert.equal(r.name, 'Critical Path');
  assert.deepStrictEqual(r.columns, ['id', 'name', 'dur', 'tf']);
});

check('W1 scnf: decodeScnf + readScnf + writeScnf', () => {
  const utf8Bytes = strToU8(sampleScnf);
  assert.equal(decodeScnf(utf8Bytes), sampleScnf);
  const rd = readScnf(sampleScnf, 'site.scnf');
  assert.equal(rd.ok, true);
  assert.equal(rd.name, 'Site View');
  const wr = writeScnf({ name: 'Renamed', source: sampleScnf });
  assert.ok(wr.includes('<ConfName>Renamed</ConfName>'));
});

check('W1 exifDate: non-JPEG returns null cleanly', () => {
  assert.equal(exifDate(new Uint8Array([0x89, 0x50, 0x4e, 0x47])), null);
});

check('W1 acumenMetricsXml: readMetricXml', () => {
  const lib = readMetricXml(sampleMetricXml);
  assert.equal(lib.groups.length, 1);
  assert.equal(lib.groups[0].name, 'Schedule Quality');
  assert.equal(lib.groups[0].metrics.length, 1);
});

check('W1 pdfGantt: ganttRows + dateCheck + ganttCsv', () => {
  const res = ganttRows(samplePdfText);
  assert.equal(res.pages, 1);
  assert.equal(res.rows.length, 2);
  assert.equal(dateCheck(res.rows[0]), null);
  assert.ok(ganttCsv(res.rows).includes('A1010,Mobilise Site,5,2026-01-05'));
});

check('W1 xlsxNames: remapNames + parseDefinedNames + patchWorkbookXml', () => {
  const parsed = parseDefinedNames(sampleWbXml);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].name, 'BarStart');
  const patched = patchWorkbookXml(sampleWbXml, ['Gantt!$D$8']);
  assert.ok(patched.includes('Gantt!$D$8') && patched.includes('fullCalcOnLoad="1"'));
  const remapped = remapNames({
    names: [{ name: 'BarStart', ref: 'Gantt!$C$5' }],
    sheet: 'Gantt',
    oldSpans: [{ key: 'A10', row: 5, col: 3, colEnd: 6 }],
    newSpans: [{ key: 'A10', row: 8, col: 4, colEnd: 7 }],
  });
  assert.equal(remapped.moved, 1);
  assert.equal(remapped.names[0].ref, 'Gantt!$D$8');
});

check('W1 xerCheck: checkExport', () => {
  const r = checkExport(sampleProject, { hoursPerDay: 8 });
  assert.equal(r.ok, true);
  assert.equal(r.carries.activities, 3);
  assert.equal(r.carries.links, 2);
});

check('W1 direct WASM bridges: schedOptions, p6TaskFields, deriveDemand, spiderModes', () => {
  const so = ioWasm.wasmXerSchedOptions(sampleXer, '');
  assert.equal(so?.ok, true);
  const pf = ioWasm.wasmP6TaskFields({ dur_label: 'Fixed Duration & Units', dur_code_in: 'DT_FixedDrtn', pct_label: 'Physical', pct_code_in: 'CP_Phys' });
  assert.equal(pf?.ok, true);
  const dd = ioWasm.wasmDeriveDemand([{ taskId: 'A10', rsrcId: 'CRANE', unitsPerHr: 1, targetQty: 40 }]);
  assert.ok(dd != null);
  const sm = ioWasm.wasmSpiderModesImport([{ Code: 'M1', Name: 'Main', Source: sampleScnf }]);
  assert.ok(sm != null);
});

// ---------------------------------------------------------------------------
// 2. Wave 2 Golden & Round-Trip Checks
// ---------------------------------------------------------------------------
check('W2 safeZip: zipNames + safeUnzip + wasmSafeZipWrite', () => {
  assert.deepStrictEqual(zipNames(sampleZipBytes), ['a.txt', 'dir/b.txt']);
  const files = safeUnzip(sampleZipBytes);
  assert.equal(strFromU8(files['a.txt']), 'hello world');
  assert.equal(strFromU8(files['dir/b.txt']), 'second file 12345');
  const written = ioWasm.wasmSafeZipWrite([{ name: 'hello.txt', data: 'wasm zip' }], 6);
  assert.ok(written && written[0] === 0x50 && written[1] === 0x4b);
  assert.deepStrictEqual(zipNames(written), ['hello.txt']);
});

check('W2 xerArchive: readXerArchive', () => {
  const entries = readXerArchive(sampleXerZipBytes);
  assert.equal(entries?.length, 1);
  assert.equal(entries?.[0].name, 'plan1.xer');
  assert.equal(strFromU8(entries[0].bytes), sampleXer);
});

check('W2 importSummary: suggestFix + normalizeWarnings + skippedAndChanged + log + errorSummary', () => {
  assert.ok(suggestFixForWarning('Circular logic detected in task A10', []).length > 0);
  const norm = normalizeWarnings(['Unknown table FOO preserved verbatim', 'Missing calendar on A20'], []);
  assert.equal(norm.length, 2);
  const skipped = buildSkippedAndChanged('XER', sampleProject, { projects: ['P1', 'P2'], projShortName: 'OPR1' });
  assert.ok(Array.isArray(skipped));
  const log = buildImportLogText({ name: 'plan.xer', kind: 'XER', status: 'ok', rows: [['Activities', 3]], warningItems: [] });
  assert.ok(log.includes('plan.xer') && log.includes('Activities: 3'));
  const err = buildImportErrorSummary('plan.mpp', 'Native .mpp binary', { size: 1024 });
  assert.equal(err.status, 'error');
  assert.ok(err.headline.length > 0);
});

check('W2 pptxWrite: pptxParts + toPptx', () => {
  const parts = pptxParts(samplePptxModel);
  assert.ok(parts['[Content_Types].xml'] && parts['ppt/slides/slide1.xml'] && parts['ppt/slides/slide2.xml']);
  const bytes = toPptx(samplePptxModel);
  assert.deepStrictEqual(Array.from(bytes.subarray(0, 2)), [0x50, 0x4b]);
});

check('W2 progressSheetXlsx: export + parse + apply', () => {
  const exp = exportSiteProgressSheetXlsx(sampleProject, sampleCpm, '2026-01-05');
  assert.equal(exp.rowCount, 3);
  const parsed = parseSiteProgressSheetXlsx(exp.bytes, sampleProject, '2026-01-05');
  assert.equal(parsed.ok, true);
  assert.equal(parsed.matchedCount, 3);
  const applied = applySiteProgressDiff(sampleProject, parsed, '2026-01-05');
  assert.equal(applied.activities.length, 3);
});

check('W2 xerUdf + p6Memo: addUserFields + safeMemo', () => {
  const udf = addUserFields(sampleXer, sampleProject);
  assert.ok(udf.includes('%T\tUDFTYPE') && udf.includes('%T\tUDFVALUE'));
  const memo = safeMemo('<p>Hello <b>world</b><script>alert(1)</script></p>');
  assert.ok(memo.includes('Hello') && memo.includes('world') && !memo.includes('alert(1)'));
});

check('W2 direct WASM bridges: plfLayout, sprjKnowledge, xlsxTemplates, acumenRisk', () => {
  const pl = ioWasm.wasmPlfLayoutAll(samplePlf);
  assert.equal(pl?.ok, true);
  const sk = ioWasm.wasmSprjKnowledge();
  assert.ok(sk && typeof sk === 'object');
  assert.equal(ioWasm.wasmXlsxTemplatesNormHeader('Activity  ID!'), 'activity id');
  const ar = ioWasm.wasmAcumenRiskEval({ shape: 'Triangle', dur: '10d' });
  assert.equal(ar?.ok, true);
  assert.equal(ar?.shape, 'tri');
});

// ---------------------------------------------------------------------------
// 3. Wave 3 Golden & Round-Trip Checks
// ---------------------------------------------------------------------------
check('W3 fieldDocx: readDocx', () => {
  const doc = readDocx(sampleDocxBytes);
  assert.equal(doc.blocks.length, 2);
  assert.equal(doc.blocks[0].text, 'HSE: All permits valid.');
});

check('W3 fieldPdf: probeLayer + anchorMap + crossCheck + despeckle', () => {
  const fakePdf = strToU8('%PDF-1.4\n/Font /F1\n/Subtype /Image\n%%EOF');
  const rgba = new Uint8Array(3 * 3 * 4).fill(255);
  rgba[4 * 4] = 0; rgba[4 * 4 + 1] = 0; rgba[4 * 4 + 2] = 0; rgba[4 * 4 + 3] = 255;
  assert.equal(probeLayer(fakePdf), 'mixed');
  const mapped = anchorMap([{ str: 'Date:', x: 10, y: 100 }, { str: '2026-01-05', x: 60, y: 100 }], { anchors: ['Date:'], right: { date: 'Date:' } });
  assert.equal(mapped.values.date, '2026-01-05');
  assert.deepStrictEqual(crossCheck({ a: '10.0', b: 'ok' }, { a: 10, b: 'OK' }), { equal: 2, rounding: 0, differ: 0, total: 2 });
  const desp = despeckle(rgba, 3, 3);
  assert.equal(desp[4 * 4], 255);
});

check('W3 scurveXlsx: buildSCurveSeries', () => {
  const sc = buildSCurveSeries(sampleProject, sampleCpm, { unit: 'week' });
  assert.ok(sc.rows.length > 0 && sc.totals.pvUnits > 0);
});

check('W3 xlsxDsvBook: shiftFormula', () => {
  assert.equal(shiftFormula('=SUM($A$1:B2)+C3', 2, 1), '=SUM($A$1:C4)+D5');
});

check('W3 spiderOrg: spiderOrg + spiderProgramme', () => {
  const org = spiderOrg(sampleSpiderExport, { name: 'OPR1' });
  const prog = spiderProgramme(sampleSpiderExport, { name: 'OPR1' });
  assert.equal(org?.org?.users?.length, 1);
  assert.equal(prog?.prog?.pbs?.length, 1);
});

check('W3 direct WASM bridges: acumenQuantile, xlsxPatch, xlsxCdBook, xerPlan', () => {
  assert.equal(ioWasm.wasmAcumenQuantile([[10, 0.5], [20, 0.5]], 0.5), 20);
  assert.equal(typeof ioWasm.wasmXlsxPatchSerialOf(Date.UTC(2026, 0, 5)), 'number');
  const cd = ioWasm.wasmXlsxCdBookRead([]);
  assert.ok(cd != null);
  const xp = ioWasm.wasmXerPlanApply(sampleProject, sampleCpm, '2026-01-05', sampleXer, 'OPR1');
  assert.equal(xp?.ok, true);
});

// ---------------------------------------------------------------------------
// 4. Wave 4 Golden & Round-Trip Checks
// ---------------------------------------------------------------------------
check('W4 xlsxGantt: csvToWorkbook + listWorkbookSheets', () => {
  const wb = csvToWorkbook(sampleCsvBytes);
  const sheets = listWorkbookSheets(wb);
  assert.equal(sheets.length, 1);
  assert.equal(sheets[0].name, 'CSV');
  assert.equal(grids(wb)[0].grid.length, 3);
});

check('W4 importTemplates: eotToWorkbook/FromWorkbook + benchmarkToWorkbook/FromWorkbook', () => {
  const eotBack = eotFromWorkbook(eotToWorkbook(sampleEotReg));
  assert.equal(eotBack.ok, true);
  assert.equal(eotBack.milestones, 1);
  assert.equal(eotBack.claims, 1);
  const benchBack = benchmarkFromWorkbook(benchmarkToWorkbook(sampleBenchEntries));
  assert.equal(benchBack.ok, true);
  assert.equal(benchBack.count, 1);
});

check('W4 spider: fingerprint + resourceFingerprint + projectToSpiderTabText + diffProjects', () => {
  assert.match(spiderFingerprint(sampleProject), /^[0-9a-f]{8}:3$/);
  assert.match(spiderResourceFingerprint(sampleProject), /^[0-9a-f]{8}$/);
  assert.ok(projectToSpiderTabText(sampleProject, { hoursPerDay: 8 }).includes('OPER\n') || projectToSpiderTabText(sampleProject, { hoursPerDay: 8 }).includes('OPER\r\n'));
  const diff = diffProjects(sampleProject, sampleProject2);
  assert.equal(diff.ok, false);
  assert.equal(diff.durations.length, 1);
  assert.equal(diff.activities.length, 1);
});

check('W4 xerExport: xerToP6XML + wasmXerToP6Xml', () => {
  const res = xerToP6XML(sampleXer);
  assert.ok(res.text.includes('<APIBusinessObjects'));
  const wRes = ioWasm.wasmXerToP6Xml(sampleXer);
  assert.equal(wRes?.ok, true);
  assert.ok(wRes?.xml?.includes('<APIBusinessObjects'));
});

await checkAsync('W4 scenarioDelivery: digest (SHA-256) + eval + parityInterchangeFixture', async () => {
  const wasmDigest = await scenarioDigest('Solvarium scenario delivery payload');
  assert.match(wasmDigest, /^[0-9a-f]{64}$/);

  const fix = ioWasm.wasmParityInterchangeFixture();
  assert.equal(fix?.ok, true);
  assert.ok(fix.csvLen > 100);

  const sd = ioWasm.wasmScenarioDeliveryEval({ obj: { b: 2, a: 1 }, samples: [10, 12, 15, 18, 20], curve: [10, 15, 20] });
  assert.equal(sd?.ok, true);
  assert.equal(sd?.verifiedOk, true);
  assert.equal(sd?.briefHasHeader, true);
});

// ---------------------------------------------------------------------------
// 5. Native Rust `io_parity_cli` <-> WASM Cross-Check
// ---------------------------------------------------------------------------
check('WASM <-> native Rust io_parity_cli exact match', () => {
  const cliBin = join(repoRoot, 'engine-rs', 'target', 'release', 'examples', process.platform === 'win32' ? 'io_parity_cli.exe' : 'io_parity_cli');
  if (!existsSync(cliBin)) {
    const built = spawnSync('cargo', ['build', '--release', '--manifest-path', join(repoRoot, 'engine-rs', 'Cargo.toml'), '-p', 'solvarium-io', '--example', 'io_parity_cli'], { stdio: 'inherit' });
    assert.equal(built.status, 0, 'cargo build io_parity_cli failed');
  }
  const reqs = [
    { op: 'rpt_parse', payload: { text: sampleRpt, fallback: 'Fallback' } },
    { op: 'scnf_write', payload: { name: 'Renamed', source: sampleScnf } },
    { op: 'plf_roundtrip', payload: { text: samplePlf } },
    { op: 'xlsx_names_xml', payload: { wb: sampleWbXml, refs: ['Gantt!$D$8'] } },
  ];
  const out = JSON.parse(execFileSync(cliBin, [], { input: JSON.stringify(reqs), encoding: 'utf8' }));
  assert.deepStrictEqual(parseRptText(sampleRpt, 'Fallback'), out[0]);
  assert.equal(writeScnf({ name: 'Renamed', source: sampleScnf }), out[1].text);
  assert.equal(writePlf(parsePlf(samplePlf)), out[2].written);
  assert.deepStrictEqual({ parsed: parseDefinedNames(sampleWbXml), patched: patchWorkbookXml(sampleWbXml, ['Gantt!$D$8']) }, out[3]);
});

// ---------------------------------------------------------------------------
// 6. Malformed-Input Zero-Panic Checks
// ---------------------------------------------------------------------------
check('Malformed inputs: zero-panic across binary & text WASM entrypoints', () => {
  const junk = new Uint8Array([0xff, 0x00, 0xfe, 0x01, 0x02]);
  assert.equal(ioWasm.wasmSafeZipNames(junk)?.ok, false);
  assert.equal(ioWasm.wasmXerArchiveRead(junk)?.ok, false);
  assert.equal(ioWasm.wasmFieldDocxRead(junk)?.ok, false);
  assert.equal(ioWasm.wasmXlsxDsvBookRead(junk)?.ok, false);
  assert.equal(ioWasm.wasmXlsxGanttListSheets(junk)?.ok, false);
  assert.equal(ioWasm.wasmPlfParse('(((unclosed')?.ok, false);
  assert.equal(ioWasm.wasmExifDate(junk), '');
});

check('W7 safeZip: safeUnzip opts.filter routed cleanly through Rust/WASM', () => {
  const z = ioWasm.wasmSafeZipWrite([
    { name: 'keep.txt', data: 'alpha' },
    { name: 'skip.bin', data: new Uint8Array([1, 2, 3, 4]) },
    { name: 'dir/keep2.txt', data: 'beta' },
  ]);
  assert.ok(z && z.length > 0);
  const filtered = safeUnzip(z, { filter: (f) => f.name.endsWith('.txt') });
  assert.deepStrictEqual(Object.keys(filtered).sort(), ['dir/keep2.txt', 'keep.txt']);
  assert.equal(strFromU8(filtered['keep.txt']), 'alpha');
  assert.equal(strFromU8(filtered['dir/keep2.txt']), 'beta');
  const none = safeUnzip(z, { filter: () => false });
  assert.deepStrictEqual(Object.keys(none), []);
});

check('W7 xerExport: xerToP6XML emits EarlyStartDate & canonical single-line Activity XML via Rust/WASM', () => {
  const xer = [
    'ERMHDR\t19.12\t2024-07-15\tProject\tadmin\tadmin\tAIRL\tProject Management\tUSD',
    '%T\tCALENDAR',
    '%F\tclndr_id\tdefault_flag\tclndr_name\tclndr_type\tday_hr_cnt\tclndr_data',
    '%R\t1\tY\tStd\tCA_Base\t8\t',
    '%T\tPROJECT',
    '%F\tproj_id\tproj_short_name\tclndr_id\tplan_start_date\tlast_recalc_date',
    '%R\t10\tDEMO\t1\t2024-07-15 08:00\t2024-07-15 08:00',
    '%T\tPROJWBS',
    '%F\twbs_id\tproj_id\tproj_node_flag\twbs_short_name\twbs_name\tparent_wbs_id',
    '%R\t100\t10\tY\tDEMO\tDemo\t',
    '%T\tTASK',
    '%F\ttask_id\tproj_id\twbs_id\tclndr_id\ttask_code\ttask_name\ttask_type\tstatus_code\ttarget_drtn_hr_cnt\tremain_drtn_hr_cnt\tearly_start_date\tearly_end_date\tcstr_type\tcstr_date',
    '%R\t4001\t10\t100\t1\tLATE\tLevelled Late\tTT_Task\tTK_NotStart\t32\t32\t2024-07-23 08:00\t2024-07-26 17:00\tCS_MSOA\t2024-07-23 08:00',
    '%E',
  ].join('\r\n');
  const out = xerToP6XML(xer);
  assert.ok(out.text.includes('<EarlyStartDate>2024-07-23T08:00:00</EarlyStartDate>'));
  assert.ok(out.text.includes('<PrimaryConstraintType>Start On or After</PrimaryConstraintType>'));
  assert.ok(out.text.includes('<PrimaryConstraintDate>2024-07-23T08:00:00</PrimaryConstraintDate>'));
  assert.ok(out.text.includes('<Activity><ObjectId>4001</ObjectId><Id>LATE</Id>'));
  assert.ok(!out.text.includes('<Activity>\n'));
});

// ---------------------------------------------------------------------------
// 7. WASM Throughput Benchmark on Real Binary/Compute IO Workloads
// ---------------------------------------------------------------------------
const bigProject = {
  ...sampleProject,
  activities: Array.from({ length: 150 }, (_, i) => ({
    id: `A${String(i + 1).padStart(4, '0')}`,
    name: `Work Package Activity ${i + 1}`,
    dur: (i % 12) + 2,
    cal: 'STD',
    wbs: `W${(i % 8) + 1}`,
    status: i < 40 ? 'Complete' : i < 80 ? 'Active' : 'NotStart',
    pct: i < 40 ? 100 : i < 80 ? 50 : 0,
    remain: i < 40 ? 0 : 4,
    preds: i > 0 ? [{ id: `A${String(i).padStart(4, '0')}`, type: 'FS', lag: 0 }] : [],
    req: { CRANE: (i % 2) + 1 },
  })),
};
const bigCpm = {
  ES: Object.fromEntries(bigProject.activities.map((a, i) => [a.id, i * 2])),
  EF: Object.fromEntries(bigProject.activities.map((a, i) => [a.id, i * 2 + a.dur])),
  makespan: 320,
};
const bigCsv = strToU8(
  'Task,Start,End,Progress\n' +
    Array.from({ length: 200 }, (_, i) => `Task ${i + 1},2026-01-05,2026-01-20,${i % 100}`).join('\n'),
);
const bigRgba = new Uint8Array(200 * 100 * 4).fill(255);
for (let i = 0; i < bigRgba.length; i += 28) {
  bigRgba[i] = 10; bigRgba[i + 1] = 10; bigRgba[i + 2] = 10; bigRgba[i + 3] = 255;
}
const bigPptxModel = {
  ...samplePptxModel,
  sections: Array.from({ length: 8 }, (_, s) => ({
    heading: `Section ${s + 1}`,
    cols: ['ID', 'Name', 'Start', 'Finish', 'Float'],
    rows: Array.from({ length: 12 }, (_, r) => [`A${s * 12 + r}`, `Activity ${r}`, '2026-01-05', '2026-01-19', `${r}d`]),
    note: 'Automated weekly review slide',
  })),
};
const bigProgressXlsx = exportSiteProgressSheetXlsx(bigProject, bigCpm, '2026-01-05').bytes;

function benchSuite() {
  exportSiteProgressSheetXlsx(bigProject, bigCpm, '2026-01-05');
  parseSiteProgressSheetXlsx(bigProgressXlsx, bigProject, '2026-01-05');
  toPptx(bigPptxModel);
  const wb = csvToWorkbook(bigCsv);
  listWorkbookSheets(wb);
  despeckle(bigRgba, 200, 100);
  eotFromWorkbook(eotToWorkbook(sampleEotReg));
  benchmarkFromWorkbook(benchmarkToWorkbook(sampleBenchEntries));
}

benchSuite();
const ITERS = 5;
const tWasm0 = performance.now();
for (let i = 0; i < ITERS; i++) benchSuite();
const wasmMs = performance.now() - tWasm0;

console.log(`PARITY  ${passed}/${passed + failed} checks passed (${failed} failed)`);
console.log(`SPEED   WASM=${wasmMs.toFixed(2)} ms (${ITERS} iters across 150-act XLSX + 8-slide PPTX + 200-row CSV + 200x100 RGBA + EoT/Bench)`);

if (failed > 0) process.exit(1);
console.log('PASS  test-parity-rust-io-wasm.mjs');

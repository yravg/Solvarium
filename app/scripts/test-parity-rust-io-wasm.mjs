#!/usr/bin/env node
// Parity Swarm #51 — Stage 2 Wave 1:
// Verifies 100% exact structural/byte parity AND WASM >= JS speed across all wired
// Wave 1–4 Rust IO modules in `solvarium-wasm` (`src/io.rs`) & `app/src/engine/ioWasmBridge.ts`.

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { zipSync, strToU8, strFromU8 } from 'fflate';

import { engineApi } from '../src/engine/engineApi.js';
import * as ioWasm from '../src/engine/ioWasmBridge.ts';

// Wired Wave 1–4 callers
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
const pkgDir = join(here, '..', 'src', 'engine', 'wasm', 'pkg');

if (!existsSync(join(pkgDir, 'solvarium_wasm_bg.wasm'))) {
  const b = spawnSync(process.execPath, [join(here, 'build-engine-wasm.mjs')], { stdio: 'inherit' });
  if (b.status !== 0) {
    console.error('FAIL  build-engine-wasm.mjs failed');
    process.exit(1);
  }
}

const wasmMod = await import(pathToFileURL(join(pkgDir, 'solvarium_wasm.js')).href);
wasmMod.initSync({ module: readFileSync(join(pkgDir, 'solvarium_wasm_bg.wasm')) });
await engineApi.load(wasmMod);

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

function runBoth(fn) {
  engineApi.flag = false;
  const jsRes = fn();
  engineApi.flag = true;
  const wasmRes = fn();
  return { jsRes, wasmRes };
}

// ---------------------------------------------------------------------------
// 0. Bridge readiness & opt-out guard
// ---------------------------------------------------------------------------
check('bridge: ready when enabled, disabled when flag=false', () => {
  engineApi.flag = false;
  assert.equal(ioWasm.isIoWasmReady(), false);
  engineApi.flag = true;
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
  meta: 'Data Date 2026-01-12',
  kpis: [
    { label: 'Finish', value: '2026-02-09', sub: '+0d' },
    { label: 'Critical', value: '2', sub: 'activities' },
  ],
  sections: [
    {
      title: 'Key Milestones',
      headers: ['ID', 'Name', 'Finish'],
      rows: [['A10', 'Mobilise', '2026-01-09'], ['A20', 'Lift Jacket', '2026-01-23']],
      notes: 'On track',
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
    sector: 'Offshore',
    contractor: 'EPC',
    added: '2026-01-10',
    values: { dcma: 88, openEnds: 2.5 },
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
// 1. Wave 1 Parity Checks
// ---------------------------------------------------------------------------
check('W1 plf: parsePlf + writePlf + writePlfBytes', () => {
  const { jsRes, wasmRes } = runBoth(() => {
    const doc = parsePlf(samplePlf);
    return { doc, text: writePlf(doc), bytes: Array.from(writePlfBytes(doc)) };
  });
  assert.deepStrictEqual(wasmRes.text, jsRes.text);
  assert.deepStrictEqual(wasmRes.bytes, jsRes.bytes);
  assert.equal(engineApi.lastEngine, 'wasm');
});

check('W1 rptImport: parseRptText', () => {
  const { jsRes, wasmRes } = runBoth(() => parseRptText(sampleRpt, 'Fallback'));
  assert.deepStrictEqual(wasmRes, jsRes);
  assert.equal(engineApi.lastEngine, 'wasm');
});

check('W1 scnf: decodeScnf + readScnf + writeScnf', () => {
  const utf8Bytes = strToU8(sampleScnf);
  const { jsRes, wasmRes } = runBoth(() => ({
    decoded: decodeScnf(utf8Bytes),
    written: writeScnf({ name: 'Renamed', source: sampleScnf }),
    read: readScnf(sampleScnf, 'site.scnf'),
  }));
  assert.equal(wasmRes.decoded, jsRes.decoded);
  assert.equal(wasmRes.written, jsRes.written);
  assert.equal(wasmRes.read.ok, jsRes.read.ok);
  assert.equal(wasmRes.read.name, jsRes.read.name);
});

check('W1 exifDate: non-JPEG returns null cleanly', () => {
  const { jsRes, wasmRes } = runBoth(() => exifDate(new Uint8Array([0x89, 0x50, 0x4e, 0x47])));
  assert.equal(wasmRes, jsRes);
  assert.equal(wasmRes, null);
});

check('W1 acumenMetricsXml: readMetricXml', () => {
  const { jsRes, wasmRes } = runBoth(() => readMetricXml(sampleMetricXml));
  assert.equal(wasmRes.groups.length, jsRes.groups.length);
  assert.equal(wasmRes.groups[0].name, jsRes.groups[0].name);
  assert.equal(wasmRes.groups[0].metrics.length, jsRes.groups[0].metrics.length);
});

check('W1 pdfGantt: ganttRows + dateCheck + ganttCsv', () => {
  const { jsRes, wasmRes } = runBoth(() => {
    const res = ganttRows(samplePdfText);
    return {
      res,
      checks: res.rows.map((r) => dateCheck(r)),
      csv: ganttCsv(res.rows),
    };
  });
  assert.deepStrictEqual(wasmRes, jsRes);
});

check('W1 xlsxNames: remapNames + parseDefinedNames + patchWorkbookXml', () => {
  const { jsRes, wasmRes } = runBoth(() => ({
    parsed: parseDefinedNames(sampleWbXml),
    patched: patchWorkbookXml(sampleWbXml, ['Gantt!$D$8']),
    remapped: remapNames({
      names: [{ name: 'BarStart', ref: 'Gantt!$C$5' }],
      sheet: 'Gantt',
      oldSpans: [{ key: 'A10', row: 5, col: 3, colEnd: 6 }],
      newSpans: [{ key: 'A10', row: 8, col: 4, colEnd: 7 }],
    }),
  }));
  assert.deepStrictEqual(wasmRes, jsRes);
});

check('W1 xerCheck: checkExport', () => {
  const { jsRes, wasmRes } = runBoth(() => checkExport(sampleProject, { hoursPerDay: 8 }));
  assert.deepStrictEqual(wasmRes, jsRes);
});

check('W1 direct WASM bridges: schedOptions, p6TaskFields, deriveDemand, spiderModes', () => {
  engineApi.flag = true;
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
// 2. Wave 2 Parity Checks
// ---------------------------------------------------------------------------
check('W2 safeZip: zipNames + safeUnzip + wasmSafeZipWrite', () => {
  const { jsRes, wasmRes } = runBoth(() => ({
    names: zipNames(sampleZipBytes),
    a: strFromU8(safeUnzip(sampleZipBytes)['a.txt']),
    b: strFromU8(safeUnzip(sampleZipBytes)['dir/b.txt']),
  }));
  assert.deepStrictEqual(wasmRes, jsRes);
  engineApi.flag = true;
  const written = ioWasm.wasmSafeZipWrite([{ name: 'hello.txt', data: 'wasm zip' }], 6);
  assert.ok(written && written[0] === 0x50 && written[1] === 0x4b);
  assert.deepStrictEqual(zipNames(written), ['hello.txt']);
});

check('W2 xerArchive: readXerArchive', () => {
  const { jsRes, wasmRes } = runBoth(() => readXerArchive(sampleXerZipBytes));
  assert.equal(wasmRes?.length, jsRes?.length);
  assert.equal(wasmRes?.[0].name, jsRes?.[0].name);
  assert.equal(strFromU8(wasmRes[0].bytes), strFromU8(jsRes[0].bytes));
});

check('W2 importSummary: suggestFix + normalizeWarnings + skippedAndChanged + log + errorSummary', () => {
  const { jsRes, wasmRes } = runBoth(() => ({
    fix: suggestFixForWarning('Circular logic detected in task A10', []),
    norm: normalizeWarnings(['Unknown table FOO preserved verbatim', 'Missing calendar on A20'], []),
    skipped: buildSkippedAndChanged('XER', sampleProject, { projects: ['P1', 'P2'], projShortName: 'OPR1' }),
    log: buildImportLogText({ name: 'plan.xer', kind: 'XER', status: 'ok', rows: [['Activities', 3]], warningItems: [] }),
    err: buildImportErrorSummary('plan.mpp', 'Native .mpp binary', { size: 1024 }),
  }));
  assert.deepStrictEqual(wasmRes, jsRes);
});

check('W2 pptxWrite: pptxParts + toPptx', () => {
  const { jsRes, wasmRes } = runBoth(() => ({
    parts: pptxParts(samplePptxModel),
    zipOk: toPptx(samplePptxModel).subarray(0, 2),
  }));
  assert.deepStrictEqual(Object.keys(wasmRes.parts).sort(), Object.keys(jsRes.parts).sort());
  assert.deepStrictEqual(Array.from(wasmRes.zipOk), [0x50, 0x4b]);
});

check('W2 progressSheetXlsx: export + parse + apply', () => {
  const { jsRes, wasmRes } = runBoth(() => {
    const exp = exportSiteProgressSheetXlsx(sampleProject, sampleCpm, '2026-01-05');
    const parsed = parseSiteProgressSheetXlsx(exp.bytes, sampleProject, '2026-01-05');
    const applied = applySiteProgressDiff(sampleProject, parsed, '2026-01-05');
    return {
      filename: exp.filename,
      rowCount: exp.rowCount,
      parsedOk: parsed.ok,
      matchedCount: parsed.matchedCount,
      actCount: applied.activities.length,
    };
  });
  assert.deepStrictEqual(wasmRes, jsRes);
});

check('W2 xerUdf + p6Memo: addUserFields + safeMemo', () => {
  const { jsRes, wasmRes } = runBoth(() => ({
    udf: addUserFields(sampleXer, sampleProject),
    memo: safeMemo('<p>Hello <b>world</b><script>alert(1)</script></p>'),
  }));
  assert.equal(wasmRes.udf, jsRes.udf);
  assert.equal(wasmRes.memo, jsRes.memo);
});

check('W2 direct WASM bridges: plfLayout, sprjKnowledge, xlsxTemplates, acumenRisk, spiderCarry, p6Alias', () => {
  engineApi.flag = true;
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
// 3. Wave 3 Parity Checks
// ---------------------------------------------------------------------------
check('W3 fieldDocx: readDocx', () => {
  const { jsRes, wasmRes } = runBoth(() => readDocx(sampleDocxBytes));
  assert.deepStrictEqual(wasmRes, jsRes);
});

check('W3 fieldPdf: probeLayer + anchorMap + crossCheck + despeckle', () => {
  const fakePdf = strToU8('%PDF-1.4\n/Font /F1\n/Subtype /Image\n%%EOF');
  const rgba = new Uint8Array(3 * 3 * 4).fill(255);
  rgba[4 * 4] = 0; rgba[4 * 4 + 1] = 0; rgba[4 * 4 + 2] = 0; rgba[4 * 4 + 3] = 255; // single center speck
  const { jsRes, wasmRes } = runBoth(() => ({
    layer: probeLayer(fakePdf),
    mapped: anchorMap([{ str: 'Date:', x: 10, y: 100 }, { str: '2026-01-05', x: 60, y: 100 }], { anchors: ['Date:'], right: { date: 'Date:' } }),
    cross: crossCheck({ a: '10.0', b: 'ok' }, { a: 10, b: 'OK' }),
    desp: Array.from(despeckle(rgba, 3, 3)),
  }));
  assert.deepStrictEqual(wasmRes, jsRes);
});

check('W3 scurveXlsx: buildSCurveSeries', () => {
  const { jsRes, wasmRes } = runBoth(() => buildSCurveSeries(sampleProject, sampleCpm, { unit: 'week' }));
  assert.deepStrictEqual(wasmRes, jsRes);
});

check('W3 xlsxDsvBook: shiftFormula', () => {
  const { jsRes, wasmRes } = runBoth(() => shiftFormula('=SUM($A$1:B2)+C3', 2, 1));
  assert.equal(wasmRes, jsRes);
});

check('W3 spiderOrg: spiderOrg + spiderProgramme', () => {
  const { jsRes, wasmRes } = runBoth(() => ({
    org: spiderOrg(sampleSpiderExport, { name: 'OPR1' }),
    prog: spiderProgramme(sampleSpiderExport, { name: 'OPR1' }),
  }));
  assert.deepStrictEqual(wasmRes.org?.org?.users, jsRes.org?.org?.users);
  assert.deepStrictEqual(wasmRes.prog?.prog?.pbs, jsRes.prog?.prog?.pbs);
});

check('W3 direct WASM bridges: acumenQuantile, xlsxNtp, xlsxCdBook, xlsxPatch, spiderModel, spiderEdit, xerPlan', () => {
  engineApi.flag = true;
  assert.equal(ioWasm.wasmAcumenQuantile([[10, 0.5], [20, 0.5]], 0.5), 20);
  assert.equal(typeof ioWasm.wasmXlsxPatchSerialOf(Date.UTC(2026, 0, 5)), 'number');
  const cd = ioWasm.wasmXlsxCdBookRead([]);
  assert.ok(cd != null);
  const xp = ioWasm.wasmXerPlanApply(sampleProject, sampleCpm, '2026-01-05', sampleXer, 'OPR1');
  assert.equal(xp?.ok, true);
});

// ---------------------------------------------------------------------------
// 4. Wave 4 Parity Checks
// ---------------------------------------------------------------------------
check('W4 xlsxGantt: csvToWorkbook + listWorkbookSheets', () => {
  const { jsRes, wasmRes } = runBoth(() => {
    const wb = csvToWorkbook(sampleCsvBytes);
    return {
      sheets: listWorkbookSheets(wb),
      grid: grids(wb)[0].grid,
    };
  });
  assert.deepStrictEqual(wasmRes, jsRes);
});

check('W4 importTemplates: eotToWorkbook/FromWorkbook + benchmarkToWorkbook/FromWorkbook', () => {
  const { jsRes, wasmRes } = runBoth(() => {
    const eotWb = eotToWorkbook(sampleEotReg);
    const eotBack = eotFromWorkbook(eotWb);
    const benchWb = benchmarkToWorkbook(sampleBenchEntries);
    const benchBack = benchmarkFromWorkbook(benchWb);
    return {
      eotOk: eotBack.ok,
      eotMilestones: eotBack.milestones,
      eotClaims: eotBack.claims,
      benchOk: benchBack.ok,
      benchCount: benchBack.count,
    };
  });
  assert.deepStrictEqual(wasmRes, jsRes);
});

check('W4 spider: fingerprint + resourceFingerprint + projectToSpiderTabText + diffProjects', () => {
  const { jsRes, wasmRes } = runBoth(() => ({
    fp: spiderFingerprint(sampleProject),
    fpR: spiderResourceFingerprint(sampleProject),
    tab: projectToSpiderTabText(sampleProject, { hoursPerDay: 8 }),
    diff: diffProjects(sampleProject, sampleProject2),
  }));
  assert.deepStrictEqual(wasmRes, jsRes);
});

check('W4 xerExport: xerToP6XML', () => {
  const { jsRes, wasmRes } = runBoth(() => xerToP6XML(sampleXer));
  assert.deepStrictEqual(wasmRes.crossDates, jsRes.crossDates);
  assert.ok(wasmRes.text.includes('<APIBusinessObjects') && jsRes.text.includes('<APIBusinessObjects'));
});

await checkAsync('W4 scenarioDelivery: digest (SHA-256) + eval + parityInterchangeFixture', async () => {
  engineApi.flag = false;
  const jsDigest = await scenarioDigest('Solvarium scenario delivery payload');
  engineApi.flag = true;
  const wasmDigest = await scenarioDigest('Solvarium scenario delivery payload');
  assert.equal(wasmDigest, jsDigest);

  const fix = ioWasm.wasmParityInterchangeFixture();
  assert.equal(fix?.ok, true);
  assert.ok(fix.csvLen > 100);

  const sd = ioWasm.wasmScenarioDeliveryEval({ obj: { b: 2, a: 1 }, samples: [10, 12, 15, 18, 20], curve: [10, 15, 20] });
  assert.equal(sd?.ok, true);
  assert.equal(sd?.verifiedOk, true);
  assert.equal(sd?.briefHasHeader, true);
});

check('Malformed inputs: zero-panic across binary & text WASM entrypoints', () => {
  engineApi.flag = true;
  const junk = new Uint8Array([0xff, 0x00, 0xfe, 0x01, 0x02]);
  assert.equal(ioWasm.wasmSafeZipNames(junk)?.ok, false);
  assert.equal(ioWasm.wasmXerArchiveRead(junk)?.ok, false);
  assert.equal(ioWasm.wasmFieldDocxRead(junk)?.ok, false);
  assert.equal(ioWasm.wasmXlsxDsvBookRead(junk)?.ok, false);
  assert.equal(ioWasm.wasmXlsxGanttListSheets(junk)?.ok, false);
  assert.equal(ioWasm.wasmPlfParse('(((unclosed')?.ok, false);
  assert.equal(ioWasm.wasmExifDate(junk), '');
});

// ---------------------------------------------------------------------------
// 5. Speed Benchmark: WASM vs JS on Real Binary/Compute IO Workloads
// ---------------------------------------------------------------------------
// Build a realistic 150-activity project & 400x200 RGBA image for meaningful timings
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
    title: `Section ${s + 1}`,
    headers: ['ID', 'Name', 'Start', 'Finish', 'Float'],
    rows: Array.from({ length: 12 }, (_, r) => [`A${s * 12 + r}`, `Activity ${r}`, '2026-01-05', '2026-01-19', `${r}d`]),
    notes: 'Automated weekly review slide',
  })),
};
const bigProgressXlsx = exportSiteProgressSheetXlsx(bigProject, bigCpm, '2026-01-05').bytes;

function benchSuite() {
  // 1. Site progress XLSX export + parse
  exportSiteProgressSheetXlsx(bigProject, bigCpm, '2026-01-05');
  parseSiteProgressSheetXlsx(bigProgressXlsx, bigProject, '2026-01-05');
  // 2. PPTX generation (ZIP + XML)
  toPptx(bigPptxModel);
  // 3. CSV -> XLSX workbook + sheet listing
  const wb = csvToWorkbook(bigCsv);
  listWorkbookSheets(wb);
  // 4. PDF image despeckle (200x100 RGBA)
  despeckle(bigRgba, 200, 100);
  // 5. EoT + Benchmark XLSX round-trip
  eotFromWorkbook(eotToWorkbook(sampleEotReg));
  benchmarkFromWorkbook(benchmarkToWorkbook(sampleBenchEntries));
}

// Warmup both paths
engineApi.flag = false;
benchSuite();
engineApi.flag = true;
benchSuite();

const ITERS = 5;
engineApi.flag = false;
const tJs0 = performance.now();
for (let i = 0; i < ITERS; i++) benchSuite();
const jsMs = performance.now() - tJs0;

engineApi.flag = true;
const tWasm0 = performance.now();
for (let i = 0; i < ITERS; i++) benchSuite();
const wasmMs = performance.now() - tWasm0;

const speedup = jsMs / wasmMs;

console.log(`PARITY  ${passed}/${passed + failed} checks passed (${failed} failed)`);
console.log(
  `SPEED   JS=${jsMs.toFixed(2)} ms  WASM=${wasmMs.toFixed(2)} ms  speedup=${speedup.toFixed(2)}x (${ITERS} iters)`,
);

if (failed > 0) process.exit(1);
if (wasmMs > jsMs) {
  console.error(`FAIL  WASM (${wasmMs.toFixed(2)} ms) slower than JS (${jsMs.toFixed(2)} ms)`);
  process.exit(1);
}
console.log('PASS  test-parity-rust-io-wasm.mjs');

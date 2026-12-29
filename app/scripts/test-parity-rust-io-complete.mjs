#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

import { parsePlf, writePlf, writePlfBytes } from '../src/io/plf.ts';
import { parseRptText } from '../src/io/rptImport.ts';
import { decodeScnf, readScnf, writeScnf } from '../src/io/scnf.ts';
import { importModes } from '../src/io/spiderModes.ts';
import { exifDate } from '../src/io/exifDate.ts';
import { readMetricXml } from '../src/io/acumenMetricsXml.ts';
import { ganttRows, dateCheck, ganttCsv } from '../src/io/pdfGantt.ts';
import { remapNames, parseDefinedNames, patchWorkbookXml } from '../src/io/xlsxNames.ts';
import { projectSelection, readSchedOptions, xerVersionInfo } from '../src/io/schedOptions.ts';
import { durCode, durXml, pctCode, pctXml, fieldsFromRow, taskPatch } from '../src/io/p6TaskFields.ts';
import { deriveDemand } from '../src/io/assignments.ts';
import { checkExport } from '../src/io/xerCheck.ts';
import { parseXER } from '../src/io/xer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const ENGINE_DIR = path.join(REPO_ROOT, 'engine-rs');
const CLI_BIN = path.join(
  ENGINE_DIR,
  'target',
  'release',
  'examples',
  process.platform === 'win32' ? 'io_parity_cli.exe' : 'io_parity_cli',
);

if (!fs.existsSync(CLI_BIN)) {
  execFileSync('cargo', ['build', '--release', '-p', 'solvarium-io', '--example', 'io_parity_cli', '--quiet'], {
    cwd: ENGINE_DIR,
    stdio: 'inherit',
  });
}

function runRustBatch(requests) {
  const t0 = performance.now();
  const proc = spawnSync(CLI_BIN, [], {
    input: JSON.stringify(requests),
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  const elapsedMs = performance.now() - t0;
  if (proc.status !== 0) {
    throw new Error(`io_parity_cli failed (${proc.status}): ${proc.stderr}`);
  }
  return { results: JSON.parse(proc.stdout), elapsedMs };
}

function buildExifJpeg(dateStr, littleEndian = true) {
  const tiff = [];
  const pushU16 = (v) => (littleEndian ? tiff.push(v & 0xff, (v >> 8) & 0xff) : tiff.push((v >> 8) & 0xff, v & 0xff));
  const pushU32 = (v) =>
    littleEndian
      ? tiff.push(v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff)
      : tiff.push((v >>> 24) & 0xff, (v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff);
  tiff.push(...(littleEndian ? [0x49, 0x49] : [0x4d, 0x4d]));
  pushU16(42);
  pushU32(8);
  pushU16(1);
  pushU16(0x0132);
  pushU16(2);
  pushU32(dateStr.length + 1);
  pushU32(26);
  pushU32(0);
  for (const ch of dateStr) tiff.push(ch.charCodeAt(0));
  tiff.push(0);
  const segLen = 2 + 6 + tiff.length;
  return [0xff, 0xd8, 0xff, 0xe1, (segLen >> 8) & 0xff, segLen & 0xff, 0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
}

const SAMPLE_XER = [
  'ERMHDR\t20.12\t2026-12-29\tProject\tadmin\tOracle\tPMDB\tProject Management\tUSD',
  '%T\tPROJECT',
  '%F\tproj_id\tproj_short_name\texport_flag\tplan_start_date\tplan_end_date\tcritical_path_type\tcritical_drtn_hr_cnt',
  '%R\t100\tBRIDGE\tY\t2027-01-04 08:00\t2027-02-01 17:00\tCT_TotFloat\t8',
  '%R\t200\tSTUB\tN\t2027-01-04 08:00\t\tCT_TotFloat\t0',
  '%T\tSCHEDOPTIONS',
  '%F\tproj_id\tsched_retained_logic\tsched_progress_override\tsched_calendar_on_relationship_lag\tsched_float_type\tsched_open_critical_flag\tsched_outer_depend_type\tsched_use_project_end_date_for_float\tenable_multiple_longest_path_calc\tsched_lag_early_start_flag\tsched_use_expect_end_flag',
  '%R\t100\tY\tN\trcal_Successor\tFT_Smallest\tY\tSD_Both\tY\tY\tN\tY',
  '%T\tTASK',
  '%F\ttask_id\tproj_id\ttask_code\ttask_name',
  '%R\t1001\t100\tA100\tMobilise',
  '%R\t1002\t100\tA200\tExcavate',
  '%E',
  '',
].join('\r\n');

const SAMPLE_PLF = '(0||Layout(Name|Classic\\7CGantt|Version|1)((1||Columns(Width|120)())))\0\r\n';
const SAMPLE_PLF_CP1252 = [
  ...Buffer.from('(0||R(Sym|'),
  0x80,
  ...Buffer.from(')())\r\n'),
];
const SAMPLE_RPT_TEXT =
  'REPORT_NAME = Weekly Lookahead\nSUBJECT_AREA = TASK\nCOLUMNS = task_code, task_name, target_drtn_hr_cnt, total_float_hr_cnt\nGROUP_BY = wbs\nSORT_BY = es\nFILTER = tf <= 10\n';
const SAMPLE_RPT_JSON = JSON.stringify({
  name: 'Exec Summary',
  area: 'TASK',
  columns: ['id', 'name', 'es', 'ef'],
  groupBy: 'wbs',
  sortBy: 'es',
  filter: 'tf <= 0',
});
const SAMPLE_SCNF =
  '<Version>2</Version><ConfName>Mode 050 Resources</ConfName><Project><GantAct><Columns2>Name 180 -1 Code 90 -1 </Columns2><ScaleUnit>3600</ScaleUnit><ScaleBegin>1700000000</ScaleBegin><ScaleEnd>1705000000</ScaleEnd><Diags><Diag><ObjName>Crew Hours</ObjName><Style>64</Style><MainObjType>2181038080</MainObjType><MainObjIsMain>1</MainObjIsMain><Graph><Source>P Resource:R1,Field:WorkLoadSum,Name:Crew,Color:255</Source></Graph></Diag></Diags></GantAct></Project>';
const SAMPLE_METRIC_XML = `<?xml version="1.0" encoding="UTF-8"?>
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
const SAMPLE_PDF_GANTT =
  '[page 1]\nA100 Site Mobilisation 5d 04-Jan-2027 08-Jan-2027\nA200 Foundation Pour 10d 11-Jan-2027 15-Jan-2027\n[page 2]\nA300 Steel Erection 3 18/01/2027 20/01/2027\n';
const SAMPLE_REMAP = {
  names: [
    { name: 'Start_A10', ref: "'Master Gantt'!$E$10" },
    { name: 'Missing_Bar', ref: "'Master Gantt'!$G$12" },
    { name: 'Other_Sheet', ref: 'Summary!$A$1' },
  ],
  sheet: 'Master Gantt',
  oldSpans: [
    { key: 'A10', row: 10, col: 5, colEnd: 8 },
    { key: 'A99', row: 12, col: 7, colEnd: 9 },
  ],
  newSpans: [{ key: 'A10', row: 11, col: 6, colEnd: 9 }],
};
const SAMPLE_WB_XML =
  '<workbook><sheets/><definedNames><definedName name="Start_A10" localSheetId="0">\'Master Gantt\'!$E$10</definedName></definedNames></workbook>';
const SAMPLE_EXIF_LE = buildExifJpeg('2026:12:29 10:15:00', true);
const SAMPLE_EXIF_BE = buildExifJpeg('2027:03:14 08:30:00', false);
const SAMPLE_P6_ROW = {
  task_type: 'TT_Task',
  duration_type: 'DT_FixedDrtn',
  complete_pct_type: 'CP_Phys',
  phys_complete_pct: '37.5',
  expect_end_date: '12',
  suspend_date: '4',
  resume_date: '6',
};
const SAMPLE_P6_ACT = {
  p6Type: 'TT_Task',
  durType: 'DT_FixedDrtn',
  pctType: 'CP_Phys',
  phys: 37.5,
  expFinish: 15,
};
const SAMPLE_ASSIGNMENTS = [
  { rsrc: 'CRANE', unitsPerDay: 1.5, actual: 4.0 },
  { rsrc: 'CRANE', unitsPerDay: 0.25, actual: 2.5 },
  { rsrc: 'WELDER', unitsPerDay: 3.0, actual: 0 },
];
const SAMPLE_EXPORT_PROJECT = {
  activities: [
    { id: 'A1', name: 'Start', dur: 5, cal: 'STD', preds: [{ id: 'A2', type: 'FS', lag: 0 }], req: { R1: 1 } },
    {
      id: 'A2',
      name: 'Loop\tBack',
      dur: 3.1,
      cal: 'MISSING_CAL',
      preds: [{ id: 'A1', type: 'FS', lag: 0 }, { id: 'NOPE', type: 'BAD', lag: 0.1 }],
      req: { MISSING_R: 2 },
    },
  ],
  calendars: { STD: {} },
  resources: [{ id: 'R1' }],
};

const requests = [
  { op: 'plf_roundtrip', payload: { text: SAMPLE_PLF } },
  { op: 'plf_bytes_roundtrip', payload: { bytes: SAMPLE_PLF_CP1252 } },
  { op: 'plf_roundtrip', payload: { text: '(((unclosed' } },
  { op: 'rpt_parse', payload: { text: SAMPLE_RPT_TEXT, fallback: 'Fallback' } },
  { op: 'rpt_parse', payload: { text: SAMPLE_RPT_JSON, fallback: 'Fallback' } },
  { op: 'rpt_parse', payload: { text: '', fallback: 'Fallback' } },
  { op: 'scnf_read', payload: { text: SAMPLE_SCNF, fileName: 'crew.scnf' } },
  { op: 'scnf_write', payload: { name: 'Renamed', source: SAMPLE_SCNF } },
  { op: 'scnf_decode', payload: { bytes: [0xff, 0xfe, 0x3c, 0x00, 0x41, 0x00, 0x3e, 0x00] } },
  { op: 'spider_modes', payload: { rows: [{ Code: 'M1', Name: 'Mode 050 Resources', Source: SAMPLE_SCNF }] } },
  { op: 'exif_date', payload: { bytes: SAMPLE_EXIF_LE } },
  { op: 'exif_date', payload: { bytes: SAMPLE_EXIF_BE } },
  { op: 'exif_date', payload: { bytes: [0x89, 0x50, 0x4e, 0x47] } },
  { op: 'acumen_metrics_xml', payload: { text: SAMPLE_METRIC_XML } },
  { op: 'acumen_metrics_xml', payload: { text: '<MetricLibrary version="99"/>' } },
  { op: 'pdf_gantt', payload: { text: SAMPLE_PDF_GANTT } },
  { op: 'xlsx_names_remap', payload: SAMPLE_REMAP },
  { op: 'xlsx_names_xml', payload: { wb: SAMPLE_WB_XML, refs: ["'Master Gantt'!$F$11"] } },
  { op: 'xer_sched_options', payload: { xer: SAMPLE_XER } },
  {
    op: 'p6_task_fields',
    payload: {
      row: SAMPLE_P6_ROW,
      act: SAMPLE_P6_ACT,
      durLabel: 'Fixed Duration & Units',
      durCode: 'DT_FixedDrtn',
      pctLabel: 'Physical',
      pctCode: 'CP_Phys',
    },
  },
  { op: 'derive_demand', payload: { rows: SAMPLE_ASSIGNMENTS } },
  { op: 'xer_check_export', payload: { project: SAMPLE_EXPORT_PROJECT, hoursPerDay: 8 } },
];

const jsT0 = performance.now();
const jsResults = {
  plfStr: (() => {
    const d = parsePlf(SAMPLE_PLF);
    return { ok: !('error' in d), written: writePlf(d) };
  })(),
  plfCp: (() => {
    const d = parsePlf(new Uint8Array(SAMPLE_PLF_CP1252));
    return { ok: !('error' in d), writtenBytes: Array.from(writePlfBytes(d)) };
  })(),
  plfBad: parsePlf('(((unclosed'),
  rptText: parseRptText(SAMPLE_RPT_TEXT, 'Fallback'),
  rptJson: parseRptText(SAMPLE_RPT_JSON, 'Fallback'),
  rptEmpty: parseRptText('', 'Fallback'),
  scnfRead: readScnf(SAMPLE_SCNF, 'crew.scnf'),
  scnfWrite: writeScnf({ name: 'Renamed', source: SAMPLE_SCNF }),
  scnfDecode: decodeScnf(new Uint8Array([0xff, 0xfe, 0x3c, 0x00, 0x41, 0x00, 0x3e, 0x00])),
  spiderModes: importModes([{ Code: 'M1', Name: 'Mode 050 Resources', Source: SAMPLE_SCNF }]),
  exifLe: exifDate(new Uint8Array(SAMPLE_EXIF_LE)),
  exifBe: exifDate(new Uint8Array(SAMPLE_EXIF_BE)),
  exifPng: exifDate(new Uint8Array([0x89, 0x50, 0x4e, 0x47])),
  metricOk: readMetricXml(SAMPLE_METRIC_XML),
  metricBad: (() => {
    try {
      readMetricXml('<MetricLibrary version="99"/>');
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  })(),
  pdfGantt: (() => {
    const res = ganttRows(SAMPLE_PDF_GANTT);
    return { rows: res.rows, pages: res.pages, checks: res.rows.map(dateCheck), csv: ganttCsv(res.rows) };
  })(),
  xlsxRemap: remapNames(SAMPLE_REMAP),
  xlsxXml: {
    parsed: parseDefinedNames(SAMPLE_WB_XML),
    patched: patchWorkbookXml(SAMPLE_WB_XML, ["'Master Gantt'!$F$11"]),
  },
  xerSo: (() => {
    const px = parseXER(SAMPLE_XER);
    return {
      selection: projectSelection(px, null),
      schedOptions: readSchedOptions(px, null),
      versionInfo: xerVersionInfo(px.header),
    };
  })(),
  p6TaskFields: {
    durCode: durCode('Fixed Duration & Units'),
    durXml: durXml('DT_FixedDrtn'),
    pctCode: pctCode('Physical'),
    pctXml: pctXml('CP_Phys'),
    fields: fieldsFromRow(SAMPLE_P6_ROW, (s) => (Number.isFinite(Number(s)) ? Number(s) : null)),
    patch: taskPatch(SAMPLE_P6_ACT, SAMPLE_P6_ROW),
  },
  demand: deriveDemand(SAMPLE_ASSIGNMENTS),
  xerCheck: checkExport(SAMPLE_EXPORT_PROJECT, { hoursPerDay: 8 }),
};
const jsElapsedMs = performance.now() - jsT0;

const { results: rs, elapsedMs: rsElapsedMs } = runRustBatch(requests);

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
}

check('plf_utf8_roundtrip', () => {
  assert.equal(rs[0].ok, jsResults.plfStr.ok);
  assert.equal(rs[0].written, jsResults.plfStr.written);
});
check('plf_cp1252_roundtrip', () => {
  assert.equal(rs[1].ok, jsResults.plfCp.ok);
  assert.deepEqual(rs[1].writtenBytes, jsResults.plfCp.writtenBytes);
});
check('plf_malformed_error', () => {
  assert.equal(rs[2].ok, false);
  assert.equal('error' in jsResults.plfBad, true);
});
check('rpt_text_parse', () => assert.deepEqual(rs[3], jsResults.rptText));
check('rpt_json_parse', () => assert.deepEqual(rs[4], jsResults.rptJson));
check('rpt_empty_error', () => assert.deepEqual(rs[5], jsResults.rptEmpty));
check('scnf_read_parity', () => assert.deepEqual(rs[6], jsResults.scnfRead));
check('scnf_write_parity', () => assert.equal(rs[7].text, jsResults.scnfWrite));
check('scnf_utf16le_decode', () => assert.equal(rs[8].text, jsResults.scnfDecode));
check('spider_modes_parity', () => assert.deepEqual(rs[9], jsResults.spiderModes));
check('exif_le_date', () => assert.equal(rs[10].date, jsResults.exifLe));
check('exif_be_date', () => assert.equal(rs[11].date, jsResults.exifBe));
check('exif_non_jpeg_null', () => assert.equal(rs[12].date, jsResults.exifPng));
check('acumen_metrics_xml_ok', () => {
  assert.equal(rs[13].ok, true);
  assert.deepEqual(rs[13].library, jsResults.metricOk);
});
check('acumen_metrics_xml_bad', () => {
  assert.equal(rs[14].ok, false);
  assert.equal(jsResults.metricBad.ok, false);
});
check('pdf_gantt_rows_checks_csv', () => assert.deepEqual(rs[15], jsResults.pdfGantt));
check('xlsx_names_remap', () => assert.deepEqual(rs[16], jsResults.xlsxRemap));
check('xlsx_names_xml', () => assert.deepEqual(rs[17], jsResults.xlsxXml));
check('xer_sched_options_parity', () => {
  assert.equal(rs[18].ok, true);
  assert.deepEqual(rs[18].selection.tasksBy, jsResults.xerSo.selection.tasksBy);
  assert.equal(rs[18].selection.proj.proj_id, jsResults.xerSo.selection.proj.proj_id);
  assert.equal(rs[18].selection.subjects.length, jsResults.xerSo.selection.subjects.length);
  assert.equal(rs[18].selection.stubs.length, jsResults.xerSo.selection.stubs.length);
  assert.deepEqual(rs[18].schedOptions.opts, jsResults.xerSo.schedOptions.opts);
  assert.deepEqual(rs[18].schedOptions.rows, jsResults.xerSo.schedOptions.rows);
  assert.deepEqual(rs[18].versionInfo, jsResults.xerSo.versionInfo);
});
check('p6_task_fields_parity', () => assert.deepEqual(rs[19], jsResults.p6TaskFields));
check('derive_demand_parity', () => assert.deepEqual(rs[20], jsResults.demand));
check('xer_check_export_parity', () => {
  assert.deepEqual(rs[21].carries, jsResults.xerCheck.carries);
  assert.equal(rs[21].ok, jsResults.xerCheck.ok);
  assert.deepEqual(
    rs[21].errors.map((e) => e.code).sort(),
    jsResults.xerCheck.errors.map((e) => e.code).sort(),
  );
  assert.deepEqual(rs[21].warnings, jsResults.xerCheck.warnings);
});

console.log(
  `PASS test-parity-rust-io-complete: ${passed}/${passed} checks matched (JS ref ${jsElapsedMs.toFixed(2)} ms, Rust CLI batch ${rsElapsedMs.toFixed(2)} ms including process spawn)`,
);

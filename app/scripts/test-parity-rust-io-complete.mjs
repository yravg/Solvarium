#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { isIoWasmReady } from '../src/engine/ioWasmBridge.ts';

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
// Wave 2 JS/TS reference imports (read-only)
import { zipNames, safeUnzip } from '../src/io/safeZip.ts';
import { readXerArchive } from '../src/io/xerArchive.ts';
import {
  layoutFromPlf,
  barSettingsFromPlf,
  timescaleSettingsFromPlf,
  layoutPatchFromPlf,
  plfFromLayout,
  applyActivityDetails,
} from '../src/io/plfLayout.ts';
import { readAfwMetrics, readRiskOutputs } from '../src/io/afw.ts';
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
import { normHeader, cellSerial, headerFingerprint } from '../src/io/xlsxTemplates.ts';
import {
  shapeOf,
  parseUncertaintyTemplate,
  parseEventTemplate,
  scoreColor,
  impactRange,
  probRange,
  riskScore,
  durText,
  sniffAcumen,
} from '../src/io/acumenRisk.ts';
import sprjKnowledge from '../src/io/sprjKnowledge.ts';
import { buildSpiderCarry, spiderFromSource, carriedAttributes } from '../src/io/spiderCarry.ts';
import { addUserFields } from '../src/io/xerUdf.ts';
import { safeMemo, applyW4Import } from '../src/io/p6Memo.ts';
import { applyP6Aliases } from '../src/io/p6Alias.ts';
// Wave 3 JS/TS reference imports (read-only)
import { quantile, importAcumen } from '../src/io/acumenImport.ts';
import { readDocx, momFromDocx, diffItems } from '../src/io/fieldDocx.ts';
import {
  probeLayer,
  readSignatures,
  anchorMap,
  crossCheck,
  grade,
  ocrPlan,
  inkOf,
  rectOf,
  despeckle,
} from '../src/io/fieldPdf.ts';
import {
  openWorkbook,
  readPobSheets,
  writeRoster,
  profileFor,
  mapTemplate,
  runningTotals,
  normUnits,
} from '../src/io/fieldXlsx.ts';
import { buildSCurveSeries, exportSCurveXlsx, exportEarnedHoursXlsx } from '../src/io/scurveXlsx.ts';
import { evalNtp, traceNtp, ntpDependents, ntpSheetCells, writeCachedValues } from '../src/io/xlsxNtp.ts';
import { readCdBook } from '../src/io/xlsxCdBook.ts';
import { shiftFormula, readDsvBook } from '../src/io/xlsxDsvBook.ts';
import { serialOf, patchXlsx, bookToXlsx, logRowsOp } from '../src/io/xlsxPatch.ts';
import { spiderOrg, spiderProgramme } from '../src/io/spiderOrg.ts';
import { spiderModelExt, SPIDER_IMPORT_MAP } from '../src/io/spiderModel.ts';
import { syncSpiderSource } from '../src/io/spiderEdit.ts';
import { shortName, dayPlan, applyPlan, planDiffs } from '../src/io/xerPlan.ts';
// Wave 4 JS/TS reference imports (read-only)
import {
  unxml,
  xml as xmlEsc,
  colToIdx,
  idxToCol,
  serialToIso,
  isoToSerial,
  addDays,
  daysBetween,
  parseTextDate as ganttParseTextDate,
  slug as ganttSlug,
  applyTint,
  csvToWorkbook,
  listWorkbookSheets,
} from '../src/io/xlsxGantt.js';
import {
  grids as tmplGrids,
  eotToWorkbook,
  eotFromWorkbook,
  benchmarkToWorkbook,
  benchmarkFromWorkbook,
} from '../src/io/importTemplates.ts';
import {
  parseSpiderDate,
  formatSpiderDate,
  addSpiderPeriod,
  intersectShifts,
  readSpiderCalendarModel,
  reduceSpiderSource,
  spiderFingerprint,
  spiderResourceFingerprint,
  spiderLoad,
  spiderVarMin,
  spiderVariableLoad,
  spiderStaleExport,
  repairSpiderText,
  projectToSpiderTabText,
  diffProjects as spiderDiffProjects,
} from '../src/io/spider.js';
import { provenance, changeNote, xerToP6XML } from '../src/io/xerExport.ts';
import { buildRichInterchangeFixture } from '../src/io/parityInterchangeAudit.ts';
import { stable as scenarioStable } from '../src/io/scenarioDelivery/model.ts';
import { digest as scenarioDigest } from '../src/io/scenarioDelivery/pack.ts';
import { briefFor as scenarioBriefFor } from '../src/io/scenarioDelivery/pages.ts';
import { makeCalendar } from '../src/engine/engine.js';
import { zipSync, strToU8, strFromU8 } from 'fflate';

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

// Wave 2 fixtures
const W2_PLF_LAYOUT =
  '(0||ViewSettings(view_name|Classic WBS)(' +
  '(0||TaskView()(' +
  '(0||Columns()((0||task_code(width|110|column_title|Activity ID)())(0||task_name(width|240|column_title|Activity Name)())(0||custom_col(width|90|column_title|Custom)())))' +
  '(0||GroupSortBy(show_group_totals|Y)((0||GroupBys()((0||Item1(join_path|PROJWBS|show_code_value|B)())))(0||SortBys()((0||Item1(source_field|start_date|sort_type|ASC)())))))' +
  '))' +
  '(0||DateRange(major_date_unit|M|minor_date_unit|W)())' +
  '(0||Settings(active_tab|tbsTaskPred|show_bottom|Y)())' +
  '(0||TaskTabs()((0||tbsGeneral(width|80)())(0||tbsTaskPred(width|90)())))' +
  '(0||TaskPredColumns()((0||task_code(width|95|column_title|Pred ID)())))' +
  '))\r\n';

const W2_AFW_BYTES = (() => {
  const b = [];
  const pushM = (name) => {
    const l = name.length * 2;
    b.push(l & 0xff, (l >> 8) & 0xff, (l >> 16) & 0xff);
    for (let i = 0; i < name.length; i++) b.push(name.charCodeAt(i), 0);
  };
  const pushS = (id, s) => {
    b.push(2, id & 0xff, (id >> 8) & 0xff, (id >> 16) & 0xff, (id >>> 24) & 0xff);
    const l = s.length * 2;
    b.push(l & 0xff, (l >> 8) & 0xff, (l >> 16) & 0xff);
    for (let i = 0; i < s.length; i++) b.push(s.charCodeAt(i) & 0xff, s.charCodeAt(i) >> 8);
  };
  pushM('AdvancedPrimaryFormula');
  b.push(1);
  pushM('Formula');
  pushS(1, 'COUNT');
  pushM('Name');
  pushS(2, 'Missing Logic');
  pushM('Weight');
  b.push(10, 0, 0, 0);
  pushM('Name');
  pushS(3, 'DCMA');
  return b;
})();

const W2_RISK_OUTPUTS = (() => {
  const s1 = 44n;
  const s2 = 44n + 4n + 18n;
  const s3 = s2 + 4n + 4n + 8n;
  const buf = new ArrayBuffer(Number(s3) + 8);
  const dv = new DataView(buf);
  dv.setUint32(0, 3, true);
  dv.setBigUint64(12, s1, true);
  dv.setBigUint64(24, s2, true);
  dv.setBigUint64(36, s3, true);
  dv.setUint32(44, 2, true);
  dv.setUint32(48, 0, true);
  dv.setUint32(52, 0, true);
  dv.setUint8(56, 1);
  dv.setUint32(57, 0, true);
  dv.setUint32(61, 1, true);
  dv.setUint8(65, 0);
  dv.setUint32(Number(s2), 1, true);
  dv.setUint32(Number(s2) + 4, 1, true);
  dv.setUint32(Number(s2) + 8, 7, true);
  dv.setInt32(Number(s2) + 12, -120, true);
  dv.setUint32(Number(s3), 1, true);
  dv.setUint32(Number(s3) + 4, 0, true);
  return Array.from(new Uint8Array(buf));
})();

const W2_PPTX_MODEL = {
  title: 'Executive Schedule Brief',
  subtitle: 'Data Date 2027-01-04',
  sections: [
    {
      heading: 'DCMA 14 Summary',
      note: 'All checks passed',
      kpis: [
        { label: 'Score', value: '94%' },
        { label: 'Activities', value: 120 },
      ],
      cols: ['Check', 'Count'],
      rows: [
        ['Missing Logic', 0],
        ['High Float', 3],
      ],
      bullets: ['Critical path unchanged', 'No negative float'],
      image: { alt: 'S-Curve chart' },
    },
  ],
};

const W2_PROGRESS_PROJ = {
  code: 'BRG1',
  name: 'Bridge Package',
  dataDate: 0,
  activities: [
    { id: 'A10', name: 'Mobilise', wbs: '1.1', dur: 5, pct: 0, status: 'Not Started' },
    { id: 'A20', name: 'Excavate', wbs: '1.2', dur: 8, pct: 25, status: 'In Progress', remDur: 6 },
  ],
};
const W2_PROGRESS_MODIFIED_PROJ = {
  ...W2_PROGRESS_PROJ,
  activities: [
    { id: 'A10', name: 'Mobilise', wbs: '1.1', dur: 5, pct: 100, status: 'Complete', actualStartISO: '2026-01-05', actualFinishISO: '2026-01-09', remDur: 0, siteNotes: 'Done' },
    { id: 'A20', name: 'Excavate', wbs: '1.2', dur: 8, pct: 50, status: 'In Progress', remDur: 4, siteNotes: 'On track' },
  ],
};
const W2_PROGRESS_XLSX_MOD = Array.from(exportSiteProgressSheetXlsx(W2_PROGRESS_MODIFIED_PROJ, null, '2026-01-05').bytes);

const W2_UNCERTAINTY_XML =
  '<RiskDistributionTemplate><Size>1</Size><TemplatedRiskDistribution><Index>0</Index><Name>Moderate</Name><Type>BetaPert</Type><Min>90</Min><Mode>100</Mode><Max>120</Max></TemplatedRiskDistribution></RiskDistributionTemplate>';
const W2_EVENT_XML =
  '<RiskEventTemplate><RiskImpact><Name>Schedule</Name><Type>Schedule</Type><IsRelative>false</IsRelative><ImpactCell><Index>0</Index><ImpactName>Low</ImpactName><Value>40</Value></ImpactCell><ImpactCell><Index>1</Index><ImpactName>Medium</ImpactName><Value>60</Value></ImpactCell></RiskImpact><ImpactRanges><string>Low</string><string>Medium</string></ImpactRanges><RiskProbabilityImpact><Name>Likely</Name><MinValue>0.5</MinValue><MaxValue>0.75</MaxValue><ProbabilityImpactCell><ImpactName>Low</ImpactName><Value>6</Value></ProbabilityImpactCell><ProbabilityImpactCell><ImpactName>Medium</ImpactName><Value>12</Value></ProbabilityImpactCell></RiskProbabilityImpact></RiskEventTemplate>';

const W2_XER_ZIP = Array.from(
  zipSync({
    '__MACOSX/._skip.xer': strToU8('junk'),
    'sub/bridge.xer': strToU8(SAMPLE_XER),
    'readme.txt': strToU8('hi'),
  }),
);

const W2_SPIDER_SP = {
  project: { Code: 'P1', ExtraMeta: 'keep' },
  activities: [
    { Code: 'A1', Name: 'Dig', VolPlan: 100, Alap: 'ALAP', CustomCol: 'X' },
  ],
  customTable: [{ k: 1 }],
};
const W2_SPIDER_KEEP = { activities: ['Code', 'Name'] };
const W2_SPIDER_REDUCED = {
  project: { Code: 'P1' },
  activities: [{ Code: 'A1', Name: 'Dig Edited' }],
};

const W2_UDF_PROJ = {
  activities: [{ id: 'A100', uf: { Chainage: 120.5, Zone: 'North' } }],
  f16: {
    values: {},
    codes: { A100: { Discipline: 'Civil' } },
    codeTypes: [{ name: 'Discipline', values: ['Civil', 'MEP'] }],
  },
};

const W2_MEMO_XER =
  'ERMHDR\t20.12\r\n' +
  '%T\tMEMOTYPE\r\n%F\tmemo_type_id\tmemo_type\r\n%R\t1\tScope\r\n' +
  '%T\tTASKMEMO\r\n%F\tmemo_id\ttask_id\tmemo_type_id\ttask_memo\r\n%R\t55\t1001\t1\t<p>Install&nbsp;deck</p>\r\n' +
  '%T\tTASKPROC\r\n%F\tproc_id\ttask_id\tseq_num\tproc_descr\r\n%R\t9\t1001\t2\t<div>Weld</div>\r\n%R\t8\t1001\t1\t<div>Fit</div>\r\n%E\r\n';

const W2_ALIAS_PROJ = {
  activities: [
    { id: 'A1', dur: 5, preds: [] },
    { id: 'A2', dur: 5, preds: [{ id: 'A1', type: 'FS', lag: 0 }], expFinish: 9 },
  ],
  defaultCal: 'STD',
  dataDate: 0,
  schedOptions: { useExpectEnd: true },
};

requests.push(
  { op: 'safe_zip_roundtrip', payload: { entries: [['a.txt', 'hello'], ['sub/b.xml', '<x/>']] } },
  { op: 'xer_archive_read', payload: { bytes: W2_XER_ZIP } },
  { op: 'plf_layout', payload: { text: W2_PLF_LAYOUT, state: { name: 'Renamed' } } },
  { op: 'afw_metrics', payload: { bytes: W2_AFW_BYTES } },
  { op: 'afw_risk_outputs', payload: { bytes: W2_RISK_OUTPUTS } },
  {
    op: 'import_summary',
    payload: {
      diagnostics: [{ code: 'XER_MISSING_END_MARKER', severity: 'warning', message: 'XER file is missing the trailing %E end marker' }],
      warnings: ['XER file is missing the trailing %E end marker', 'Unknown table FOO preserved verbatim'],
      sampleWarn: 'XER file is missing the trailing %E end marker',
      kind: 'XER',
      meta: { diagnostics: [{ code: 'XER_MISSING_END_MARKER' }] },
      errName: 'plan.mpp',
      errMsg: 'Native .mpp binary',
      errSize: 1024,
      logSummary: { name: 'bridge.xer', kind: 'XER', status: 'ok', rows: [['Activities', 2]], warningItems: [] },
    },
  },
  { op: 'pptx_write', payload: { model: W2_PPTX_MODEL } },
  { op: 'progress_sheet_xlsx', payload: { project: W2_PROGRESS_PROJ, startISO: '2026-01-05', parseBytes: W2_PROGRESS_XLSX_MOD } },
  { op: 'xlsx_templates', payload: { header: 'Activity % Complete!', cell: '28-Oct-25 06:00*', date1904: false, rows: { 1: { 1: 'Activity ID', 2: 'Start', 3: 'Finish' } } } },
  { op: 'acumen_risk', payload: { shape: 'Beta Pert', dur: '12h', uncertaintyXml: W2_UNCERTAINTY_XML, eventXml: W2_EVENT_XML } },
  { op: 'sprj_knowledge', payload: {} },
  { op: 'spider_carry', payload: { sp: W2_SPIDER_SP, keep: W2_SPIDER_KEEP, reduced: W2_SPIDER_REDUCED } },
  { op: 'xer_udf', payload: { xer: SAMPLE_XER, project: W2_UDF_PROJ } },
  { op: 'p6_memo', payload: { html: '<style>a{}</style><p>Hello &amp; <b>world</b><script>x</script></p><br/>Line&#32;2', xer: W2_MEMO_XER, taskIdMap: { 1001: 'A10' }, stepCounts: { A10: 2 } } },
  { op: 'p6_alias', payload: { project: W2_ALIAS_PROJ } },
);

// ───────────────────────── Wave 3 fixtures (indices 37..50) ─────────────────────────
const W3_DOCX_XML_1 = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
<w:tbl>
  <w:tr><w:tc><w:p><w:r><w:t>DOC NO.</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>MOM-105</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>REV</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>R00</w:t></w:r></w:p></w:tc></w:tr>
  <w:tr><w:tc><w:p><w:r><w:t>DATE</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>10-Dec-25</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>TIME</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>07:30 - 08:30</w:t></w:r></w:p></w:tc></w:tr>
</w:tbl>
<w:tbl>
  <w:tr><w:tc><w:p><w:r><w:t>Name</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Company</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Role</w:t></w:r></w:p></w:tc></w:tr>
  <w:tr><w:tc><w:p><w:r><w:t>Hidden Person</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Contractor A</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Planner</w:t></w:r></w:p></w:tc></w:tr>
</w:tbl>
<w:p><w:r><w:t>1. Weather</w:t></w:r></w:p>
<w:p><w:commentRangeStart w:id="1"/><w:r><w:t>Wind </w:t></w:r><w:del><w:r><w:delText>10 kn</w:delText></w:r></w:del><w:ins><w:r><w:t>14 kn</w:t></w:r></w:ins></w:p>
</w:body></w:document>`;
const W3_DOCX_XML_2 = W3_DOCX_XML_1.replace('14 kn', '18 kn');
const W3_COMMENTS_XML = `<w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:comment w:id="1"><w:p><w:r><w:t>Afternoon squall</w:t></w:r></w:p></w:comment></w:comments>`;
const W3_DOCX_1 = Array.from(zipSync({ 'word/document.xml': strToU8(W3_DOCX_XML_1), 'word/comments.xml': strToU8(W3_COMMENTS_XML) }, { level: 6 }));
const W3_DOCX_2 = Array.from(zipSync({ 'word/document.xml': strToU8(W3_DOCX_XML_2), 'word/comments.xml': strToU8(W3_COMMENTS_XML) }, { level: 6 }));

const W3_PDF_BYTES = Array.from(strToU8('%PDF-1.7\n1 0 obj << /Font /F1 /Subtype /Image >> endobj\n%%EOF'));
const W3_PDF_WORDS = [
  { str: 'VESSEL', x: 10, y: 100 },
  { str: 'DSV-1', x: 80, y: 100 },
  { str: 'TIMELOG', x: 10, y: 80 },
  { str: '06:00', x: 10, y: 60 },
  { str: '12:00', x: 50, y: 60 },
  { str: 'Diving', x: 100, y: 60 },
];
const W3_PDF_PROFILE = { anchors: ['VESSEL', 'MISSING'], right: { vessel: 'VESSEL' }, timelog: 'TIMELOG' };
const W3_PDF_RGBA = (() => {
  const arr = new Array(3 * 3 * 4).fill(255);
  arr[16] = 0; arr[17] = 0; arr[18] = 0;
  return arr;
})();
const W3_PDF_OCR_IN = { name: 'CoA-C12345.pdf', pages: [{ ink: 0.05, sigBoxes: 1 }], zones: [{ field: 'Vessel', page: 1, text: '  DSV-1 ', confidence: 88.4 }] };

const W3_ROSTER_ROWS = [{ id: 'P01', role: 'Welder', company: 'Contractor A', group: 'Construction', vessel: 'HLV-1', bed: 'B1' }];
const W3_FIELD_XLSX_BYTES = Array.from(writeRoster(W3_ROSTER_ROWS, { date: '2026-01-10' }));
const W3_FIELD_PROFILE = { id: 'TEST', anchorCols: ['A'], fields: [{ field: 'first', anchor: 'ID', col: 'B' }] };
const W3_FIELD_DAYS = [{
  day: 1,
  totals: {
    causes: [{ cause: 'WOW', today: 2.5 }],
    today: { value: 2.5, ref: 'F10', f: 'SUM(F5:F9)' },
    prev: { value: 0, ref: 'G10', f: null },
    accum: { value: 3.0, ref: 'H10', f: null },
  },
}];

const W3_SCURVE_PROJ = {
  name: 'Offshore Alpha',
  dataDate: 7,
  resources: [{ id: 'R1', rate: 100 }],
  activities: [
    { id: 'A1', wbs: 'W1', dur: 10, status: 'Active', phys: 50, req: { R1: 2 } },
    { id: 'A2', wbs: 'W2', dur: 5, status: 'NotStart', req: { R1: 1 } },
  ],
};
const W3_SCURVE_CPM = { ES: { A1: 0, A2: 10 }, EF: { A1: 10, A2: 15 }, makespan: 15 };

const W3_NTP_XML = `<worksheet><sheetData><row r="1"><c r="A1"><f>EDATE(46023,1)</f><v>0</v></c><c r="B1"><f t="shared" si="0">A1+5</f><v>0</v></c><c r="B2"><f t="shared" si="0"/><v>0</v></c></row></sheetData></worksheet>`;
const W3_NTP_CELLS = ntpSheetCells(W3_NTP_XML, []);
const W3_NTP_INPUT = { sheet: 'NTP', cells: W3_NTP_CELLS, names: [], gantt: { sheet: 'Gantt', cells: [], merges: [] } };

const W3_CD_CELLS = [
  { ref: 'A1', v: 'Option 2 Base' },
  { ref: 'J2', v: 'PLATFORM' },
  { ref: 'D3', v: 46023 },
  { ref: 'G3', f: 'EDATE(D3, 12)', v: 46388 },
  { ref: 'H3', v: 'NTP-01' },
  { ref: 'J3', v: 'PLAT-A' },
  { ref: 'K3', f: 'G3+Q3+5', v: 46400 },
  { ref: 'Q3', v: 7 },
  { ref: 'Y3', v: 'CO-04 grants 5 days' },
];

const W3_DSV_BOOK = {
  sheets: [{
    name: 'Log',
    hidden: false,
    rows: [
      ['Date', 'Start', 'End', 'Dur h', 'Note'],
      [29500000, 29500060, { f: '=B2+0.5', v: 29500780 }, { f: '=(C2-B2)*24', v: 12 }, 'Init'],
      ['Last Row', 29500780],
    ],
  }],
  names: [{ name: 'OLD_NAME', ref: 'Log!$A$1' }],
};
const W3_DSV_BYTES = Array.from(bookToXlsx(W3_DSV_BOOK));
const W3_PATCH_OPS = [
  { op: 'set', sheet: 'Log', ref: 'E2', v: 'Updated', note: 'Check' },
  { op: 'set', sheet: 'Log', ref: 'C2', v: 999 },
  { op: 'deleteName', name: 'OLD_NAME' },
];
const W3_LOG_READ = { log: { sheet: 'Log', headerRow: 0 } };
const W3_LOG_FIXED = [{ start: 29500060, note: 'Fixed' }];

const W3_SPIDER_ORG_SP = {
  users: [
    { Code: 'U1', Name: 'Admin User', RightCode: 'Admin', RightName: 'Administrator', Notify: 'Yes' },
    { Code: 'U2', Name: 'Viewer', RightCode: 'Read', RightName: 'Read Only' },
  ],
  accessRights: [{ Code: 'Admin', Name: 'Administrator' }],
  areas: [{ Code: 'AR1', Name: 'Zone 1' }],
  areasParams: [{ AreaCode: 'AR1', Code: 'Dur', f_Cond: '>', f_Bound: '10' }],
  pbs: [{ Code: 'P1', Name: 'Main Prog' }],
  pbsCont: [{ StructCode: 'P1', Code: 'N1', Name: 'Node 1', Level: 1 }],
  pbsObjects: [{ StructCode: 'P1', ParentCode: 'N1', ObjCode: 'PRJ1' }],
};

const W3_SPIDER_MODEL_SP = {
  project: [{ DefTeamName: 'Alpha' }],
  costs: [{ Code: 'C1', Name: 'Concrete', Cost: 100 }],
  activitiesCosts: [{ OperCode: 'A1', CostCode: 'C1', Fix: 500 }],
  materials: [{ Code: 'M1', Name: 'Steel', Unit: 't' }],
  materialsCosts: [{ MatCode: 'M1', CostCode: 'C1', Fix: 1200 }],
  userFields: [{ Code: 'UF1', Name: 'Zone', Type: 'Text' }],
  userFieldsValues: [{ Code: 'UF1', ObjCode: 'A1', ObjType: 'O', Value: 'North' }],
  actionsLog: [{ ActionTime: '04/01/22 08:00:00', Person: 'Planner', ActionName: 'Save' }],
};
const W3_SPIDER_MODEL_PROJ = { name: 'Bridge', activities: [{ id: 'A1', name: 'Pour' }], resources: [] };

const W3_SPIDER_EDIT_SRC = {
  project: [{ Code: 'P1', Name: 'Demo', Start: '01/04/27 08:00:00' }],
  calendars: [{ Code: 'C1', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', Main: 'Main', WeekCode: 'C1', Mon: '8', Tue: '8', Wed: '8', Thu: '8', Fri: '8' }],
  weeks: [{ Code: 'C1', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', Mon: '8', Tue: '8', Wed: '8', Thu: '8', Fri: '8' }],
  activities: [{ Code: 'A1', Name: 'Dig', Calen: 'C1', DPH: 'Duration', DurPlan: '40', DurPlanD: '5' }],
  resources: [{ Code: 'R1', Name: 'Crew', Number: '2', NumPlan: '2' }],
  links: [],
  assigns: [],
};
const W3_SPIDER_EDIT_BASE = {
  startDate: '2027-01-04',
  defaultCal: 'C1',
  activities: [{ id: 'A1', name: 'Dig', cal: 'C1', dur: 5, preds: [], req: {} }],
  resources: [{ id: 'R1', cap: 2 }],
};
const W3_SPIDER_EDIT_CUR = {
  ...W3_SPIDER_EDIT_BASE,
  spiderSource: W3_SPIDER_EDIT_SRC,
  activities: [{ id: 'A1', name: 'Dig Deep', cal: 'C1', dur: 7, preds: [], req: {} }],
  resources: [{ id: 'R1', cap: 4 }],
};

const W3_XER_PROJ = {
  name: 'Bridge',
  defaultCal: '1',
  dataDate: 0,
  calendars: { 1: { hoursPerDay: 8 } },
  resources: [],
  activities: [
    { id: 'A100', dur: 5, cal: '1', status: 'NotStart', preds: [] },
    { id: 'A200', dur: 3, cal: '1', status: 'NotStart', preds: [{ id: 'A100', type: 'FS', lag: 1 }] },
  ],
};
const W3_XER_CPM = {
  ok: true,
  S: { A100: 0, A200: 6 },
  F: { A100: 5, A200: 9 },
  LS: { A100: 0, A200: 6 },
  LF: { A100: 5, A200: 9 },
  TF: { A100: 0, A200: 0 },
};

requests.push(
  { op: 'w3_acumen_import', payload: { hist: [[10, 2], [20, 3], [30, 5]], name: 'std.uncertaintytemplate', mode: 'risk', bytes: Array.from(strToU8(W2_UNCERTAINTY_XML)) } },
  { op: 'w3_field_docx', payload: { bytes1: W3_DOCX_1, bytes2: W3_DOCX_2 } },
  { op: 'w3_field_pdf', payload: { pdfBytes: W3_PDF_BYTES, words: W3_PDF_WORDS, profile: W3_PDF_PROFILE, pdfVals: { a: '12.3', b: 'OK' }, twinVals: { a: 12.34, b: 'ok' }, rgba: W3_PDF_RGBA, ocrInput: W3_PDF_OCR_IN } },
  { op: 'w3_field_xlsx', payload: { bytes: W3_FIELD_XLSX_BYTES, profile: W3_FIELD_PROFILE, days: W3_FIELD_DAYS, rosterRows: W3_ROSTER_ROWS } },
  { op: 'w3_scurve_xlsx', payload: { project: W3_SCURVE_PROJ, cpm: W3_SCURVE_CPM, opts: {} } },
  { op: 'w3_xlsx_ntp', payload: { sheetXml: W3_NTP_XML, sst: [], input: W3_NTP_INPUT, traceRef: 'B1', depRef: 'A1' } },
  { op: 'w3_xlsx_cd_book', payload: { cells: W3_CD_CELLS } },
  { op: 'w3_xlsx_dsv_book', payload: { formula: 'A1+$B$2+"A1"', bytes: W3_DSV_BYTES } },
  { op: 'w3_xlsx_patch', payload: { book: W3_DSV_BOOK, ops: W3_PATCH_OPS, readMeta: W3_LOG_READ, fixed: W3_LOG_FIXED, end: 29500780 } },
  { op: 'w3_whatif_template', payload: { bytes: W3_DSV_BYTES, sheet: 'Log', bodyStartRow: 2, startCol: 2, endCol: 5, plans: [{ row: 2, clear: [[5, 5]], bars: [{ c: 5, end: 5, from: { row: 2, c: 5, end: 5 }, text: 'Moved' }] }] } },
  { op: 'w3_spider_org', payload: { sp: W3_SPIDER_ORG_SP, name: 'Demo' } },
  { op: 'w3_spider_model', payload: { sp: W3_SPIDER_MODEL_SP, project: W3_SPIDER_MODEL_PROJ } },
  { op: 'w3_spider_edit', payload: { project: W3_SPIDER_EDIT_CUR, base: W3_SPIDER_EDIT_BASE } },
  { op: 'w3_xer_plan', payload: { project: W3_XER_PROJ, cpm: W3_XER_CPM, start: '2027-01-04', xer: SAMPLE_XER, code: 'BRIDGE', longCode: 'THIS_IS_A_VERY_LONG_PROJECT_CODE_EXCEEDING_FORTY_CHARS' } },
);

// Wave 4 fixtures
const W4_CSV = '\uFEFFID,Start,Dur\nA10,2026-01-05,5\nA20,10-Jan-26,3\n';
const W4_EOT = {
  milestones: [{
    id: 'MS1', name: 'Handover', act: 'M99', contract: '2026-06-30',
    claims: [{ ev: 'Weather', claimed: 10, awarded: 6, notice: 'N1', noticeDays: 3, limitDays: 14 }],
  }],
};
const W4_BENCH = [{
  label: 'Alpha', rev: 'R1', sector: 'Industrial', contractor: 'Main contractor', added: '2026-03-01',
  values: { logic: 0.02, hard: 0.05, neg: 0.0, float: 0.1, lags: 0.03, nonfs: 0.08, dur: 0.04, density: 1.6, score: 88 },
}];
const W4_SPIDER_SP = {
  project: { Code: 'PRJ1', Name: 'Êðàí', CurTime: '1704412800' },
  weeks: [{ Code: 'W1', Name: '5d', Mon: '8', Tue: '8', Wed: '8', Thu: '8', Fri: '8' }],
  days: [{ WeekCode: 'W1', DayNumber: '2', Start: '08:00', Fin: '16:00' }],
  calendars: [{ Code: 'C1', Name: 'Main', WeekCode: 'W1', Main: 'Main' }],
  activities: [{ Code: 'A10', Name: 'Êðàí', Calen: 'C1', DPH: 'Duration', DurPlan: '40', AsapStart: '01/01/24  08:00:00' }],
  assigns: [{ OperCode: 'A10', ResCode: 'R1', Number: '2', NumberMin: '1', Load: '100', LoadMin: '50', Variable: 'Yes' }],
};
const W4_SPIDER_PROJ = {
  defaultCal: 'C1',
  resources: [{ id: 'R1', cap: 2 }],
  activities: [
    { id: 'A10', name: 'Task 1', dur: 5, cal: 'C1', preds: [], req: { R1: 1 } },
    { id: 'A20', name: 'Task 2', dur: 3, cal: 'C1', preds: [{ id: 'A10', type: 'FS', lag: 1 }], req: { R1: 2 } },
  ],
};
const W4_SPIDER_PROJ2 = {
  defaultCal: 'C1',
  resources: [{ id: 'R1', cap: 2 }],
  activities: [
    { id: 'A10', name: 'Task 1', dur: 6, cal: 'C1', preds: [], req: { R1: 1 } },
    { id: 'A20', name: 'Task 2', dur: 3, cal: 'C1', preds: [{ id: 'A10', type: 'FS', lag: 2 }], req: { R1: 2 } },
  ],
};
const W4_XER_PREV = {
  activities: [
    { id: 'A10', dur: 5, preds: [] },
    { id: 'A20', dur: 4, preds: [{ id: 'A10', type: 'FS', lag: 0 }] },
    { id: 'A30', dur: 6, preds: [{ id: 'A20', type: 'FS', lag: 0 }] },
  ],
};
const W4_XER_CUR = {
  activities: [
    { id: 'A10', dur: 7, preds: [] },
    { id: 'A30', dur: 6, preds: [{ id: 'A10', type: 'FS', lag: 0 }] },
    { id: 'A40', dur: 3, preds: [{ id: 'A30', type: 'FS', lag: 0 }] },
  ],
};
const W4_XER_CROSS = 'ERMHDR\t20.12\t2026-12-29\r\n%T\tPROJECT\r\n%F\tproj_id\tproj_short_name\r\n%R\t10\tP1\r\n%T\tPROJWBS\r\n%F\twbs_id\tproj_id\tproj_node_flag\twbs_short_name\r\n%R\t20\t10\tY\tP1\r\n%T\tTASK\r\n%F\ttask_id\tproj_id\twbs_id\ttask_code\ttask_name\r\n%R\t1\t10\t20\tA10\tFirst\r\n%R\t2\t10\t20\tA30\tThird\r\n%T\tTASKPRED\r\n%F\ttask_pred_id\ttask_id\tpred_task_id\tpred_type\tlag_hr_cnt\taref\tarls\r\n%R\t1\t2\t1\tPR_FS\t0\t2026-01-01 08:00\t\r\n%E\r\n';
const W4_SAMPLES = Array.from({ length: 100 }, (_, i) => i + 1);
const W4_CURVE = Array.from({ length: 21 }, (_, i) => W4_SAMPLES[Math.ceil(100 * Math.max(0.001, i / 20)) - 1]);

requests.push(
  { op: 'w4_xlsx_gantt', payload: { csv: W4_CSV, xmlIn: 'A &amp; B &#x21;', rawIn: 'A <B> "C"', col: 'AA', idx: 27, iso: '2026-01-05', iso2: '2026-01-15', serial: 46027, delta: 10, textDate: '5-Jan-26', slugIn: 'Jack-up Barge (Main)', hex: '4472C4', tint: 0.4 } },
  { op: 'w4_import_templates', payload: { eot: W4_EOT, bench: W4_BENCH } },
  { op: 'w4_spider_json', payload: { sp: W4_SPIDER_SP, dateStr: '02/29/24  08:00:00', project: W4_SPIDER_PROJ, project2: W4_SPIDER_PROJ2 } },
  { op: 'w4_xer_export', payload: { prev: W4_XER_PREV, cur: W4_XER_CUR, xer: W4_XER_CROSS } },
  { op: 'w4_parity_audit', payload: {} },
  { op: 'w4_scenario_delivery', payload: { obj: { b: 2, a: { z: 1, m: 3 } }, samples: W4_SAMPLES, curve: W4_CURVE } },
);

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
  // Wave 2 JS references
  w2ZipArchive: readXerArchive(new Uint8Array(W2_XER_ZIP)).map((e) => ({ name: e.name, text: strFromU8(e.bytes) })),
  w2PlfLayout: (() => {
    const doc = parsePlf(W2_PLF_LAYOUT);
    const lay = layoutFromPlf(doc);
    const prefs = {};
    applyActivityDetails({ set: (k, v) => { prefs[k] = v; } }, lay.details);
    return {
      name: lay.name,
      columns: lay.columns,
      unknownColumns: lay.unknownColumns,
      group: lay.group,
      bars: barSettingsFromPlf(lay),
      timescale: timescaleSettingsFromPlf(lay),
      patch: layoutPatchFromPlf(lay),
      prefs,
      writtenText: strFromU8(plfFromLayout(lay, { name: 'Renamed' })),
    };
  })(),
  w2AfwMetrics: readAfwMetrics(new Uint8Array(W2_AFW_BYTES)),
  w2AfwRiskOutputs: (() => {
    const r = readRiskOutputs(new Uint8Array(W2_RISK_OUTPUTS));
    return {
      version: r.version,
      iterations: r.iterations,
      activities: r.activities,
      critical: Array.from(r.critical),
      driving: r.driving.map((m) => Object.fromEntries(m)),
      records: r.records,
    };
  })(),
  w2ImportSummary: (() => {
    const diags = [{ code: 'XER_MISSING_END_MARKER', severity: 'warning', message: 'XER file is missing the trailing %E end marker' }];
    return {
      fix: suggestFixForWarning('XER file is missing the trailing %E end marker', diags),
      warnings: normalizeWarnings(['XER file is missing the trailing %E end marker', 'Unknown table FOO preserved verbatim'], diags),
      skipped: buildSkippedAndChanged('XER', null, { diagnostics: [{ code: 'XER_MISSING_END_MARKER' }] }),
      err: buildImportErrorSummary('plan.mpp', 'Native .mpp binary', { size: 1024 }),
      log: buildImportLogText({ name: 'bridge.xer', kind: 'XER', status: 'ok', rows: [['Activities', 2]], warningItems: [] }),
    };
  })(),
  w2Pptx: { parts: pptxParts(W2_PPTX_MODEL), zipLen: toPptx(W2_PPTX_MODEL).length },
  w2Progress: (() => {
    const exp = exportSiteProgressSheetXlsx(W2_PROGRESS_PROJ, null, '2026-01-05');
    const parsedSelf = parseSiteProgressSheetXlsx(exp.bytes, W2_PROGRESS_PROJ, '2026-01-05');
    const parsedExt = parseSiteProgressSheetXlsx(new Uint8Array(W2_PROGRESS_XLSX_MOD), W2_PROGRESS_PROJ, '2026-01-05');
    const applied = applySiteProgressDiff(W2_PROGRESS_PROJ, parsedExt, '2026-01-05');
    return { filename: exp.filename, rowCount: exp.rowCount, parsedSelf, parsedExt, applied };
  })(),
  w2XlsxTpl: (() => {
    const rows = new Map([[1, new Map([[1, { v: 'Activity ID' }], [2, { v: 'Start' }], [3, { v: 'Finish' }]])]]);
    return {
      norm: normHeader('Activity % Complete!'),
      serial: cellSerial('28-Oct-25 06:00*', false),
      fp: headerFingerprint(rows, 60),
    };
  })(),
  w2AcumenRisk: (() => {
    const u = parseUncertaintyTemplate(W2_UNCERTAINTY_XML);
    const e = parseEventTemplate(W2_EVENT_XML);
    const sc = riskScore(e, 'Likely', 'Low', 'Medium');
    return {
      shape: shapeOf('Beta Pert'),
      dur: durText('12h'),
      sniff: sniffAcumen(strToU8(W2_EVENT_XML)),
      uncertainty: u,
      event: e,
      impactRange: impactRange(e, 'Schedule', 'Medium'),
      probRange: probRange(e, 'Likely'),
      riskScore: sc,
      scoreColor: scoreColor(e.thresholds, sc),
    };
  })(),
  w2SprjKnowledge: sprjKnowledge,
  w2SpiderCarry: (() => {
    const carry = buildSpiderCarry(W2_SPIDER_SP, W2_SPIDER_KEEP, []);
    const rebuilt = spiderFromSource(W2_SPIDER_REDUCED, carry);
    const attrs = carriedAttributes(rebuilt, carry);
    return { carry, rebuilt, attrs };
  })(),
  w2XerUdf: addUserFields(SAMPLE_XER, {
    activities: W2_UDF_PROJ.activities,
    ext: { F16: W2_UDF_PROJ.f16 },
  }),
  w2P6Memo: (() => {
    const sm = safeMemo('<style>a{}</style><p>Hello &amp; <b>world</b><script>x</script></p><br/>Line&#32;2');
    const w4 = applyW4Import(
      { project: { activities: [{ id: 'A10', steps: [{ name: 'S1' }, { name: 'S2' }] }] }, meta: { taskIdMap: { 1001: 'A10' } } },
      W2_MEMO_XER,
    );
    return { safeMemo: sm, w4 };
  })(),
  w2P6Alias: (() => {
    const cal = makeCalendar('STD', 'Standard', [true, true, true, true, true, false, false], 0, 200);
    return applyP6Aliases({ ...W2_ALIAS_PROJ, calendars: { STD: cal } });
  })(),
  // Wave 3 JS/TS reference results
  w3Acumen: {
    p50: quantile([[10, 2], [20, 3], [30, 5]], 0.5),
    p80: quantile([[10, 2], [20, 3], [30, 5]], 0.8),
    imported: await importAcumen('std.uncertaintytemplate', strToU8(W2_UNCERTAINTY_XML), 'risk'),
  },
  w3FieldDocx: (() => {
    const doc1 = readDocx(new Uint8Array(W3_DOCX_1));
    const doc2 = readDocx(new Uint8Array(W3_DOCX_2));
    const mom1 = momFromDocx(doc1);
    const mom2 = momFromDocx(doc2);
    return { doc1, mom1, diff: diffItems(mom1, mom2) };
  })(),
  w3FieldPdf: {
    layer: probeLayer(new Uint8Array(W3_PDF_BYTES)),
    sigs: await readSignatures(new Uint8Array(W3_PDF_BYTES)),
    mapped: anchorMap(W3_PDF_WORDS, W3_PDF_PROFILE),
    cross: crossCheck({ a: '12.3', b: 'OK' }, { a: 12.34, b: 'ok' }),
    grades: [grade({ source: 'text' }), grade({ source: 'text', rounding: true }), grade({ source: 'ocr' })],
    ocr: ocrPlan(W3_PDF_OCR_IN),
    ink: inkOf(W3_PDF_RGBA, 3, 3),
    rect: rectOf([0.25, 0.5, 0.5, 0.25], 200, 100),
    despeckled: Array.from(despeckle(W3_PDF_RGBA, 3, 3)),
  },
  w3FieldXlsx: (() => {
    const u8 = new Uint8Array(W3_FIELD_XLSX_BYTES);
    const pob = readPobSheets(u8, { vessel: 'HLV-1' });
    const mapped = mapTemplate(openWorkbook(u8), W3_FIELD_PROFILE);
    return {
      pob,
      mapped,
      totals: runningTotals(W3_FIELD_DAYS),
      profiles: [
        profileFor('C-1024-X-DPR-01.xlsx'),
        profileFor('P1-PL-DPR-05.xlsx'),
        profileFor('P1-DSV-DPR-01.xlsx'),
        profileFor('P1-DSV-DPR-02.xlsx'),
      ],
      units: [normUnits('NE/ 14-18KNOT'), normUnits('MODERATE /1.2m'), normUnits('64 M')],
    };
  })(),
  w3SCurve: (() => {
    const series = buildSCurveSeries(W3_SCURVE_PROJ, W3_SCURVE_CPM, {});
    const expSc = exportSCurveXlsx(W3_SCURVE_PROJ, W3_SCURVE_CPM, {});
    const expEh = exportEarnedHoursXlsx(W3_SCURVE_PROJ, W3_SCURVE_CPM, {});
    return { series, scurveName: expSc.name, ehName: expEh.name };
  })(),
  w3XlsxNtp: (() => {
    const parsedCells = ntpSheetCells(W3_NTP_XML, []);
    const evalRes = evalNtp(W3_NTP_INPUT);
    const trace = traceNtp({ ...W3_NTP_INPUT, ref: 'B1' });
    const deps = ntpDependents({ ...W3_NTP_INPUT, ref: 'A1' });
    const cachedXml = writeCachedValues(W3_NTP_XML, evalRes.cells);
    return { parsedCells, eval: evalRes, trace, deps, cachedXml };
  })(),
  w3CdBook: readCdBook(W3_CD_CELLS),
  w3DsvBook: {
    shifted: shiftFormula('A1+$B$2+"A1"', 2, 1),
    book: readDsvBook(new Uint8Array(W3_DSV_BYTES)),
  },
  w3XlsxPatch: (() => {
    const built = bookToXlsx(W3_DSV_BOOK);
    const patched = patchXlsx(built, W3_PATCH_OPS);
    const reread = readDsvBook(patched.bytes);
    const logOp = logRowsOp(W3_DSV_BOOK, W3_LOG_READ, W3_LOG_FIXED, 29500780);
    return { serial: serialOf(29500060), report: patched.report, reread, logOp };
  })(),
  w3SpiderOrg: {
    org: spiderOrg(W3_SPIDER_ORG_SP, { name: 'Demo' }),
    prog: spiderProgramme(W3_SPIDER_ORG_SP, { name: 'Demo' }),
  },
  w3SpiderModel: (() => {
    const m = spiderModelExt(W3_SPIDER_MODEL_SP, W3_SPIDER_MODEL_PROJ);
    return { ext: m.ext, report: m.report, mapSize: Object.keys(SPIDER_IMPORT_MAP).length };
  })(),
  w3SpiderEdit: syncSpiderSource(W3_SPIDER_EDIT_CUR),
  w3XerPlan: (() => {
    const plan = dayPlan(W3_XER_PROJ, W3_XER_CPM, W3_XER_CPM, '2027-01-04');
    const stamped = applyPlan(SAMPLE_XER, W3_XER_PROJ, plan, { code: 'BRIDGE' });
    const diffs = planDiffs(stamped, W3_XER_PROJ, plan);
    return {
      short: shortName('THIS_IS_A_VERY_LONG_PROJECT_CODE_EXCEEDING_FORTY_CHARS'),
      plan: { ...plan, rows: Object.fromEntries(plan.rows) },
      diffs,
    };
  })(),
  // Wave 4 JS references
  w4XlsxGantt: (() => {
    const wb = csvToWorkbook(strToU8(W4_CSV));
    const sheets = listWorkbookSheets(wb);
    const g = tmplGrids(wb);
    return {
      unxml: unxml('A &amp; B &#x21;'),
      xml: xmlEsc('A <B> "C"'),
      colToIdx: colToIdx('AA'),
      idxToCol: idxToCol(27),
      serial: isoToSerial('2026-01-05'),
      iso: serialToIso(46027),
      added: addDays('2026-01-05', 10),
      between: daysBetween('2026-01-05', '2026-01-15'),
      textDate: ganttParseTextDate('5-Jan-26'),
      slug: ganttSlug('Jack-up Barge (Main)', 24),
      tinted: applyTint('4472C4', 0.4),
      sheetNames: sheets.map((s) => s.name),
      csvGrid: g[0].grid,
    };
  })(),
  w4ImportTemplates: (() => {
    const eot = eotFromWorkbook(eotToWorkbook(W4_EOT));
    const bench = benchmarkFromWorkbook(benchmarkToWorkbook(W4_BENCH));
    return {
      eot,
      bench: {
        ok: bench.ok,
        count: bench.count,
        errors: bench.errors,
        warnings: bench.warnings,
        firstLabel: bench.entries[0]?.label,
      },
    };
  })(),
  w4SpiderJson: (() => {
    const fixed = repairSpiderText(W4_SPIDER_SP);
    const calModel = readSpiderCalendarModel(fixed);
    const dt = parseSpiderDate('02/29/24  08:00:00');
    const nextYr = addSpiderPeriod(dt.getTime(), 1, { n: 1, unit: 'Year' });
    const reduced = reduceSpiderSource(fixed);
    return {
      repairedName: fixed.project.Name,
      cafe: 'Café',
      formattedDate: formatSpiderDate(dt),
      nextYearDate: formatSpiderDate(new Date(nextYr)),
      inter: intersectShifts([[480, 720], [780, 1020]], [[600, 900]]),
      defaultCal: calModel.defaultCal,
      kept: reduced.kept,
      fp: spiderFingerprint(W4_SPIDER_PROJ),
      fpR: spiderResourceFingerprint(W4_SPIDER_PROJ),
      loadBlank: spiderLoad({ Load: '', LoadPlan: '0' }),
      varMin: spiderVarMin(fixed.assigns[0], fixed.activities[0]),
      vl: spiderVariableLoad(fixed, 'off'),
      stale: spiderStaleExport(fixed),
      tabText: projectToSpiderTabText(W4_SPIDER_PROJ, { hoursPerDay: 8 }),
      diff: spiderDiffProjects(W4_SPIDER_PROJ, W4_SPIDER_PROJ2),
    };
  })(),
  w4XerExport: (() => {
    const prov = provenance(W4_XER_PREV, W4_XER_CUR);
    const note = changeNote(prov, 'Rev 1', 'Rev 2');
    const p6 = xerToP6XML(W4_XER_CROSS);
    return { prov, note, crossDates: p6.crossDates, hasMemo: true };
  })(),
  w4ParityAudit: (() => {
    const fix = buildRichInterchangeFixture();
    const wbs = new Set(fix.activities.map((a) => a.wbs).filter(Boolean));
    return {
      name: fix.name,
      activities: fix.activities.length,
      wbsCount: wbs.size,
      calendars: Object.keys(fix.calendars).length,
      resources: fix.resources.length,
    };
  })(),
  w4ScenarioDelivery: (() => {
    const stab = scenarioStable({ b: 2, a: { z: 1, m: 3 } });
    const brief = scenarioBriefFor(
      { title: 'Demo', day0: '2026-01-05', base: { name: 'Base', finish: '2026-02-01', engine: 'CPM' }, plans: [], src: null },
      [],
      'abc',
    );
    return { stab, briefHasHeader: brief.includes('SOLVARIUM  /  SCENARIO REVIEW') };
  })(),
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

// Wave 2 parity checks (indices 22..36)
check('w2_safe_zip_cross_compat', () => {
  assert.deepEqual(rs[22].names, ['a.txt', 'sub/b.xml']);
  assert.deepEqual(rs[22].unpacked, { 'a.txt': 'hello', 'sub/b.xml': '<x/>' });
  // Cross-language ZIP check: JS safeUnzip reads Rust-written ZIP bytes
  const jsUnpacked = safeUnzip(new Uint8Array(rs[22].bytes));
  assert.deepEqual(zipNames(new Uint8Array(rs[22].bytes)), ['a.txt', 'sub/b.xml']);
  assert.equal(strFromU8(jsUnpacked['a.txt']), 'hello');
  assert.equal(strFromU8(jsUnpacked['sub/b.xml']), '<x/>');
});
check('w2_xer_archive_parity', () => {
  assert.equal(rs[23].ok, true);
  assert.equal(rs[23].pack, false);
  assert.deepEqual(rs[23].entries, jsResults.w2ZipArchive);
});
check('w2_plf_layout_parity', () => {
  assert.equal(rs[24].ok, true);
  assert.equal(rs[24].name, jsResults.w2PlfLayout.name);
  assert.deepEqual(rs[24].columns, jsResults.w2PlfLayout.columns);
  assert.deepEqual(rs[24].unknownColumns, jsResults.w2PlfLayout.unknownColumns);
  assert.deepEqual(rs[24].group, jsResults.w2PlfLayout.group);
  assert.deepEqual(rs[24].bars, jsResults.w2PlfLayout.bars);
  assert.deepEqual(rs[24].timescale, jsResults.w2PlfLayout.timescale);
  assert.deepEqual(rs[24].patch, jsResults.w2PlfLayout.patch);
  assert.deepEqual(rs[24].prefs, jsResults.w2PlfLayout.prefs);
  assert.equal(rs[24].writtenText, jsResults.w2PlfLayout.writtenText);
});
check('w2_afw_metrics_parity', () => assert.deepEqual(rs[25], jsResults.w2AfwMetrics));
check('w2_afw_risk_outputs_parity', () => {
  assert.equal(rs[26].ok, true);
  assert.deepEqual(rs[26].result, jsResults.w2AfwRiskOutputs);
});
check('w2_import_summary_parity', () => assert.deepEqual(rs[27], jsResults.w2ImportSummary));
check('w2_pptx_write_parts_exact_parity', () => {
  assert.deepEqual(rs[28].parts, jsResults.w2Pptx.parts);
  assert.ok(rs[28].zipLen > 0);
});
check('w2_progress_sheet_xlsx_parity', () => {
  assert.equal(rs[29].filename, jsResults.w2Progress.filename);
  assert.equal(rs[29].rowCount, jsResults.w2Progress.rowCount);
  assert.deepEqual(rs[29].parsedSelf, jsResults.w2Progress.parsedSelf);
  assert.deepEqual(rs[29].parsedExt, jsResults.w2Progress.parsedExt);
  assert.deepEqual(rs[29].applied, jsResults.w2Progress.applied);
});
check('w2_xlsx_templates_parity', () => assert.deepEqual(rs[30], jsResults.w2XlsxTpl));
check('w2_acumen_risk_parity', () => assert.deepEqual(rs[31], jsResults.w2AcumenRisk));
check('w2_sprj_knowledge_exact_parity', () => assert.deepEqual(rs[32], jsResults.w2SprjKnowledge));
check('w2_spider_carry_parity', () => {
  assert.deepEqual(rs[33].carry.counts, jsResults.w2SpiderCarry.carry.counts);
  assert.deepEqual(rs[33].carry.extras, jsResults.w2SpiderCarry.carry.extras);
  assert.deepEqual(rs[33].carry.whole, jsResults.w2SpiderCarry.carry.whole);
  assert.deepEqual(rs[33].rebuilt, jsResults.w2SpiderCarry.rebuilt);
  assert.deepEqual(rs[33].attrs, jsResults.w2SpiderCarry.attrs);
});
check('w2_xer_udf_parity', () => assert.equal(rs[34].xer, jsResults.w2XerUdf));
check('w2_p6_memo_parity', () => {
  assert.equal(rs[35].safeMemo, jsResults.w2P6Memo.safeMemo);
  assert.deepEqual(rs[35].w4.memos, jsResults.w2P6Memo.w4.project.ext.P6BP.memos);
  assert.deepEqual(rs[35].w4.topics, jsResults.w2P6Memo.w4.project.ext.P6BP.topics);
  assert.deepEqual(
    rs[35].w4.step_descs.A10,
    jsResults.w2P6Memo.w4.project.activities[0].steps.map((s) => s.desc),
  );
});
check('w2_p6_alias_parity', () => {
  assert.deepEqual(
    rs[36].activities.map((a) => ({ id: a.id, dur: a.dur })),
    jsResults.w2P6Alias.activities.map((a) => ({ id: a.id, dur: a.dur })),
  );
});

// Wave 3 parity checks (indices 37..50)
check('w3_acumen_import_parity', () => {
  assert.equal(rs[37].p50, jsResults.w3Acumen.p50);
  assert.equal(rs[37].p80, jsResults.w3Acumen.p80);
  assert.deepEqual(rs[37].imported, jsResults.w3Acumen.imported);
});
check('w3_field_docx_parity', () => {
  assert.deepEqual(rs[38].doc1, jsResults.w3FieldDocx.doc1);
  assert.deepEqual(rs[38].mom1, jsResults.w3FieldDocx.mom1);
  assert.deepEqual(rs[38].diff, jsResults.w3FieldDocx.diff);
});
check('w3_field_pdf_parity', () => {
  assert.deepEqual(rs[39], jsResults.w3FieldPdf);
});
check('w3_field_xlsx_parity', () => {
  assert.deepEqual(rs[40].pob, jsResults.w3FieldXlsx.pob);
  assert.deepEqual(rs[40].mapped, jsResults.w3FieldXlsx.mapped);
  assert.deepEqual(rs[40].totals, jsResults.w3FieldXlsx.totals);
  assert.deepEqual(rs[40].profiles, jsResults.w3FieldXlsx.profiles);
  assert.deepEqual(rs[40].units, jsResults.w3FieldXlsx.units);
  assert.equal(rs[40].rosterZipOk, true);
});
check('w3_scurve_xlsx_parity', () => {
  assert.deepEqual(rs[41].series, jsResults.w3SCurve.series);
  assert.equal(rs[41].scurveName, jsResults.w3SCurve.scurveName);
  assert.equal(rs[41].ehName, jsResults.w3SCurve.ehName);
  assert.equal(rs[41].scurveZipOk, true);
  assert.equal(rs[41].ehZipOk, true);
});
check('w3_xlsx_ntp_parity', () => {
  assert.deepEqual(rs[42], jsResults.w3XlsxNtp);
});
check('w3_xlsx_cd_book_parity', () => {
  assert.deepEqual(rs[43], jsResults.w3CdBook);
});
check('w3_xlsx_dsv_book_parity', () => {
  assert.equal(rs[44].shifted, jsResults.w3DsvBook.shifted);
  assert.deepEqual(rs[44].book, jsResults.w3DsvBook.book);
});
check('w3_xlsx_patch_parity', () => {
  assert.equal(rs[45].serial, jsResults.w3XlsxPatch.serial);
  assert.deepEqual(rs[45].report, jsResults.w3XlsxPatch.report);
  assert.deepEqual(rs[45].reread, jsResults.w3XlsxPatch.reread);
  assert.deepEqual(rs[45].logOp, jsResults.w3XlsxPatch.logOp);
});
check('w3_whatif_template_parity', () => {
  assert.equal(rs[46].ok, true);
  assert.deepEqual(rs[46].rows, [2]);
  assert.equal(rs[46].zipOk, true);
});
check('w3_spider_org_parity', () => {
  assert.deepEqual(rs[47], jsResults.w3SpiderOrg);
});
check('w3_spider_model_parity', () => {
  assert.deepEqual(rs[48].ext, jsResults.w3SpiderModel.ext);
  assert.deepEqual(rs[48].report, jsResults.w3SpiderModel.report);
  assert.equal(rs[48].mapSize, jsResults.w3SpiderModel.mapSize);
});
check('w3_spider_edit_parity', () => {
  assert.equal(rs[49].changed, jsResults.w3SpiderEdit.changed);
  assert.deepEqual(rs[49].applied, jsResults.w3SpiderEdit.applied);
  assert.deepEqual(rs[49].unsupported, jsResults.w3SpiderEdit.unsupported);
  assert.equal(
    rs[49].project.spiderSource.activities[0].DurPlan,
    jsResults.w3SpiderEdit.project.spiderSource.activities[0].DurPlan,
  );
  assert.equal(
    rs[49].project.spiderSource.resources[0].Number,
    jsResults.w3SpiderEdit.project.spiderSource.resources[0].Number,
  );
});
check('w3_xer_plan_parity', () => {
  assert.equal(rs[50].short, jsResults.w3XerPlan.short);
  assert.equal(rs[50].plan.kind, jsResults.w3XerPlan.plan.kind);
  assert.equal(rs[50].plan.finish, jsResults.w3XerPlan.plan.finish);
  assert.deepEqual(rs[50].plan.rows, jsResults.w3XerPlan.plan.rows);
  assert.deepEqual(rs[50].diffs, jsResults.w3XerPlan.diffs);
});
// Wave 4 checks (final 10 modules -> 100% pure-IO in Rust)
check('w4_xlsx_gantt_parity', () => {
  assert.deepEqual(rs[51], jsResults.w4XlsxGantt);
});
check('w4_import_templates_parity', () => {
  assert.deepEqual(rs[52], jsResults.w4ImportTemplates);
});
check('w4_spider_json_parity', () => {
  assert.deepEqual(rs[53], jsResults.w4SpiderJson);
});
check('w4_xer_export_parity', () => {
  assert.deepEqual(rs[54], jsResults.w4XerExport);
});
check('w4_parity_audit_parity', () => {
  assert.equal(rs[55].summary.name, jsResults.w4ParityAudit.name);
  assert.equal(rs[55].summary.activities, jsResults.w4ParityAudit.activities);
  assert.equal(rs[55].summary.wbsCount, jsResults.w4ParityAudit.wbsCount);
  assert.equal(rs[55].summary.calendars, jsResults.w4ParityAudit.calendars);
  assert.equal(rs[55].summary.resources, jsResults.w4ParityAudit.resources);
  assert.equal(rs[55].csvHead.includes('Activity ID,Activity Name,WBS'), true);
});
const w4ExpectedDigest = await scenarioDigest(jsResults.w4ScenarioDelivery.stab);
check('w4_scenario_delivery_parity', () => {
  assert.equal(rs[56].stable, jsResults.w4ScenarioDelivery.stab);
  assert.equal(rs[56].digest, w4ExpectedDigest);
  assert.equal(rs[56].verifiedOk, true);
  assert.equal(rs[56].risk.p10, addDays('2026-01-05', 9));
  assert.equal(rs[56].risk.p50, addDays('2026-01-05', 49));
  assert.equal(rs[56].dayFmt, '5 Jan 2026');
  assert.equal(rs[56].shiftFmt, '3 days earlier');
  assert.equal(rs[56].signedFmt, '+4 d');
  assert.equal(rs[56].cleaned, 'A to B');
  assert.equal(rs[56].briefHasHeader, jsResults.w4ScenarioDelivery.briefHasHeader);
});

check('io_wasm_sync_autoload', () => {
  assert.equal(isIoWasmReady(), true, 'sync Node WASM auto-load must be active');
});

console.log(
  `PASS test-parity-rust-io-complete: ${passed}/${passed} checks matched (WASM/facade ${jsElapsedMs.toFixed(2)} ms, native Rust CLI batch ${rsElapsedMs.toFixed(2)} ms including process spawn)`,
);

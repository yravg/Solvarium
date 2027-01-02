import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readSchedule } from '../src/io/readSchedule.js';
import { sizeProblem } from '../src/io/uploadGuard.ts';
import { decodeXERBytesWithInfo } from '../src/io/xer.js';
import {
  normalizeWarnings,
  buildSkippedAndChanged,
  buildImportLogText,
  buildImportErrorSummary,
} from '../src/io/importSummary.ts';
import { LOCALES } from '../src/i18n/index.ts';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('PASS ', name);
}

const sampleXerPath = path.resolve(import.meta.dirname, '../public/uploads/alice-examples/sample-resource-by-code.xer');
const sampleXerBuf = fs.readFileSync(sampleXerPath);

test('clean-room demo XER imports with counts and log', () => {
  const r = readSchedule(sampleXerBuf.buffer.slice(sampleXerBuf.byteOffset, sampleXerBuf.byteOffset + sampleXerBuf.byteLength), 'sample-resource-by-code.xer');
  assert.equal(r.kind, 'XER');
  assert.ok(r.project.activities.length > 0);
  const warningItems = normalizeWarnings(r.meta.warnings, r.meta.diagnostics);
  const changes = buildSkippedAndChanged(r.kind, r.project, r.meta);
  const logText = buildImportLogText({
    status: 'ok',
    kind: r.kind,
    name: 'sample-resource-by-code.xer',
    rows: [
      ['Projects', '1'],
      ['WBS nodes', String(new Set(r.project.activities.map(a => a.wbs).filter(Boolean)).size)],
      ['Activities', String(r.project.activities.length)],
      ['Relationships', String(r.project.activities.reduce((n, a) => n + (a.preds || []).length, 0))],
      ['Resources', String((r.project.resources || []).length)],
      ['Calendars', String(Object.keys(r.project.calendars || {}).length)],
    ],
    changes,
    warningItems,
  });
  assert.ok(logText.includes('Solvarium Import Log'));
  assert.ok(logText.includes('Activities:'));
});

test('truncated XER surfaces missing %E and truncated row diagnostics with suggested fix', () => {
  const truncated = [
    'ERMHDR\t20.12\t2026-12-18\tProject\tadmin\tadmin\tdb\tPM\tUSD',
    '%T\tPROJECT',
    '%F\tproj_id\tproj_short_name\texport_flag\tplan_start_date',
    '%R\t1\tTRUNC\tY\t2026-01-05 08:00',
    '%T\tCALENDAR',
    '%F\tclndr_id\tclndr_name\tday_hr_cnt',
    '%R\t10\tStd 5x8\t8',
    '%T\tTASK',
    '%F\ttask_id\tproj_id\ttask_code\ttask_name\tclndr_id\ttarget_drtn_hr_cnt',
    '%R\t100\t1\tA100\tMobilize\t10\t16',
    '%R\t101\t1\tA101\tCutOffRow',
  ].join('\n');
  const buf = new TextEncoder().encode(truncated).buffer;
  const r = readSchedule(buf, 'truncated.xer');
  const codes = (r.meta.diagnostics || []).map(d => d.code);
  assert.ok(codes.includes('XER_MISSING_END_MARKER'), 'expected XER_MISSING_END_MARKER');
  assert.ok(codes.includes('XER_TRUNCATED_ROW'), 'expected XER_TRUNCATED_ROW');
  const wItems = normalizeWarnings(r.meta.warnings, r.meta.diagnostics);
  assert.ok(wItems.some(w => /%E|truncated/i.test(w.message) && /Re-export/i.test(w.fix)));
  const changes = buildSkippedAndChanged('XER', r.project, r.meta);
  assert.ok(changes.some(c => /truncated/i.test(c.what)));
});

test('wrong encoding XER falls back to windows-1252 and warns planner', () => {
  const ascii = [
    'ERMHDR\t20.12\t2026-12-18\tProject\tadmin\tadmin\tdb\tPM\tUSD',
    '%T\tPROJECT',
    '%F\tproj_id\tproj_short_name\texport_flag\tplan_start_date',
    '%R\t1\tENC\tY\t2026-01-05 08:00',
    '%T\tCALENDAR',
    '%F\tclndr_id\tclndr_name\tday_hr_cnt',
    '%R\t10\tStd\t8',
    '%T\tTASK',
    '%F\ttask_id\tproj_id\ttask_code\ttask_name\tclndr_id\ttarget_drtn_hr_cnt',
    '%R\t100\t1\tA100\tCafX_Activity\t10\t16',
    '%E',
  ].join('\n');
  const bytes = new Uint8Array(Buffer.from(ascii, 'latin1'));
  const xPos = ascii.indexOf('CafX');
  bytes[xPos + 3] = 0xE9; // Windows-1252 'é' (invalid standalone UTF-8 byte)
  const info = decodeXERBytesWithInfo(bytes);
  assert.equal(info.fallback, true);
  assert.equal(info.encoding, 'windows-1252');
  const r = readSchedule(bytes.buffer, 'latin1-enc.xer');
  assert.equal(r.meta.encoding.fallback, true);
  const wItems = normalizeWarnings(r.meta.warnings, r.meta.diagnostics);
  assert.ok(wItems.some(w => /not valid UTF-8/i.test(w.message) && /UTF-8/i.test(w.fix)));
  const changes = buildSkippedAndChanged('XER', r.project, r.meta);
  assert.ok(changes.some(c => /windows-1252/i.test(c.what)));
});

test('missing calendars in XER warns and suggests Calendars (F05)', () => {
  const noCal = [
    'ERMHDR\t20.12\t2026-12-18\tProject\tadmin\tadmin\tdb\tPM\tUSD',
    '%T\tPROJECT',
    '%F\tproj_id\tproj_short_name\texport_flag\tplan_start_date',
    '%R\t1\tNOCAL\tY\t2026-01-05 08:00',
    '%T\tTASK',
    '%F\ttask_id\tproj_id\ttask_code\ttask_name\tclndr_id\ttarget_drtn_hr_cnt',
    '%R\t100\t1\tA100\tFoundation\t999\t24',
    '%E',
  ].join('\n');
  const r = readSchedule(new TextEncoder().encode(noCal).buffer, 'missing-cal.xer');
  const wItems = normalizeWarnings(r.meta.warnings, r.meta.diagnostics);
  assert.ok(wItems.some(w => /calendar/i.test(w.message) && /F05/.test(w.fix)));
  const changes = buildSkippedAndChanged('XER', r.project, r.meta);
  assert.ok(changes.some(c => /calendar/i.test(c.what)));
});

test('unknown XER tables and columns are preserved and reported clearly', () => {
  const unk = [
    'ERMHDR\t20.12\t2026-12-18\tProject\tadmin\tadmin\tdb\tPM\tUSD',
    '%T\tPROJECT',
    '%F\tproj_id\tproj_short_name\texport_flag\tplan_start_date\tcustom_proj_tag',
    '%R\t1\tUNK\tY\t2026-01-05 08:00\tTAG-A',
    '%T\tCALENDAR',
    '%F\tclndr_id\tclndr_name\tday_hr_cnt',
    '%R\t10\tStd\t8',
    '%T\tTASK',
    '%F\ttask_id\tproj_id\ttask_code\ttask_name\tclndr_id\ttarget_drtn_hr_cnt\tcustom_zone',
    '%R\t100\t1\tA100\tInstall\t10\t16\tNORTH',
    '%T\tVENDOR_EXTRA',
    '%F\tid\tnote',
    '%R\t1\thello',
    '%E',
  ].join('\n');
  const r = readSchedule(new TextEncoder().encode(unk).buffer, 'unknown-fields.xer');
  const codes = (r.meta.diagnostics || []).map(d => d.code);
  assert.ok(codes.includes('XER_UNKNOWN_TABLE_PRESERVED'));
  assert.ok(codes.includes('XER_UNKNOWN_COLUMN_PRESERVED'));
  const changes = buildSkippedAndChanged('XER', r.project, r.meta);
  assert.ok(changes.some(c => /Preserved/i.test(c.what)));
});

test('unsupported MS Project XML features report clear unmapped changes and fixes', () => {
  const msp = `<?xml version="1.0" encoding="UTF-8"?>
<Project xmlns="http://schemas.microsoft.com/project">
  <Name>MSP Unsupported Features</Name>
  <StartDate>2026-01-05T08:00:00</StartDate>
  <MinutesPerDay>480</MinutesPerDay>
  <CalendarUID>1</CalendarUID>
  <Calendars><Calendar><UID>1</UID><Name>Standard</Name><IsBaseCalendar>1</IsBaseCalendar></Calendar></Calendars>
  <Tasks>
    <Task><UID>0</UID><ID>0</ID><Name>Root</Name><Summary>1</Summary><OutlineLevel>0</OutlineLevel></Task>
    <Task><UID>1</UID><ID>1</ID><Name>Phase 1</Name><Summary>1</Summary><OutlineLevel>1</OutlineLevel></Task>
    <Task>
      <UID>2</UID><ID>2</ID><Name>Manual Recurring Split</Name><Summary>0</Summary><OutlineLevel>2</OutlineLevel>
      <Duration>PT16H0M0S</Duration><Start>2026-01-05T08:00:00</Start><Finish>2026-01-06T17:00:00</Finish>
      <Manual>1</Manual><Recurring>1</Recurring><SplitParts><SplitPart><Start>2026-01-05T08:00:00</Start></SplitPart></SplitParts>
      <ConstraintType>9</ConstraintType>
      <Baseline><Number>2</Number><Start>2026-01-05T08:00:00</Start><Finish>2026-01-06T17:00:00</Finish></Baseline>
      <PredecessorLink><PredecessorUID>1</PredecessorUID><Type>1</Type><LinkLag>50</LinkLag><LagFormat>19</LagFormat></PredecessorLink>
    </Task>
  </Tasks>
</Project>`;
  const r = readSchedule(new TextEncoder().encode(msp).buffer, 'msp-unsupported.xml');
  assert.equal(r.kind, 'MSPXML');
  const unmapped = r.meta.unmapped || [];
  assert.ok(unmapped.some(u => /manually scheduled/i.test(u)));
  assert.ok(unmapped.some(u => /recurring task/i.test(u)));
  assert.ok(unmapped.some(u => /split task/i.test(u)));
  assert.ok(unmapped.some(u => /percent lag/i.test(u)));
  assert.ok(unmapped.some(u => /summary tasks/i.test(u)));
  assert.ok(unmapped.some(u => /baselines 1-10/i.test(u)));
  const wItems = normalizeWarnings(r.meta.warnings);
  assert.ok(wItems.every(w => w.fix && w.fix.length > 10));
});

test('empty file, wrong file type, and very large file produce actionable error summaries', () => {
  // Empty file
  let errEmpty = '';
  try { readSchedule(new Uint8Array(0).buffer, 'empty.xer'); } catch (e) { errEmpty = e.message; }
  assert.ok(errEmpty);
  const sumEmpty = buildImportErrorSummary('empty.xer', errEmpty);
  assert.equal(sumEmpty.status, 'error');
  assert.match(sumEmpty.headline, /empty/i);
  assert.ok(sumEmpty.whatToDo.length >= 2);

  // Wrong file type (.exe)
  let errExe = '';
  try { readSchedule(new Uint8Array([0x4D, 0x5A, 0x90, 0x00]).buffer, 'setup.exe'); } catch (e) { errExe = e.message; }
  assert.ok(errExe);
  const sumExe = buildImportErrorSummary('setup.exe', errExe);
  assert.match(sumExe.headline, /Unsupported file type/i);
  assert.ok(sumExe.logText.includes('Status: FAILED'));

  // Fake .xer (wrong signature)
  let errFake = '';
  try { readSchedule(new TextEncoder().encode('hello not an xer').buffer, 'fake.xer'); } catch (e) { errFake = e.message; }
  assert.ok(errFake);
  const sumFake = buildImportErrorSummary('fake.xer', errFake);
  assert.match(sumFake.headline, /does not match/i);

  // Very large file (> 50 MB)
  const bigMsg = sizeProblem(55 * 1024 * 1024);
  assert.ok(bigMsg);
  const sumBig = buildImportErrorSummary('huge-schedule.xer', bigMsg, { size: 55 * 1024 * 1024 });
  assert.match(sumBig.headline, /too large/i);
  assert.ok(sumBig.whatToDo.some(s => /50 MB/i.test(s)));
});

function buildSyntheticSprj({ includeCalendar = false, truncateCount = false } = {}) {
  const parts = [];
  const u32 = (v) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v, true); return b; };
  const u16 = (v) => { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, v, true); return b; };
  const enc = (s) => new Uint8Array(Buffer.from(s, 'latin1'));
  const lpStr = (s) => { const b = enc(s); return [u32(b.length), b]; };
  const strTag = (tag, s) => {
    const b = enc(s);
    return [u16(tag), u16(5), u16(b.length), b];
  };
  const numTag = (tag, v) => {
    const b = new Uint8Array(8);
    new DataView(b.buffer).setFloat64(0, v, true);
    return [u16(tag), u16(1), b];
  };
  const dictEntry = (code, caption, tag, typ) => [
    new Uint8Array([0x67, 0x00, 0x24, 0x00, 0x00, 0x00]),
    ...strTag(1, code),
    ...strTag(2, caption),
    u16(tag), u16(typ),
    new Uint8Array([0x0A, 0, 0, 0, 0, 0x04, 0, 0, 0xFF, 0xFF, 0xFF, 0x7F]),
  ];
  const trailer = new Uint8Array([0x01, 0x00, 0x00, 0x00, 0x00, 0x10, 0x10, 0x00, 0x0a]);
  const writeRec = (kind, tagCount, tagChunks) => [
    u16(kind), u32(tagCount * 12), ...tagChunks, new Uint8Array([0, 0, 0, 0, 1, 2, 3, 4]),
  ];
  parts.push(u32(0x2E539A16));
  parts.push(...lpStr('Spider Project'));
  parts.push(u32(14));
  parts.push(...lpStr('Synthetic Spider'));
  parts.push(u32(24));
  parts.push(...strTag(0x47, 'SYNTH'));
  parts.push(...strTag(0x02, 'Synthetic Spider'));
  parts.push(new Uint8Array([111, 0x00, 0x0A]), u32(truncateCount ? 8 : 4), new Uint8Array([0x04, 0x00, 0x00]));
  parts.push(...writeRec(111, 3, [...strTag(1, 'A1'), ...strTag(2, 'Mobilize'), ...numTag(3, 16)]));
  parts.push(new Uint8Array([0, 0, 0, 0]), trailer);
  parts.push(...dictEntry('Code', 'Code', 1, 5));
  parts.push(...dictEntry('Name', 'Name', 2, 5));
  parts.push(...dictEntry('DurPlan', 'DurPlan', 3, 1));
  if (includeCalendar) {
    parts.push(new Uint8Array([116, 0x00, 0x0A]), u32(4), new Uint8Array([0x04, 0x00, 0x00]));
    parts.push(...writeRec(116, 2, [...strTag(1, 'STD'), ...strTag(2, 'Standard 5d')]));
    parts.push(new Uint8Array([0, 0, 0, 0]), trailer);
    parts.push(...dictEntry('Code', 'Code', 1, 5));
    parts.push(...dictEntry('Name', 'Name', 2, 5));
  }
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

test('P6 XML clean, missing calendars, unsupported features, and encoding diagnostics work', () => {
  const cleanP6 = `<?xml version="1.0" encoding="UTF-8"?>
<APIBusinessObjects version="20.12">
  <Calendar><ObjectId>1</ObjectId><Name>Std 5x8</Name><IsDefault>1</IsDefault><HoursPerDay>8</HoursPerDay></Calendar>
  <Project>
    <ObjectId>10</ObjectId><Id>P6DEMO</Id><Name>P6 XML Demo</Name><PlannedStartDate>2026-01-05T08:00:00</PlannedStartDate>
    <Activity><ObjectId>100</ObjectId><Id>A100</Id><Name>Site Prep</Name><Type>Task Dependent</Type><CalendarObjectId>1</CalendarObjectId><PlannedDuration>16</PlannedDuration></Activity>
    <Activity><ObjectId>101</ObjectId><Id>A101</Id><Name>Pour Slab</Name><Type>Task Dependent</Type><CalendarObjectId>1</CalendarObjectId><PlannedDuration>24</PlannedDuration></Activity>
    <Relationship><ObjectId>200</ObjectId><PredecessorActivityObjectId>100</PredecessorActivityObjectId><SuccessorActivityObjectId>101</SuccessorActivityObjectId><Type>Finish to Start</Type><Lag>0</Lag></Relationship>
  </Project>
</APIBusinessObjects>`;
  const rClean = readSchedule(new TextEncoder().encode(cleanP6).buffer, 'clean-demo.p6xml');
  assert.equal(rClean.kind, 'P6XML');
  assert.equal(rClean.project.activities.length, 2);

  const p6Warn = `<?xml version="1.0" encoding="UTF-8"?>
<APIBusinessObjects version="20.12">
  <Project>
    <ObjectId>10</ObjectId><Id>P6WARN</Id><Name>P6 XML Warnings</Name><PlannedStartDate>2026-01-05T08:00:00</PlannedStartDate>
    <Activity><ObjectId>100</ObjectId><Id>A100</Id><Name>CafX Work</Name><Type>Hammock</Type><PrimaryConstraintType>CustomPin</PrimaryConstraintType><PlannedDuration>16</PlannedDuration></Activity>
    <Risk><ObjectId>7</ObjectId></Risk>
  </Project>
</APIBusinessObjects>`;
  const encBytes = new Uint8Array(Buffer.from(p6Warn, 'latin1'));
  encBytes[p6Warn.indexOf('CafX') + 3] = 0xE9;
  const rWarn = readSchedule(encBytes.buffer, 'p6-warn-enc.p6xml');
  assert.equal(rWarn.kind, 'P6XML');
  assert.equal(rWarn.meta.encoding.fallback, true);
  assert.ok((rWarn.meta.diagnostics || []).some(d => d.code === 'P6XML_MISSING_CALENDARS'));
  const wItems = normalizeWarnings(rWarn.meta.warnings, rWarn.meta.diagnostics);
  assert.ok(wItems.some(w => /not valid UTF-8/i.test(w.message) && /UTF-8/i.test(w.fix)));
  assert.ok(wItems.some(w => /Calendar/i.test(w.message) && /F05/.test(w.fix)));
  assert.ok(wItems.some(w => /Risk/i.test(w.message) && /round-trip|export/i.test(w.fix)));
  const changes = buildSkippedAndChanged('P6XML', rWarn.project, rWarn.meta);
  assert.ok(changes.some(c => /windows-1252/i.test(c.what)));
  assert.ok(changes.some(c => /calendar/i.test(c.what)));
  assert.ok(changes.some(c => /Risk/i.test(c.what) && /P6 XML/i.test(c.why)));
});

test('broken P6 XML variants produce plain actionable error cards', () => {
  let errTrunc = '';
  try { readSchedule(new TextEncoder().encode('<APIBusinessObjects><Project><ObjectId>1</ObjectId>').buffer, 'truncated.p6xml'); } catch (e) { errTrunc = e.message; }
  assert.ok(errTrunc);
  const sTrunc = buildImportErrorSummary('truncated.p6xml', errTrunc);
  assert.match(sTrunc.headline, /incomplete or malformed/i);

  let errNoProj = '';
  try { readSchedule(new TextEncoder().encode('<APIBusinessObjects></APIBusinessObjects>').buffer, 'no-project.p6xml'); } catch (e) { errNoProj = e.message; }
  assert.ok(errNoProj);
  const sNoProj = buildImportErrorSummary('no-project.p6xml', errNoProj);
  assert.match(sNoProj.headline, /no project data/i);

  let errWrong = '';
  try { readSchedule(new TextEncoder().encode('not xml at all').buffer, 'wrong.p6xml'); } catch (e) { errWrong = e.message; }
  assert.ok(errWrong);
  const sWrong = buildImportErrorSummary('wrong.p6xml', errWrong);
  assert.match(sWrong.headline, /does not match/i);
  assert.ok(sWrong.whatToDo.some(s => /Classic Layout XML|P6 XML/i.test(s)));

  let errEmpty = '';
  try { readSchedule(new Uint8Array(0).buffer, 'empty.p6xml'); } catch (e) { errEmpty = e.message; }
  assert.ok(errEmpty);
  assert.match(buildImportErrorSummary('empty.p6xml', errEmpty).headline, /empty/i);
});

test('Spider .sprj clean, missing calendars, and broken variants produce clear results and error cards', () => {
  const sprjNoCal = buildSyntheticSprj({ includeCalendar: false });
  const rSprj = readSchedule(sprjNoCal.buffer, 'demo-no-cal.sprj');
  assert.equal(rSprj.kind, 'SPJ');
  assert.equal(rSprj.project.activities.length, 1);
  assert.ok((rSprj.meta.diagnostics || []).some(d => d.code === 'SPRJ_MISSING_CALENDARS'));
  const wItems = normalizeWarnings(rSprj.meta.warnings, rSprj.meta.diagnostics);
  assert.ok(wItems.some(w => /calendar/i.test(w.message) && /F05/.test(w.fix)));
  const changes = buildSkippedAndChanged('SPJ', rSprj.project, rSprj.meta);
  assert.ok(changes.some(c => /calendar/i.test(c.what)));

  let errTrunc = '';
  try { readSchedule(buildSyntheticSprj({ truncateCount: true }).buffer, 'truncated.sprj'); } catch (e) { errTrunc = e.message; }
  assert.ok(errTrunc);
  const sTrunc = buildImportErrorSummary('truncated.sprj', errTrunc);
  assert.match(sTrunc.headline, /Spider \.sprj.*incomplete or unreadable/i);
  assert.ok(sTrunc.whatToDo.some(s => /SDPM Layout|Spider Project/i.test(s)));

  const cutOffMagic = new Uint8Array(80);
  new DataView(cutOffMagic.buffer).setUint32(0, 0x2E539A16, true);
  let errShort = '';
  try { readSchedule(cutOffMagic.buffer, 'cut-off.sprj'); } catch (e) { errShort = e.message; }
  assert.ok(errShort);
  assert.match(buildImportErrorSummary('cut-off.sprj', errShort).headline, /Spider \.sprj.*incomplete or unreadable/i);

  let errWrong = '';
  try { readSchedule(new TextEncoder().encode('plain text not sprj').buffer, 'wrong.sprj'); } catch (e) { errWrong = e.message; }
  assert.ok(errWrong);
  const sWrong = buildImportErrorSummary('wrong.sprj', errWrong);
  assert.match(sWrong.headline, /does not match/i);
  assert.ok(sWrong.whatToDo.some(s => /Spider/i.test(s)));

  let errEmpty = '';
  try { readSchedule(new Uint8Array(0).buffer, 'empty.sprj'); } catch (e) { errEmpty = e.message; }
  assert.ok(errEmpty);
  assert.match(buildImportErrorSummary('empty.sprj', errEmpty).headline, /empty/i);
});

// IMP-LOC-01: every results-panel label resolves from the locale table in all twelve locales,
// and the component source carries no hardcoded English seat names to fall back on.
test('the results panel announces and labels every seat from the locale table', () => {
  const KEYS = ['import.panel_summary', 'import.panel_failed', 'import.close_panel', 'import.err_default', 'import.sec_what_to_do', 'import.sec_changes', 'import.more_in_log', 'import.action_hint', 'import.sec_warnings', 'import.fix_prefix', 'import.no_warnings_line', 'import.open_gantt', 'import.try_another', 'import.log_download'];
  const slots = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join(',');
  const en = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../src/i18n/en.json'), 'utf8'));
  // every shipped locale table on disk (reviewed en/id + the ten machine drafts) carries the rows with matching slots
  for (const { code } of LOCALES) {
    const t = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, `../src/i18n/${code}.json`), 'utf8'));
    for (const k of KEYS) {
      assert.ok(typeof t[k] === 'string' && t[k].trim(), `${code}:${k} missing row`);
      assert.equal(slots(t[k]), slots(en[k]), `${code}:${k} slot drift vs en`);
    }
  }
  // source pin: no hardcoded seat names may return to ImportPanel.tsx
  const src = fs.readFileSync(path.resolve(import.meta.dirname, '../src/views/ImportPanel.tsx'), 'utf8');
  for (const lit of ['Import summary', 'Import failed', 'Could not import this file', 'What to do', 'Warnings &amp; suggested fixes', 'No warnings — all schedule data imported cleanly.', 'Open in Gantt', 'Try another file', 'Download .txt']) {
    assert.ok(!src.includes(`"${lit}"`) && !src.includes(`>${lit}<`), `hardcoded literal returned: ${lit}`);
  }
  assert.ok(!/aria-label="Close"|title="Close"/.test(src), 'hardcoded Close label returned');
});

console.log(`\ntest-import-results: ${passed} passed, 0 failed`);

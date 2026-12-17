import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

import { engineApi } from '../src/engine/engineApi.js';
import { parseXER, writeXER } from '../src/io/xer.js';
import { parseXML, p6xmlToTables } from '../src/io/p6xml.js';
import { writeP6XML } from '../src/io/p6xmlWrite.js';
import { mspxmlToTables, writeMSPXML } from '../src/io/mspxml.js';
import { sprjToSpiderJSON, sprjLayout } from '../src/io/sprj.js';
import { encodeSprj } from '../src/io/sprjWrite.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG = join(HERE, '..', 'src', 'engine', 'wasm', 'pkg', 'solvarium_wasm.js');
const WASM = join(HERE, '..', 'src', 'engine', 'wasm', 'pkg', 'solvarium_wasm_bg.wasm');

if (!existsSync(PKG) || !existsSync(WASM)) {
  console.log('SKIP test-rsf-w2a-parsers: wasm pkg not built');
  process.exit(0);
}

const mod = await import(PKG);
await mod.default(readFileSync(WASM));
await engineApi.load(mod);

let passed = 0;
const check = (name, fn) => {
  fn();
  passed++;
  console.log(`PASS  ${name}`);
};

const SAMPLE_XER = [
  'ERMHDR\t20.12\t2026-12-16\tProject\tadmin\tadmin\tdbxDatabaseNoName\tProject Management\tUSD',
  '%T\tPROJECT',
  '%F\tproj_id\tproj_short_name\tclndr_id\tplan_start_date\tlast_recalc_date\texport_flag',
  '%R\t1\tDEMO\t10\t2026-01-05 08:00\t2026-01-05 08:00\tY',
  '%T\tCALENDAR',
  '%F\tclndr_id\tclndr_name\tclndr_type\tdefault_flag\tday_hr_cnt\tclndr_data',
  '%R\t10\tStandard 5d\tCA_Base\tY\t8\t(0||CalendarData()((0||DaysOfWeek()((0||1()())(0||2()((0||0(s|08:00|f|16:00)())))(0||3()((0||0(s|08:00|f|16:00)())))(0||4()((0||0(s|08:00|f|16:00)())))(0||5()((0||0(s|08:00|f|16:00)())))(0||6()((0||0(s|08:00|f|16:00)())))(0||7()())))(0||Exceptions()())))',
  '%T\tPROJWBS',
  '%F\twbs_id\tproj_id\tproj_node_flag\twbs_short_name\twbs_name\tparent_wbs_id',
  '%R\t100\t1\tY\tDEMO\tDemo Root\t',
  '%T\tTASK',
  '%F\ttask_id\tproj_id\twbs_id\tclndr_id\ttask_code\ttask_name\ttask_type\tstatus_code\ttarget_drtn_hr_cnt\tremain_drtn_hr_cnt',
  '%R\t1001\t1\t100\t10\tA10\tSite ""Prep""\tTT_Task\tTK_NotStart\t16\t16',
  '%R\t1002\t1\t100\t10\tA20\tFoundation\tTT_Task\tTK_NotStart\t24\t24',
  '%T\tTASKPRED',
  '%F\ttask_pred_id\ttask_id\tpred_task_id\tproj_id\tpred_proj_id\tpred_type\tlag_hr_cnt',
  '%R\t501\t1002\t1001\t1\t1\tPR_FS\t0',
  '%R\t502\t9999\t1001\t1\t1\tPR_FS\t0',
  '%T\tCUSTOM_EXT',
  '%F\text_id\tpayload',
  '%R\t1\tkeep_me',
  '%E',
].join('\r\n');

check('XER parseXER & writeXER WASM == JS oracle (with BOM, quotes, unknown table)', () => {
  engineApi.flag = false;
  const jsParsed = parseXER('\uFEFF' + SAMPLE_XER);
  assert.equal(engineApi.lastEngine, 'js');
  const jsWritten = writeXER(jsParsed);

  engineApi.flag = true;
  const rsParsed = parseXER('\uFEFF' + SAMPLE_XER);
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.deepEqual(rsParsed, jsParsed);
  assert.equal(Object.getPrototypeOf(rsParsed.tables), null);
  assert.equal(Object.getPrototypeOf(rsParsed.tables.TASK.rows[0]), null);
  assert.equal(rsParsed.tables.TASK.rows[0].task_name, 'Site "Prep"');

  const rsWritten = writeXER(rsParsed);
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.equal(rsWritten, jsWritten);
});

check('XER validateXer reports unknown table and orphan TASKPRED diagnostics', () => {
  engineApi.flag = true;
  const val = engineApi.validateXer(SAMPLE_XER);
  assert.ok(val && val.ok);
  assert.equal(engineApi.lastEngine, 'wasm');
  const codes = val.diagnostics.map(d => d.code);
  assert.ok(codes.includes('XER_UNKNOWN_TABLE_PRESERVED'));
  assert.ok(codes.includes('XER_ORPHAN_TASKPRED'));
});

check('P6 XML parseXML, p6xmlToTables, writeP6XML WASM == JS oracle + preserveXml + validateXml', () => {
  engineApi.flag = true;
  const px = parseXER(SAMPLE_XER);
  const baseXml = writeP6XML(px).replace(
    '</APIBusinessObjects>',
    '<ResourceCurve><ObjectId>77</ObjectId><Name>Bell</Name></ResourceCurve>\n</APIBusinessObjects>',
  );

  engineApi.flag = false;
  const jsTree = parseXML(baseXml);
  const jsTables = p6xmlToTables(baseXml);
  assert.equal(engineApi.lastEngine, 'js');

  engineApi.flag = true;
  const rsTree = parseXML(baseXml);
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.deepEqual(rsTree, jsTree);
  const rsTables = p6xmlToTables(baseXml);
  assert.deepEqual(rsTables, jsTables);

  const reExported = writeP6XML(rsTables.px);
  const preserved = engineApi.preserveXml(baseXml, reExported);
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.ok(preserved.includes('<ResourceCurve><ObjectId>77</ObjectId><Name>Bell</Name></ResourceCurve>'));

  const rep = engineApi.validateXml(preserved);
  assert.equal(rep.format, 'p6xml');
  assert.equal(rep.taskCount, 2);
  assert.ok(rep.preservedElements.includes('ResourceCurve'));
});

check('MSPDI XML parseXML, mspxmlToTables, writeMSPXML WASM == JS oracle + preserveXml + validateXml', () => {
  engineApi.flag = true;
  const px = parseXER(SAMPLE_XER);
  const baseMsp = writeMSPXML(px).replace(
    '</Project>',
    '<CustomMetadata><Owner>Enrico</Owner></CustomMetadata>\n</Project>',
  );

  engineApi.flag = false;
  const jsMsp = mspxmlToTables(baseMsp);
  assert.equal(engineApi.lastEngine, 'js');

  engineApi.flag = true;
  const rsMsp = mspxmlToTables(baseMsp);
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.deepEqual(rsMsp, jsMsp);

  const reExported = writeMSPXML(rsMsp.px);
  const preserved = engineApi.preserveXml(baseMsp, reExported);
  assert.ok(preserved.includes('<CustomMetadata><Owner>Enrico</Owner></CustomMetadata>'));

  const rep = engineApi.validateXml(preserved);
  assert.equal(rep.format, 'mspxml');
  assert.ok(rep.preservedElements.includes('CustomMetadata'));
});

check('MPP header probe distinguishes OLE, XML, and invalid binaries', () => {
  engineApi.flag = true;
  const ole = new Uint8Array(512);
  ole.set([0xD0, 0xCF, 0x11, 0xE0], 0);
  const pOle = engineApi.inspectMpp(ole);
  assert.equal(pOle.kind, 'mpp-ole');
  assert.equal(pOle.isOle, true);
  assert.equal(pOle.diagnostics.length, 0);

  const xml = new TextEncoder().encode('<?xml version="1.0"?><Project xmlns="http://schemas.microsoft.com/project"/>');
  const pXml = engineApi.inspectMpp(xml);
  assert.equal(pXml.kind, 'mspxml');
  assert.equal(pXml.isXml, true);

  const bad = new TextEncoder().encode('not-an-mpp');
  const pBad = engineApi.inspectMpp(bad);
  assert.equal(pBad.kind, 'unknown');
  assert.equal(pBad.diagnostics[0].code, 'MPP_UNKNOWN_FORMAT');
});

import { officialDemoFile } from './fixtures.mjs';
const roadDemo = officialDemoFile('spider/sprj/1km_road.005.sprj') || '';
if (existsSync(roadDemo)) {
  check('Spider .sprj real demo (1km_road_5.sprj): WASM == JS oracle + encodeSprj round-trip + validateSprj', () => {
    const bytes = readFileSync(roadDemo);
    engineApi.flag = false;
    const jsLayout = sprjLayout(bytes);
    const jsJson = sprjToSpiderJSON(bytes, { name: '1km_road_5.sprj' });
    assert.equal(engineApi.lastEngine, 'js');

    engineApi.flag = true;
    const rsLayout = sprjLayout(bytes);
    assert.equal(engineApi.lastEngine, 'wasm');
    assert.equal(rsLayout.tables.length, jsLayout.tables.length);
    assert.equal(rsLayout.dicts.length, jsLayout.dicts.length);

    const rsJson = sprjToSpiderJSON(bytes, { name: '1km_road_5.sprj' });
    assert.equal(engineApi.lastEngine, 'wasm');
    assert.deepEqual(rsJson, jsJson);

    const encoded = encodeSprj(rsJson, bytes);
    const decodedBack = sprjToSpiderJSON(encoded, { name: '1km_road_5.sprj' });
    assert.equal(decodedBack.activities.length, jsJson.activities.length);
    assert.equal(decodedBack.links.length, jsJson.links.length);

    const val = engineApi.validateSprj(bytes);
    assert.ok(val && val.tableCount === jsLayout.tables.length);
  });
}

console.log(`test-rsf-w2a-parsers: ${passed} passed, 0 failed`);

// F42 sample datasets (APP-012): every sample is synthetic, loads through the importers and gives the hand-computed dates. Pure logic, no browser.
//
// Usage: node scripts/test-sample-sets.mjs
import assert from 'node:assert/strict';
import { unzipSync } from 'fflate';
import '../src/i18n/ws/register.js';
import * as S from '../src/workspace/logic/sampleSets.js';
import * as TU from '../src/workspace/logic/tutorials.js';
import { spiderToProject } from '../src/io/spider.js';
import { spiderAnalysis } from '../src/analysis/parity/api.js';
import { runSpiderLevel } from '../src/analysis/parity/spiderLevel.js';
import { readTsvSet } from '../src/workspace/logic/spiderTsv.js';
import c01 from '../src/i18n/ws/c01.json' with { type: 'json' };
import c10 from '../src/i18n/ws/c10.json' with { type: 'json' };

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const iso = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
const load = (key, i = 0) => spiderToProject(JSON.parse(S.SAMPLES[key].files()[i].text)).project;
const an = (key, i = 0) => spiderAnalysis(load(key, i));

// every workflow without a House A fixture has a sample; the sample key exists; deterministic bytes
eq(Object.keys(S.SAMPLE_OF), ['u1', 'u3', 'u4', 'u5', 'u6', 'u7', 'u11', 'batch', 'tsv', 'ctl', 'sdpm', 'finmat'], 'twelve workflows get a sample (ctl, sdpm, finmat: I-07, test:imex)');
for (const [id, key] of Object.entries(S.SAMPLE_OF)) {
  ok(S.SAMPLES[key], id + ' -> ' + key);
  const a = S.SAMPLES[key].files(), b = S.SAMPLES[key].files();
  ok(a.length && a.every((f, i) => f.name === b[i].name && (f.text ? f.text === b[i].text : Buffer.compare(Buffer.from(f.bytes), Buffer.from(b[i].bytes)) === 0)), key + ' is deterministic');
}
// synthetic: no address, no path
for (const key of Object.keys(S.SAMPLES)) for (const f of S.SAMPLES[key].files()) if (f.text) ok(!/@|[A-Za-z]:\\|\/Users\//.test(f.text), key + ' holds no address or path');

// hand-computed dates (start Mon 15-Jul-2024 08:00)
eq(iso(an('props').finish), '2024-08-07 17:00', 'props: 5 + 10 + 3 = 18 wd');
eq(iso(an('wbs').finish), '2024-08-01 17:00', 'wbs: A + D + B2 + E = 4 + 0 + 8 + 2 = 14 wd');
{ const a = an('wbs'); ok(a.byCode.get('B1').EF < a.byCode.get('B2').EF && a.byCode.get('D').EF === a.byCode.get('A').EF, 'wbs: the decision milestone sits at the finish of A; branch B1 is shorter (float)'); }
{ const a = an('cal'); eq([iso(a.byCode.get('A').EF), iso(a.byCode.get('P').ES), iso(a.byCode.get('P').EF), iso(a.byCode.get('B').ES), iso(a.finish)], ['2024-07-26 17:00', '2024-07-22 08:00', '2024-07-24 17:00', '2024-07-27 08:00', '2024-08-02 17:00'], 'cal: A Fri 26-Jul, P (not before 22-Jul) Wed 24-Jul, B on Mon-Sat starts Sat 27-Jul and counts Sat, Mon..Fri = 6 d to Fri 02-Aug'); }
{
  const a = an('res'); eq(iso(a.finish), '2024-07-19 17:00', 'res: unlevelled 5 wd');
  const p = load('res');
  eq(p.activities.filter(x => x.id.startsWith('T')).length, 3, 'res: three tasks share the one Crane (peak 3 / capacity 1)');
  const run = runSpiderLevel(p); ok(run && run.ok !== false, 'res: the RSC run works on the sample');
  eq(iso(run.res.finish), '2024-08-02 17:00', 'res: levelled one after the other = 15 wd');
}
eq([iso(an('upd', 0).finish), iso(an('upd', 1).finish)], ['2024-08-07 17:00', '2024-08-12 17:00'], 'update 1 and 2: Build +3 d moves the finish 3 wd');
eq(S.SAMPLES.upd.files().map(f => JSON.parse(f.text).project.Code), ['SAMPLE-PROPS', 'SAMPLE-PROPS'], 'both updates carry the same project code');

// tsv: a zip of tables that the TSV reader gives back as the same 5 activities
{
  const f = S.SAMPLES.tsv.files()[0], z = unzipSync(f.bytes);
  const r = readTsvSet(Object.entries(z).map(([name, bytes]) => ({ name, bytes })), {});
  eq(r.project.activities.map(a => a.id).sort(), ['A', 'B1', 'B2', 'D', 'E'], 'tsv sample reads back as the wbs sample');
}

// the gallery: nine workflows have a sample; EN + ID labels for the download buttons
eq(TU.WORKFLOWS.filter(w => w.sample).map(w => w.id), ['u1', 'u3', 'u4', 'u5', 'u6', 'u7', 'ctl', 'u11', 'sdpm', 'finmat', 'batch', 'tsv'], 'workflows with a sample');
eq(TU.WORKFLOWS.filter(w => w.fixture || w.sample).length, 14, 'cf1, lvl and twelve samples: every workflow has one');
for (const k of ['sample_dl', 'sample_hint', 'tip_sample', 'sample_chip']) ok(c01.en['ws.f42.' + k] && c01.id['ws.f42.' + k] && c01.en['ws.f42.' + k] !== c01.id['ws.f42.' + k], 'EN + ID ws.f42.' + k);
for (const key of Object.keys(S.SAMPLES)) ok(c01.en['ws.f42.sample_' + key] && c01.id['ws.f42.sample_' + key], 'label for sample ' + key);

// I-07 board: file list as a range, NEW chips, gallery filter, new EN + ID strings
eq(S.fileRange(S.SAMPLES.ctl.files().map(f => f.name)), 'sample-ctl-m1…m4.json', 'control file list as a range');
eq(S.fileRange(['sample-sdpm.json']), 'sample-sdpm.json', 'one file stays as it is');
eq(S.fileRange(S.SAMPLES.upd.files().map(f => f.name)), 'sample-update-1…2.json', 'update pair as a range');
eq(S.NEW_SAMPLES, ['ctl', 'sdpm', 'finmat'], 'the three new cards');
{
  const title = (w) => c10.en['ws.f42.wf_' + w.id];
  eq(TU.filterWorkflows(TU.WORKFLOWS, '', title).length, 15, 'empty filter keeps all 15');
  eq(TU.filterWorkflows(TU.WORKFLOWS, 'river', title).length, 0, 'river matches no workflow (empty state)');
  eq(TU.filterWorkflows(TU.WORKFLOWS, ' FinMat ', title).map(w => w.id), ['finmat'], 'case-insensitive title match');
  eq(TU.filterWorkflows(TU.WORKFLOWS, '18.10', title).map(w => w.id), ['ctl'], 'PRD section match');
}
for (const k of ['empty', 'tip_filter_clear', 'tip_retry', 'filter_ph', 'filter_all', 'filter_n', 'filter_empty', 'filter_clear', 'chip_new', 'chip_assumed', 'loading', 'sample_fail', 'try_again', 'no_sample']) ok(c01.en['ws.f42.' + k] && c01.id['ws.f42.' + k] && c01.en['ws.f42.' + k] !== c01.id['ws.f42.' + k], 'EN + ID ws.f42.' + k);
ok(/sw001, river, pools, alloc, costs, SDPM are not shipped/.test(c01.en['ws.f42.sample_hint']), 'banner lists the vendor data that is not shipped');
// round 2: names known before building; a throwing build names its file; the FinMat card expects the stand-in's counts
for (const key of Object.keys(S.SAMPLES)) eq(S.SAMPLES[key].files().map(f => f.name), S.SAMPLES[key].names, key + ': names match the built files');
{
  const seen = [], orig = S.SAMPLES.ctl.files;
  try { S.SAMPLES.ctl.names.forEach((nm, i) => { seen.push(nm); if (i === 2) throw new Error('boom'); }); } catch {}
  eq(seen[seen.length - 1], 'sample-ctl-m3.json', 'the file in progress is the last one reported');
  const got = []; S.SAMPLES.ctl.files(nm => got.push(nm)); eq(got, S.SAMPLES.ctl.names, 'files(on) reports every name before building it');
}
eq(TU.WORKFLOWS.find(w => w.id === 'finmat').expected, ['12 activities, 3 resources, 14 assignments (stand-in)'], 'FinMat card expects the stand-in counts');
console.log(`sample sets: ${n} checks passed`);

// IMP-004: Microsoft Project .mpp reader — mapper and guard.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as E from '../src/engine/engine.js';
import { mppDataToProject, isOleCompound, mppToProject } from '../src/io/mpp.ts';
import { guardUpload, UPLOAD_EXTS } from '../src/io/uploadGuard.ts';
import { detectFormat } from '../src/io/readSchedule.js';
import { engineApi } from '../src/engine/engineApi.js';
import { networkFromProject } from '../src/analysis/parity/network.ts';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.ts';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

console.log('IMP-004 mppDataToProject');
{
  const data = {
    name: 'Demo road',
    startDate: '2024-07-15T08:00',
    finishDate: '2024-07-19T17:00',
    tasks: [
      { id: 1, name: 'Clear site', level: 1, startDate: '2024-07-15T08:00', finishDate: '2024-07-16T17:00', durationDays: 2, isSummary: false, isMilestone: false, parentId: null, predecessors: [] },
      { id: 2, name: 'Foundations', level: 1, startDate: '2024-07-17T08:00', finishDate: '2024-07-19T17:00', durationDays: 3, isSummary: false, isMilestone: false, parentId: null, predecessors: [{ taskId: 1, type: 'FS' }] },
      { id: 3, name: 'Finish', level: 1, startDate: '2024-07-19T17:00', finishDate: '2024-07-19T17:00', durationDays: 0, isSummary: false, isMilestone: true, parentId: null, predecessors: [{ taskId: 2, type: 'FS' }] },
    ],
  };
  const { project, meta } = mppDataToProject(data);
  ok(project.activities.length === 3 && project.name === 'Demo road', 'three activities');
  ok(meta.kind === 'MPP' && meta.startISO === '2024-07-15', 'meta');
  const a = project.activities.find((x) => x.id === 'T2');
  ok(a && a.preds.length === 1 && a.preds[0].id === 'T1' && a.preds[0].type === 'FS', 'FS predecessor');
  const cpm = E.solveCPM(project);
  ok(cpm.ok && cpm.makespanWd >= 5, 'CPM solves the imported network (makespan ' + cpm.makespanWd + ')');
  ok(project.activities.find((x) => x.id === 'T3').dur === 0, 'milestone has duration 0');
}

console.log('IMP-004 guard and detect');
{
  ok(UPLOAD_EXTS.includes('mpp'), 'mpp is an accepted upload extension');
  const ole = new Uint8Array([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1, ...new Array(100).fill(0)]);
  ok(isOleCompound(ole), 'isOleCompound');
  ok(guardUpload(ole, 'plan.mpp') == null, 'named .mpp passes the upload guard');
  ok(!!guardUpload(ole, 'plan.doc'), 'other OLE extensions are still refused');
  eq(detectFormat(ole, 'plan.mpp').kind, 'MPP', 'detectFormat names MPP');
  try {
    mppToProject(ole, { name: 'plan.mpp' });
    ok(false, 'a stub OLE without Props14 must throw');
  } catch (err) {
    ok(/Could not read|older Project|password|\.mpp/i.test(String(err.message)), 'plain-language refusal on a stub OLE: ' + err.message);
  }
}

const wasmBytes = new URL('../src/engine/wasm/pkg/solvarium_wasm_bg.wasm', import.meta.url);
if (existsSync(wasmBytes)) {
  const wasm = await import('../src/engine/wasm/pkg/solvarium_wasm.js');
  await wasm.default({ module_or_path: readFileSync(wasmBytes) });
  await engineApi.load(wasm);
  const bytes = readFileSync(new URL('./fixtures/mpp-split-progress.mpp', import.meta.url));
  const { project, meta } = mppToProject(bytes);
  const [task] = project.activities;
  eq([meta.dataDate, project.dataDate, project.mppStatusDate], ['2026-02-12', 3, Date.UTC(2026, 1, 12, 8)]);
  eq([task.actualStart, task.pctComplete, task.physicalPercentComplete, task.remain], ['2026-02-09T08:00', 40, 37, 3]);
  eq([task.suspend, task.resume], [Date.UTC(2026, 1, 10, 17), Date.UTC(2026, 1, 13, 8)]);
  eq(task.segments, [{ start: 0, finish: 2 }, { start: 4, finish: 5 }, { start: 9, finish: 11 }]);
  const net = networkFromProject(project, project.startDate);
  for (const backend of ['js', 'wasm']) {
    engineApi.flag = backend === 'wasm';
    const replay = engineApi.p6Cpm(net, {}, solveTimeCpm);
    eq(engineApi.lastEngine, backend);
    eq([replay.ES[0], replay.RS[0], replay.EF[0]], [Date.UTC(2026, 1, 9, 8), Date.UTC(2026, 1, 13, 8), Date.UTC(2026, 1, 19, 17)]);
  }
  engineApi.flag = null;

  if (process.env.SOLV_MPXJ_DATA) {
    const read = (name) => JSON.parse(wasm.decode_mpp_progress(readFileSync(join(process.env.SOLV_MPXJ_DATA, name))));
    const splits = read('mpp14splittask.mpp');
    ok(splits.ok, 'public MPP14 split file decoded');
    eq(splits.progress.statusDate, null);
    eq(Object.values(splits.progress.tasks).map((t) => t.splitParts.map((range) =>
      range.map((time) => new Date(time).toISOString().slice(0, 16)))), [
      [['2006-09-21T08:00', '2006-09-26T17:00'], ['2006-10-02T08:00', '2006-10-09T17:00']],
      [['2006-09-21T08:00', '2006-09-25T17:00'], ['2006-09-28T08:00', '2006-10-04T17:00'], ['2006-10-10T08:00', '2006-10-18T17:00']],
    ]);
    eq(read('mpp14header.mpp').progress.statusDate, Date.UTC(2006, 7, 1, 17, 35));
  }
} else {
  console.log('MPP14 WASM integration requires node scripts/build-engine-wasm.mjs');
}
console.log('OK ' + n);

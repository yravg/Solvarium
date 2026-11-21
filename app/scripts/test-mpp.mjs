// IMP-004: Microsoft Project .mpp reader — mapper and guard.
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { mppDataToProject, isOleCompound, mppToProject } from '../src/io/mpp.js';
import { guardUpload, UPLOAD_EXTS } from '../src/io/uploadGuard.js';
import { detectFormat } from '../src/io/readSchedule.js';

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

console.log('OK ' + n);

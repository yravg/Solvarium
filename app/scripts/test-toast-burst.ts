import assert from 'node:assert/strict';
import {pushToast,TOASTS_MAX} from '../src/workspace/logic/activity.js';

let recent:ReturnType<typeof pushToast>=[];
for(let i=0;i<TOASTS_MAX*4;i++){
  const before=recent;
  recent=pushToast(recent,'Saved '+i,1000);
  assert.equal(recent.length,Math.min(i+1,TOASTS_MAX));
  assert.equal(new Set(recent.map(t=>t.id)).size,recent.length);
  assert.ok(before.every(t=>t.id!==recent[0].id));
  assert.equal(pushToast(recent,'Saved '+i,1000),recent);
}

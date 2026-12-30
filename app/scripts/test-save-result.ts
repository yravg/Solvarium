import assert from 'node:assert/strict';
import { saveNewProject } from '../src/workspace/quick/saveResult.ts';

const events: string[] = [];
const notify = () => events.push('saved');
for (const failure of [null, undefined, false]) {
  assert.equal(await saveNewProject({ saveCurrent: async () => failure }, notify), false);
}
await assert.rejects(saveNewProject({ saveCurrent: async () => { throw new Error('quota'); } }, notify), /quota/);
assert.equal(events.length, 0);
assert.equal(await saveNewProject({ saveCurrent: async () => ({ id: 'new' }) }, notify), true);
assert.deepEqual(events, ['saved']);

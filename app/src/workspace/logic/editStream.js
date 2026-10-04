// BLK-006 large edit sets stream into the schedule live. `streamEdits` applies a list of agent edits (agent.applyEdits format) in chunks and
// hands the project after each chunk to `onChunk`, yielding to the event loop between chunks so the Gantt repaints and the user can cancel.
// The result equals one applyEdits call over the whole list (tested), so a stream never changes what Accept would give.
import { applyEdits } from '../../agent/agent.js';

const tick = () => new Promise(r => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => r()) : setTimeout(r, 0)));

export async function streamEdits(project, edits, { chunk = 50, onChunk = null, shouldStop = null, yieldFn = tick } = {}) {
  let p = project, done = 0;
  const size = Math.max(1, chunk | 0);
  while (done < edits.length) {
    if (shouldStop && shouldStop()) return { project: p, done, total: edits.length, stopped: true };
    p = applyEdits(p, edits.slice(done, done + size));
    done = Math.min(edits.length, done + size);
    if (onChunk) onChunk(p, done, edits.length);
    if (done < edits.length) await yieldFn();
  }
  return { project: p, done, total: edits.length, stopped: false };
}

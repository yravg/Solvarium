// Projects and documents window: where each mode sits, and a stored or dragged rect never leaves the viewport.
import assert from 'node:assert/strict';
import { navRect, clampFloat, readNavWin, DEFAULT_NAV_WIN } from '../src/projects/navWindow.js';

const view = { width: 1600, height: 900 };
const float = { left: 90, top: 80, width: 960, height: 620 };

assert.deepEqual(navRect('float', float, view), float);
assert.deepEqual(navRect('max', float, view), { left: 0, top: 0, width: 1600, height: 900 });
assert.deepEqual(navRect('left', float, view), { left: 0, top: 0, width: 640, height: 900 });
assert.deepEqual(navRect('right', float, view), { left: 960, top: 0, width: 640, height: 900 });

// the title bar stays reachable when dragged off screen
const off = clampFloat({ left: 5000, top: -300, width: 960, height: 620 }, view);
assert.equal(off.left, 640);
assert.equal(off.top, 0);
// a small window never gets a size above the viewport
const small = clampFloat(float, { width: 800, height: 500 });
assert.deepEqual([small.left, small.top, small.width, small.height], [0, 0, 800, 500]);

// stored state is untrusted: junk falls back to the default
assert.deepEqual(readNavWin('not json'), DEFAULT_NAV_WIN);
assert.deepEqual(readNavWin(null), DEFAULT_NAV_WIN);
assert.equal(readNavWin(JSON.stringify({ mode: 'evil', float })).mode, 'float');
assert.deepEqual(readNavWin(JSON.stringify({ mode: 'left', float: { left: 'x' } })), { ...DEFAULT_NAV_WIN, mode: 'left' });

console.log('nav window ok');

// Focus mode: which header groups show with it on and off, and the panels setting round trip. Run: node scripts/test-focus-mode.mjs
import assert from 'node:assert/strict';
import { FOCUS_GROUPS, focusedGroups } from '../src/workspace/logic/focusMode.js';
import { GROUPS, visibleGroups } from '../src/workspace/logic/headerNav.js';
import { sanitize, DEFAULTS } from '../src/workspace/logic/panels.js';

assert.ok(FOCUS_GROUPS.length <= 5, 'at most 5 focus groups');
for (const id of FOCUS_GROUPS) assert.ok(GROUPS.some(g => g.id === id), 'unknown group ' + id);
assert.deepEqual(focusedGroups(false).map(g => g.id), GROUPS.map(g => g.id), 'off: all ten groups');
assert.deepEqual(focusedGroups(true).map(g => g.id), FOCUS_GROUPS, 'on: only the wedge groups, in header order');
assert.ok(focusedGroups(true).every(g => g.tabs.length), 'every focus group owns a screen');
const v = visibleGroups(1400, focusedGroups(true));
assert.deepEqual(v, { shown: FOCUS_GROUPS, more: [] }, 'wide window: all focus groups shown, no More');
assert.equal(DEFAULTS.header.focus, false, 'default OFF');
assert.equal(sanitize({}).header.focus, false);
assert.equal(sanitize({ header: { focus: true } }).header.focus, true, 'stored ON survives');
assert.equal(sanitize({ header: { focus: 'yes' } }).header.focus, false, 'only true counts');
console.log('focus mode: ok');

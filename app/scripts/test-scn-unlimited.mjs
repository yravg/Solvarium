// SCN-001: unlimited scenarios per schedule. The count cap is a choice (off by default); storage that is full drops the oldest and says so.
// Usage: node scripts/test-scn-unlimited.mjs
import assert from 'node:assert/strict';
import { keepList, persistList } from '../src/workspace/logic/scenarioStore.js';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const mk = (k) => Array.from({ length: k }, (_, i) => ({ id: 's' + i, name: 'S' + i }));

eq(keepList(mk(120), { unlimited: true, cap: 10 }).length, 120, 'unlimited keeps every scenario');
eq(keepList(mk(120), { unlimited: false, cap: 10 }).map(s => s.id), mk(120).slice(-10).map(s => s.id), 'a cap keeps the newest');
eq(keepList(mk(3), { unlimited: false, cap: 0 }).length, 1, 'cap is at least 1');
eq(keepList(mk(80), { unlimited: false, cap: 999 }).length, 50, 'cap is at most 50');

let calls = 0;
const roomFor = (max) => (key, text) => { calls++; if (text.length > max) throw new Error('quota'); };
let r = persistList(mk(5), { key: 'k', write: roomFor(1e9) });
ok(r.ok && r.dropped === 0 && r.kept === 5, 'fits: nothing dropped');
const one = JSON.stringify(mk(1)).length;
r = persistList(mk(40), { key: 'k', write: roomFor(one * 12) });
ok(r.ok && r.kept > 0 && r.kept < 40 && r.dropped === 40 - r.kept, 'storage full: the oldest are dropped until it fits (kept ' + r.kept + ')');
r = persistList(mk(4), { key: 'k', write: roomFor(1) });
ok(!r.ok && r.dropped === 3 && r.kept === 1, 'nothing fits: the newest alone is tried, then the failure is reported, never thrown');
r = persistList([], { key: 'k', write: roomFor(1e9) });
ok(r.ok && r.kept === 0, 'empty list writes fine');
r = persistList(mk(300), { key: 'k', write: roomFor(1e9), serialize: (l) => JSON.stringify(l) });
ok(r.kept === 300, '300 scenarios are stored when the browser has room');
const st = await import('node:fs').then(f => f.readFileSync(new URL('../src/state/scenarios.js', import.meta.url), 'utf8'));
ok(st.includes('persistList') && st.includes('keepList') && !st.includes('Math.min(50, userPref'), 'saveScenarios goes through the store (no hard 50 cap)');
console.log('scn-unlimited: ' + n + ' checks passed');

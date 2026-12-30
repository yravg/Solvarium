// Unit tests for Simple-mode predecessor text (FS/SS/FF/SF + lag).
// Usage: node scripts/test-pred-text.mjs
import assert from 'node:assert/strict';
import { formatPredText, parsePredText, parsePredToken } from '../src/views/simple/predText.ts';

let pass = 0;
let fail = 0;
const ok = (cond, msg) => {
  if (cond) { pass++; console.log('PASS ', msg); }
  else { fail++; console.error('FAIL ', msg); }
};

function eq(a, b, msg) {
  try {
    assert.deepEqual(a, b);
    ok(true, msg);
  } catch {
    ok(false, `${msg} got ${JSON.stringify(a)} want ${JSON.stringify(b)}`);
  }
}

eq(parsePredToken('A1'), { id: 'A1', type: 'FS', lag: 0 }, 'bare id is FS lag 0');
eq(parsePredToken('A1:SS+2'), { id: 'A1', type: 'SS', lag: 2 }, 'colon type + lag');
eq(parsePredToken('A1FF-1'), { id: 'A1', type: 'FF', lag: -1 }, 'glued type and negative lag');
eq(parsePredToken('A1010 SS 3'), { id: 'A1010', type: 'SS', lag: 3 }, 'spaced type and lag');
eq(parsePredToken('  A2:SF-4  '), { id: 'A2', type: 'SF', lag: -4 }, 'trim + SF lag');
eq(parsePredToken(''), null, 'empty token is null');

const known = new Set(['A1', 'A2', 'A3', 'M1']);
eq(
  parsePredText('A1:SS+2, A2FF-1; M1, A9, A3', known, 'A3'),
  [
    { id: 'A1', type: 'SS', lag: 2 },
    { id: 'A2', type: 'FF', lag: -1 },
    { id: 'M1', type: 'FS', lag: 0 },
  ],
  'filters unknown ids and self, keeps type/lag',
);

eq(formatPredText([{ id: 'A1', type: 'SS', lag: 2 }, { id: 'A2', type: 'FS', lag: 0 }]), 'A1:SS+2, A2', 'format omits default FS');
eq(formatPredText(parsePredText('A1:FF-1, A2:SS+2')), 'A1:FF-1, A2:SS+2', 'round-trip format');

console.log(`\ntest-pred-text: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);

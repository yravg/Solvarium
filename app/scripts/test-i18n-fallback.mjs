import assert from 'node:assert/strict';
import { tr, trSoft, addStrings } from '../src/i18n/index.ts';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ok  ${name}`);
}

addStrings({ en: { 'ws.testfx.one': 'One Label', 'ws.testfx.two': 'Two Label' }, id: { 'ws.testfx.one': 'Label Satu', 'ws.testfx.two': 'Dua Label' } });

test('i18n exports the soft resolver', () => {
  assert.equal(typeof trSoft, 'function');
});

test('trSoft resolves the first candidate that translates', () => {
  assert.equal(trSoft('ws.testfx.one'), 'One Label');
  assert.equal(trSoft('ws.testfx.missing', 'ws.testfx.one'), 'One Label');
  assert.equal(trSoft('', 'ws.testfx.two'), 'Two Label');
});

test('trSoft keeps tr parity when a key resolves', () => {
  assert.equal(trSoft('ws.testfx.two'), tr('ws.testfx.two'));
});

test('trSoft never emits an internal key', () => {
  for (const k of ['ws.hdr.h_settings', 'ws.tree.l_zzz', 'hdr.h_timecost', 'x']) {
    const v = trSoft(k);
    assert.ok(v.length > 0, `${k} produced empty output`);
    assert.ok(!v.includes('.'), `${k} leaked a dotted key: ${v}`);
    assert.ok(!v.includes('_'), `${k} leaked an underscored key: ${v}`);
  }
});

test('trSoft title-cases the de-named tail of a missing key', () => {
  assert.equal(trSoft('ws.hdr.h_settings'), 'Settings');
  assert.equal(trSoft('ws.testfx.nope_timecost'), 'Nope Timecost');
  assert.equal(trSoft('a.b_c.d_ef'), 'Ef');
  assert.equal(trSoft('x'), 'X');
});

test('the RAWKEY-01 repro chain renders Settings, not ws.hdr.h_settings', () => {
  const id = 'settings';
  const name = trSoft('ws.tree.l_' + id, 'ws.hdr.h_' + id).split(' (')[0];
  assert.equal(name, 'Settings');
  assert.ok(!name.includes('.'));
});

console.log(`test-i18n-fallback: ${passed}/${passed} PASS`);

// Phone shell (port of Clausarium F313; owner D1-D5 04-Dec-2026): the pure rules behind workspace/phone/PhoneShell.jsx.
// Browser proof: scripts/test-phone-shell-ui.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formFactor, PHONE_QUERY, PHONE_TABS, phoneTabOf, phoneReduce, PHONE_CLOSED } from '../src/workspace/phone/phone-shell.js';
import { MAIN_TABS } from '../src/workspace/logic/headerNav.js';
import { initialSide, sideOnChat, sideOnShow, sideOnHide } from '../src/workspace/logic/homeSide.js';
import { createPanels } from '../src/workspace/logic/panels.js';
import strings from '../src/i18n/ws/phone.js';

test('form factor: phone under 600, tablet 600-1023, desktop from 1024', () => {
  assert.equal(PHONE_QUERY, '(max-width: 599px)');
  assert.equal(formFactor(344), 'phone'); // Galaxy Z Fold closed
  assert.equal(formFactor(390), 'phone'); // iPhone 14
  assert.equal(formFactor(599), 'phone');
  assert.equal(formFactor(600), 'tablet');
  assert.equal(formFactor(820), 'tablet'); // iPad portrait
  assert.equal(formFactor(1023), 'tablet');
  assert.equal(formFactor(1024), 'desktop');
  assert.equal(formFactor(1440), 'desktop');
  assert.equal(formFactor(undefined), 'desktop');
  assert.equal(formFactor(NaN), 'desktop');
});

test('five bottom tabs, each a real Solvarium tab id with an English and an Indonesian label', () => {
  assert.deepEqual(PHONE_TABS.map((t) => t.key), ['home', 'projects', 'gantt', 'dash', 'agent']);
  for (const t of PHONE_TABS) {
    assert.ok(MAIN_TABS.includes(t.key), t.key + ' is a main tab');
    assert.ok(strings.en[t.label] && strings.id[t.label], t.key + ' label in en and id');
    assert.ok(t.icon, t.key + ' icon');
  }
  assert.deepEqual(Object.keys(strings.en).sort(), Object.keys(strings.id).sort(), 'same keys in every language');
});

test('the tab that lights up follows the screen family', () => {
  const cases = { home: 'home', projects: 'projects', data: 'projects', contract: 'projects', gantt: 'gantt', timecost: 'gantt', sim: 'gantt',
    dash: 'dash', reports: 'dash', agent: 'agent', models: 'agent', settings: '', risk: '', ganttx: '', '': '' };
  for (const [tab, want] of Object.entries(cases)) assert.equal(phoneTabOf(tab), want, tab);
  assert.equal(phoneTabOf(undefined), '');
});

test('menu drawer and panel sheet never open together; Escape and navigation close both', () => {
  let s = PHONE_CLOSED;
  s = phoneReduce(s, 'menu');
  assert.deepEqual(s, { menu: true, sheet: false });
  s = phoneReduce(s, 'sheet');
  assert.deepEqual(s, { menu: false, sheet: true });
  s = phoneReduce(s, 'sheet');
  assert.deepEqual(s, PHONE_CLOSED);
  assert.deepEqual(phoneReduce(phoneReduce(s, 'menu'), 'menu'), PHONE_CLOSED);
  assert.deepEqual(phoneReduce({ menu: true, sheet: false }, 'close'), PHONE_CLOSED);
  assert.deepEqual(phoneReduce({ menu: false, sheet: true }, 'navigate'), PHONE_CLOSED);
  assert.equal(phoneReduce(PHONE_CLOSED, 'close'), PHONE_CLOSED, 'no new object when nothing changes');
  assert.equal(phoneReduce(PHONE_CLOSED, 'bogus'), PHONE_CLOSED);
  assert.deepEqual(phoneReduce(undefined, 'menu'), { menu: true, sheet: false });
});

test('Home side menu on a phone starts hidden as an automatic hide; the saved desktop choice is not touched', () => {
  assert.deepEqual(initialSide('0', true), { hidden: true, auto: true, dismissed: false, phone: true }, 'saved shown -> phone hide');
  assert.deepEqual(initialSide(undefined, true), { hidden: true, auto: true, dismissed: false, phone: true });
  assert.deepEqual(initialSide('1', true), { hidden: true, auto: false, dismissed: false }, 'a manual hide stays manual');
  assert.deepEqual(initialSide('0'), { hidden: false, auto: false, dismissed: false }, 'desktop unchanged');
  const ph = initialSide('0', true);
  assert.equal(sideOnChat(ph, false), ph, 'chat idle never undoes the phone hide');
  assert.equal(sideOnChat(ph, true), ph);
  assert.deepEqual(sideOnShow(ph, false), { hidden: false, auto: false, dismissed: false }, 'Show opens it');
  assert.deepEqual(sideOnHide(), { hidden: true, auto: false, dismissed: false });
});

test('D5: phone drawer and sheet state never reach the saved desktop panel layout', () => {
  for (const f of ['../src/workspace/phone/phone-shell.js', '../src/workspace/phone/PhoneShell.jsx']) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    for (const bad of ['getPanels', 'usePanels', '.patch(', 'localStorage', 'sessionStorage', 'setItem(']) assert.ok(!src.includes(bad), f + ' must not use ' + bad);
  }
  const mem = new Map();
  const storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  const P = createPanels(storage, 'u1');
  P.patch('nav', { open: true, w: 300 });
  P.patch('insp', { open: true });
  const before = JSON.stringify([...mem]);
  let s = PHONE_CLOSED;
  for (const a of ['menu', 'sheet', 'close', 'menu', 'navigate', 'sheet', 'sheet']) s = phoneReduce(s, a);
  assert.equal(JSON.stringify([...mem]), before, 'storage unchanged after a phone session');
  assert.deepEqual(P.get('nav').w, 300);
});

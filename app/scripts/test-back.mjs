// W7 Back / Forward: the view snapshot (workspace/logic/viewSnap.js) and the view history ring (workspace/logic/history.js). Pure logic, no browser, a fixed clock.
// The visible buttons and the restore on a real project are in scripts/test-back-ui.mjs. Usage: node scripts/test-back.mjs
import assert from 'node:assert/strict';
import { takeSnap, sameSnap, changeKinds, viewPatch, summary, SCROLL_TOL } from '../src/workspace/logic/viewSnap.js';
import { createHistory } from '../src/workspace/logic/history.js';
import * as P from '../src/workspace/logic/savePrefs.js';
import { matchNavInput } from '../src/workspace/shell/keys.js';
import * as SH from '../src/workspace/logic/shell.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

const win = (key, x = 10) => ({ key, x, y: 20, w: 300, h: 200, z: 1 });
const base = () => ({ tab: 'gantt', selection: 'A10', gantt: { zoom: 'week', collapsed: { W1: true }, layoutId: 'L1', view: 'act', panel: 'settings', annotations: [{ id: 1 }], futureKey: 5 }, ws: { wins: { a: win('F05') }, groups: [] } });

console.log('snapshot');
{
  const s = takeSnap(base(), { scroll: { x: 100.4, y: 250.6 }, ver: { id: 'p1', ver: 'c2' } });
  eq(Object.keys(s.gantt).sort(), ['collapsed', 'futureKey', 'layoutId', 'view', 'zoom'], 'every st.gantt key is kept (also one added later), except the open popover and the annotations');
  eq(s.scroll, { x: 100, y: 251 }, 'the scroll is rounded');
  ok(s.tab === 'gantt' && s.selection === 'A10' && s.ver.ver === 'c2', 'tab, selection and version are in the snapshot');
  eq(takeSnap({ tab: 'data', gantt: null }).gantt, {}, 'no gantt object reads as empty');
  const a = takeSnap(base()), b = takeSnap(base());
  ok(a.sig === b.sig && sameSnap(a, b), 'the same state is the same view');
  const k1 = base(); k1.gantt = { view: 'act', zoom: 'week', layoutId: 'L1', futureKey: 5, collapsed: { W1: true } };
  ok(takeSnap(k1).sig === a.sig, 'key order does not matter');
  const sc = (x, y) => takeSnap(base(), { scroll: { x, y } });
  ok(sameSnap(sc(0, 0), sc(SCROLL_TOL - 1, 5)), 'a scroll under the tolerance is the same view');
  ok(!sameSnap(sc(0, 0), sc(0, SCROLL_TOL + 40)), 'a larger scroll is another view');
  const z = base(); z.gantt.zoom = 'month'; ok(!sameSnap(a, takeSnap(z)), 'a zoom change is another view');
  const f = base(); f.gantt.futureKey = 6; ok(!sameSnap(a, takeSnap(f)), 'a key added later counts too');
  const m = base(); m.ws.wins.a = win('F05', 400); ok(sameSnap(a, takeSnap(m)), 'moving a window is not a step');
  const o = base(); o.ws.wins.b = win('F31'); ok(!sameSnap(a, takeSnap(o)), 'opening a window is');
  const pn = base(); pn.gantt.panel = null; ok(sameSnap(a, takeSnap(pn)), 'the settings popover is not part of a view');
}

console.log('what changed');
{
  const prev = takeSnap(base()), ch = (f) => { const st = base(); f(st); return changeKinds(prev, takeSnap(st)); };
  eq(ch(st => { st.tab = 'data'; }), ['tab'], 'tab');
  eq(ch(st => { st.gantt.zoom = 'day'; }), ['zoom'], 'zoom');
  eq(ch(st => { st.gantt.collapsed = {}; }), ['expand'], 'expansion');
  eq(ch(st => { st.gantt.layoutId = 'L2'; }), ['layout'], 'layout');
  eq(ch(st => { st.gantt.futureKey = 9; }), ['gantt'], 'an unknown key is a Gantt setting');
  eq(ch(st => { st.gantt.assetsOpen = { r: 1 }; }), ['expand'], 'a new key that looks like an expansion map joins expansion');
  eq(ch(st => { st.gantt.zoom = 'day'; st.tab = 'data'; }), ['tab', 'zoom'], 'the most important change comes first');
  eq(ch(st => { st.selection = 'B2'; }), ['sel'], 'selection');
  eq(ch(st => { st.ws.wins.b = win('F31'); }), ['win'], 'windows');
  eq(changeKinds(prev, takeSnap(base(), { scroll: { x: 0, y: 900 } })), ['scroll'], 'a scroll alone');
}

console.log('restore patch');
{
  const s = takeSnap(base(), { scroll: { x: 5, y: 6 } });
  const cur = { zoom: 'day', brandNew: 1, panel: 'open', annotations: [{ id: 9 }] };
  const p = viewPatch(s, cur);
  eq(p.gantt, { ...s.gantt, panel: 'open', annotations: [{ id: 9 }] }, 'the gantt object is replaced (a key added since then is gone); popover and annotations stay as they are');
  ok(p.tab === 'gantt' && p.selection === 'A10' && p.menu === null, 'tab, selection, menu closed');
  ok(!('data' in p) && !('project' in p), 'no schedule data in the patch');
  eq(summary(s), { tab: 'gantt', view: 'act', zoom: 'week', collapsed: 1, windows: 1, scrolled: true }, 'summary for a list row');
}

console.log('history ring');
const snap = (f, scroll) => { const st = base(); if (f) f(st); return takeSnap(st, { scroll }); };
const ent = (kind, label, s) => ({ kind, tab: s.tab, label, snap: s });
{
  const h = createHistory(40, { gap: 600, settle: 900 });
  const T = 1e6;
  ok(h.push(ent('tab', 'Gantt', snap()), T), 'first entry');
  ok(!h.push(ent('tab', 'Gantt', snap()), T + 10), 'the same view twice is one');
  ok(h.push(ent('tab', 'Data', snap(st => { st.tab = 'data'; })), T + 2000), 'another tab is a step');
  // coalesce: a gesture is one step
  ok(h.push(ent('view', 'Zoom', snap(st => { st.gantt.zoom = 'day'; })), T + 4000), 'a zoom is a step');
  ok(!h.push(ent('view', 'Zoom', snap(st => { st.gantt.zoom = 'day'; st.gantt.ppd = 30; })), T + 4300), 'a second tick within 600 ms folds into it');
  ok(h.push(ent('view', 'Zoom', snap(st => { st.gantt.zoom = 'day'; st.gantt.ppd = 40; })), T + 4300 + 800), 'a pause makes it a new step');
  eq(h.list().length, 4, 'four steps so far');
  ok(h.list()[2].snap.gantt.ppd === 30, 'the folded step holds the latest view');
  ok(h.canBack() && !h.canForward(), 'at the end: back yes, forward no');
  // back, restore, settle
  const e = h.back(T + 9000);
  ok(e.snap.gantt.ppd === 30, 'back returns the previous entry with its snapshot');
  ok(!h.push(ent('view', 'x', snap(st => { st.gantt.zoom = 'day'; st.gantt.ppd = 30; })), T + 9100), 'the restored view is not recorded again');
  ok(!h.push(ent('view', 'x', snap(st => { st.gantt.zoom = 'day'; st.gantt.ppd = 30; }, { x: 0, y: 500 })), T + 9300), 'the Gantt settling its scroll after a restore is not a step');
  ok(h.canForward() && h.index() === 2, 'forward is still there');
  h.forward(T + 9500);
  ok(h.index() === 3, 'forward moves on');
  h.back(T + 20000);
  const moved = snap(st => { st.tab = 'dash'; });
  ok(h.push(ent('tab', 'Dash', moved), T + 20100), 'the user going somewhere else right after Back is a step');
  ok(!h.canForward() && h.list().length === 4 && h.list()[3].label === 'Dash', 'a step after Back drops the forward entries');
  // lock
  const lk = createHistory(10);
  lk.push(ent('tab', 'A', snap()), 1000);
  lk.hold(5000, true);
  ok(!lk.push(ent('tab', 'B', snap(st => { st.tab = 'data'; })), 2000), 'a locked history records nothing (project reopening)');
  lk.release();
  ok(lk.push(ent('tab', 'B', snap(st => { st.tab = 'data'; })), 100000), 'after release it records again');
  // ring size
  const r = createHistory(3);
  for (let i = 0; i < 8; i++) r.push(ent('tab', 't' + i, snap(st => { st.selection = 'S' + i; })), 1000 + i * 5000);
  ok(r.list().length === 3 && r.list()[2].now && r.list()[0].label === 't5', 'the ring keeps the last steps');
  r.setMax(2); ok(r.list().length === 2 && r.index() === 1 && r.list()[1].label === 't7', 'setMax drops the oldest and keeps the current one');
  r.setMax(0); ok(r.list().length === 1, 'a size below 1 becomes 1');
  // subscribe
  let calls = 0; const off = r.subscribe(() => calls++); const v0 = r.version();
  r.push(ent('tab', 'n', snap(st => { st.selection = 'Z'; })), 900000);
  ok(calls === 1 && r.version() === v0 + 1, 'subscribers hear a new step'); off();
  r.push(ent('tab', 'm', snap(st => { st.selection = 'Y'; })), 990000); ok(calls === 1, 'unsubscribed');
  r.clear(); ok(r.list().length === 0 && !r.canBack() && !r.canForward() && r.back() === null && r.forward() === null && r.go(0) === null, 'empty history: nothing to go to');
}

console.log('keys and settings');
{
  const k = (o) => matchNavInput({ type: 'keydown', key: 'ArrowLeft', altKey: true, ...o });
  eq(k({}), { do: 'back' }, 'Alt+Left is back');
  eq(k({ key: 'ArrowRight' }), { do: 'forward' }, 'Alt+Right is forward');
  eq(k({ ctrlKey: true }), null, 'Ctrl+Alt+Left is not');
  eq(k({ altKey: false }), null, 'Left alone is not');
  eq(matchNavInput({ type: 'mouseup', button: 3 }), { do: 'back' }, 'mouse button 4 is back');
  eq(matchNavInput({ type: 'mouseup', button: 4 }), { do: 'forward' }, 'mouse button 5 is forward');
  eq(matchNavInput({ type: 'mouseup', button: 0 }), null, 'the main button is not');
  eq(P.DEFAULTS.backSteps, 40, 'Back steps default 40');
  eq([P.clean({ backSteps: 1 }).backSteps, P.clean({ backSteps: 999 }).backSteps, P.clean({ backSteps: 60 }).backSteps], [5, 200, 60], 'Back steps are kept between 5 and 200');
}

console.log('pass-through screen (ribbon group click)');
{
  const h = createHistory(40, { gap: 600, settle: 0 }), T = 1e6, tab = (t, at, pass) => ({ kind: 'tab', tab: t, label: t, ...(pass ? { pass: true } : null), snap: takeSnap({ tab: t, gantt: {} }) });
  h.push(tab('gantt'), T); h.push(tab('plan', 0, true), T + 1000); h.push(tab('data'), T + 3000);
  eq(h.list().map(e => e.tab), ['gantt', 'data'], 'the passed-through screen is replaced by the view it led to');
  ok(h.back(T + 4000).tab === 'gantt' && !h.canBack(), 'one Back returns to the Gantt');
  const h2 = createHistory(40, { settle: 0 }); h2.push(tab('gantt'), T); h2.push(tab('plan', 0, true), T + 1000); h2.push(tab('gantt'), T + 2000);
  eq(h2.list().map(e => e.tab), ['gantt'], 'passing through and coming back leaves no step');
  const h3 = createHistory(40, { settle: 0 }); h3.push(tab('gantt'), T); h3.push(tab('plan', 0, true), T + 1000); h3.push(tab('data'), T + 20000);
  eq(h3.list().map(e => e.tab), ['gantt', 'plan', 'data'], 'a screen the user stayed on (over PASS_MS) stays a step');
  const h4 = createHistory(40, { settle: 0 }); h4.push(tab('gantt'), T); h4.push(tab('plan'), T + 1000); h4.push(tab('data'), T + 3000);
  eq(h4.list().length, 3, 'a plain tab step is never replaced');
}

console.log('Esc closes the topmost floating window');
{
  const g = (gid, mode, z, o = {}) => ({ gid, mode, z, keys: [gid + 'k'], active: gid + 'k', ...o });
  ok(SH.topFloatKey({ groups: [g('a', 'float', 2), g('b', 'float', 5), g('c', 'dock', 9)] }) === 'bk', 'the float with the highest z, a docked group is never taken');
  ok(SH.topFloatKey({ groups: [g('a', 'float', 2), g('b', 'float', 5, { min: true })] }) === 'ak', 'a minimised float is skipped');
  ok(SH.topFloatKey({ groups: [g('c', 'dock', 9)] }) === null && SH.topFloatKey(null) === null, 'nothing floating: no target');
  const el = (tagName, o = {}) => ({ tagName, closest: () => null, ...o });
  ok(SH.escOwned(el('INPUT', { type: 'text' })) && SH.escOwned(el('TEXTAREA')) && SH.escOwned(el('DIV', { isContentEditable: true })), 'a text field keeps its Esc');
  ok(!SH.escOwned(el('INPUT', { type: 'checkbox' })) && !SH.escOwned(el('BUTTON')) && !SH.escOwned(null), 'a button, a checkbox or no focus does not');
  ok(SH.escOwned(el('BUTTON', { closest: () => ({}) })), 'inside a menu or modal the popup keeps its Esc');
}

console.log(`test-back: ${n} checks passed`);

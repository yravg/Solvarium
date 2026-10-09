// UI-003: the split workspace. The right-pane view chooser lists the seven views, opens only the ones that have a real window, and each pane
// (left grid + Gantt, right view, agent) closes and reopens. Node, no browser.
// Usage: node scripts/test-pl9-panes.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadFeatures } from './lib-workspace.mjs';
import * as R from '../src/workspace/logic/rightViews.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
const src = (p) => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8');

const feats = await loadFeatures();
const ids = new Set(feats.map(f => f.d.id));
eq(R.RIGHT_VIEWS.map(v => v.key), ['timeloc', 'combined', 'evaluation', 'summary', 'progress', 'poap', 'map'], 'the seven views of UI-003, in the PRD order');
ok(R.RIGHT_VIEWS.every(v => v.id === null || ids.has(v.id)), 'every listed window id is a registered feature');
eq(R.RIGHT_VIEWS.filter(v => !v.id).map(v => v.key), ['poap'], 'the view without a window is named, not invented (UI-003 wave: combined and map are F72 views)');
const rows = R.rightRows(id => ids.has(id));
eq(rows.filter(r => r.available).length, 6, 'six views open a real window');
ok(rows.filter(r => !r.available).every(r => r.id === null), 'a view without a window is listed as unavailable');
eq(R.shownRightRows(id => ids.has(id)).map(r => r.key), ['timeloc', 'combined', 'evaluation', 'summary', 'progress', 'map'], 'FEAT-26: the chooser shows only the views that open a window (combined and map are F72 views since the UI wave)');

const wins = { a: { id: 'F72' }, b: { id: 'F10' } };
eq(R.frontRight({ wins, focus: 'a' }), 'F72', 'the right view in front is the focused chooser window');
eq(R.frontRight({ wins, focus: null }), 'F10', 'else the newest open right view');
eq(R.frontRight({ wins: { x: { id: 'F01' } }, focus: 'x' }), null, 'a window that is not a right view is not one');
eq(R.rightKeys({ wins: { ...wins, c: { id: 'F01' } } }), ['a', 'b'], 'closing the right pane closes every right view window');

const st = mem();
eq(R.readPanes(st), { left: true }, 'the left pane is open by default');
R.savePanes(st, { left: false });
eq(R.readPanes(st), { left: false }, 'a closed pane stays closed after a reload');
eq(R.readPanes({ getItem: () => '{"left":5,"zzz":1,"agent":false}' }), { left: true }, 'junk in storage is ignored, the old agent pane key too');
eq(R.setPane({ left: true }, 'left', false), { left: false }, 'close the left pane');
eq(R.setPane({ left: true }, 'agent', false), { left: true }, 'the agent is no pane any more: it lives in the right dock');
eq(R.setPane({ left: true }, 'bogus', false), { left: true }, 'unknown pane is refused');

console.log('wiring');
ok(/F88/.test(src('workspace/features/F88.js')) && /import\(/.test(src('workspace/features/F88.js')), 'F88 is a lazy window');
const app = src('App.jsx');
ok(/pn\.left/.test(app) && /panesNow/.test(app), 'App hides the left pane from state.panes');
ok(!/pn\.agent|gantt-agent|pane-open-agent|pane-close-agent/.test(app), 'App has no second agent rail: the Gantt agent is the right-dock Agent tab');
ok(/panesSet/.test(src('state/workspace.js')), 'panesSet is a workspace action');
console.log('test-pl9-panes: ' + n + ' checks passed');

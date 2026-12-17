// Two panels in one dock: the old Bottom panel and Activity Details.
// No browser. Usage: node scripts/test-p6bp-dock2.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as P from '../src/workspace/logic/panels.js';
import * as T from '../src/workspace/p6bp/tabs.js';
import { layoutPatch } from '../src/workspace/logic/layoutPresets.js';
import p6 from '../src/i18n/ws/p6bp.json' with { type: 'json' };
import w2 from '../src/i18n/ws/w2.json' with { type: 'json' };

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const here = fileURLToPath(new URL('.', import.meta.url));

const OLD_TABS = ['pred', 'succ', 'assign', 'general', 'status', 'problems', 'log', 'report', 'resources', 'eva', 'console', 'notes'];
const OLD_BODY = {
  pred: "tab === 'pred'", succ: "tab === 'succ'", assign: "tab === 'assign'",
  general: 'bp-general', status: 'bp-status', problems: 'bp-problems', log: 'bp-log',
  report: 'bp-report', resources: 'bp-resources', eva: 'bp-eva', console: 'bp-console', notes: 'bp-notes',
};

eq(P.BOTTOM_TABS, OLD_TABS, 'the old panel tab list is the twelve tabs from before Activity Details');
const classic = readFileSync(here + '../src/workspace/shell/ClassicBody.jsx', 'utf8');
ok(classic.includes('bp-no-sel'), 'the old panel still says when nothing is selected');
for (const [id, needle] of Object.entries(OLD_BODY)) ok(classic.includes(needle), 'old tab ' + id + ' still has its body');

const assign = P.sanitize({ bottom: { tab: 'assign' } }).bottom;
eq([assign.panel, assign.tab], ['classic', 'assign'], 'stored { tab: assign } opens the old panel on assign');

const fresh = P.sanitize(null).bottom;
eq(fresh.panel, 'p6', 'the default panel is Activity Details');
eq(fresh.p6.tab, 'general', 'Activity Details opens on General');

let b = { panel: 'classic', panelBy: {} };
let step = P.projectPanel(b, 'A', 'B');
eq(step.panel, 'p6', 'a project with no memory opens Activity Details');
eq(step.panelBy.A, 'classic', 'closing A on the old panel is remembered');
b = { panel: step.panel, panelBy: step.panelBy };
step = P.projectPanel(b, 'B', 'A');
eq(step.panel, 'classic', 'reopening A restores the old panel');
eq(step.panelBy.B, 'p6', 'B is remembered as Activity Details');
const many = {};
for (let i = 0; i < 30; i++) many['k' + i] = i % 2 ? 'classic' : 'p6';
eq(Object.keys(P.sanitize({ bottom: { panelBy: many } }).bottom.panelBy).length, 24, 'per-project memory is capped');

const tabs = readFileSync(here + '../src/workspace/p6bp/tabs.js', 'utf8');
ok(!/\bALIAS\b/.test(tabs) && !/pred:\s*'preds'/.test(tabs), 'old ids are not redirected to P6 ids');
ok(T.dockStrip(['preds', 'codes']).join() === 'preds,codes', 'the Activity Details strip keeps P6 ids');

eq(p6.en['ws.p6bp.panel'], 'Activity Details', 'English caption for Activity Details');
eq(p6.id['ws.p6bp.panel'], 'Detail Aktivitas', 'Indonesian caption for Activity Details');
ok(w2.en['ws.bp.title'] && w2.id['ws.bp.title'], 'the old panel caption exists in English and Indonesian');

eq(layoutPatch('p6-schedule').bottom.panel, 'p6', 'Classic Schedule selects Activity Details');
eq(layoutPatch('p6-gantt').bottom.panel, 'p6', 'Gantt Chart selects Activity Details');
eq(layoutPatch('today').bottom, { open: true, tab: 'pred', max: false }, 'Today still names the old Predecessors tab');

console.log('test-p6bp-dock2: ' + n + ' checks');

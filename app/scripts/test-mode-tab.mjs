// Mode tab (PM-001, owner 2026-11-07): the header group, the four app types, the per-user memory and PlanLab parity as a screen of Analyse.
// The body renders MODES only, so a fifth mode needs no Ribbon change. Run: npm run test:mode-tab
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as HN from '../src/workspace/logic/headerNav.js';
import * as M from '../src/workspace/logic/modes.js';
import * as P from '../src/workspace/logic/panels.js';
import WS from '../src/i18n/ws/index.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const mem = () => { const s = new Map(); return { getItem: (k) => (s.has(k) ? s.get(k) : null), setItem: (k, v) => s.set(k, String(v)), removeItem: (k) => s.delete(k) }; };

// ---- the header groups: Mode right after Home; PlanLab parity is a screen of Analyse
eq(HN.GROUPS[0].id, 'home', 'Home stays the first group');
eq(HN.GROUPS[1].id, 'mode', 'the Mode group sits right after Home');
ok(!HN.GROUPS.some(g => g.id === 'planlab'), 'PlanLab is no longer a group of its own');
eq(HN.groupOf('planlab'), 'analyse', "groupOf('planlab') is 'analyse'");
ok(HN.GROUPS.find(g => g.id === 'analyse').tabs.includes('planlab'), 'Analyse lists the PlanLab parity screen');
ok(HN.MAIN_TABS.includes('planlab'), 'the planlab tab id stays (links, agent intents and #tab=planlab keep working)');
eq(HN.mappingTable().missing, [], 'where did every tab go: no missing entry');
eq(HN.visibleGroups(1280).more, [], 'every group still fits the tab row at 1280 px');
eq(HN.GROUPS.map(g => g.id), ['home', 'mode', 'assist', 'plan', 'schedule', 'resources', 'analyse', 'risk', 'report', 'fuse', 'model', 'addins', 'community', 'new'], 'fourteen groups with Mode second');

// ---- four modes, each with the fields the ribbon body reads
eq(M.MODES.map(m => m.id), ['solvarium', 'p6', 'spider', 'planlab'], 'the four app types, in the owner order');
ok(M.MODES.every(m => typeof m.id === 'string' && m.id && typeof m.label === 'string' && m.label.startsWith('ws.mode.') && typeof m.icon === 'string' && /^p6:/.test(m.icon) && typeof m.desc === 'string' && m.desc.startsWith('ws.mode.') && Array.isArray(m.actions) && 'menuBar' in m && (m.menuBar === null || typeof m.menuBar === 'string') && 'layoutGroup' in m && [null, 'solvarium', 'p6', 'spider'].includes(m.layoutGroup)), 'every mode has an id, a label key, a coloured icon, a description key, actions, menuBar and layoutGroup');
eq(M.MODES.find(m => m.id === 'solvarium').actions, [], 'Solvarium changes nothing today: no actions');
eq(M.MODES.find(m => m.id === 'p6').actions.map(a => a.act), [{ do: 'layout-open' }, { do: 'open', id: 'F19' }], 'P6: Open Layout and Scheduling options (F19)');
eq(M.MODES.find(m => m.id === 'spider').actions.map(a => a.act), [{ do: 'layout-open' }, { do: 'open', id: 'F19' }], 'Spider: the same two commands');
eq(M.MODES.find(m => m.id === 'planlab').actions.map(a => a.act), [{ do: 'tab', tab: 'planlab' }, { do: 'gantt-style', style: 'planlab' }], 'PlanLab: parity (F90) and the PlanLab Gantt timeline');
ok(M.MODES.filter(m => ['p6', 'spider'].includes(m.id)).every(m => m.note && m.note.startsWith('ws.mode.note_')), 'P6 and Spider say where their menu bar lands (PM-002 / SM-003)');

// ---- per-user memory: Solvarium by default, round trip in the panel store, unknown ids refused
const st = mem(), p = P.createPanels(st, 'mode-user');
eq(p.get('header').mode, 'solvarium', 'the default mode is Solvarium');
const prev = P.getPanels;
M.bindModeStore(() => p);
eq(M.currentMode(), 'solvarium', 'currentMode() reads the same store');
eq(M.setMode('p6'), 'p6', 'setMode remembers P6');
eq(p.get('header').mode, 'p6', 'the panel store holds the mode');
eq(M.currentMode(), 'p6', 'currentMode() reads it back');
eq(M.setMode('nope'), 'p6', 'an unknown id changes nothing and returns the mode in force');
eq(p.get('header').mode, 'p6', 'and leaves the stored mode alone');
const again = P.createPanels(st, 'mode-user');
eq(again.get('header').mode, 'p6', 'a reload (same storage) keeps the mode');
eq(P.createPanels(mem(), 'mode-user').get('header').mode, 'solvarium', 'another user starts on Solvarium');
eq(P.sanitize({ header: { mode: 'zzz' } }).header.mode, 'solvarium', 'a corrupt stored mode falls back to Solvarium');
M.bindModeStore(prev);

// ---- the ribbon body is a list: a fifth mode needs no Ribbon change
const fifth = [...M.MODES, { id: 'fifth', label: 'ws.mode.fifth', icon: 'p6:gantt', desc: 'ws.mode.d_fifth', actions: [], menuBar: null, layoutGroup: null }];
eq(M.modeOptions(fifth).map(o => o.id), ['solvarium', 'p6', 'spider', 'planlab', 'fifth'], 'modeOptions() draws any list of modes');
const rib = readFileSync(new URL('../src/workspace/shell/Ribbon.jsx', import.meta.url), 'utf8');
ok(/modeOptions\(\)/.test(rib), 'the Mode body is drawn from modeOptions()');
eq(rib.match(/['"](solvarium|spider|planlab)['"]/g) || [], [], 'no per-mode branch in Ribbon.jsx (no mode id literal)');
ok(!/\.id === ['"](solvarium|p6|spider|planlab)['"]/.test(rib), 'Ribbon.jsx compares no mode id');

// ---- strings en + id, registered with the first-paint shell table
for (const m of M.MODES) for (const k of [m.label, m.desc, ...(m.note ? [m.note] : []), ...m.actions.map(a => a.label)]) ok(WS.en[k] && WS.id[k], 'string ' + k + ' in en and id');
ok(WS.en['ws.hdr.g_mode'] === 'Mode' && WS.id['ws.hdr.g_mode'] === 'Mode', 'the group label is the same in both languages');
ok(!!WS.en['ws.hdr.h_mode'] && !!WS.id['ws.hdr.h_mode'], 'the group hint is translated');

console.log('test-mode-tab: ' + n + ' checks passed');

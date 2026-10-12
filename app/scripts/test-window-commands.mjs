// Window commands and the palette key (APP-004, KEY-001/002, APP-010): Cascade, Tile, Close all, Main window (F11) for the workspace
// windows, the command palette on Ctrl+Shift+P (Ctrl+K kept), the Project Window on F2 / Ctrl+Alt+U, one unsaved prompt per project that
// names the windows. Hand-computed rectangles on a 1400 x 800 workspace. Run: node scripts/test-window-commands.mjs
import assert from 'node:assert/strict';
import * as D from '../src/workspace/logic/dock.js';
import * as K from '../src/workspace/logic/keys.js';
import * as C from '../src/workspace/logic/commands.js';
import * as SH from '../src/workspace/logic/shell.js';
import * as MB from '../src/workspace/logic/menuBar.js';
import { defineFeature } from '../src/workspace/registry.js';
import { wsWindowActions, wsInitial } from '../src/state/wsWindows.js';
import { tr } from '../src/i18n/index.js';
import '../src/i18n/ws/w3reg.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; };
globalThis.localStorage = memStore();
const HOST = { w: 1400, h: 800 };

// a workspace with float groups of the given sizes, opened in order (gid g1, g2 ... z 1, 2 ...)
const floats = (sizes, extra = []) => {
  let ws = D.emptyWs();
  sizes.forEach(([w, h], i) => { ws = D.openWin(ws, { id: 'X' + i, size: { w, h } }, null, HOST); });
  for (const g of ws.groups) Object.assign(g, { x: 5, y: 5 }); // somewhere that is not the answer
  for (const f of extra) f(ws);
  return ws;
};
const rects = (ws) => ws.groups.filter(g => g.mode === 'float').map(g => [g.x, g.y, g.w, g.h]);

// ---------- Cascade ----------
{
  const ws = floats([[700, 500], [600, 400], [500, 300]]);
  const c = D.arrange(ws, 'cascade', HOST);
  eq(rects(c), [[0, 0, 700, 500], [28, 24, 600, 400], [56, 48, 500, 300]], 'cascade: back to front, 28 px right and 24 px down each, sizes kept');
  eq(c.groups.map(g => g.z), ws.groups.map(g => g.z), 'cascade keeps the stacking order');
  // big windows are cut to 3/4 of the room (1050 x 600) so there is room to step: 350 / 28 = 12 steps right, 200 / 24 = 8 down -> 9 positions, then the offset wraps to the corner
  const w2 = D.arrange(floats(Array(10).fill([1300, 700])), 'cascade', HOST);
  eq([rects(w2)[0], rects(w2)[8], rects(w2)[9]], [[0, 0, 1050, 600], [224, 192, 1050, 600], [0, 0, 1050, 600]], 'cascade cuts big windows to 3/4 of the room and wraps when the next step would leave it');
  // a maximised float is restored by arranging; a minimised one and a docked one stay where they are
  const w3 = floats([[700, 500], [600, 400], [500, 300]], [(w) => { w.groups[0].max = true; }, (w) => { w.groups[1].min = true; }, (w) => { Object.assign(w.groups[2], { mode: 'dock', zone: 'right' }); }]);
  const c3 = D.arrange(w3, 'cascade', HOST);
  eq([c3.groups[0].x, c3.groups[0].y, c3.groups[0].max], [0, 0, false], 'a maximised window is restored and placed');
  eq([c3.groups[1].x, c3.groups[1].y, c3.groups[1].min], [5, 5, true], 'a minimised window stays in the tray');
  eq([c3.groups[2].mode, c3.groups[2].zone], ['dock', 'right'], 'a docked window stays docked');
  const e = D.emptyWs(); ok(D.arrange(e, 'tile', HOST) === e && D.arrange(e, 'cascade', HOST) === e, 'no float windows: the same state comes back, nothing to save');
}

// ---------- Tile ----------
{
  const t4 = D.arrange(floats([[700, 500], [600, 400], [500, 300], [400, 300]]), 'tile', HOST);
  eq(rects(t4), [[0, 0, 700, 400], [700, 0, 700, 400], [0, 400, 700, 400], [700, 400, 700, 400]], 'four windows tile 2 x 2');
  const t3 = D.arrange(floats([[700, 500], [600, 400], [500, 300]]), 'tile', HOST);
  eq(rects(t3), [[0, 0, 700, 400], [700, 0, 700, 400], [0, 400, 1400, 400]], 'three windows: the short last row is stretched over the full width');
  const t1 = D.arrange(floats([[700, 500]]), 'tile', HOST);
  eq(rects(t1), [[0, 0, 1400, 800]], 'one window takes the whole workspace');
  const t5 = D.arrange(floats(Array(5).fill([700, 500])), 'tile', HOST);
  eq(rects(t5), [[0, 0, 467, 400], [467, 0, 466, 400], [933, 0, 467, 400], [0, 400, 700, 400], [700, 400, 700, 400]], 'five windows: 3 + 2, rounded edges cover the width exactly');
  // a docked window keeps its strip: a right dock of 380 px leaves 1020 px
  const wd = floats([[700, 500], [600, 400]], [(w) => { w.groups.push({ gid: 'g9', mode: 'dock', zone: 'right', x: 0, y: 0, w: 0, h: 0, z: 9, keys: ['R'], active: 'R', max: false, min: false }); }]);
  eq(rects(D.arrange(wd, 'tile', HOST)), [[0, 0, 510, 800], [510, 0, 510, 800]], 'tiling leaves the right dock free');
  const wm = floats([[700, 500], [600, 400], [500, 300]], [(w) => { w.groups[1].min = true; }]);
  eq(rects(D.arrange(wm, 'tile', HOST)).filter((_, i) => i !== 1), [[0, 0, 700, 800], [700, 0, 700, 800]], 'a minimised window is not tiled');
}

// ---------- keys: palette, Project Window, Main window ----------
{
  ok(!K.isShellKey('Ctrl+Shift+P') && K.isShellKey('Ctrl+Alt+U') && K.isShellKey('F2') && K.isShellKey('F11'), 'the window host owns F2, F11 and Ctrl+Alt+U; Ctrl+Shift+P is free for the palette');
  const key = (k, mods = {}) => SH.matchShellKey({ key: k, ctrlKey: false, altKey: false, shiftKey: false, ...mods });
  eq([key('P', { ctrlKey: true, shiftKey: true }), key('u', { ctrlKey: true, altKey: true }), key('F2'), key('F11')], [null, 'project-window', 'project-window', 'home'], 'shell keys: Ctrl+Shift+P no longer opens the Project Window; Ctrl+Alt+U does; F11 = Main window');
  eq(K.worksWhileTyping('Ctrl+Shift+P'), true, 'the palette opens while typing in a field');

  const FEATS = [
    defineFeature({ id: 'U01', name: 'Project Window', category: 'workspace', hotkey: 'F2', load: () => import('../src/workspace/registry.js') }),
    defineFeature({ id: 'F28', name: 'Command palette and hotkeys', category: 'workspace', hotkey: 'Ctrl+K', load: () => import('../src/workspace/registry.js') }),
  ];
  const calls = [];
  const app = {
    project: { activities: [] }, state: { tab: 'gantt', selection: null, role: 'planner', ws: { wins: {}, groups: [], panels: {} }, gantt: {} },
    setState(p) { calls.push(['setState', typeof p === 'function' ? 'fn' : p]); }, toastUndo() {}, wsRole() { return 'planner'; }, wsOpen() {}, wsCloseAll() { calls.push(['closeAll']); },
    wsArrange(how) { calls.push(['arrange', how]); }, wsFeatureName: id => id, wsLayouts: () => [], wsRecent: () => [], projActive: () => null,
  };
  const cmds = C.buildCommands({ app, features: FEATS, views: [], role: 'planner' });
  const by = new Map(cmds.map(c => [c.id, c]));
  eq(by.get('palette').keys, ['Ctrl+K', 'Ctrl+Shift+P'], 'KEY-002: the palette answers Ctrl+K and Ctrl+Shift+P');
  eq(by.get('project-window').keys, ['F2', 'Ctrl+Alt+U'], 'the Project Window keeps F2 and moves to Ctrl+Alt+U');
  eq(by.get('main-window').keys, ['F11'], 'APP-004: F11 is Main window');
  eq(by.get('focus-mode').keys, ['Ctrl+Alt+F'], 'focus mode keeps only Ctrl+Alt+F: F11 is Spider\'s Main window');
  eq(K.duplicateBindings(cmds, null).map(d => d.combo), [], 'no default key is bound to two commands');
  ok(K.bindingIndex(cmds, null).get('Ctrl+Shift+P')[0].id === 'palette', 'Ctrl+Shift+P reaches the palette in the key index');
  const row27 = C.sheetRows(cmds, null).find(r => r.n === 27);
  ok(row27.status === 'built' && row27.action === 'Main window' && /full.screen/i.test(row27.reason || ''), 'hot-key row 27 is Main window, built, and says F11 is full screen where the browser keeps it');

  // the commands act on the window manager
  calls.length = 0;
  for (const id of ['window-cascade', 'window-tile', 'close-all-windows', 'main-window']) ok(by.get(id) && by.get(id).label && !/^ws\./.test(by.get(id).label) && by.get(id).group === 'window', id + ' is a window command with a real label');
  const none = C.stateOf(by.get('window-cascade'), app);
  ok(!none.ok && none.reason === tr('ws.bar.no_windows'), 'Cascade is greyed with a reason when no window is open');
  const open = { ...app, state: { ...app.state, ws: { wins: { A: {}, B: {} }, groups: [{ gid: 'g1', mode: 'float', min: false, keys: ['A'] }, { gid: 'g2', mode: 'float', min: false, keys: ['B'] }], panels: {} } } };
  ok(C.stateOf(by.get('window-cascade'), open).ok && C.stateOf(by.get('window-tile'), open).ok, 'Cascade and Tile are on with floating windows');
  by.get('window-cascade').run(open); by.get('window-tile').run(open); by.get('close-all-windows').run(open); by.get('main-window').run(open);
  eq(calls, [['arrange', 'cascade'], ['arrange', 'tile'], ['closeAll'], ['setState', { tab: 'projects', menu: null }]], 'Cascade, Tile, Close all and Main window run their actions');

  // the Window menu lists them (Spider order: Close all, Cascade, Tile, Next, Previous ... Main window)
  const reg = new Map();
  const menu = MB.buildMenuBar({ t: tr, features: reg, nameOf: id => id, role: 'planner', canUndo: false, canRedo: false, windows: [{ key: 'A', id: 'A', name: 'A', on: true }], panels: {} }).find(g => g.id === 'window').items;
  eq(menu.filter(i => /^(closeall|cascade|tile|home)$/.test(i.key)).map(i => [i.key, i.act.do, i.hint || '']), [['home', 'home', 'F11'], ['closeall', 'close-all', ''], ['cascade', 'cascade', ''], ['tile', 'tile', '']], 'the Window menu has Main window (F11), Close all, Cascade and Tile');
  const noWin = MB.buildMenuBar({ t: tr, features: reg, nameOf: id => id, role: 'planner', canUndo: false, canRedo: false, windows: [], panels: {} }).find(g => g.id === 'window').items;
  ok(['cascade', 'tile', 'closeall'].every(k => noWin.find(i => i.key === k).disabled), 'with no window open the three are greyed');
}

// ---------- the mixin: wsArrange saves the layout; the unsaved prompt (APP-010) ----------
{
  const store = memStore(); globalThis.localStorage = store;
  const feat = (id, name) => defineFeature({ id, name, category: 'plan', load: () => import('../src/workspace/registry.js'), size: { w: 600, h: 400 } });
  const app = { state: { ws: wsInitial(), tab: 'gantt', editRev: 0, datasetKey: 'construction', selection: null, ready: true, role: 'planner' }, project: { name: 'R', activities: [] },
    setState(p, cb) { Object.assign(this.state, typeof p === 'function' ? p(this.state) : p); if (cb) cb(); }, toastUndo() {}, calcStamp: () => '', saved: 0,
    projActive() { return { project: { id: 'p1' }, cutoff: { id: 'c1' } }; }, async projSaveVersion() { this.saved++; return { id: 'c2' }; } };
  Object.assign(app, wsWindowActions); for (const k of Object.keys(wsWindowActions)) app[k] = wsWindowActions[k].bind(app);
  app.wsRegister(feat('F17', 'Resources')); app.wsRegister(feat('F03', 'Calendars')); app.wsRegister(feat('F21', 'Links'));
  for (const id of ['F17', 'F03', 'F21']) app.wsOpen(id);
  app.wsArrange('cascade');
  eq(rects(app.state.ws), [[0, 0, 600, 400], [28, 24, 600, 400], [56, 48, 600, 400]], 'wsArrange cascades them');
  app.wsArrange('tile');
  eq(rects(app.state.ws), [[0, 0, 700, 400], [700, 0, 700, 400], [0, 400, 1400, 400]], 'wsArrange tiles the cascaded windows on the default 1400 x 800 host');

  // APP-010: closing with unsaved edits asks once, names the windows once each; closing windows alone loses nothing and asks nothing
  ok(app.wsDirty() === false, 'clean to begin with'); app.state.editRev = 4;
  const info = app.wsUnsavedInfo();
  ok(info.needed && ['Resources', 'Calendars', 'Links'].every(v => info.views.includes(v)) && new Set(info.views).size === info.views.length, 'the prompt names each open window once');
  let went = 0;
  const p1 = app.wsGuard(() => { went++; return 'closed'; });
  const p2 = app.wsGuard(() => { went++; return 'again'; });
  eq(await p2, false, 'a second close request while the prompt is up does not raise a second prompt');
  app.wsUnsavedChoice('save'); eq(await p1, 'closed', 'Save then close'); ok(app.saved === 1 && went === 1, 'saved once, closed once');
  app.state.editRev = 9; app.wsCloseAll();
  eq(Object.keys(app.state.ws.wins), [], 'Close all closes every window');
  ok(!app.state.wsUnsaved, 'closing windows raises no prompt: the edits stay in the open project');
}

console.log('window-commands: ' + n + ' checks passed');

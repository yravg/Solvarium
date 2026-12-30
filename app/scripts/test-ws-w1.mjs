// Workspace foundation (cluster w1: U01 Project Window, U02 dockable windows, F02 project shell): pure logic in node.
// dock geometry + window manager reducer (workspace/logic/dock.js), layout persistence (logic/layouts.js), the Project Window
// model (logic/projectWindow.js: listing incl. planned entries, search ranking, favourites / recent, role gating), the rail pins
// store (logic/pins.js), the View menu registry (logic/viewMenu.js), the shell helpers (logic/shell.js) and the wsWindows mixin
// on a stub app. Run: npm run test:ws-w1
import assert from 'node:assert/strict';
import * as D from '../src/workspace/logic/dock.js';
import * as L from '../src/workspace/logic/layouts.js';
import * as P from '../src/workspace/logic/projectWindow.ts';
import { createPins } from '../src/workspace/logic/pins.js';
import * as V from '../src/workspace/logic/viewMenu.js';
import * as SH from '../src/workspace/logic/shell.js';
import { defineFeature, CATEGORIES } from '../src/workspace/registry.js';
import { CATALOG } from '../src/workspace/catalog.ts';
import { wsWindowActions, wsInitial } from '../src/state/wsWindows.ts';
import w1 from '../src/i18n/ws/w1.json' with { type: 'json' };
import { loadFeatures } from './lib-workspace.mjs';
import { tr } from '../src/i18n/index.ts';
import * as UN from '../src/workspace/logic/unsaved.ts';
import * as MB from '../src/workspace/logic/menuBar.ts';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; }, _m: m }; };
const HOST = { w: 1400, h: 800 };
const feat = (id, extra = {}) => defineFeature({ id, name: 'Feature ' + id, category: 'plan', load: () => import('../src/workspace/registry.js'), ...extra });

// ---------- dock geometry ----------
{
  // clamping: a window never leaves the workspace and never shrinks below the minimum
  eq(D.clampRect({ x: -50, y: -10, w: 300, h: 200 }, HOST), { x: 0, y: 0, w: 300, h: 200 }, 'clamp to the top-left');
  eq(D.clampRect({ x: 1300, y: 700, w: 300, h: 200 }, HOST), { x: 1100, y: 600, w: 300, h: 200 }, 'clamp to the bottom-right');
  eq(D.clampRect({ x: 10, y: 10, w: 50, h: 20 }, HOST), { x: 10, y: 10, w: D.MIN_W, h: D.MIN_H }, 'minimum size');
  eq(D.clampRect({ x: 0, y: 0, w: 5000, h: 5000 }, HOST), { x: 0, y: 0, w: 1400, h: 800 }, 'maximum = the workspace');

  // magnetism: within SNAP_PX of an edge (workspace or another window) the rect snaps and a guide is returned
  const s1 = D.snapRect({ x: 6, y: 300, w: 300, h: 200 }, HOST, []);
  ok(s1.rect.x === 0 && s1.guides.some(g => g.axis === 'x' && g.at === 0), 'snaps to the left workspace edge with a guide');
  const s2 = D.snapRect({ x: 405, y: 100, w: 300, h: 200 }, HOST, [{ x: 100, y: 100, w: 300, h: 200 }]);
  ok(s2.rect.x === 400 && s2.guides.some(g => g.axis === 'x' && g.at === 400), 'snaps its left edge to the right edge of another window');
  const s3 = D.snapRect({ x: 600, y: 300, w: 300, h: 200 }, HOST, []);
  ok(s3.rect.x === 600 && s3.rect.y === 300 && s3.guides.length === 0, 'no snap far from every edge');
  const s4 = D.snapRect({ x: 600, y: 595, w: 300, h: 200 }, HOST, []);
  ok(s4.rect.y === 600 && s4.guides.some(g => g.axis === 'y' && g.at === 800), 'bottom edge magnet');

  // drop targets while dragging a title: dock hints, edges (half / quarter / maximise / dock bottom), tab join, free float
  const hints = D.dockHints(HOST);
  eq(hints.map(h => h.zone), ['left', 'right', 'bottom', 'center'], 'four dock hints');
  const hL = hints.find(h => h.zone === 'left');
  eq(D.dropTarget({ x: hL.x + 3, y: hL.y - 2 }, { host: HOST }).kind + ':' + D.dropTarget({ x: hL.x, y: hL.y }, { host: HOST }).zone, 'dock:left', 'a pointer on the left hint docks left');
  const hC = hints.find(h => h.zone === 'center');
  ok(D.dropTarget({ x: hC.x, y: hC.y }, { host: HOST }).zone === 'center', 'centre hint docks as a centre tab');
  const tTop = D.dropTarget({ x: 700, y: 3 }, { host: HOST });
  ok(tTop.kind === 'max' && tTop.preview.w === HOST.w && tTop.preview.h === HOST.h, 'top edge = maximise, preview is the whole workspace');
  const tLeft = D.dropTarget({ x: 2, y: 200 }, { host: HOST });
  ok(tLeft.kind === 'half' && tLeft.side === 'left' && tLeft.preview.w === 700 && tLeft.preview.h === 800, 'left edge = left half');
  const tRight = D.dropTarget({ x: 1398, y: 600 }, { host: HOST });
  ok(tRight.kind === 'half' && tRight.side === 'right' && tRight.preview.x === 700, 'right edge = right half');
  const tTl = D.dropTarget({ x: 3, y: 3 }, { host: HOST });
  ok(tTl.kind === 'quarter' && tTl.corner === 'tl' && tTl.preview.w === 700 && tTl.preview.h === 400, 'top-left corner = quarter');
  const tBr = D.dropTarget({ x: 1398, y: 798 }, { host: HOST });
  ok(tBr.kind === 'quarter' && tBr.corner === 'br' && tBr.preview.x === 700 && tBr.preview.y === 400, 'bottom-right corner = quarter');
  const tBot = D.dropTarget({ x: 300, y: 797 }, { host: HOST });
  ok(tBot.kind === 'dock' && tBot.zone === 'bottom', 'bottom edge = dock bottom');
  const tTab = D.dropTarget({ x: 520, y: 112 }, { host: HOST, titles: [{ gid: 'g1', rect: { x: 400, y: 100, w: 300, h: 28 } }] });
  ok(tTab.kind === 'tab' && tTab.gid === 'g1', 'over another window title = join its tab group');
  const tSelf = D.dropTarget({ x: 520, y: 112 }, { host: HOST, self: 'g1', titles: [{ gid: 'g1', rect: { x: 400, y: 100, w: 300, h: 28 } }] });
  ok(tSelf.kind === 'float', 'its own title is not a tab target');
  ok(D.dropTarget({ x: 600, y: 300 }, { host: HOST }).kind === 'float', 'free area = float');
  // mouse drag floats freely (Spider style): edges: false turns off the edge bands, the dock hints and titles still work
  ok(D.dropTarget({ x: 700, y: 3 }, { host: HOST, edges: false }).kind === 'float' && D.dropTarget({ x: 3, y: 3 }, { host: HOST, edges: false }).kind === 'float', 'edges: false = top edge and corner float');
  ok(D.dropTarget({ x: hL.x, y: hL.y }, { host: HOST, edges: false }).kind === 'dock', 'edges: false keeps the dock hints');
  ok(L.sanitize({ wins: { F02: { id: 'F02' } }, groups: [{ gid: 'g1', mode: 'float', keys: ['F02'], max: true }] }).groups[0].max === false, 'a saved maximised float reopens as a normal float');
  // bounds: a float may sit over the header (negative y) but not past the viewport
  eq(JSON.stringify(D.clampRect({ x: -50, y: -500, w: 300, h: 200 }, { ...HOST, bounds: { x0: -40, y0: -180, x1: 1400, y1: 800 } })), JSON.stringify({ x: -40, y: -180, w: 300, h: 200 }), 'bounds clamp to the viewport, above the workspace');

  // resize grips: each edge moves only its own sides; the minimum holds on the dragged side
  const R0 = { x: 100, y: 100, w: 400, h: 300 };
  eq(D.resizeRect(R0, 'se', 50, 20), { x: 100, y: 100, w: 450, h: 320 }, 'south-east grip');
  eq(D.resizeRect(R0, 'nw', 50, 20), { x: 150, y: 120, w: 350, h: 280 }, 'north-west grip moves the origin');
  eq(D.resizeRect(R0, 'w', 390, 0), { x: 500 - D.MIN_W, y: 100, w: D.MIN_W, h: 300 }, 'west grip stops at the minimum width, right edge fixed');
  eq(D.resizeRect(R0, 'n', 0, -40), { x: 100, y: 60, w: 400, h: 340 }, 'north grip');
}

// ---------- window manager reducer ----------
{
  const A = feat('F90'), B = feat('F91', { size: { w: 500, h: 300 } }), Dk = feat('F92', { dock: 'right' }), M = feat('F93', { singleton: false });
  let ws = D.emptyWs();
  ok(ws.groups.length === 0 && Object.keys(ws.wins).length === 0 && ws.panels.status === true, 'empty workspace, status bar on');
  ws = D.openWin(ws, A, { a: 1 }, HOST);
  const gA = D.groupOf(ws, 'F90');
  ok(gA && gA.mode === 'float' && ws.focus === 'F90' && ws.wins.F90.props.a === 1, 'open floats it, focuses it and keeps its props');
  ok(gA.x >= 0 && gA.y >= 0 && gA.x + gA.w <= HOST.w && gA.y + gA.h <= HOST.h, 'opened inside the workspace');
  const before = ws;
  ws = D.openWin(ws, A, { a: 2 }, HOST);
  ok(Object.keys(ws.wins).length === 1 && ws.wins.F90.props.a === 2, 'singleton: opening again re-uses the window and passes the new props');
  ok(before.wins.F90.props.a === 1, 'reducer never mutates its input');
  ws = D.openWin(ws, B, null, HOST);
  const gB = D.groupOf(ws, 'F91');
  ok(gB.w === 500 && gB.h === 300 && gB.z > D.groupOf(ws, 'F90').z && ws.focus === 'F91', 'second window on top with its own size');
  ok(gB.x !== gA.x || gB.y !== gA.y, 'cascaded, not on top of the first');
  ws = D.focusWin(ws, 'F90');
  ok(D.groupOf(ws, 'F90').z > D.groupOf(ws, 'F91').z && ws.focus === 'F90', 'focus raises the z-order');
  ws = D.openWin(ws, Dk, null, HOST);
  ok(D.groupOf(ws, 'F92').mode === 'dock' && D.groupOf(ws, 'F92').zone === 'right', 'a descriptor with dock opens docked');
  ws = D.openWin(ws, M, null, HOST); ws = D.openWin(ws, M, null, HOST);
  ok(Object.values(ws.wins).filter(w => w.id === 'F93').length === 2 && ws.wins['F93#2'], 'non-singleton opens a second instance');
  ws = D.closeWin(ws, 'F93#2'); ws = D.closeWin(ws, 'F93');
  ok(!Object.values(ws.wins).some(w => w.id === 'F93') && !ws.groups.some(g => g.keys.length === 0), 'close removes the window and its empty group');

  // move / resize clamp
  const gid = D.groupOf(ws, 'F91').gid;
  ws = D.moveGroup(ws, gid, -500, 9999, HOST);
  ok(D.groupOf(ws, 'F91').x === 0 && D.groupOf(ws, 'F91').y === HOST.h - 300, 'move is clamped to the workspace');
  ws = D.resizeGroup(ws, gid, { x: 0, y: 0, w: 10, h: 10 }, HOST);
  ok(D.groupOf(ws, 'F91').w === D.MIN_W && D.groupOf(ws, 'F91').h === D.MIN_H, 'resize keeps the minimum size');

  // dock into a zone: tabs when two windows share it
  ws = D.dockGroup(ws, D.groupOf(ws, 'F91').gid, 'right');
  const right = D.groupOf(ws, 'F92');
  ok(right === D.groupOf(ws, 'F91') && right.keys.length === 2 && right.active === 'F91', 'docking into an occupied zone makes a tab group, the dropped one active');
  eq(D.tabsOf(ws, right.gid).map(t => t.key + (t.active ? '*' : '')), ['F92', 'F91*'], 'tab strip order and active tab');
  ws = D.setActive(ws, right.gid, 'F92');
  ok(D.groupOf(ws, 'F92').active === 'F92', 'clicking a tab activates it');
  // tear a tab off into a float
  ws = D.floatWin(ws, 'F91', { x: 100, y: 100, w: 400, h: 300 }, HOST);
  ok(D.groupOf(ws, 'F91').mode === 'float' && D.groupOf(ws, 'F92').keys.length === 1, 'tear-off floats one tab and leaves the rest docked');
  // join a float group as a tab, then tear it off again
  ws = D.joinGroup(ws, 'F90', D.groupOf(ws, 'F91').gid);
  ok(D.groupOf(ws, 'F90') === D.groupOf(ws, 'F91') && D.groupOf(ws, 'F90').keys.length === 2, 'dropping a window on a title joins the tab group');
  // maximise / restore / minimise
  const fg = D.groupOf(ws, 'F90').gid;
  ws = D.toggleMax(ws, fg); ok(D.groupOf(ws, 'F90').max === true, 'maximise');
  ws = D.toggleMax(ws, fg); ok(D.groupOf(ws, 'F90').max === false, 'restore');
  ws = D.setMin(ws, fg, true); ok(D.groupOf(ws, 'F90').min === true && ws.focus !== 'F90', 'minimise hides and drops focus');
  ws = D.focusWin(ws, 'F90'); ok(D.groupOf(ws, 'F90').min === false, 'focusing a minimised window restores it');
  // drop applies a target
  ws = D.applyDrop(ws, fg, { kind: 'half', side: 'left', preview: { x: 0, y: 0, w: 700, h: 800 } }, HOST);
  ok(D.groupOf(ws, 'F90').x === 0 && D.groupOf(ws, 'F90').w === 700 && D.groupOf(ws, 'F90').mode === 'float', 'half snap applies the preview rect');
  ws = D.applyDrop(ws, fg, { kind: 'max' }, HOST); ok(D.groupOf(ws, 'F90').max, 'top edge drop maximises');
  ws = D.applyDrop(ws, fg, { kind: 'dock', zone: 'bottom' }, HOST);
  ok(D.groupOf(ws, 'F90').mode === 'dock' && D.groupOf(ws, 'F90').zone === 'bottom' && !D.groupOf(ws, 'F90').max, 'dock drop');
  ws = D.applyDrop(ws, D.groupOf(ws, 'F90').gid, { kind: 'float', rect: { x: 50, y: 60, w: 400, h: 300 } }, HOST);
  ok(D.groupOf(ws, 'F90').mode === 'float' && D.groupOf(ws, 'F90').x === 50, 'float drop undocks at the drop rect');
  eq(D.clampRect({ x: 2000, y: 900, w: 560, h: 420 }, HOST, { dragging: true }), { x: 1304, y: 760, w: 560, h: 420 }, 'keep grip reachable');
  eq(D.clampRect({ x: -900, y: -500, w: 560, h: 420 }, HOST, { dragging: true }), { x: -240, y: 0, w: 560, h: 420 }, 'keep title reachable');
  const edge = { x: 1300, y: 730, w: 400, h: 300 };
  ws = D.applyDrop(ws, D.groupOf(ws, 'F90').gid, { kind: 'float', rect: edge }, HOST);
  ok(D.groupOf(ws, 'F90').x === edge.x && D.groupOf(ws, 'F90').y === edge.y, 'release preserves partial offscreen drag');
  // keyboard snaps
  const kg = D.groupOf(ws, 'F90').gid;
  ws = D.keySnap(ws, kg, 'left', HOST); ok(D.groupOf(ws, 'F90').x === 0 && D.groupOf(ws, 'F90').w === HOST.w / 2, 'Alt+Left snaps to the left half');
  ws = D.keySnap(ws, kg, 'right', HOST); ok(D.groupOf(ws, 'F90').x === HOST.w / 2, 'Alt+Right snaps to the right half');
  ws = D.keySnap(ws, kg, 'up', HOST); ok(D.groupOf(ws, 'F90').max, 'Alt+Up maximises');
  ws = D.keySnap(ws, kg, 'down', HOST); ok(!D.groupOf(ws, 'F90').max && D.groupOf(ws, 'F90').mode === 'float', 'Alt+Down restores a maximised window');
  ws = D.keySnap(ws, kg, 'down', HOST); ok(D.groupOf(ws, 'F90').mode === 'dock' && D.groupOf(ws, 'F90').zone === 'bottom', 'Alt+Down again docks it at the bottom');
  ws = D.keySnap(ws, D.groupOf(ws, 'F90').gid, 'up', HOST); ok(D.groupOf(ws, 'F90').mode === 'float', 'Alt+Up on a docked window floats it');
  // dock sizes
  ws = D.setDockSize(ws, 'left', 5, HOST); ok(ws.dock.left === D.DOCK_MIN, 'dock size has a minimum');
  ws = D.setDockSize(ws, 'bottom', 5000, HOST); ok(ws.dock.bottom <= HOST.h * 0.7, 'dock size has a maximum');
  // visible order (Ctrl+Alt+1..9) and focus by index
  const order = D.visibleOrder(ws);
  ok(order.length === Object.keys(ws.wins).length && new Set(order).size === order.length, 'every window has a focus index');
  ws = D.focusIndex(ws, 1); ok(ws.focus === order[0], 'Ctrl+Alt+1 focuses the first window');
  // fit to a smaller workspace (browser resized)
  ws = D.openWin(D.emptyWs(), B, null, HOST); ws = D.moveGroup(ws, D.groupOf(ws, 'F91').gid, 1200, 600, HOST);
  ws = D.fitToHost(ws, { w: 800, h: 500 });
  const fitted = D.groupOf(ws, 'F91'); ok(fitted.x + fitted.w <= 800 && fitted.y + fitted.h <= 500, 'a smaller workspace pulls floats back in');
  // panels
  ws = D.setPanel(ws, 'status', false); ok(ws.panels.status === false, 'panel toggle');
}

// ---------- layout persistence ----------
{
  const store = memStore();
  const A = feat('F90'), Dk = feat('F92', { dock: 'left' });
  let ws = D.openWin(D.openWin(D.emptyWs(), A, { q: 'x', fn: () => 1 }, HOST), Dk, null, HOST);
  L.saveCurrent(store, 'local', 'ds:construction', ws);
  const back = L.loadCurrent(store, 'local', 'ds:construction', ['F90', 'F92']);
  eq(Object.keys(back.wins).sort(), ['F90', 'F92'], 'round trip keeps the windows');
  ok(D.groupOf(back, 'F92').zone === 'left' && D.groupOf(back, 'F90').mode === 'float' && back.wins.F90.props.q === 'x', 'and their docking and JSON props');
  ok(L.loadCurrent(store, 'local', 'ds:other', ['F90']).groups.length === 0, 'per project: another project has its own layout');
  ok(L.loadCurrent(store, 'someone', 'ds:construction', ['F90']).groups.length === 0, 'per user: another user has its own layout');
  ok(Object.keys(L.loadCurrent(store, 'local', 'ds:construction', ['F92']).wins).join() === 'F92', 'a window whose feature is gone is dropped on load');
  store.setItem(L.currentKey('local', 'ds:bad'), '{not json'); ok(L.loadCurrent(store, 'local', 'ds:bad', []).groups.length === 0, 'corrupt storage = empty layout');
  store.setItem(L.currentKey('local', 'ds:bad2'), JSON.stringify({ v: 1, wins: { X: { key: 'X', id: 'F90', gid: 'nope' } }, groups: [] }));
  ok(Object.keys(L.loadCurrent(store, 'local', 'ds:bad2', ['F90']).wins).length === 0, 'a window without a group is dropped');
  L.saveNamed(store, 'local', 'ds:construction', 'Planning', ws);
  L.saveNamed(store, 'local', 'ds:construction', 'Review', D.emptyWs());
  eq(L.listNamed(store, 'local', 'ds:construction').map(x => x.name), ['Planning', 'Review'], 'named layouts listed');
  ok(Object.keys(L.loadNamed(store, 'local', 'ds:construction', 'Planning', ['F90', 'F92']).wins).length === 2, 'restore a named layout');
  L.deleteNamed(store, 'local', 'ds:construction', 'Review');
  eq(L.listNamed(store, 'local', 'ds:construction').map(x => x.name), ['Planning'], 'delete a named layout');
  ok(L.loadNamed(store, 'local', 'ds:construction', 'Nope', []) === null, 'unknown layout = null');
  const throwing = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  ok(L.loadCurrent(throwing, 'u', 'p', []).groups.length === 0 && L.saveCurrent(throwing, 'u', 'p', ws) === false, 'blocked storage never throws');
}

// ---------- Project Window model ----------
{
  const feats = [
    feat('U01', { category: 'workspace', name: 'Project Window', hotkey: 'F2', keywords: ['launcher', 'features'] }),
    feat('F07', { name: 'Gantt view', state: 'new', hotkey: 'Ctrl+Alt+G', keywords: ['bars', 'timeline'] }),
    feat('F18', { name: 'Levelling options', category: 'resources', state: 'gated', gate: { reason: 'needs a resource calendar' } }),
    feat('F74', { name: 'Users and access', category: 'automation', minRole: 'admin' }),
    feat('F26', { name: 'Bulk editing', category: 'automation', minRole: 'planner', keywords: ['mass change'] }),
  ];
  const all = P.buildEntries(CATALOG, feats, 'planner');
  ok(all.length === CATALOG.length, 'every catalog entry is listed (75 features + 12 workspace screens)');
  const byId = Object.fromEntries(all.map(e => [e.id, e]));
  ok(byId.F03.state === 'planned' && !byId.F03.openable && byId.F03.reason, 'an entry without a descriptor is planned and not openable');
  ok(byId.F07.state === 'new' && byId.F07.openable && byId.F07.hotkey === 'Ctrl+Alt+G', 'a NEW descriptor is openable with its hotkey');
  ok(byId.F18.state === 'gated' && !byId.F18.openable && /resource calendar/.test(byId.F18.reason), 'gated entries carry the reason');
  ok(byId.F74.state === 'available' && !byId.F74.openable && /admin/.test(byId.F74.reason) && byId.F74.role === 'admin', 'role gate: the reason names the role needed');
  ok(byId.F07.name === 'Gantt view' && byId.F03.name, 'descriptor name wins, catalog short name otherwise');
  const groups = P.groupEntries(all);
  ok(groups.length === 10 && groups.every((g, i) => g.id === CATEGORIES[i].id), 'ten category groups in registry order');
  ok(groups.reduce((s, g) => s + g.entries.length, 0) === CATALOG.length, 'each entry under exactly one category');
  ok(CATALOG.filter(c => c.id[0] === 'F').every(c => groups.filter(g => g.entries.some(e => e.id === c.id)).length === 1), 'all 75 feature screens appear exactly once');
  // the 17 foldable groups of the Project Window
  const pw = P.pwGroups(all), placed = pw.flatMap(g => g.entries.map(e => e.id));
  ok(pw.length === 17 && pw[0].id === 'diagrams' && pw.at(-1).id === 'help', '17 groups in board order');
  ok(placed.length === all.length && new Set(placed).size === all.length, 'each entry sits in exactly one group');
  ok(CATEGORIES.every(c => P.pwGroups([{ id: 'F999', category: c.id }]).some(g => g.entries.length)), 'a feature no group names lands in the group of its category');
  ok(P.PW_GROUPS.flatMap(g => g[2].split(' ')).every(id => CATALOG.some(c => c.id === id)), 'the groups name real catalog ids only');
  ok(P.pwIcon('F47') === 'rtempl' && P.pwIcon('F14') === 'rgantt' && P.pwIcon('F36') === 'compare' && P.pwIcon('F119') === null, 'an entry takes the icon of its left panel launcher, else none');
  // counts
  const c = P.counts(all);
  ok(c.total === CATALOG.length && c.planned === CATALOG.length - feats.length && c.new === 1 && c.gated === 1 && c.available === 3, 'footer counts');
  // viewer role preview: viewer-level entries stay openable, planner+ entries greyed with a reason
  const asViewer = Object.fromEntries(P.buildEntries(CATALOG, feats, 'viewer').map(e => [e.id, e]));
  ok(asViewer.F07.openable && !asViewer.F26.openable && /planner/.test(asViewer.F26.reason), 'viewer sees read-only entries openable, others greyed with the reason');
  const asAdmin = Object.fromEntries(P.buildEntries(CATALOG, feats, 'admin').map(e => [e.id, e]));
  ok(asAdmin.F74.openable && !asAdmin.F18.openable, 'admin opens admin entries; a gate holds for every role');
  // search ranking
  const ids = (q) => P.searchEntries(all, q).map(h => h.entry.id);
  ok(ids('F07')[0] === 'F07', 'the F-id finds the entry first');
  ok(ids('f07')[0] === 'F07', 'case-insensitive id');
  ok(ids('gantt')[0] === 'F07', 'a name prefix ranks first');
  ok(ids('ctrl+alt+g')[0] === 'F07', 'the hotkey finds the entry');
  ok(ids('mass change')[0] === 'F26', 'keywords are searched');
  ok(ids('zzzzqqq').length === 0, 'no match = no hits');
  ok(P.searchEntries(all, '').length === all.length, 'empty query lists everything');
  const hit = P.searchEntries(all, 'gantt')[0];
  eq(hit.hl, [0, 5], 'match highlight range on the display name');
  ok(P.firstOpenable(P.searchEntries(all, 'level')) === null || P.firstOpenable(P.searchEntries(all, 'level')).openable, 'Enter target is an openable hit');
  ok(P.firstOpenable(P.searchEntries(all, 'gantt')).id === 'F07', 'Enter opens the first openable hit');
  const sp = P.splitHl('Gantt view', [0, 5]); eq(sp, [{ t: 'Gantt', hl: true }, { t: ' view', hl: false }], 'highlight split');
  // state filter
  ok(P.filterState(all, 'gated').every(e => e.state === 'gated') && P.filterState(all, 'all').length === all.length, 'state filter chips');
  // favourites / recent
  let favs = P.toggleFav([], 'F07'); favs = P.toggleFav(favs, 'F26');
  eq(favs, ['F07', 'F26'], 'star adds'); eq(P.toggleFav(favs, 'F07'), ['F26'], 'star again removes');
  let rec = [];
  for (const id of ['F01', 'F02', 'F03', 'F04', 'F05', 'F06', 'F07', 'F08', 'F09', 'F03']) rec = P.pushRecent(rec, id);
  ok(rec.length === 8 && rec[0] === 'F03' && rec.filter(x => x === 'F03').length === 1 && !rec.includes('F01'), 'recent keeps the last 8, newest first, no duplicates');
}

// ---------- rail pins store (shared with the W2 rail) ----------
{
  const store = memStore();
  const pins = createPins(store, 'local');
  let seen = 0; const un = pins.subscribe(() => seen++);
  pins.pin('F07'); pins.pin('F14'); pins.pin('F07');
  eq(pins.list(), ['F07', 'F14'], 'pin adds once');
  pins.pin('F03', 0); eq(pins.list(), ['F03', 'F07', 'F14'], 'pin at a slot');
  pins.move('F14', 0); eq(pins.list(), ['F14', 'F03', 'F07'], 'reorder');
  pins.unpin('F03'); eq(pins.list(), ['F14', 'F07'], 'unpin');
  ok(seen >= 5, 'subscribers notified');
  un();
  for (let i = 10; i < 40; i++) pins.pin('F' + i);
  ok(pins.list().length === 16, 'a rail holds up to 16 pins');
  ok(createPins(store, 'local').list().length === 16, 'pins persist');
  ok(createPins(store, 'other').list().length === 0, 'pins are per user');
  pins.setDragging('F07'); ok(pins.dragging() === 'F07', 'the dragged entry is visible to the rail'); pins.setDragging(null);
}

// ---------- View menu registry ----------
{
  const calls = [];
  const app = { state: { tab: 'gantt', ws: D.openWin(D.emptyWs(), feat('U02', { category: 'workspace' }), null, HOST) },
    wsFocus: k => calls.push(['focus', k]), wsOpen: id => calls.push(['open', id]), wsResetLayout: () => calls.push(['reset']),
    wsLayouts: () => [{ name: 'Planning' }], wsRestoreLayout: n => calls.push(['restore', n]), wsSaveLayoutPrompt: () => calls.push(['save']),
    wsSetPanel: (k, v) => calls.push(['panel', k, v]), setState: p => calls.push(['setState', p]), wsFeatureName: id => 'Windows' };
  const menu = V.buildViewMenu({ app, t: k => k });
  eq(menu.map(s => s.id), ['windows', 'layouts', 'panels', 'views'], 'built-in View menu sections in order');
  const win = menu.find(s => s.id === 'windows');
  ok(win.items.some(i => i.key === 'open:U02' && i.on), 'open windows listed, the focused one ticked');
  win.items.find(i => i.key === 'open:U02').onClick(); ok(calls.some(c => c[0] === 'focus' && c[1] === 'U02'), 'clicking an open window focuses it');
  menu.find(s => s.id === 'layouts').items.find(i => i.key === 'reset').onClick(); ok(calls.some(c => c[0] === 'reset'), 'Reset layout');
  menu.find(s => s.id === 'layouts').items.find(i => i.key === 'layout:Planning').onClick(); ok(calls.some(c => c[0] === 'restore' && c[1] === 'Planning'), 'restore a named layout');
  const st = menu.find(s => s.id === 'panels').items.find(i => i.key === 'panel:status');
  ok(st && st.on === true, 'status bar toggle reflects state'); st.onClick(); ok(calls.some(c => c[0] === 'panel' && c[1] === 'status' && c[2] === false), 'toggling the status bar');
  ok(menu.find(s => s.id === 'views').items.some(i => i.key === 'tab:gantt' && i.on), 'views section lists the main views, the current one ticked');
  // extension hook for W2 / W3
  V.registerViewSection({ id: 'w2-panels', order: 35, title: 'Panels W2', items: () => [{ key: 'x', label: 'Navigator', onClick() {} }] });
  V.registerViewSection({ id: 'empty', order: 36, title: 'Nothing', items: () => [] });
  const m2 = V.buildViewMenu({ app, t: k => k }).map(s => s.id);
  eq(m2, ['windows', 'layouts', 'panels', 'w2-panels', 'views'], 'a registered section slots in by order; empty sections hide');
  V.registerViewSection({ id: 'w2-panels', order: 35, title: 'Panels W2 v2', items: () => [{ key: 'y', label: 'Inspector' }] });
  ok(V.buildViewMenu({ app, t: k => k }).find(s => s.id === 'w2-panels').title === 'Panels W2 v2', 'registering the same id replaces it');
  V.unregisterViewSection('w2-panels'); V.unregisterViewSection('empty');
  ok(!V.buildViewMenu({ app, t: k => k }).some(s => s.id === 'w2-panels'), 'unregister');
  V.registerViewSection({ id: 'boom', order: 1, title: 'Boom', items: () => { throw new Error('x'); } });
  ok(V.buildViewMenu({ app, t: k => k }).length === 4, 'a failing section never breaks the menu'); V.unregisterViewSection('boom');
}

// ---------- shell helpers (window title, status, view cycling) ----------
{
  eq(SH.windowTitle({ view: 'Gantt', code: 'DEMO-RIV', version: 'Update 3', name: 'Riverside Depot', count: 30 }), 'Gantt - DEMO-RIV [Update 3] - Riverside Depot - There are 30 activities in the project', 'Spider-style window title');
  eq(SH.windowTitle({ view: 'Dashboard', name: 'Riverside Depot', count: 1 }), 'Dashboard - Riverside Depot - There is 1 activity in the project', 'no code / version: shorter title, singular');
  eq(SH.windowTitle({}), 'Solvarium', 'nothing open');
  eq(SH.cycleTab(['a', 'b', 'c'], 'c', 1), 'a', 'F6 wraps around'); eq(SH.cycleTab(['a', 'b', 'c'], 'a', -1), 'c', 'Shift+F6 wraps back'); eq(SH.cycleTab(['a', 'b'], 'zz', 1), 'a', 'unknown current starts at the first');
  ok(SH.isDirty({ cutoffId: 1, rev: 3 }, { cutoffId: 1, rev: 4 }) && !SH.isDirty({ cutoffId: 1, rev: 3 }, { cutoffId: 1, rev: 3 }) && !SH.isDirty(null, { cutoffId: 1, rev: 9 }), 'dirty = edited since the version was opened or saved');
  eq(SH.selectionCount(null), 0, 'no selection'); eq(SH.selectionCount('A1'), 1, 'one'); eq(SH.selectionCount(['A1', 'A2']), 2, 'many');
  const keys = SH.matchShellKey;
  ok(keys({ key: 'F2' }) === 'project-window' && keys({ key: 'U', ctrlKey: true, altKey: true }) === 'project-window' && keys({ key: 'P', ctrlKey: true, shiftKey: true }) === null, 'F2 / Ctrl+Alt+U open the Project Window; Ctrl+Shift+P is the command palette (KEY-002)');
  ok(keys({ key: 'F6' }) === 'next-view' && keys({ key: 'F6', shiftKey: true }) === 'prev-view', 'F6 / Shift+F6 cycle the views');
  ok(keys({ key: 'ArrowLeft', altKey: true, shiftKey: true }) === 'snap-left' && keys({ key: 'ArrowUp', altKey: true }) === 'snap-up', 'Alt(+Shift)+arrows snap');
  ok(keys({ key: '3', ctrlKey: true, altKey: true }) === 'focus-3' && keys({ key: 'Enter', altKey: true, shiftKey: true }) === 'max', 'Ctrl+Alt+n focus, Alt+Shift+Enter maximise');
  ok(keys({ key: 'Escape' }) === 'esc' && keys({ key: 'a' }) === null, 'Esc; ordinary keys ignored');
  // grouped launchers (SP-04-01): six groups; a main view is always there, a feature lights up when its descriptor exists
  const lm = SH.launcherModel([feat('F17', { name: 'Resource master' })], CATALOG);
  eq(lm.map(g => g.id), ['diagrams', 'activities', 'resources', 'cost', 'calendars', 'performance'], 'six launcher groups');
  const items = lm.flatMap(g => g.items);
  ok(items.find(i => i.tab === 'gantt').available, 'a main view launcher is available');
  ok(items.find(i => i.feature === 'F17').available && items.find(i => i.feature === 'F17').label === 'Resource master', 'a described feature is available under its name');
  ok(!items.find(i => i.feature === 'F03').available && items.find(i => i.feature === 'F03').label, 'a planned feature is listed, not available');
}

// ---------- wsWindows mixin on a stub app ----------
{
  const store = memStore(); globalThis.localStorage = store;
  const toasts = [];
  const app = { state: { ws: wsInitial(), tab: 'gantt', editRev: 0, datasetKey: 'construction', selection: null }, project: { name: 'Riverside', activities: [{}, {}] },
    setState(p, cb) { Object.assign(this.state, typeof p === 'function' ? p(this.state) : p); if (cb) cb(); }, toastUndo: t => toasts.push(t), calcStamp: () => 'SchedMate day grid' };
  Object.assign(app, wsWindowActions);
  for (const k of Object.keys(wsWindowActions)) app[k] = wsWindowActions[k].bind(app);
  let ran = 0;
  app.wsRegister(feat('F90'));
  app.wsRegister(feat('F91', { open: () => { ran++; }, load: undefined }));
  app.wsRegister(feat('F92', { state: 'gated', gate: { reason: 'not yet' } }));
  app.wsRegister(feat('F93', { minRole: 'admin' }));
  ok(app.wsOpen('F90', { x: 1 }).ok && app.state.ws.wins.F90.props.x === 1, 'wsOpen opens a window with props');
  ok(app.wsOpen('F91').ok && ran === 1 && !app.state.ws.wins.F91, 'an action descriptor runs open(api) and makes no window');
  ok(!app.wsOpen('F92').ok && toasts.some(t => /not yet/.test(t)), 'a gated feature does not open; the toast says why');
  ok(!app.wsOpen('F93').ok && toasts.some(t => /admin/.test(t)), 'role gate');
  ok(!app.wsOpen('F99').ok, 'unknown feature');
  eq(app.wsRecent().slice(0, 2), ['F91', 'F90'], 'opening records the recent list');
  const persisted = L.loadCurrent(store, 'local', 'ds:construction', ['F90']);
  ok(persisted.wins.F90, 'every change is auto-saved for this user and project');
  app.wsClose('F90'); ok(!app.state.ws.wins.F90, 'wsClose by feature id');
  app.wsOpen('F90'); app.wsSaveLayout('Mine'); app.wsClose('F90');
  app.wsRestoreLayout('Mine'); ok(app.state.ws.wins.F90, 'save as named, restore');
  app.wsResetLayout(); ok(Object.keys(app.state.ws.wins).length === 0, 'reset layout');
  app.wsOpen('F90'); app.wsLoadFor('ds:other'); ok(!app.state.ws.wins.F90, 'switching project loads that project\'s layout');
  app.wsLoadFor('ds:construction'); ok(app.state.ws.wins.F90, 'and switching back restores this one');
  ok(app.wsShellInfo().stamp === 'SchedMate day grid' && app.wsShellInfo().count === 2, 'shell info reads the calc stamp and the activity count');
}

// ---------- canvas alignment: F02 unsaved prompt, window navigation keys (SP-04-10, SP-04-04) ----------
{
  const keys = SH.matchShellKey;
  ok(keys({ key: 'F11' }) === 'home' && keys({ key: 'F11', ctrlKey: true }) === null, 'F11 = back to Projects home');
  ok(keys({ key: 'F5' }) === 'maximise-ui' && keys({ key: 'F5', ctrlKey: true }) === null, 'F5 = maximise (fold rails and KPI strip) / restore; Ctrl+F5 stays the browser\'s');
  ok(keys({ key: 'F6', ctrlKey: true }) === 'prev-view' && keys({ key: 'F6', shiftKey: true }) === 'prev-view', 'Spider: Next F6, Previous Ctrl+F6 (Shift+F6 also goes back)');
  ok(keys({ key: '0', altKey: true }) === null && keys({ key: 'F2' }) === 'project-window', 'Alt+0 is the Navigator (shell/keys.js); the Project Window keeps F2 and Ctrl+Alt+U');
  eq([keys({ key: 'F9' }), keys({ key: 'F9', ctrlKey: true }), keys({ key: 'F8', ctrlKey: true }), keys({ key: 'F8' })], ['calc-cpm', 'calc-level', 'calc-peaks', 'calc-costs'], 'F9 CPM, Ctrl+F9 Level, Ctrl+F8 Peaks, F8 Costs');
  ok(keys({ key: '!', code: 'Digit1', altKey: true, shiftKey: true }) === 'group-1' && keys({ key: '^', code: 'Digit6', altKey: true, shiftKey: true }) === 'group-6' && keys({ key: '(', code: 'Digit9', altKey: true, shiftKey: true }) === 'group-9' && keys({ key: ')', code: 'Digit0', altKey: true, shiftKey: true }) === 'group-10', 'Alt+Shift+1..9 open a header group and Alt+Shift+0 opens position 10');
  eq(SH.panelOrder({ nav: true, insp: true, bottom: true }), ['nav', 'main', 'insp', 'bottom'], 'panels in the board order: 1 Nav, 2 Gantt (the main view), 3 Inspector, 4 Report');
  eq(SH.panelOrder({ nav: false, insp: true, bottom: false }), ['main', 'insp'], 'closed panels are not numbered');
  eq([SH.focusTarget(2, ['A', 'B'], ['nav', 'main']), SH.focusTarget(3, ['A', 'B'], ['nav', 'main']), SH.focusTarget(5, ['A', 'B'], ['nav', 'main']), SH.focusTarget(1, [], [])], [{ kind: 'win', key: 'B' }, { kind: 'panel', id: 'nav' }, null, null], 'Ctrl+Alt+n: open windows first, then the open panels');
  ok(keys({ key: 'W', ctrlKey: true, shiftKey: true }) === 'project-window', 'Ctrl+Shift+W = All features (Project Window)');
  ok(keys({ key: 's', ctrlKey: true }) === 'save' && keys({ key: 'F9', shiftKey: true }) === null, 'Ctrl+S saves a version');
  ok(keys({ key: 's', ctrlKey: true, altKey: true }) === 'save-layout' && keys({ key: 'S', ctrlKey: true, altKey: true }) === 'save-layout', 'Ctrl+Alt+S saves the current layout');

  // the prompt model
  eq(UN.unsavedModel({ dirty: false, views: ['Gantt'] }), { needed: false, views: [], accepts: 0 }, 'clean project: no prompt');
  eq(UN.unsavedModel({ dirty: true, views: ['Activity Gantt', 'Activities', 'Activities', ''], accepts: 1 }), { needed: true, views: ['Activity Gantt', 'Activities'], accepts: 1 }, 'dirty: names the open views once each, counts agent accepts');
  const ev = { prevented: 0, returnValue: undefined, preventDefault() { this.prevented++; } };
  ok(UN.unloadGuard(true, ev) === true && ev.prevented === 1 && ev.returnValue === '', 'unload is guarded while dirty');
  const ev2 = { prevented: 0, preventDefault() { this.prevented++; } };
  ok(UN.unloadGuard(false, ev2) === false && ev2.prevented === 0, 'unload is free when nothing changed');
  // choices
  const calls = [];
  const h = (saveOk = true) => ({ save: async () => { calls.push('save'); return saveOk; }, discard: () => calls.push('discard'), proceed: () => { calls.push('go'); return 'went'; } });
  eq(await UN.resolveUnsaved('save', h()), { ran: true, value: 'went' }, 'Save then proceed'); eq(calls.splice(0), ['save', 'go'], 'save runs first');
  eq(await UN.resolveUnsaved('save', h(false)), { ran: false, reason: 'save-failed' }, 'a failed save keeps the project open'); eq(calls.splice(0), ['save'], 'no proceed after a failed save');
  eq(await UN.resolveUnsaved('discard', h()), { ran: true, value: 'went' }, 'Discard then proceed'); eq(calls.splice(0), ['discard', 'go'], 'discard marks clean, then goes');
  eq(await UN.resolveUnsaved('cancel', h()), { ran: false, reason: 'cancel' }, 'Cancel does nothing'); eq(calls.splice(0), [], 'cancel touches nothing');

  // the mixin: wsGuard prompts only while dirty, one prompt, the three buttons
  const store = memStore(); globalThis.localStorage = store;
  const app = { state: { ws: wsInitial(), tab: 'gantt', editRev: 0, datasetKey: 'construction', selection: null, ready: true }, project: { name: 'R', activities: [] },
    setState(p, cb) { Object.assign(this.state, typeof p === 'function' ? p(this.state) : p); if (cb) cb(); }, toastUndo() {}, saved: 0,
    projActive() { return { project: { id: 'p1' }, cutoff: { id: 'c1' } }; }, async projSaveVersion() { this.saved++; return { id: 'c2' }; }, calcStamp: () => '' };
  Object.assign(app, wsWindowActions); for (const k of Object.keys(wsWindowActions)) app[k] = wsWindowActions[k].bind(app);
  let went = 0;
  ok(app.wsDirty() === false, 'clean first');
  eq(await app.wsGuard(() => { went++; return 'a'; }), 'a', 'clean: runs at once'); ok(went === 1 && !app.state.wsUnsaved, 'no prompt when clean');
  app.state.editRev = 3; ok(app.wsDirty() === true, 'edited = dirty');
  const pend = app.wsGuard(() => { went++; return 'b'; });
  ok(app.state.wsUnsaved && app.state.wsUnsaved.needed && went === 1, 'dirty: the prompt is up, nothing ran');
  const pend2 = app.wsGuard(() => { went++; return 'c'; });
  eq(await pend2, false, 'a second request while the prompt is up is refused'); ok(went === 1, 'still nothing ran');
  app.wsUnsavedChoice('cancel'); eq(await pend, false, 'Cancel resolves false'); ok(!app.state.wsUnsaved && went === 1 && app.wsDirty(), 'Cancel: prompt gone, edits kept');
  const p3 = app.wsGuard(() => { went++; return 'd'; }); app.wsUnsavedChoice('discard');
  eq(await p3, 'd', 'Discard runs the action'); ok(went === 2 && !app.wsDirty(), 'Discard marks the project clean');
  app.state.editRev = 9; const p4 = app.wsGuard(() => 'e'); app.wsUnsavedChoice('save');
  eq(await p4, 'e', 'Save runs the action after saving'); ok(app.saved === 1, 'Save went through projSaveVersion');
  app.projActive = () => null; app.state.editRev = 20; const p5 = app.wsGuard(() => 'f'); ok(app.wsUnsavedInfo().canSave === false, 'a dataset that is not a project cannot be saved: the Save button says why');
  app.wsUnsavedChoice('cancel'); await p5;
  // beforeunload listener install is idempotent and reads wsDirty
  ok(typeof app.wsInstallUnloadGuard === 'function', 'unload guard installer exists');
}

// ---------- canvas alignment: U02 role presets, layout chip, restore last auto-save (SP-UX-02-05) ----------
{
  eq(L.ROLE_PRESETS.map(x => x.id), ['planner', 'cost', 'risk', 'reviewer', 'viewer'], 'five role presets: Planner, Cost controller, Risk analyst, Reviewer, Viewer');
  ok(L.ROLE_PRESETS.find(x => x.id === 'viewer').readOnly && !L.ROLE_PRESETS.find(x => x.id === 'planner').readOnly, 'Viewer is read-only');
  eq([L.presetForRole('viewer'), L.presetForRole('planner'), L.presetForRole('admin'), L.presetForRole('x')], ['viewer', 'planner', 'planner', 'planner'], 'the current preset follows the role');
  const feats = new Map(['F32', 'F43', 'F66', 'F36', 'F10', 'F58', 'F62'].map(id => [id, feat(id, { size: { w: 500, h: 400 } })]));
  feats.set('F43', feat('F43', { minRole: 'planner' }));
  const b = L.buildPreset('cost', { featureOf: id => feats.get(id) || null, host: HOST, role: 'planner' });
  ok(b && b.tab === 'timecost' && Object.values(b.ws.wins).some(w => w.id === 'F32'), 'Cost controller: Time-Cost view with the cost components window');
  const g32 = b.ws.groups.find(g => b.ws.wins[g.keys[0]].id === 'F32');
  ok(g32 && g32.mode === 'dock' && g32.zone === 'right', 'preset windows are docked where the preset says');
  ok(b.panels.bottom.tab === 'eva' && b.panels.bottom.open === true, 'Cost controller opens the EVA tab of the bottom panel');
  const rv = L.buildPreset('risk', { featureOf: id => feats.get(id) || null, host: HOST, role: 'viewer' });
  ok(!Object.values(rv.ws.wins).some(w => w.id === 'F43') || feats.get('F43').minRole !== 'planner', 'a window the role may not open is left out');
  const none = L.buildPreset('reviewer', { featureOf: () => null, host: HOST, role: 'planner' });
  ok(Object.keys(none.ws.wins).length === 0 && none.tab === 'dash', 'features missing from the build are skipped, the preset still applies');
  ok(L.buildPreset('nope', { featureOf: () => null, host: HOST }) === null, 'unknown preset');

  // current layout name, previous auto-save, auto-save stamp
  const st = memStore();
  eq(L.currentName(st, 'u', 'p'), '', 'no layout named yet');
  L.setCurrentName(st, 'u', 'p', 'Planning'); eq(L.currentName(st, 'u', 'p'), 'Planning', 'the chip name is stored per user and project'); eq(L.currentName(st, 'u', 'q'), '', 'other project: its own');
  const w1 = D.openWin(D.emptyWs(), feat('F90'), null, HOST);
  L.saveCurrent(st, 'u', 'p', w1);
  const info = L.currentInfo(st, 'u', 'p');
  ok(info && info.count === 1 && info.at > 0, 'the auto-saved layout carries its time and window count');
  L.keepPrevious(st, 'u', 'p');
  L.saveCurrent(st, 'u', 'p', D.emptyWs());
  const prev = L.loadPrevious(st, 'u', 'p', null);
  ok(prev && prev.count === 1 && prev.at > 0 && Object.keys(prev.ws.wins).length === 1, 'Restore last auto-save: the layout before the last reset / preset is kept');
  eq(L.loadPrevious(st, 'x', 'y', null), null, 'nothing kept yet');
}

// layout chip actions on the mixin
{
  const store = memStore(); globalThis.localStorage = store;
  const toasts = [];
  const app = { state: { ws: wsInitial(), tab: 'gantt', editRev: 0, datasetKey: 'construction', selection: null, ready: true, role: 'planner' }, project: { name: 'R', activities: [] },
    setState(p, cb) { Object.assign(this.state, typeof p === 'function' ? p(this.state) : p); if (cb) cb(); }, toastUndo: t => toasts.push(t), calcStamp: () => '' };
  Object.assign(app, wsWindowActions); for (const k of Object.keys(wsWindowActions)) app[k] = wsWindowActions[k].bind(app);
  app.wsRegister(feat('F32')); app.wsRegister(feat('F90'));
  ok(app.wsSaveCurrentLayout() === false && app.state.menu === 'ws-layout', 'Ctrl+Alt+S with no named layout opens the Layout menu');
  app.wsOpen('F90'); ok(app.wsSaveLayout('Planning') && app.wsLayoutName() === 'Planning', 'saving names the layout (the chip)');
  ok(app.wsSaveCurrentLayout() === true && toasts.some(t => /Planning/.test(t)), 'Ctrl+Alt+S saves over the named layout and says so');
  ok(app.wsApplyPreset('cost') && app.state.tab === 'timecost' && app.state.ws.wins.F32 && !app.state.ws.wins.F90, 'a role preset replaces the layout: its view, its windows');
  ok(app.wsLayoutName() === 'Cost controller', 'the chip shows the preset');
  const prev = app.wsLastAuto();
  ok(prev && prev.count === 1, 'the layout before the preset is the last auto-save');
  ok(app.wsRestorePrevious() && app.state.ws.wins.F90 && !app.state.ws.wins.F32, 'Restore brings it back');
  ok(!app.wsApplyPreset('nope'), 'unknown preset is refused');
  app.wsResetLayout(); ok(Object.keys(app.state.ws.wins).length === 0 && app.wsLayoutName() === '' && app.wsLastAuto().count === 1, 'Reset clears the name and keeps the last auto-save');
}

// ---------- canvas alignment: F02 menu bar (11 groups) and toolbar (SP-04-02) ----------
{
  const T = tr;
  const reg = new Map(['F19', 'F18', 'F10', 'F24', 'F26', 'F43', 'F66', 'F36', 'F27', 'F05', 'F23', 'F16', 'F12'].map(id => [id, feat(id, { name: 'Name ' + id })]));
  reg.set('F43', feat('F43', { name: 'Analyze risks', minRole: 'planner' }));
  const base = { t: T, features: reg, nameOf: id => (reg.get(id) || {}).name || id, role: 'planner', canUndo: true, canRedo: false, windows: [{ key: 'F10', id: 'F10', name: 'Name F10', on: true }], panels: { nav: false, insp: false, bottom: false, status: true, max: false }, tab: 'gantt', dirty: false };
  const bar = MB.buildMenuBar(base);
  eq(bar.map(g => g.id), ['project', 'gantt', 'action', 'filter', 'calc', 'risk', 'reports', 'compare', 'view', 'window', 'help'], 'the 11 menu groups of the board, in order');
  ok(bar.every(g => g.label && g.items.length), 'every group has a label and items');
  const calc = bar.find(g => g.id === 'calc').items;
  eq(calc.filter(i => i.act.do === 'calc').map(i => [i.act.cmd, i.hint]), [['cpm', 'F9'], ['level', 'Ctrl+F9'], ['costs', 'F8'], ['peaks', 'Ctrl+F8']], 'Calculation runs: CPM F9, Level Ctrl+F9, Costs F8, Peaks Ctrl+F8');
  eq(calc.filter(i => String(i.key).startsWith('opt:')).map(i => [i.key, i.act.id, i.act.props && i.act.props.page, i.sep || false]), [['opt:cpm', 'F19', 'cpm', false], ['opt:level', 'F18', undefined, true], ['opt:costs', 'F19', 'costs', true], ['opt:peaks', 'F19', 'peaks', true]], 'each algorithm has its own options entry, paired above its command');
  ok(bar.flatMap(g => g.items).every(i => i.sep || (i.key && i.label && i.act && typeof i.act.do === 'string')), 'every item has a key, a label and an action');
  const un = bar.flatMap(g => g.items).find(i => i.act.do === 'open' && i.act.id === 'F24');
  ok(un && !un.disabled, 'a registered feature opens');
  const gone = bar.flatMap(g => g.items).find(i => i.act.do === 'open' && i.act.id === 'F52');
  ok(gone && gone.disabled && /not available/.test(gone.reason), 'an unbuilt feature is greyed with "not available"');
  const asViewer = MB.buildMenuBar({ ...base, role: 'viewer' });
  const risk = asViewer.find(g => g.id === 'risk').items.find(i => i.act.id === 'F43');
  ok(risk.disabled && /planner/.test(risk.reason), 'a role gate says why in the tooltip');
  const undoV = asViewer.find(g => g.id === 'action').items.find(i => i.act.do === 'undo');
  ok(undoV.disabled && /Viewer role: read-only/.test(undoV.reason), 'Undo as a Viewer: disabled with the reason');
  const undoN = MB.buildMenuBar({ ...base, canUndo: false }).find(g => g.id === 'action').items.find(i => i.act.do === 'undo');
  ok(undoN.disabled && undoN.reason, 'Undo with nothing to undo is disabled with a reason');
  const win = bar.find(g => g.id === 'window').items;
  ok(win.some(i => i.act.do === 'focus' && i.act.key === 'F10' && i.on) && win.some(i => i.act.do === 'home') && win.some(i => i.act.do === 'next-view'), 'Window lists the open windows, Back to home, Next view');
  // toolbar
  const tb = MB.toolbarModel(base);
  eq(tb.filter(b => b.act && b.act.do === 'calc').map(b => b.hint), ['F9', 'Ctrl+F9', 'Ctrl+F8', 'F8'], 'toolbar: the four calculation buttons with their keys');
  ok(tb.some(b => b.act && b.act.do === 'undo') && tb.some(b => b.act && b.act.do === 'save') && tb.some(b => b.menu === 'dock'), 'toolbar: Undo, Save, Dock');
  ok(MB.toolbarModel({ ...base, role: 'viewer' }).find(b => b.act && b.act.do === 'save').disabled, 'Save is disabled for a Viewer');
  ok(MB.toolbarModel({ ...base, windows: [] }).find(b => b.menu === 'dock').disabled, 'Dock needs a focused window');
  const dock = MB.dockItems({ ...base, focusKey: 'F10' });
  eq(dock.map(d => d.act.zone), ['left', 'right', 'bottom', 'center', 'float'], 'Dock menu: left, right, bottom, centre, float');
}

// ---------- canvas alignment: U01 open modifiers (SP-UX-01-05) ----------
{
  eq([P.openMode({}), P.openMode({ shiftKey: true }), P.openMode({ ctrlKey: true }), P.openMode({ metaKey: true }), P.openMode({ ctrlKey: true, shiftKey: true })], ['float', 'tab', 'dock-right', 'dock-right', 'tab'], 'click = floating, Shift+Click = tab group, Ctrl/Cmd+Click = dock right');
  const store = memStore(); globalThis.localStorage = store;
  const app = { state: { ws: wsInitial(), tab: 'gantt', editRev: 0, datasetKey: 'construction', selection: null, ready: true }, project: { name: 'R', activities: [] },
    setState(p, cb) { Object.assign(this.state, typeof p === 'function' ? p(this.state) : p); if (cb) cb(); }, toastUndo() {}, calcStamp: () => '' };
  Object.assign(app, wsWindowActions); for (const k of Object.keys(wsWindowActions)) app[k] = wsWindowActions[k].bind(app);
  app.wsRegister(feat('F90')); app.wsRegister(feat('F91')); app.wsRegister(feat('F92'));
  app.wsOpen('F90');
  app.wsOpen('F91', null, 'dock-right');
  const g91 = D.groupOf(app.state.ws, 'F91');
  ok(g91.mode === 'dock' && g91.zone === 'right', 'Ctrl+Click: the window is docked on the right');
  app.wsOpen('F92', null, 'tab');
  const g92 = D.groupOf(app.state.ws, 'F92');
  ok(g92.keys.length === 2 && g92.keys.includes('F92') && g92.gid === D.groupOf(app.state.ws, 'F90').gid, 'Shift+Click: the window joins the tab group of the latest other window');
  const app2 = { ...app, state: { ...app.state, ws: wsInitial() } };
  Object.assign(app2, wsWindowActions); for (const k of Object.keys(wsWindowActions)) app2[k] = wsWindowActions[k].bind(app2);
  app2.setState = function (p, cb) { Object.assign(this.state, typeof p === 'function' ? p(this.state) : p); if (cb) cb(); };
  app2.wsOpen('F90', null, 'tab');
  ok(D.groupOf(app2.state.ws, 'F90').mode === 'float', 'Shift+Click with no other window just floats');
  // ViewTabs default click docks in center (not floating); explicit float pops it out and dock-center re-docks it
  app2.wsRegister(feat('F17', { name: 'Resource master table' }));
  app2.wsOpen('F17', undefined, 'dock-center');
  const g17c = D.groupOf(app2.state.ws, 'F17');
  ok(g17c && g17c.mode === 'dock' && g17c.zone === 'center', 'wsOpen dock-center docks F17 in the main workspace instead of floating');
  app2.wsOpen('F17', undefined, 'float');
  const g17f = D.groupOf(app2.state.ws, 'F17');
  ok(g17f && g17f.mode === 'float', 'wsOpen explicit float pops a center-docked window out to floating');
  app2.wsOpen('F17', undefined, 'dock-center');
  const g17c2 = D.groupOf(app2.state.ws, 'F17');
  ok(g17c2 && g17c2.mode === 'dock' && g17c2.zone === 'center', 'wsOpen dock-center re-docks an already-floating window into center');
}

// ---------- canvas alignment: View menu, twelve groups of screens (SP-04-12) ----------
{
  const VG = await import('../src/workspace/logic/viewGroups.ts'); // importing it registers the groups: kept out of the earlier View menu checks
  eq(VG.VIEW_GROUPS.map(g => g.id), ['diagrams', 'activities', 'resources', 'cost', 'materials', 'assignments', 'calendars', 'performance', 'group', 'risk', 'other', 'structures'], 'twelve groups');
  ok(VG.LEAF_COUNT >= 50, 'about sixty leaves (' + VG.LEAF_COUNT + ')');
  const calls = [];
  const app = { state: { tab: 'gantt' }, wsRole: () => 'planner', wsFeatures: () => [feat('F55', { name: 'Diagrams hub' }), feat('F04', { name: 'Activity types', minRole: 'admin' })], wsOpen: id => calls.push(['open', id]), setState: p => calls.push(['setState', typeof p]) };
  const menu = V.buildViewMenu({ app, t: tr, views: [] }).filter(sec => sec.id.startsWith('vg-'));
  eq(menu.length, 12, 'the View menu carries the twelve group sections');
  const all = menu.flatMap(sec => sec.items);
  ok(all.length === VG.LEAF_COUNT && all.every(i => i.key && i.label), 'every leaf is an item with a label');
  const dia = menu.find(sec => sec.id === 'vg-diagrams').items;
  ok(dia.find(i => i.label === 'Diagrams hub' || i.hint === 'F55') && !dia.find(i => i.hint === 'F55').disabled, 'a built screen opens');
  dia.find(i => i.hint === 'F55').onClick(); ok(calls.some(c => c[0] === 'open' && c[1] === 'F55'), 'its click opens the window');
  const na = all.filter(i => i.disabled && /not available/.test(i.reason));
  ok(na.length >= 3 && na.some(i => i.label === '2D modelling'), 'unbuilt leaves are greyed with "not available" (' + na.length + ')');
  const f04 = menu.find(sec => sec.id === 'vg-activities').items.find(i => i.hint === 'F04');
  ok(f04.disabled && /admin/.test(f04.reason), 'a role gate is the reason in the tooltip');
  ok(menu.find(sec => sec.id === 'vg-diagrams').items[0].on === true, 'the open main view is ticked');
  VG.unregisterViewGroups();
  ok(!V.buildViewMenu({ app, t: tr }).some(sec => sec.id.startsWith('vg-')), 'the groups can be unregistered');
}

// ---------- descriptors of this cluster and strings ----------
{
  const all = await loadFeatures();
  for (const id of ['U01', 'U02', 'F02']) ok(all.some(x => x.d.id === id), id + ' descriptor registered');
  const u01 = all.find(x => x.d.id === 'U01').d;
  ok(u01.category === 'workspace' && u01.hotkey === 'F2' && u01.singleton, 'U01: workspace category, F2, singleton');
  const ke = Object.keys(w1.en).sort().join('|'), ki = Object.keys(w1.id).sort().join('|');
  ok(ke === ki && Object.keys(w1.en).length > 40, 'w1 strings: en and id carry the same keys');
  ok(Object.values(w1.en).concat(Object.values(w1.id)).every(s => !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(s)), 'no emoji in strings');
}

console.log('test-ws-w1: ' + n + ' checks passed');

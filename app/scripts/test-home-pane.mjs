// Home as hub, phase 1 (docs/requirements/home-hub.prd.md HUB-001 to 010, HUB-024; canvas board HM16): the work pane on Home is the dock
// zone `home` of the window system (workspace/logic/dock.js), and the rules around it are pure (workspace/logic/homePane.js).
// Hand-computed cases only. Usage: node scripts/test-home-pane.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as D from '../src/workspace/logic/dock.js';
import * as L from '../src/workspace/logic/layouts.js';
import * as P from '../src/workspace/logic/homePane.js';
import { matchShellKey } from '../src/workspace/logic/shell.js';
import { loadFeatures } from './lib-workspace.mjs';
import { CATEGORY_IDS } from '../src/workspace/registry.js';
import hub from '../src/i18n/ws/hub.json' with { type: 'json' };

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS  ' : 'FAIL  ') + m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' :: got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b)));
const src = (p) => readFileSync(fileURLToPath(new URL('../src/' + p, import.meta.url)), 'utf8');
const host = { w: 1503, h: 800 };
const F85 = { id: 'F85', category: 'control', size: { w: 980, h: 660 }, load: () => null };
const F03 = { id: 'F03', category: 'plan', minW: 900, size: { w: 1140, h: 760 }, load: () => null };
const F102 = { id: 'F102', category: 'help', load: () => null };

// ---- HUB-001: the pane is a dock zone of the same window system, not a second manager
ok(D.ZONES.includes('home'), 'dock.js has the zone home');
eq(D.DOCK_DEFAULT.home, 560, 'the pane is 560 px wide by default (HM16)');
eq(D.emptyWs().dock.home, 560, 'a fresh layout carries the pane width');
let ws = D.openWin(D.emptyWs(), F85, null, host);
ws = D.dockGroup(ws, D.groupOf(ws, 'F85').gid, 'home');
eq([D.groupOf(ws, 'F85').mode, D.groupOf(ws, 'F85').zone], ['dock', 'home'], 'a window docked to home is a dock group in zone home');
ws = D.openWin(ws, F102, null, host); ws = D.dockGroup(ws, D.groupOf(ws, 'F102').gid, 'home');
eq(D.groupOf(ws, 'F102').keys, ['F85', 'F102'], 'HUB-003: a second feature joins the pane as a tab');
eq(D.groupOf(ws, 'F102').active, 'F102', 'and becomes the active tab');
eq(ws.groups.filter(g => g.zone === 'home').length, 1, 'one pane group, never two');
ws = D.closeWin(ws, 'F102');
eq(D.groupOf(ws, 'F85').keys, ['F85'], 'Close removes one tab');
const fl = D.floatWin(ws, 'F85', null, host);
eq(D.groupOf(fl, 'F85').mode, 'float', 'Pop out moves the tab to a float (same window, no reload of the page)');
let two = D.openWin(ws, F102, null, host); two = D.dockGroup(two, D.groupOf(two, 'F102').gid, 'home');
const po = D.floatWin(two, 'F102', null, host);
eq([D.groupOf(po, 'F102').mode, D.groupOf(po, 'F85').zone, D.groupOf(po, 'F85').keys], ['float', 'home', ['F85']], 'Pop out of one tab leaves the other tabs in the pane');
ok(/zone === 'home' \? app\.wsFloat\(g\.active\)/.test(src('workspace/WindowHost.jsx')), 'the pane\'s Pop out floats the active tab only (wsFloat), not the whole pane');

// ---- HUB-004: width clamped to [420, 60 % of the window]; the layout store keeps it
eq(D.setDockSize(D.emptyWs(), 'home', 300, host).dock.home, 420, 'width below 420 px is raised to 420');
eq(D.setDockSize(D.emptyWs(), 'home', 1200, host).dock.home, Math.round(1503 * 0.6), 'width above 60 % of the window is cut to 60 %');
eq(D.setDockSize(D.emptyWs(), 'home', 640, host).dock.home, 640, 'a width in range is kept');
eq(D.setDockSize(D.emptyWs(), 'right', 300, host).dock.right, 300, 'the right dock keeps its own limits');
const back = L.sanitize(JSON.parse(JSON.stringify(L.serialize(D.setDockSize(ws, 'home', 640, host)))), ['F85', 'F102']);
eq(D.groupOf(back, 'F85') && D.groupOf(back, 'F85').zone, 'home', 'a saved layout brings the pane tab back (HUB-004)');
eq(back.dock.home, 640, 'and its width');
ok(/home/.test(src('workspace/logic/dock.js')) && !/'home'/.test(String(D.dockHints({ w: 1000, h: 800 }).map(h => h.zone))), 'no drag hint targets the pane (it is Home only)');

// ---- HUB-002 / Q2 / Q6: where an open lands. On Home a plain open goes to the pane; an explicit mode or another tab keeps today's behaviour.
eq(P.paneRoute({ tab: 'home', feature: F85, paneW: 560 }), 'pane', 'on Home a plain open goes to the pane');
eq(P.paneRoute({ tab: 'gantt', feature: F85, paneW: 560 }), 'pass', 'Q2: on another tab nothing changes');
eq(P.paneRoute({ tab: 'home', mode: 'float', feature: F85, paneW: 560 }), 'pass', 'an explicit mode (Pop out, Ctrl+Click) is kept');
eq(P.paneRoute({ tab: 'home', feature: { ...F85, id: 'U01' }, paneW: 560 }), 'pass', 'the Project Window stays a float');
eq(P.paneRoute({ tab: 'home', feature: { id: 'F99', category: 'help', open: () => null }, paneW: 560 }), 'pass', 'an action feature (no window) just runs');
eq(P.paneRoute({ tab: 'home', feature: F03, paneW: 560 }), 'float-note', 'Q6: below its minimum width a window opens as a float with a note');
eq(P.paneRoute({ tab: 'home', feature: F03, paneW: 900 }), 'pane', 'Q6: a pane wide enough takes it');
eq(P.paneRoute({ tab: 'home', mode: 'dock-home', feature: F85, paneW: 560 }), 'pane', 'mode dock-home asks for the pane explicitly');
eq(P.paneRoute({ tab: 'home', feature: null, paneW: 560 }), 'pass', 'an unknown feature is left to wsOpen (it says so)');

// ---- HUB-007: which features need an open schedule; every category is decided
eq(CATEGORY_IDS.filter(c => !P.NEEDS_SCHEDULE.includes(c) && !P.NO_SCHEDULE.includes(c)), [], 'every feature category is either needs-a-schedule or not');
eq([P.needsSchedule(F85), P.needsSchedule(F03), P.needsSchedule(F102)], [true, true, false], 'Health and Calendars need a schedule, the What\'s new tour does not');
eq([P.showsNeeds(F03, 'construction'), P.showsNeeds(F03, 'custom'), P.showsNeeds(F102, 'construction')], [true, false, false], 'the card shows over the built-in sample only: an imported file (not in the Projects store) is an open schedule too');
eq(P.needsSchedule({ id: 'F16', category: 'exchange', needs: false }), false, 'a descriptor can say needs: false');
eq(P.needsSchedule({ id: 'Fx', category: 'help', needs: 'schedule' }), true, 'a descriptor can say needs: schedule');
const feats = (await loadFeatures()).map(x => x.d);
ok(feats.every(f => typeof P.needsSchedule(f) === 'boolean'), 'every shipped feature gets a yes or no (' + feats.length + ')');
eq(feats.filter(f => f.minW != null && !(f.minW >= 420)).map(f => f.id), [], 'a minW, when set, is at least 420 px');
ok(feats.some(f => f.id === 'F03' && f.minW == null), 'F03 Calendars fits the 560 px pane now (window-fit 2026-11-03), so it carries no minW');

// ---- HUB-006: overlay below 1100 px, at most 90 % of the page
eq([P.overlay(1099), P.overlay(1100), P.overlay(1528)], [true, false, false], 'the pane slides over the page below 1100 px');
eq([P.overlay(1600, 560, 300), P.overlay(1503, 560, 300), P.overlay(1255, 560, 0)], [false, true, false], 'it also slides over when docking it would leave Home under 695 px, where the menu bar overflows (the Session rail takes room too)');
eq([P.overlay(1255, 560), P.overlay(1150, 560)], [false, true], 'without the rail too: 695 px of page is enough, 565 px is not');
eq(P.overlayWidth(560, 1024), 560, 'at 1024 px a 560 px pane fits');
eq(P.overlayWidth(980, 1024), Math.floor(1024 * 0.9), 'and never passes 90 % of the page');

// ---- HUB-005: keyboard inside the pane
eq(matchShellKey({ key: '\\', ctrlKey: true }), 'home-pane', 'Ctrl+\\ toggles the pane');
eq(matchShellKey({ key: '\\' }), null, 'a plain backslash is typing');
eq(P.tabKey({ key: 'ArrowRight' }, ['a', 'b', 'c'], 'c'), { to: 'a' }, 'Right on the last tab wraps to the first');
eq(P.tabKey({ key: 'ArrowLeft' }, ['a', 'b', 'c'], 'a'), { to: 'c' }, 'Left on the first wraps to the last');
eq(P.tabKey({ key: 'Delete' }, ['a', 'b'], 'b'), { close: 'b' }, 'Delete closes the active tab');
eq(P.tabKey({ key: 'Escape' }, ['a'], 'a'), { composer: true }, 'Esc returns focus to the composer');
eq(P.tabKey({ key: 'x' }, ['a'], 'a'), null, 'other keys are left alone');

// ---- HUB-024: the Open chips of the latest Skedy reply on Home
const msgs = [
  { role: 'user', text: 'where do I set holidays?' },
  { role: 'agent', text: 'In Calendars.', opens: [{ feature: 'F03' }, { feature: 'F03' }, { feature: 'F999' }], sources: [{ n: 1, cite: 'Calendars help', factId: 'k1' }] },
];
eq(P.replyOpens(msgs, 0, new Set(['F03', 'F87'])), [{ feature: 'F03', props: null }, { feature: 'F87', props: { factId: 'k1' } }], 'chips: named features first, then sources; unknown and repeated ones dropped');
eq(P.replyOpens(msgs, 2, new Set(['F03'])), [], 'only the reply after the question counts');
eq(P.replyOpens([{ role: 'agent', text: 'x', opens: [{ feature: 'F03' }] }], 0, new Set(['F03'])).length, 1, 'a reply with no question before it still counts');
eq(P.replyOpens([], 0, new Set()), [], 'no messages, no chips');

// ---- strings in every language, one for one (X-002)
const en = Object.keys(hub.en).sort(), id = Object.keys(hub.id).sort();
eq(id, en, 'the hub strings have the same keys in EN and ID');
ok(en.every(k => k.startsWith('ws.hub.')), 'every key is ws.hub.*');
ok(Object.values(hub.id).every(s => typeof s === 'string' && s.trim()), 'no empty Indonesian string');

// ---- an open that comes before the lazy WindowHost hands over the feature list waits for it, then runs (seen in test:plg-install-ui)
{
  const { wsWindowActions: A } = await import('../src/state/wsWindows.js');
  const opened = [], app = { ...A, state: { ws: D.emptyWs(), tab: 'gantt' }, setState() {}, wsToast(t) { opened.push('toast ' + t); } };
  app.wsOpen = function (id, props, mode) { if (!this._wsFeatureList && !this.wsFeature(id)) return A.wsOpen.call(this, id, props, mode); opened.push(id); return { ok: true }; };
  const hadWin = 'window' in globalThis; if (!hadWin) globalThis.window = {}; // the queue is a browser-only path
  const r = app.wsOpen('F85');
  eq([r && r.queued, opened.length], [true, 0], 'before the feature list arrives an open is queued, not refused as unknown');
  app.wsSetFeatureList([F85]); await Promise.resolve(); await Promise.resolve();
  eq(opened, ['F85'], 'once the list arrives the queued open runs');
  if (!hadWin) delete globalThis.window;
}

// ---- wiring (light source checks; the browser smoke drives the rest)
const wsw = src('state/wsWindows.js'), host2 = src('workspace/WindowHost.jsx');
ok(/paneRoute\(/.test(wsw), 'wsOpen asks paneRoute where an open lands');
ok(/'home'/.test(host2) && /ws-dock-home/.test(host2), 'WindowHost renders the home zone');
ok(/state\.tab === 'home'/.test(host2), 'the pane renders on Home only');
ok(/Try it here|try_here/.test(src('workspace/windows/F102Window.jsx')), 'HUB-010: the What\'s new tour has Try it here');
ok(/replyOpens\(/.test(src('views/HomeComposer.jsx')), 'HUB-024: the Home composer shows the reply\'s Open chips');

console.log(fails ? `\n${fails} failure(s)` : '\nall home pane checks pass');
process.exit(fails ? 1 : 0);

// Simple mode (owner, 2026-12-12): the pure tab model, the stored switch, the shortcut and the levelling proposal flow over a stub app.
//   node scripts/test-simple-mode.mjs
import * as SM from '../src/workspace/logic/simpleMode.ts';
import { sanitize as sanitizePanels, DEFAULTS } from '../src/workspace/logic/panels.js';
import { simpleActions, simpleSampleBoot } from '../src/state/simple.ts';
import { ganttEditActions } from '../src/state/ganttEdit.ts';
import { workspaceActions } from '../src/state/workspace.ts';
import { mixin } from '../src/state/mixin.ts';

let pass = 0, fail = 0;
const ok = (c, m, seen) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m + (c || seen === undefined ? '' : ' - got ' + JSON.stringify(seen))); if (c) pass++; else fail++; };

// switch, shortcut, widths
ok(SM.isModeKey({ ctrlKey: true, shiftKey: true, key: 'M' }), 'Ctrl+Shift+M is the mode key');
ok(SM.isModeKey({ metaKey: true, shiftKey: true, key: 'm' }), 'Cmd+Shift+M on macOS');
ok(!SM.isModeKey({ ctrlKey: true, key: 'm' }) && !SM.isModeKey({ ctrlKey: true, shiftKey: true, altKey: true, key: 'M' }) && !SM.isModeKey({ shiftKey: true, key: 'M' }), 'Ctrl+M, Ctrl+Alt+Shift+M and Shift+M are not');
ok(SM.chatWidth(1440) === 360 && SM.chatWidth(1025) === 360 && SM.chatWidth(1024) === 300, 'chat 360 px, 300 px at 1024');

// the stored field survives sanitize, defaults to Full, and rejects junk
ok(DEFAULTS.header.simple === false, 'default is Full', DEFAULTS.header.simple);
ok(sanitizePanels({ header: { simple: true } }).header.simple === true, 'stored Simple survives sanitize');
ok(sanitizePanels({ header: { simple: 'yes' } }).header.simple === false && sanitizePanels({}).header.simple === false, 'a non-boolean or missing value is Full');

// tab model
let s = SM.initial(true);
ok(s.on && s.tabs.map(t => t.id).join() === 'gantt,res,reports' && s.active === 'gantt', 'Simple opens with Gantt, Resources, Reports', s);
s = SM.openTab(s, 'res');
ok(s.active === 'res' && s.tabs.length === 3, 'opening an open kind focuses it, no copy');
s = SM.openTab(s, 'dash');
ok(s.tabs.map(t => t.id).join() === 'gantt,res,reports,dash' && s.active === 'dash' && s.back === 'res', 'a new kind opens at the end and becomes active');
s = SM.openTab(s, 'compare', 'agent');
ok(s.tabs[s.tabs.length - 1].id === 'compare' && s.active === 'compare' && SM.heldByAgent(s, 'compare'), 'an agent tab opens next to the others, held by Skedy');
s = SM.setHold(s, 'compare', 'user');
ok(!SM.heldByAgent(s, 'compare') && s.hold.compare === 'user', 'Take over gives the tab to the user');
s = SM.setHold(s, 'compare', 'agent');
ok(SM.heldByAgent(s, 'compare'), 'Hand back returns it to Skedy');
s = SM.closeTab(s, 'compare');
ok(!SM.tabOf(s, 'compare') && s.active === 'dash' && !('compare' in s.hold), 'closing the active tab returns to the one before it');
s = SM.closeTab(SM.activate(s, 'gantt'), 'gantt');
ok(s.active === 'dash', 'closing a tab returns to the tab used before it', s.active);
ok(SM.closeTab(SM.initial(true), 'gantt').active === 'res', 'with no earlier tab, its right neighbour');
ok(SM.toggleRefs(SM.toggleRefs(s, 7), 7).refs === null && SM.toggleRefs(s, 7).refs === 7, 'a source chip opens and closes the references panel');
let e = SM.initial(true); for (const t of [...e.tabs]) e = SM.closeTab(e, t.id);
ok(e.tabs.length === 0 && e.active === null, 'every tab can be closed');

// sanitize: unknown kinds, duplicates, dangling ids
const bad = SM.sanitize({ on: true, tabs: [{ id: 'gantt', kind: 'gantt' }, { id: 'gantt', kind: 'gantt' }, { id: 'x', kind: 'nope' }, { id: 'res', kind: 'res', by: 'agent' }], active: 'x', back: 'zz', hold: { res: 'agent', x: 'agent', gantt: 'robot' }, compare: { a: 1 } });
ok(bad.tabs.map(t => t.id).join() === 'gantt,res' && bad.active === 'gantt' && bad.back === null && JSON.stringify(bad.hold) === '{"res":"agent"}' && bad.compare === null, 'sanitize drops unknown kinds, duplicates, dangling ids and orphan proposals', bad);
ok(SM.sanitize(null).on === false && SM.sanitize('x').tabs.length === 3, 'sanitize of nothing is Full with the default tabs');

// every tab opens the same view in Full
ok(JSON.stringify(SM.appStateFor('res', { zoom: 'week' })) === '{"tab":"gantt","gantt":{"zoom":"week","view":"res"}}', 'Resources = Full Gantt in its resource view');
ok(SM.appStateFor('gantt').gantt.view === 'act' && SM.appStateFor('timeline').gantt.view === 'tl', 'Gantt and Timeline views');
ok(SM.appStateFor('reports').tab === 'reports' && SM.appStateFor('dash').tab === 'dash' && SM.appStateFor('data').tab === 'data' && SM.appStateFor('checks').tab === 'valid', 'Reports, Dashboard, Data, Checks');
ok(SM.fullTarget('compare').window === 'F208' && SM.appStateFor('compare') === null, 'Now <-> Levelled opens F208 in Full');
ok(Object.keys(SM.KINDS).every(k => SM.fullTarget(k).tab || SM.fullTarget(k).window), 'every kind has a Full target');
ok(SM.OPENABLE.includes('pipeline') && !SM.DEFAULT_TABS.includes('pipeline') && SM.fullTarget('pipeline').window === 'F207' && SM.appStateFor('pipeline') === null, 'Pipeline (#37, F207) opens from + as a tab; Open in Full opens the F207 window');

// compare rows
const proj = { activities: [{ id: 'A', name: 'a' }, { id: 'B', name: 'b' }, { id: 'C', name: 'c' }] };
const now = { S: { A: 0, B: 0, C: 5 }, F: { A: 5, B: 3, C: 9 } }, lev = { S: { A: 0, B: 5, C: 8 }, F: { A: 5, B: 8, C: 12 } };
const rows = SM.compareRows(proj, now, lev);
ok(rows.map(r => r.id).join() === 'B,C,A' && rows[0].moved === 5, 'moved activities first, then by start', rows.map(r => r.id));

// the levelling proposal over a stub app: propose opens the tab, Apply commits once, Reject commits nothing
function stub() {
  const app = { state: { simple: SM.initial(true), gantt: {}, agent: { busy: false } }, project: proj, order: [1], commits: [], pushed: [], undone: 0, _undo: null };
  app.setState = (u) => { const p = typeof u === 'function' ? u(app.state) : u; if (p) app.state = { ...app.state, ...p }; };
  app.span = (r) => (r.makespan || 0); app.unit = () => 'd';
  app.agentLevelCommit = (res) => { app.commits.push(res); app._undo = { label: 'Level resources' }; return 1; };
  app.agentPush = (m) => app.pushed.push(m.text);
  app.undo = () => { app.undone++; app._undo = null; };
  app.snapUndo = (label) => { app.snapped = label; };
  mixin(app, simpleActions);
  return app;
}
const a = stub();
const res = { ...lev, makespan: 12, overloads: [] }, cur = { ...now, makespan: 9, overloads: [{}, {}] };
const reply = a.simpleLevelPropose(res, cur, 9);
ok(a.commits.length === 0, 'a proposal changes nothing');
ok(a.state.simple.active === 'compare' && SM.heldByAgent(a.state.simple, 'compare'), 'the Now <-> Levelled tab opens, Skedy holds it');
ok(a.state.simple.compare.before === 9 && a.state.simple.compare.after === 12 && a.state.simple.compare.moved === 2 && a.state.simple.compare.overNow === 2, 'its summary: duration, moved, over capacity', a.state.simple.compare);
ok(/9d → 12d/.test(reply.text), 'the chat names the change', reply.text);
a.simpleLevelReject();
ok(a.commits.length === 0 && !SM.tabOf(a.state.simple, 'compare') && a.simpleLevel() === null && /rejected/i.test(a.pushed.at(-1)), 'Reject closes the tab and commits nothing');
a.simpleLevelPropose(res, cur, 9);
a.project = { ...proj };
ok(a.simpleLevelStale() && a.simpleLevelApply() === false && a.commits.length === 0, 'a proposal on a changed schedule cannot be applied');
a.project = proj; a.simpleLevelReject();
a.simpleLevelPropose(res, cur, 9);
ok(a.simpleLevelApply() === true && a.commits.length === 1 && a.commits[0] === res && a.snapped === 'Level resources', 'Apply takes an undo step and commits the levelled plan once');
ok(!SM.tabOf(a.state.simple, 'compare') && a.state.simple.active === 'gantt' && a.state.simple.undo === true && a.state.tab === 'gantt', 'Apply closes the tab and shows the Gantt with Undo');
a.simpleUndo();
ok(a.undone === 1 && a.state.simple.undo === false, 'Undo on the Gantt tab undoes the apply');
const v = stub(); v.gtIsViewer = () => true; v.simpleLevelPropose(res, cur, 9);
ok(v.simpleLevelApply() === false && v.commits.length === 0, 'a viewer cannot apply');
const t = stub();
t.simpleOpen('data'); ok(t.state.tab === 'data', 'opening a tab shows its view');
t.simpleActivate('res'); ok(t.state.tab === 'gantt' && t.state.gantt.view === 'res', 'switching tabs switches the view');
const workspaceEvents = [];
t.wsProjectKey = () => 'p:active-project';
t.wsLoadFor = (key) => { workspaceEvents.push(['load', key]); };
t.wsOpen = (id) => { workspaceEvents.push(['open', id]); };
t.simpleOpenFull('res'); ok(t.state.simple.on === false && t.state.tab === 'gantt' && t.state.gantt.view === 'res', 'Open in Full keeps the same view');
t.simpleSet(true); t.simpleLevelPropose(res, cur, 9); t.simpleOpenFull('compare');
ok(t.state.simple.on === false && t.simpleLevel() !== null, 'Open in Full on Now <-> Levelled preserves the proposal in Full mode');
ok(JSON.stringify(workspaceEvents) === JSON.stringify([['load', 'p:active-project'], ['open', 'F208']]), 'Open in Full restores the project layout before opening F208');
ok(t.simpleToggle() === true && t.state.simple.on === true && t.simpleToggle() === false, 'the shortcut action flips Simple and Full');

// stage 1 (owner 13-Dec-2026): the read-only sample "Riverside Depot (canvas sample)"
ok(SM.sanitize({ ...SM.initial(true), sample: true, sampleGen: 3 }).sample === true && SM.sanitize({ ...SM.initial(true), sample: true, sampleGen: 3 }).sampleGen === 3, 'sanitize keeps the sample choice and its reset counter');
ok(SM.sanitize({ sample: 'yes', sampleGen: -2 }).sample === false && SM.sanitize({ sampleGen: 1.5 }).sampleGen === 0, 'junk sample fields fall back to off / 0');
ok(sanitizePanels({ header: { simpleSample: true } }).header.simpleSample === true && sanitizePanels({ header: { simpleSample: 1 } }).header.simpleSample === false && DEFAULTS.header.simpleSample === false, 'stored sample choice survives the panels sanitize, default off');
ok(simpleSampleBoot('?simple=sample') === true && simpleSampleBoot('?a=1&simple=sample') === true && simpleSampleBoot('?simple=samples') === false && simpleSampleBoot('') === false, 'the ?simple=sample link opens the sample');
{
  const t = stub(); mixin(t, ganttEditActions, workspaceActions);
  t.E = {}; t.inits = []; t.blank = 0;
  t.wsGuard = (run) => Promise.resolve(run());
  t.initDataset = (k) => { t.inits.push(k); t.state = { ...t.state, datasetKey: k }; };
  t.startBlank = () => { t.blank++; t.state = { ...t.state, datasetKey: 'custom' }; };
  t.state = { ...t.state, datasetKey: 'custom', simple: SM.initial(false) };
  ok(!t.simpleSampleRO() && !t.gtIsViewer(), 'a real project is not the read-only sample');
  await t.simpleSampleOpen();
  ok(t.inits.join() === 'construction' && t.state.simple.on && t.state.simple.sample && t.state.tab === 'gantt', 'opening the sample loads Riverside in Simple mode', t.inits);
  ok(t.simpleSampleRO() && t.gtIsViewer(), 'the sample is read-only: the Gantt edits as a viewer');
  const r = t.wsCommit({ activities: [] }, 'Edit');
  ok(r.ok === false && /read-only/.test(r.error), 'every commit on the sample is refused with a reason', r);
  t.simpleSampleReset();
  ok(t.inits.join() === 'construction,construction' && t.state.simple.sampleGen === 1 && t.state.simple.sample, 'Reset reloads the sample and remounts the board');
  t.simpleSet(false);
  ok(t.state.simple.on === false && t.simpleSampleRO(), 'Full keeps the sample open (and read-only)');
  t.simpleSampleLeave();
  ok(!t.state.simple.on && !t.state.simple.sample && t.state.tab === 'projects' && t.blank === 1 && !t.simpleSampleRO(), 'Your projects leaves the sample: Full, Projects page, the sample unloaded');
}

console.log(fail ? fail + ' failed, ' + pass + ' passed' : 'all ' + pass + ' passed');
process.exit(fail ? 1 : 0);

// Navigation merge, Stage 1a (docs/requirements/nav-merge.prd.md NAV-001..004, NAV-007, NAV-008; ADR 0009), plus Teams as the tenth group (ADR 0010).
// Every expected value is written out by hand from the signed-off spec (docs/plans/nav-merge/ia.json) and from main at 576ffbd96 (the old
// routes, group ids and go-keys). Pure, no browser. Run from app/: node scripts/test-nav-ia.mjs
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as HN from '../src/workspace/logic/headerNav.js';
import { ribbonModel, ribbonGroup, fuseStrip, assureFlow, guidedActive, generateActive, toolbarBars, barOrder } from '../src/workspace/logic/ribbon.ts';
import { styleBars } from '../src/workspace/logic/styleBars.ts';
import { resolveTab } from '../src/state/viewUrl.ts';
import * as P from '../src/workspace/logic/panels.js';
import { placedAt } from '../src/plugins/commands.ts';
import { runAct } from '../src/workspace/shell/barActions.ts';
import { loadFeatures } from './lib-workspace.mjs';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const src = (p) => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8');

// ---- NAV-001: ten groups; Teams after Community (ADR 0010 amends the nine-group sign-off). Every tab in exactly one group; each group owns a screen (R3)
const NINE = ['home', 'plan', 'schedule', 'analyse', 'report', 'assist', 'addins', 'community', 'learn'];
const TEN = ['home', 'plan', 'schedule', 'analyse', 'report', 'assist', 'addins', 'community', 'teams', 'learn'];
eq(HN.GROUPS.map(g => g.id), TEN, 'ten header groups; Teams after Community (ADR 0010)');
const ia = new URL('../../docs/plans/nav-merge/ia.json', import.meta.url);
if (existsSync(ia)) eq(JSON.parse(readFileSync(ia, 'utf8')).groups.map(g => g.id), NINE, 'ia.json stays the 14 Nov nine-group sign-off');
const WHERE = { home: 'home', projects: 'plan', dash: 'plan', data: 'plan', contract: 'plan', gantt: 'schedule', timecost: 'schedule', sim: 'schedule',
  assurance: 'analyse', forensics: 'analyse', drag: 'analyse', valid: 'analyse', risk: 'analyse', planlab: 'analyse', benchmark: 'analyse', reports: 'report',
  agent: 'assist', models: 'assist', addins: 'addins', community: 'community', tutorials: 'learn', how: 'learn', teamchat: 'teams' };
eq(Object.keys(WHERE).sort(), [...HN.MAIN_TABS, ...HN.LAB_TABS].sort(), 'the hand table covers the 23 tabs');
for (const [tab, g] of Object.entries(WHERE)) eq(HN.groupOf(tab), g, 'groupOf(' + tab + ') = ' + g);
const placed = HN.GROUPS.flatMap(g => g.tabs);
ok(placed.length === 23 && new Set(placed).size === 23, 'each of the 23 tabs sits in exactly one group');
ok(HN.GROUPS.every(g => g.tabs.length >= 1), 'R3: every group has a screen of its own');
eq(HN.GROUPS.find(g => g.id === 'learn').tabs, ['how', 'tutorials'], 'Learn holds How it works and Tutorials; How first, since Tutorials is a focus page with no ribbon (the New clusters would not show)');
eq(HN.mappingTable().missing, [], 'the mapping table has no missing tab');

// ---- NAV-001 alias table for old group ids
const ALIAS = { resources: 'schedule', risk: 'analyse', fuse: 'analyse', model: 'schedule', new: 'learn', mode: null };
for (const [g, to] of Object.entries(ALIAS)) eq(HN.canonGroup(g), to, 'canonGroup(' + g + ') = ' + to);
for (const g of TEN) eq(HN.canonGroup(g), g, 'canonGroup keeps the live group ' + g);
eq([HN.canonGroup('zzz'), HN.canonGroup(''), HN.canonGroup(null)], [null, null, null], 'an unknown group id is null');

// ---- NAV-002, amended by ADR 0010: all ten from 1360 px (80 px a group; Community does not fit a 72 px slot). 1280 px leaves Learn under More.
eq(HN.visibleGroups(1360), { shown: TEN, more: [] }, 'all ten groups show at 1360 px');
eq(HN.visibleGroups(1440).more, [], 'and at 1440 px');
eq(HN.visibleGroups(1280), { shown: TEN.slice(0, 9), more: ['learn'] }, '1280 px: nine shown, Learn under More ((1280 - 560) / 80 = 9)');
eq(HN.visibleGroups(1100), { shown: TEN.slice(0, 6), more: TEN.slice(6) }, '1100 px: six shown, four under More ((1100 - 560) / 80 = 6.75)');
eq(HN.visibleGroups(400).shown.length, 2, 'never fewer than two');
eq([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(HN.groupByNumber), [...TEN, null], 'Alt+Shift+1..9 and position 10 follow the row; 11 is nothing');

// ---- NAV-008: every old #tab= name, old group name and G+letter keeps working
const OLD_TABS = ['home', 'projects', 'dash', 'gantt', 'data', 'agent', 'models', 'settings', 'team', 'sim', 'how', 'drag', 'valid', 'assurance', 'forensics', 'risk', 'timecost', 'reports', 'planlab', 'contract', 'addins', 'community', 'tutorials', 'mobile'];
for (const t of OLD_TABS) eq(resolveTab(t), { tab: t }, '#tab=' + t);
const OLD_ALIAS = { project: 'projects', dcma: 'valid', timeline: 'gantt', 'time-cost': 'timecost', schedule: 'gantt', plan: 'projects', resources: 'timecost', analyse: 'assurance', assist: 'agent', report: 'reports',
  dashboard: 'dash', validation: 'valid', simulate: 'sim', 'how-it-works': 'how', solvadrag: 'drag', solvahealth: 'assurance', solvaforensic: 'forensics', solvarisk: 'risk', solvacost: 'timecost' };
for (const [k, t] of Object.entries(OLD_ALIAS)) eq(resolveTab(k), { tab: t }, '#tab=' + k + ' still opens ' + t);
for (const [k, [t, s]] of Object.entries({ portfolio: ['projects', 'portfolio'], weather: ['risk', 'weather'], network: ['timecost', 'network'], compare: ['forensics', 'compare'], tia: ['forensics', 'tia'] })) eq(resolveTab(k), { tab: t, sub: s }, '#tab=' + k + ' opens its sub-screen');
const OLD_GO = { home: 'O', dash: 'D', gantt: 'G', data: 'T', agent: 'A', models: 'M', timecost: 'C', assurance: 'U', risk: 'R', forensics: 'F', reports: 'P', planlab: 'B', sim: 'I', how: 'H', drag: 'L', valid: 'V', addins: 'E', community: 'K', contract: 'N', tutorials: 'W' };
for (const [t, k] of Object.entries(OLD_GO)) eq([HN.GO_KEYS[t], HN.goTab(k)], [k, t], 'G ' + k + ' still opens ' + t);
eq([HN.GO_KEYS.teamchat, HN.goTab('S')], ['S', 'teamchat'], 'G S opens Team chat (ADR 0010)');
eq(resolveTab('teamchat'), { tab: 'teamchat' }, '#tab=teamchat');

// ---- the ribbon: never an old group; the header always shows the true group (NAV-004, R2)
const feats = (await loadFeatures()).map(x => x.d), features = new Map(feats.map(f => [f.id, f]));
const ctx = { t: (k) => k, features, nameOf: (id) => (features.get(id) ? features.get(id).name : id), role: 'admin', tab: 'gantt', sub: {}, canUndo: true, canRedo: true, windows: [], panels: {} };
const GONE = ['mode', 'fuse', 'model', 'new', 'resources', 'risk'];
const states = [];
for (const tab of Object.keys(WHERE)) for (const g of [null, ...GONE, 'plan']) for (const fuseMode of [false, true]) states.push({ tab, fuseMode, modelOn: fuseMode, ribbonGrp: g ? { g, tab } : null });
ok(states.every(s => !GONE.includes(ribbonGroup({ state: s }))), 'ribbonGroup never returns mode, fuse, model, new, resources or risk (' + states.length + ' states)');
eq(['assurance', 'risk', 'forensics', 'projects', 'dash', 'data', 'timecost'].map(tab => ribbonGroup({ state: { tab, fuseMode: true } })), ['analyse', 'analyse', 'analyse', 'plan', 'plan', 'plan', 'schedule'], 'guided on: the header shows the group of the open screen');
eq(ribbonGroup({ state: { tab: 'gantt', ribbonGrp: { g: 'risk', tab: 'gantt' } } }), 'analyse', 'an old group id picked earlier reads as its new group');
eq(ribbonGroup({ state: { tab: 'gantt', ribbonGrp: { g: 'mode', tab: 'gantt' } } }), 'schedule', 'the old Mode pick falls back to the screen group');

// ---- NAV-004: Guided review = four steps inside Analyse, the other Assure buttons as labelled tools
const tabs = Object.fromEntries(Object.keys(WHERE).map(k => [k, { label: k }]));
const flow = assureFlow(fuseStrip({ ...ctx, tab: 'assurance', sub: { assurance: 'cleanse' } }, tabs), ctx.t);
eq(flow.steps.map(s => s.id), ['diagnose', 'logic', 'risk', 'compare'], 'four guided steps: Diagnose, Fix logic, Risk, Compare');
eq(flow.steps.map(s => s.views.map(v => v.key)), [['sub:assurance:fuse', 'sub:assurance:metrics', 'sub:assurance:benchmark'], ['sub:assurance:cleanse'], ['sub:risk:acumen'], ['sub:forensics:compare']], 'the views of each step');
ok(flow.steps.every(s => s.views.every(v => HN.groupOf(v.act.tab) === 'analyse')), 'every step stays in Analyse');
eq(flow.steps.map(s => s.on), [false, true, false, false], 'the open view marks its step');
eq(flow.tools.map(v => v.key), ['tab:projects', 'sub:timecost:crash', 'tab:dash', 'tab:data'], 'Projects, Accelerate, Dashboard and Fields stay as tools');
eq(flow.tools.map(v => v.tip.split(' · ').pop()), ['ws.hdr.g_plan', 'ws.hdr.g_schedule', 'ws.hdr.g_plan', 'ws.hdr.g_plan'], 'each tool names the group it opens in');
const keys = fuseStrip({ ...ctx, tab: 'gantt' }, tabs).map(i => i.key);
eq(keys.filter(k => ![...flow.steps.flatMap(s => s.views), ...flow.tools].some(v => v.key === k)), [], 'every Fuse strip button is still a step view or a tool (none removed)');
const item = (gid, c, k, st = {}) => (ribbonModel(gid, { ...ctx, ...st }, tabs).find(x => x.id === c) || { items: [] }).items.find(i => i.key === k);
const g0 = item('analyse', 'screens', 'guided', { tab: 'assurance' });
ok(g0 && g0.testid === 'rb-guided' && g0.act.do === 'guided' && !g0.on, 'Analyse screens cluster: a Guided review toggle (rb-guided)');
ok(item('analyse', 'screens', 'guided', { tab: 'assurance', guided: true }).on, 'it shows pressed while guided is on');
ok(!item('analyse', 'screens', 'guided', { tab: 'assurance', fuseOk: false }), 'the Layout menu switch (fusePref) hides it');
eq([guidedActive({ fuseMode: true, tab: 'risk' }), guidedActive({ fuseMode: true, tab: 'gantt' }), guidedActive({ tab: 'risk' })], [true, false, false], 'guided is on only in fuseMode on a flow screen');
const fuseOff = styleBars('analyse', { ...ctx, tab: 'assurance', sub: { assurance: 'fuse' } }, tabs, false).filter(b => b.style === 'fuse');
const fuseOn = styleBars('analyse', { ...ctx, tab: 'assurance', sub: { assurance: 'fuse' }, guided: true }, tabs, false).filter(b => b.style === 'fuse');
eq([fuseOff.length, fuseOn.map(b => b.c.id)], [0, ['file', 's2-ribbons', 's2-analyze', 's2-logic', 's2-pub']], 'Fuse style toolbars show while guided is on, those of the open step');
ok(fuseOn.every(b => b.id.startsWith('fuse.')), 'their toolbar ids stay fuse.* (saved toolbar prefs keep working)');
const app = { state: { tab: 'assurance', fuseMode: false, modelOn: false, sub: {} }, setState(f) { Object.assign(this.state, typeof f === 'function' ? f(this.state) : f); } };
runAct(app, { do: 'guided' }); ok(app.state.fuseMode === true && app.state.tab === 'assurance', 'the toggle turns guided on and stays on the screen (no jump to Projects)');
runAct(app, { do: 'guided' }); ok(app.state.fuseMode === false, 'and off again');
const fromDrag = item('analyse', 'screens', 'guided', { tab: 'drag' });
app.state.tab = 'drag'; runAct(app, fromDrag.act);
ok(app.state.fuseMode === true && app.state.tab === 'assurance' && app.state.sub.assurance === 'fuse' && HN.groupOf(app.state.tab) === 'analyse', 'from an Analyse screen outside the steps it opens Diagnose, still in Analyse');
app.state.fuseMode = false;

// ---- NAV-005 (1a part): a Generate toggle in Schedule turns on the Model flow
const gen = item('schedule', 'screens', 'generate');
ok(gen && gen.testid === 'rb-generate' && gen.act.do === 'generate' && !gen.on, 'Schedule screens cluster: a Generate toggle (rb-generate)');
runAct(app, { do: 'generate' }); ok(app.state.modelOn === true, 'Generate turns the Model flow on');
eq([generateActive({ modelOn: true, tab: 'gantt' }), generateActive({ modelOn: true, tab: 'timecost' }), generateActive({ modelOn: true, tab: 'risk' }), generateActive({ tab: 'gantt' })], [true, true, false, false], 'the Model flow shows on Schedule screens only');
ok(ribbonModel('model', ctx, tabs).flow.steps.length === 7, 'the Model command set keeps its seven steps');
ok(HN.BAR_GROUPS.some(g => g.id === 'model') && !HN.GROUPS.some(g => g.id === 'model'), 'model is a toolbar set, not a header group');

// ---- NAV-007: the Resources and Risk ribbons, and the New clusters, lose nothing
const flat = (gid, st = {}) => ribbonModel(gid, { ...ctx, ...st }, tabs).flatMap(c => c.items.map(i => i.key));
const sched = flat('schedule'), anl = flat('analyse', { tab: 'assurance' });
eq(['gv:res', 'calc:level', 'calc:peaks', 'calc:costs'].filter(k => !sched.includes(k)), [], 'every Resources ribbon command is on the Schedule ribbon');
eq(['f:F43', 'f:F66', 'f:F60', 'f:F63', 'f:F61', 'm:risk'].filter(k => !anl.includes(k)), [], 'every Risk ribbon command is on the Analyse ribbon');
ok(ribbonModel('analyse', ctx, tabs).some(c => c.id === 'run'), 'the Risk run toolbar is analyse.run');
const learn = ribbonModel('learn', { ...ctx, tab: 'how', now: Date.UTC(2026, 10, 14) }, tabs).flatMap(c => c.items.map(i => i.testid));
eq(['rb-new-1', 'rb-new-3', 'rb-new-5', 'rb-new-7', 'rb-new-all', 'rb-new-newest', 'rb-new-tree'].filter(t => !learn.includes(t)), [], 'the New clusters sit on the Learn ribbon with their test ids');
eq(['sp.resources', 'sp.cost', 'p6.assign', 'p6.dictionaries'].filter(id => !styleBars('schedule', ctx, tabs, false).some(b => b.id === id)), [], 'the style toolbars of the old Resources group show on Schedule');
ok(styleBars('analyse', ctx, tabs, false).some(b => b.id === 'sp.risk'), 'the Spider Risk toolbar shows on Analyse');
eq(barOrder([]), ['plan', 'schedule', 'model', 'analyse', 'report', 'assist', 'addins', 'community', 'teams', 'learn', 'edit'], 'toolbar sets: the groups, the Model set beside Schedule, Teams before Learn, Edit last');
ok(toolbarBars('schedule', ctx, tabs, true).some(b => b.id.startsWith('model.')), 'Maintain still carries the Model toolbars');

// ---- compatibility for stored and plugin data
eq(P.sanitize({ header: { last: { plan: 'data', schedule: 'timecost', analyse: 'risk', learn: 'how', assist: 'models', report: 'reports' } } }).header.last, { plan: 'data', schedule: 'timecost', analyse: 'risk', learn: 'how', assist: 'models', report: 'reports' }, 'the last screen of each group survives a reload (stale GROUP_TABS fixed)');
eq(P.sanitize({ header: { last: { resources: 'timecost', lab: 'sim', plan: 'risk' } } }).header.last, {}, 'an old group id or a screen of another group is dropped');
for (const g of HN.GROUPS) for (const t of g.tabs) eq(P.sanitize({ header: { last: { [g.id]: t } } }).header.last, { [g.id]: t }, 'panels keeps ' + g.id + ' > ' + t);
const ext = (tab) => ({ id: 'X' + tab, name: 'x', ext: { command: 'c' }, placements: [{ at: 'ribbon.group', tab }] });
eq(['risk', 'resources', 'fuse', 'model', 'new', 'analyse', 'plan'].map(t => placedAt([ext(t)], 'ribbon.group', { gid: HN.canonGroup(t) || 'plan' }).length), [1, 1, 1, 1, 1, 1, 1], 'an add-in placed on an old group shows on its new group');
eq(['risk', 'resources'].map(t => placedAt([ext(t)], 'ribbon.group', { gid: 'report' }).length), [0, 0], 'and not on another group');

// ---- NAV-003: Mode is a top-bar switch; no route lands on the empty "mode" page
const sw = src('workspace/shell/ModeSwitch.jsx'), hdr = src('views/Header.tsx');
ok(/modeOptions\(\)/.test(sw) && !/['"](solvarium|p6|spider|planlab)['"]/.test(sw), 'ModeSwitch draws modeOptions() with no mode id literal');
ok(['hdr-mode', 'mode-bar', "'mode-' + o.id", 'mode-note', "'mode-act-' + a.key", 'hdr-mode-chip'].every(t => sw.includes(t)), 'ModeSwitch keeps the test ids of the old Mode tab');
ok((hdr.match(/<ModeSwitch /g) || []).length === 2, 'Header mounts the switch in the top bar row of both header layouts');
const groupedHeader = hdr.slice(hdr.indexOf('function GroupedHeader('));
const row = groupedHeader.indexOf('className="gt-row"');
const modeSwitch = groupedHeader.indexOf('<ModeSwitch ');
ok(row >= 0 && modeSwitch > row && groupedHeader.indexOf('<BarComp ') > modeSwitch, 'the grouped header draws it in gt-row, above the P6 / Spider menu bars');
const back = [src('workspace/p6mode/menuItems.ts'), src('workspace/spidermode/Bar.tsx')];
ok(back.every(s => !/tab: 'mode'|g: 'mode'/.test(s)), 'the P6 and Spider "Solvarium > Mode" routes no longer set tab or group mode');

console.log('test-nav-ia: ' + n + ' checks passed');

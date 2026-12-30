// Cluster w2 (workspace panels): panel layout store, left rail model, navigator tree, inspector, bottom panel, header navigation, activity centre.
// Pure logic on the Riverside demo and the real engine; hand-computed expectations. Usage: node scripts/test-ws-w2.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as P from '../src/workspace/logic/panels.js';
import * as R from '../src/workspace/logic/rail.ts';
import * as N from '../src/workspace/logic/navTree.ts';
import * as PB from '../src/workspace/logic/problems.ts';
import { readFileSync } from 'node:fs';
import * as HN from '../src/workspace/logic/headerNav.js';
import * as AC from '../src/workspace/logic/activity.js';
import * as RP from '../src/workspace/logic/runReport.js';
import { evaCompute } from '../src/workspace/logic/eva.ts';
import * as CO from '../src/workspace/logic/console.ts';
import * as I from '../src/workspace/logic/inspector.ts';
import * as H from '../src/workspace/logic/histogram.ts';
import { explainWhy } from '../src/workspace/logic/whyTrace.ts';
import { matchPanelKey } from '../src/workspace/shell/keys.ts';
import { createJobs } from '../src/workspace/shell/jobStore.ts';
import { runHealth } from '../src/agent/dcma.js';
import w2 from '../src/i18n/ws/w2.json' with { type: 'json' };
import './test-v3-navfilters.mjs';
import { migrateV3Frame } from '../src/workspace/logic/v3frame.ts';
import * as LP from '../src/workspace/logic/layoutPresets.ts';
const { layoutPatch } = LP;

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const mem = () => { const s = {}; return { getItem: k => (k in s ? s[k] : null), setItem: (k, v) => { s[k] = String(v); }, s }; };

const proj = E.buildConstruction(), cpm = E.solveCPM(proj), crit = cpm.critical;

// ---------- panels store (all U03..U11 layout state, per user) ----------
{
  const st = mem(), p = P.createPanels(st, 'ann');
  eq(p.get('nav'), { open: false, folded: false, pinned: false, tab: 'wbs', w: 240 }, 'defaults');
  eq(p.get('insp').open, false, 'inspector closed by default');
  eq(p.get('insp').pinned, false, 'inspector unpinned by default');
  let seen = 0; p.subscribe(() => seen++);
  p.patch('nav', { open: true, tab: 'obs', w: 9999 });
  ok(p.get('nav').open && p.get('nav').tab === 'obs' && p.get('nav').w === P.NAV_W[1], 'patch applies and clamps the width');
  ok(seen === 1 && p.version() === 1, 'subscribers notified once');
  p.patch('nav', { tab: 'nope' }); ok(p.get('nav').tab === 'wbs', 'an unknown tab falls back to the default');
  ok(JSON.parse(st.s['airl.ws.panels.v1:ann']).nav.open === true, 'saved per user');
  ok(P.createPanels(st, 'ann').get('nav').open && !P.createPanels(st, 'bob').get('nav').open, 'reloads for the same user, other users keep the defaults');
  st.s['airl.ws.panels.v1:eve'] = '{"bottom":{"h":"x","tab":"zzz","open":1},"header":{"density":"huge"},"rail":{"hidden":[1,"cat:plan"]}}';
  const e = P.createPanels(st, 'eve');
  ok(e.get('bottom').h === P.DEFAULTS.bottom.h && e.get('bottom').tab === 'report' && e.get('bottom').open === true && e.get('header').density === 'comfortable', 'corrupt storage is sanitised field by field');
  eq(e.get('rail').hidden, ['cat:plan'], 'non-string hidden entries dropped');
  st.s['airl.ws.panels.v1:bad'] = '{not json'; ok(P.createPanels(st, 'bad').get('insp').tab === 'props', 'unparseable storage gives the defaults');
  const fr = mem();
  ok(migrateV3Frame(fr) === true, 'v3 frame opens once');
  const ribbon = JSON.parse(fr.s['solv.ribbon']);
  ok(ribbon.icons === false && ribbon.collapsed === false, 'the frame opens the labelled ribbon');
  const lay = JSON.parse(fr.s['airl.ws.panels.v1:local']);
  ok(!lay.nav.open && !lay.nav.pinned && !lay.insp.open && !lay.insp.pinned && lay.insp.panes.includes('props') && lay.insp.panes.includes('agent') && lay.bottom.open && lay.bottom.tab === 'pred', 'v3 frame keeps navigator and inspector closed by default while opening activity details');
  ok(migrateV3Frame(fr) === false, 'a later load keeps the saved frame');
  const frSaved = mem();
  frSaved.s['airl.ws.panels.v1:local'] = JSON.stringify({ nav: { open: true, pinned: true }, insp: { open: true, pinned: false } });
  ok(migrateV3Frame(frSaved, 1440) === true, 'v3 frame migrates stored layout once');
  const laySaved = JSON.parse(frSaved.s['airl.ws.panels.v1:local']);
  ok(laySaved.nav.open === true && laySaved.nav.pinned === true && laySaved.insp.open === true && laySaved.insp.pinned === false, 'v3 frame preserves explicit stored pane open/pinned state');
  const stInd = mem(), pInd = P.createPanels(stInd, 'ind');
  pInd.patch('nav', { open: true, pinned: true });
  ok(pInd.get('nav').open === true && pInd.get('nav').pinned === true && pInd.get('insp').open === false && pInd.get('insp').pinned === false, 'nav open/pin is independent of insp');
  pInd.patch('insp', { open: true, pinned: true });
  const pInd2 = P.createPanels(stInd, 'ind');
  ok(pInd2.get('nav').open === true && pInd2.get('nav').pinned === true && pInd2.get('insp').open === true && pInd2.get('insp').pinned === true, 'explicit open/pin persists across reload via sanitize');
  ok(!layoutPatch('p6-wbs').nav && !layoutPatch('p6-wbs').insp && !layoutPatch('p6-schedule').nav && !layoutPatch('p6-schedule').insp, 'P6 scheduling layouts do not force-open nav or inspector');
  // per view memory (SP-UX-04-06, SP-UX-05-06)
  p.patchView('insp', 'gantt', { tab: 'notes' }); p.patchView('insp', 'data', { tab: 'why' });
  ok(p.view('insp', 'gantt').tab === 'notes' && p.view('insp', 'data').tab === 'why' && p.view('insp', 'dash').tab === p.get('insp').tab, 'each view remembers its own tab, others use the current one');
  // the inspector dock: several panes open side by side (Power BI style)
  eq(P.sanitize(null).insp.panes, ['props'], 'a fresh dock has one pane');
  eq(P.sanitize({ insp: { tab: 'why' } }).insp.panes, ['why'], 'a blob from before the dock opens its one tab as the pane');
  eq(p.get('insp').panes, ['props', 'notes', 'why'], 'choosing a tab through patchView opens its pane next to the others (newest last)');
  const s0 = P.sanitize({ insp: { panes: ['why', 'zzz', 'why', 'notes'], fold: ['why', 'notes', 'tags'], pw: { why: 400, notes: 9999, agent: 'x' } } }).insp;
  eq([s0.panes, s0.fold, s0.pw], [['why', 'notes'], ['why', 'notes'], { why: 400, notes: P.INSP_W[1] }], 'stored panes: unknown dropped, a folded pane stays folded, widths clamped');
  eq(P.togglePane(s0, 'agent'), { open: true, folded: false, panes: ['why', 'notes', 'agent'], fold: ['why', 'notes'] }, 'toggle opens a pane at the end');
  eq(P.togglePane(s0, 'notes'), { panes: ['why'], fold: ['why'] }, 'toggle closes an open pane');
  eq(P.togglePane({ ...s0, panes: ['why'], fold: [] }, 'why'), { open: false }, 'closing the last pane closes the dock');
  eq(P.fitPanes({ panes: ['props', 'why', 'notes'], fold: [], pw: {}, w: 330 }, 700), ['props'], 'no room: the oldest pane folds to a strip');
  eq(P.fitPanes({ panes: ['props', 'why', 'notes'], fold: [], pw: {}, w: 330 }, 100), ['props', 'why'], 'at least one pane stays open');
  eq(P.fitPanes({ panes: ['props', 'why'], fold: [], pw: {}, w: 330 }, 1000), [], 'room enough: nothing folds');
  eq(P.fitPanes({ panes: ['props', 'agent'], fold: [], pw: {}, w: 330 }, 601), [], 'Properties 270 and Agent 290 sit side by side at 1600 px (the mock: 40 % of the window less 96 px)');
  eq(P.fitPanes({ panes: ['props', 'agent'], fold: ['props'], pw: { props: 280, agent: 280 }, w: 330 }, 560), ['props'], 'a folded pane stays a strip until the user opens it');
  eq(P.fitPanes({ panes: ['props', 'why', 'agent'], fold: [], pw: {}, w: 330 }, 601), ['props', 'why'], 'three panes at 1600 px: the oldest ones fold to strips, none is squeezed (the mock fit())');
  eq([P.paneW({ pw: {}, w: 330 }, 'loading'), P.paneW({ pw: { loading: 400 }, w: 330 }, 'loading'), P.paneW({ pw: {}, w: 330 }, 'filters')], [320, 400, 290], "a pane's own default width is the mock's, a dragged width wins");
  p.patchView('bottom', 'gantt', { tab: 'problems' }); ok(p.view('bottom', 'gantt').tab === 'problems', 'bottom panel remembers per view');
  ok(P.createPanels(st, 'ann').view('bottom', 'gantt').tab === 'problems', 'and across a reload');
  // snap heights 25 / 50 / 75 percent
  eq(P.snapBottom(250, 1000), { h: 250, snap: 25 }, '250 of 1000 snaps to 25 %');
  eq(P.snapBottom(512, 1000), { h: 500, snap: 50 }, 'within 18 px snaps to 50 %');
  eq(P.snapBottom(380, 1000), { h: 380, snap: null }, 'in between: free height');
  eq(P.snapBottom(990, 1000), { h: 900, snap: null }, 'at most 90 % of the host');
  ok(P.snapBottom(10, 1000).h === P.BOTTOM_MIN, 'at least the minimum');
}

// ---------- rail model ----------
{
  const items = R.railItems({ order: [], pins: ['F07', 'U02'] });
  ok(items.length === 1 + 10 + 2, 'navigator + ten categories + two pins');
  ok(items[0].key === 'nav' && items[0].hotkey === 'Alt+1' && items[8].hotkey === 'Alt+9' && items[9].hotkey === null, 'Alt+1..9 follow the position, nothing beyond nine');
  // reordering renumbers: move Cost (index 3) between Control and Compare
  const ord = R.systemOrder([]); eq(ord.slice(0, 4), ['nav', 'cat:plan', 'cat:resources', 'cat:cost'], 'default system order');
  const moved = R.moveKey(ord, 'cat:cost', 5);
  eq(moved.slice(0, 6), ['nav', 'cat:plan', 'cat:resources', 'cat:risk', 'cat:control', 'cat:cost'], 'moveKey puts Cost after Control');
  const it2 = R.railItems({ order: moved, pins: [] });
  ok(it2.find(i => i.key === 'cat:cost').hotkey === 'Alt+6' && it2.find(i => i.key === 'cat:risk').hotkey === 'Alt+4', 'the shortcuts shift with the order (Cost Alt+4 to Alt+6)');
  eq(R.stepKey(['a', 'b', 'c'], 'c', -1), ['a', 'c', 'b'], 'step up'); eq(R.stepKey(['a', 'b'], 'a', -1), ['a', 'b'], 'step at the top stays');
  // hide / show
  const h = R.hideKey([], 'cat:help'); ok(R.railItems({ order: [], hidden: h }).every(i => i.key !== 'cat:help'), 'hidden slot leaves the rail');
  eq(R.showKey(h, 'cat:help'), [], 'show restores it');
  eq(R.systemOrder(['cat:help', 'x', 'cat:help', 'nav']).slice(0, 2), ['cat:help', 'nav'], 'a stale order is cleaned and completed');
  ok(R.railItems({ order: [], pins: Array.from({ length: 16 }, (_, i) => 'F' + String(i + 1).padStart(2, '0')) }).length === R.RAIL_MAX, 'the rail holds at most 16 slots');
  // badges: warnings on Plan, overload res-days on Resources, unsaved edits on Control; zero shows nothing
  const b = R.railBadges({ warnings: 3, overload: 29, unsaved: 2 });
  ok(b['cat:plan'].n === 3 && b['cat:resources'].n === 29 && b['cat:control'].n === 2 && b['cat:plan'].tone === 'warn', 'badge counts');
  ok(R.railBadges({ warnings: 1, errors: 2 })['cat:plan'].tone === 'bad' && Object.keys(R.railBadges({})).length === 0, 'errors make the badge red; zero shows no badge');
  ok(R.railItems({ order: [], badges: b }).find(i => i.key === 'cat:resources').badge.n === 29, 'badge reaches its slot');
  ok(R.itemForDigit(it2, 6).key === 'cat:cost' && R.itemForDigit(it2, 9).key && R.itemForDigit(it2, 0) === null, 'Alt+digit finds its slot');
}

// ---------- navigator tree ----------
{
  const t = N.buildTree(proj, 'wbs', crit);
  ok(t.root.n === 30 && t.root.kids.length === 6, 'Riverside: 30 activities in 6 phases');
  eq(t.root.kids.map(g => g.n), [3, 10, 4, 3, 7, 3], 'activity counts per phase');
  ok(t.root.crit === crit.size && t.root.kids.reduce((s, g) => s + g.crit, 0) === crit.size, 'critical counts add up to the CPM critical set (' + crit.size + ')');
  const progressed = { name: 'T', activities: [{ id: 'A', name: 'A', wbs: 'P', dur: 2, pct: 50, req: {} }, { id: 'B', name: 'B', wbs: 'P', dur: 2, pct: 0, req: {} }], resources: [] };
  ok(N.buildTree(progressed, 'wbs', new Set()).groups.get('P').pct === 25, 'phase progress is the duration-weighted percent');
  const toy = { activities: [{ id: 'A', wbs: 'P', dur: 2, req: { R: 1 } }, { id: 'B', wbs: 'Q', dur: 2, req: { R: 1 } }], resources: [{ id: 'R', cap: 1 }] };
  const plan = { S: { A: 0, B: 0 }, F: { A: 2, B: 2 }, makespan: 2, usage: { R: [2, 2] } };
  eq([...N.overKeys(toy, 'wbs', plan)].sort(), ['P', 'Q'], 'a phase is marked when its activity sits on an over-capacity day');
  eq([...N.overKeys(toy, 'wbs', { ...plan, usage: { R: [1, 1] } })], [], 'at the cap, no phase is marked');
  ok(t.acts.get('A7').crit === crit.has('A7') && t.acts.get('A7').parent.label === 'Groundworks & foundations', 'A7 sits under Groundworks and keeps its critical mark');
  const all = N.flatten(t, proj, {});
  ok(all.rows.length === 1 + 6 + 30 && all.rows[0].label === proj.name && all.rows[0].depth === 0, 'everything open: root + phases + activities');
  ok(N.flatten(t, proj, { collapsed: N.collapseAll(t) }).rows.length === 7, 'collapse all: the root and its six phases');
  ok(Object.keys(N.expandAll(t)).length === 0 && N.flatten(t, proj, { collapsed: N.expandAll(t) }).rows.length === 37, 'expand all');
  // filter: name, id, resource
  const f = N.flatten(t, proj, { filter: 'piling' });
  eq(f.rows.filter(r => r.type === 'act').map(r => r.id), ['A7', 'A8'], 'filter by name keeps the matching activities');
  ok(f.rows.filter(r => r.type === 'group').length === 2 && f.matches === 2, 'and only the branches that lead to them');
  eq(N.flatten(t, proj, { filter: 'a12' }).rows.filter(r => r.type === 'act').map(r => r.id), ['A12'], 'filter by id');
  const byRes = N.flatten(t, proj, { filter: 'steel crew' }).rows.filter(r => r.type === 'act').map(r => r.id);
  eq(byRes, proj.activities.filter(a => a.req.STL).map(a => a.id), 'filter by resource name');
  ok(N.flatten(t, proj, { filter: 'zzz' }).rows.length === 0 && N.flatten(t, proj, { filter: 'zzz' }).matches === 0, 'no match: no rows');
  // OBS: by main resource
  const o = N.buildTree(proj, 'obs', crit);
  eq(['LAB', 'STL', 'CRP', 'MEP'].map(k => o.groups.get('obs:' + k).n), [18, 3, 3, 4], 'OBS groups by the resource an activity uses most (hand count: Laborers 18, Steel 3, Carpenters 3, MEP 4)');
ok(o.groups.get('obs:LAB').label === 'Laborers' && o.root.n === 30 && !o.groups.has('obs:PIL'), 'named by the resource; the piling rig is never the main resource');
  ok(o.groups.get('obs:-').label === 'Unassigned' && o.groups.get('obs:-').n === 2, 'milestones without a resource are Unassigned');
  // re-parent
  const r = N.reparent(proj, ['A20'], 'Superstructure');
  ok(r.moved === 1 && r.project.activities.find(a => a.id === 'A20').wbs === 'Superstructure' && proj.activities.find(a => a.id === 'A20').wbs === 'Envelope', 'drag onto a phase edits a copy');
  ok(N.reparent(proj, ['A20'], 'Envelope') === null && N.reparent(proj, ['A20'], 'obs:LAB') === null && N.reparent(proj, [], 'Envelope') === null, 'no change, resource group or nothing dragged: no edit');
  ok(!('wbs' in N.reparent(proj, ['A20'], N.ROOT).project.activities.find(a => a.id === 'A20')), 'dropped on the root: leaves its phase');
  const t2 = N.buildTree(r.project, 'wbs', crit); eq(t2.root.kids.map(g => g.n), [3, 10, 5, 2, 7, 3], 'the tree follows the edit');
  // recent items
  let rc = N.pushRecentItem([], { kind: 'act', id: 'A7', label: 'Piling' }, 1000);
  rc = N.pushRecentItem(rc, { kind: 'feature', id: 'F11', label: 'x' }, 2000); rc = N.pushRecentItem(rc, { kind: 'act', id: 'A7', label: 'Piling' }, 3000);
  eq(rc.map(x => x.id), ['A7', 'F11'], 'recent: newest first, one entry per item'); ok(rc[0].at === 3000, 'with its time');
  ok(N.pushRecentItem(Array.from({ length: 12 }, (_, i) => ({ kind: 'act', id: 'x' + i })), { kind: 'act', id: 'new' }).length === N.RECENT_MAX, 'recent is capped');
  ok(N.ago(0, 120000) === '2 min' && N.ago(0, 30000) === '30 s' && N.ago(0, 7200000) === '2 h', 'ago text');
}

// ---------- problems (U05) ----------
{
  const rows = PB.overloadRows([{ res: 'PIL', from: 10, to: 13, peak: 2 }, { res: 'PIL', from: 20, to: 22, peak: 3 }, { res: 'LAB', from: 5, to: 6, peak: 9 }], proj.resources);
  eq(rows.map(r => [r.id, r.count]), [['over:PIL', 5], ['over:LAB', 1]], 'overload windows add up per resource (3 + 2 days, 1 day)');
  ok(rows[0].message === '5 resource-days over capacity (peak 3 against 1)' && rows[0].tip.startsWith('2 windows') && rows[1].tip.startsWith('1 window '), 'overload message: days, peak against capacity (as the mock); the windows in the tooltip');
  ok(rows[1].message.startsWith('1 resource-day over capacity'), 'overload message: one day is singular');
  const lagRow = PB.healthRows([{ id: 'dcma-lag-presence', code: 'VT4', status: 'warn', title: 'Relationship lags', message: '3 — count(activities with a positive-lag link) · warn only', ids: ['A2'] }])[0];
  ok(lagRow.message === 'positive-lag links' && /count\(/.test(lagRow.tip), 'Relationship lags: the row reads as the mock, the metric formula stays in the tooltip');
  // the real Riverside CPM: the rows count the same overloaded res-days as the Overloaded res-days KPI (App.overloadCount)
  let kpi = 0; for (const r of proj.resources) for (let t = 0; t <= cpm.makespan; t++) if (cpm.usage[r.id][t] > r.cap) kpi++;
  const real = PB.overloadRows(cpm.overloads, proj.resources);
  ok(kpi > 0 && real.reduce((s, r) => s + r.count, 0) === kpi, 'Riverside CPM: overload rows sum to the KPI (' + kpi + ' res-days)');
  const findings = runHealth(proj, cpm);
  const hr = PB.healthRows(findings);
  eq(hr.map(r => r.code), findings.filter(f => f.status === 'warn' || f.status === 'fail').map(f => f.code), 'health rows are exactly the warning and failing checks (N/A and info rows are not problems)');
  ok(hr.every(r => r.sev === 'warn' && r.count === r.ids.length), 'health rows are warnings carrying their activity ids');
  const abort = PB.calcRows({ ok: false, error: 'Precedence cycle detected' });
  ok(abort.length === 1 && abort[0].sev === 'error' && abort[0].message === 'Precedence cycle detected', 'a calculation abort is an error');
  const viol = PB.calcRows({ ok: true, violations: [{ id: 'A5', type: 'MSO', msg: 'A5: mandatory start day 3 is before logic allows (9)' }] });
  ok(viol[0].sev === 'error' && viol[0].ids[0] === 'A5', 'a mandatory-date violation is an error on its activity');
  const all = PB.buildProblems({ cpm: { ok: true, violations: [{ id: 'A5', type: 'MSO', msg: 'x' }] }, overloads: cpm.overloads, resources: proj.resources, findings });
  ok(all[0].sev === 'error' && all.slice(1).every(r => r.sev === 'warn'), 'errors sort before warnings');
  const c = PB.counts(all); ok(c.error === 1 && c.warn === all.length - 1, 'counts by severity (' + c.error + ' error, ' + c.warn + ' warnings)');
  eq(PB.counts([]), { error: 0, warn: 0, info: 0 }, 'no problems');
}

// ---------- shell keys ----------
{
  const k = (key, o = {}) => matchPanelKey({ key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...o });
  eq(k('3', { altKey: true }), { do: 'rail', n: 3 }, 'Alt+3 is rail slot 3'); eq(matchPanelKey({ key: '3', ctrlKey: false, metaKey: false, altKey: true, shiftKey: false }, { inDock: true }), { do: 'pane', n: 3 }, 'Alt+3 with the focus in the right dock is its third pane'); eq(k('0', { altKey: true }), { do: 'nav' }, 'Alt+0 toggles the Navigator (the mock)'); ok(k('0') === null, 'a bare 0 is nothing');
  ok(k('j', { ctrlKey: true }).do === 'bottom' && k('J', { metaKey: true }).do === 'bottom', 'Ctrl+J (Cmd+J) toggles the bottom dock');
  ok(k('i', { altKey: true }).do === 'inspector', 'Alt+I toggles the inspector');
  ok(k('1', { altKey: true, ctrlKey: true }) === null && k('ArrowUp', { altKey: true, shiftKey: true }) === null, 'the window host keys (Ctrl+Alt+n, Alt+Shift+arrows) are left alone');
}

// ---------- inspector (U04) ----------
{
  const base = cpm.makespanWd, solve = (p) => E.solveCPM(p);
  // quick edits return a copy; the numbers are the engine's
  const e1 = I.editActivity(proj, 'A7', 'dur', '10');
  ok(e1.ok && !e1.same && e1.project !== proj && proj.activities.find(a => a.id === 'A7').dur === 9 && e1.project.activities.find(a => a.id === 'A7').dur === 10, 'duration edit returns a copy, the project is untouched');
  ok(crit.has('A7') && solve(e1.project).makespanWd === base + 1, 'A7 is critical: +1 wd on its duration moves the finish by 1 wd (engine: ' + base + ' to ' + (base + 1) + ')');
  ok(!crit.has('A5') && solve(I.editActivity(proj, 'A5', 'dur', '8').project).makespanWd === base, 'A5 has float: +1 wd leaves the finish where it was');
  ok(I.editActivity(proj, 'A7', 'dur', '9').same === true, 'the same value is not an edit');
  for (const bad of ['', 'x', '-1', '2.5', '10000', ' ']) ok(I.editActivity(proj, 'A7', 'dur', bad).ok === false && I.editActivity(proj, 'A7', 'dur', bad).error === 'dur', 'duration "' + bad + '" is refused');
  ok(I.editActivity(proj, 'A7', 'dur', ' 0 ').ok && I.editActivity(proj, 'A7', 'dur', '0').project.activities.find(a => a.id === 'A7').dur === 0, 'zero makes a milestone');
  eq([I.editActivity(proj, 'A7', 'name', '  Piling zone A2 ').project.activities.find(a => a.id === 'A7').name, I.editActivity(proj, 'A7', 'name', '   ').error, I.editActivity(proj, 'A7', 'name', 'x'.repeat(201)).error], ['Piling zone A2', 'name', 'name_long'], 'name is trimmed, empty and over-long refused');
  const c1 = I.editActivity(proj, 'A7', 'cal', 'all7'); ok(c1.ok && c1.project.activities.find(a => a.id === 'A7').cal === 'all7' && solve(c1.project).ok, 'calendar edit to a known calendar solves');
  ok(I.editActivity(proj, 'A7', 'cal', 'nope').error === 'cal' && I.editActivity(proj, 'A7', 'cal', 'wd5').same === true, 'unknown calendar refused, same calendar is not an edit');
  const r1 = I.editActivity(proj, 'A7', 'req:LAB', '4').project.activities.find(a => a.id === 'A7');
  eq([r1.req.LAB, r1.req.PIL], [4, 1], 'resource demand edit keeps the other demands');
  ok(!('LAB' in I.editActivity(proj, 'A7', 'req:LAB', '0').project.activities.find(a => a.id === 'A7').req), 'a demand of 0 removes the resource');
  ok(I.editActivity(proj, 'A7', 'req:ZZZ', '1').error === 'res' && I.editActivity(proj, 'A7', 'req:LAB', '-2').error === 'qty', 'unknown resource and negative demand refused');
  const l1 = I.editActivity(proj, 'A6', 'lag:0', '5'); ok(l1.ok && l1.project.activities.find(a => a.id === 'A6').preds[0].lag === 5 && l1.project.activities.find(a => a.id === 'A6').preds[0].type === 'SS', 'link lag edit keeps the link type (4SS+3 becomes 4SS+5)');
  ok(I.editActivity(proj, 'A6', 'lag:3', '5').error === 'link' && I.editActivity(proj, 'A6', 'lag:0', '1000').error === 'lag', 'missing link and an out-of-range lag refused');
  ok(I.editActivity(proj, 'A99', 'dur', '1').ok === false && I.editActivity(proj, 'A7', 'zip', '1').error === 'field', 'unknown activity or field refused');
  // links
  const lr = I.linkRows(proj, 'A9');
  eq([lr.preds.map(x => x.id), lr.succs.map(x => x.id)], [['A7'], ['A12']], 'A9 links: pred A7, succ A12 (hand read of the data)');
  eq(I.linkRows(proj, 'A6').preds.map(x => [x.id, x.type, x.lag]), [['A4', 'SS', 3]], 'link type and lag shown');
  // Why? tab = the F53 explanation of the plan on screen (the inspector wires to explainWhy, it does not compute its own)
  const w7 = explainWhy({ project: proj, cpm, plan: cpm, id: 'A7' });
  eq([w7.ok, w7.driver.id, w7.links.filter(l => l.drives).map(l => l.id), w7.reason], [true, 'A4', ['A4'], 'link'], 'F53: A7 is driven by A4 (a link fixes its start)');
  ok(explainWhy({ project: proj, cpm, plan: cpm, id: 'A1' }).reason === '', 'F53: the first activity is delayed by nothing');
  const w3 = explainWhy({ project: { ...proj, activities: proj.activities.map(a => (a.id === 'A3' ? { ...a, cstr: { type: 'SNET', day: 30 } } : a)) }, cpm: E.solveCPM({ ...proj, activities: proj.activities.map(a => (a.id === 'A3' ? { ...a, cstr: { type: 'SNET', day: 30 } } : a)) }), plan: null, id: 'A3' });
  ok(w3.ok && w3.constraints.some(c => c.type === 'SNET'), 'F53: a date constraint is listed');
  // notes + mentions
  let ext = I.addNote(null, 'A7', '  Check #A12 with #"Site clearing" and #Zed  ', 1000);
  ok(I.notesOf(ext, 'A7').length === 1 && I.notesOf(ext, 'A7')[0].text.startsWith('Check') && I.notesOf(ext, 'A7')[0].at === 1000, 'note is trimmed and date-stamped');
  ext = I.addNote(ext, 'A7', 'later', 2000); eq(I.notesOf(ext, 'A7').map(n => n.text.slice(0, 5)), ['later', 'Check'], 'newest first');
  ok(I.addNote(ext, 'A7', '   ') === null, 'an empty note is refused');
  const ch = I.mentions('Check #A12 with #"Site clearing" and #Zed', proj);
  eq(ch.filter(x => x.t === 'chip').map(x => [x.v, x.id]), [['A12', 'A12'], ['Site clearing', 'A3'], ['Zed', null]], 'mention chips resolve by id or name, unknown stay unlinked');
  ext = I.removeNote(ext, 'A7', I.notesOf(ext, 'A7')[0].id); ok(I.notesOf(ext, 'A7').length === 1, 'remove a note');
  ok(!('A7' in I.removeNote(ext, 'A7', I.notesOf(ext, 'A7')[0].id).notes), 'the last note removed drops the key');
  eq(I.nextSteps({ over: 29, problems: 8, critical: 15 }).map(x => x.key), ['select', 'level', 'problems', 'critical', 'agent'], 'empty state hints (the last one always asks the agent)');
  eq(I.nextSteps({ selected: 1 }).map(x => x.key), ['agent'], 'when all is quiet only the agent hint stays');
}

// ---------- resource loading series ----------
{
  const rl = H.resourceLoad(proj, cpm.usage, cpm.makespan), pil = rl.find(r => r.id === 'PIL');
  ok(pil.series.reduce((s, x) => s + x, 0) === 9 * 1 + 8 * 1, 'PIL: usage adds up to the demand (A7 9 wd x 1 + A8 8 wd x 1 = 17 unit-days)');
  ok(pil.cap === 1 && pil.peak >= 1 && pil.over === cpm.overloads.filter(o => o.res === 'PIL').reduce((s, o) => s + o.to - o.from, 0), 'PIL: overloaded days equal the engine overload windows');
  let tot = 0; for (const r of rl) tot += r.over; let kpi2 = 0; for (const r of proj.resources) for (let t = 0; t <= cpm.makespan; t++) if (cpm.usage[r.id][t] > r.cap) kpi2++;
  ok(tot === kpi2, 'all resources: overloaded days equal the KPI count (' + kpi2 + ')');
  const g = H.histogramGeometry([1, 2, 3], 2, 90, 40); ok(g.bars.length === 3 && g.bars[2].over && !g.bars[1].over && g.capY > 0 && g.bars[2].h > g.bars[1].h, 'histogram geometry: bars above the limit flagged');
}

// ---------- calculation report, run history, EVA, console (U05) ----------
{
  const lev = E.airl(proj, E.makeOrder(proj, 'LST'));
  const cpmRun = { at: 1, kind: 'cpm', label: 'CPM', span: cpm.makespanWd, finish: 'f1', over: 29 };
  const levRun = { at: 2, kind: 'airl', label: 'AIRL', span: lev.makespanWd, finish: 'f2', over: lev.overloads.length ? 1 : 0 };
  let runs = RP.pushRun([], cpmRun); runs = RP.pushRun(runs, levRun);
  ok(RP.pushRun(runs, { ...levRun, at: 99 }) === runs, 'the same state is not a new run (no duplicate row on a re-render)');
  ok(RP.pushRun(runs, { ...levRun, span: levRun.span + 1 }).length === 3 && RP.pushRun(Array.from({ length: 20 }, (_, i) => ({ ...cpmRun, span: i })), levRun).length === RP.RUNS_MAX, 'a changed span is a new run; the history is capped');
  const d = RP.withDeltas(runs);
  ok(d[0].spanDelta === lev.makespanWd - cpm.makespanWd && d[1].spanDelta === null, 'delta against the previous run = the engine spans (' + cpm.makespanWd + ' to ' + lev.makespanWd + ' wd)');
  eq(['+3', '−3', '±0'].map((x, i) => RP.signed([3, -3, 0][i])), ['+3', '−3', '±0'], 'signed deltas use a real minus');
  const rep = RP.reportModel({ plan: { label: 'AIRL levelled', finish: '21-Nov-24', span: lev.makespanWd, unit: 'wd', over: 0, critical: 15, activities: 30 }, cpmSpan: cpm.makespanWd, runs: d, problems: { error: 2, warn: 5 }, stamp: 'x' });
  const row = (k) => rep.rows.find(r => r.key === k);
  ok(row('vs_prev').value === RP.signed(lev.makespanWd - cpm.makespanWd, 'wd') && row('vs_prev').tone === (lev.makespanWd > cpm.makespanWd ? 'bad' : 'good'), 'report: change against the previous run, bad when longer');
  ok(row('vs_cpm').value === row('vs_prev').value && row('overload').tone === 'good' && row('problems').value === '2 / 5' && row('problems').tone === 'bad', 'report: against the CPM bound, no overload, 2 errors / 5 warnings');
  ok(RP.reportModel({ plan: null, cpmSpan: null, runs: [], problems: null }).rows.find(r => r.key === 'vs_prev').none, 'no previous run: nothing to compare');
  ok(RP.reportModel({ plan: null, runs: d }).rows.find(r => r.key === 'vs_prev').none, 'no current plan: retain history without comparing a stale duration');
  // EVA tab = the F46 computation: A1 to A3 complete at data date 40 -> earned value is their budget, hand computed (units x rate x duration)
  const done = { ...proj, dataDate: 40, activities: proj.activities.map(a => (['A1', 'A2', 'A3'].includes(a.id) ? { ...a, status: 'Complete', p6: { phys: 100 } } : a)) };
  const ev = evaCompute({ project: done, startDate: '2024-07-15' });
  ok(ev.ok && ev.project.bcwp === 3 * 220 * 5 + (4 * 220 * 6 + 1 * 600 * 6), 'EVA: earned value of A2 + A3 = 3 LAB x 220 x 5 + (4 LAB x 220 x 6 + 1 EXC x 600 x 6) = 12,180');
  ok((ev.project.spi === null ? ev.project.bcws === 0 : Math.abs(ev.project.spi - ev.project.bcwp / ev.project.bcws) < 1e-6) && ev.project.noActual, 'SPI = earned / planned (none while nothing is planned), no CPI without actual cost');
  ok(evaCompute({ project: { ...proj, activities: [{ id: 'x', dur: 2, preds: [], req: {} }], resources: [] }, startDate: '2024-07-15' }).ok === false, 'a project with no cost data: EVA not available');
  // console
  const ctx = { project: proj, finish: () => 'Finish 21-Nov-24', critical: () => [...crit], facts: (id) => ({ tf: id === 'A7' ? '0d' : '4d', critical: id === 'A7' }), problems: () => ({ error: 0, warn: 8 }), over: () => 29, canUndo: () => true };
  const cmd = (l) => CO.runCommand(l, ctx);
  ok(cmd('finish').text === 'Finish 21-Nov-24' && cmd('  ').text === '' && cmd('help').text.split('\n').length === CO.COMMANDS.length, 'console: finish, blank, help');
  ok(cmd('critical 3').text.startsWith(crit.size + ' critical activities: ') && /\(\+12 more\)$/.test(cmd('critical 3').text) && !cmd('critical 0').ok, 'console: critical n lists n of ' + crit.size);
  ok(cmd('float a7').text === 'A7 Piling — zone A: total float 0d (critical)' && !cmd('float zz').ok, 'console: float is case-insensitive, unknown id refused');
  eq(cmd('find piling').text.split('\n'), ['A7 Piling — zone A', 'A8 Piling — zone B'], 'console: find by name');
  eq(cmd('select a7 A8').effect, { do: 'select', ids: ['A7', 'A8'] }, 'console: select returns the effect for the panel');
  ok(!cmd('select A7 nope').ok && cmd('problems').text === '0 errors, 8 warnings, 29 overloaded res-days', 'console: bad select refused, problems summary');
  ok(cmd('goto dashboard').effect.tab === 'dash' && cmd('goto Gantt').effect.tab === 'gantt' && !cmd('goto zzz').ok, 'console: goto resolves names and aliases');
  ok(cmd('undo').effect.do === 'undo' && !CO.runCommand('undo', { ...ctx, canUndo: () => false }).ok && !cmd('frob').ok, 'console: undo, unknown command');
  // panel store: hidden tabs
  const st = mem(), pp = P.createPanels(st, 'z'); pp.patch('bottom', { hidden: ['eva', 'console', 'bogus'] });
  eq(pp.get('bottom').hidden, ['eva', 'console'], 'hidden bottom tabs are validated');
  pp.patch('bottom', { tab: 'eva' }); ok(pp.get('bottom').tab === P.BOTTOM_TABS[0], 'the current tab cannot be a hidden one (falls back to the first shown tab)');
  pp.patch('bottom', { hidden: P.BOTTOM_TABS.slice() }); eq(pp.get('bottom').hidden, [], 'hiding every tab is refused');
  const kk = (key, code, o = {}) => matchPanelKey({ key, code, ctrlKey: false, metaKey: false, altKey: true, shiftKey: true, ...o });
  eq([kk('P', 'KeyP'), kk('Ø', 'KeyO'), kk('ArrowUp', 'ArrowUp'), kk('Enter', 'Enter')].map(x => x && x.tab), ['problems', null, null, null], 'Alt+Shift+letter picks a tab (by physical key), arrows and Enter are left to the window host');
}

// ---------- header navigation (U10) ----------
{
  const all = [...HN.MAIN_TABS, ...HN.LAB_TABS];
  eq(HN.MAIN_TABS, ['home', 'projects', 'dash', 'gantt', 'data', 'contract', 'agent', 'models', 'tutorials', 'assurance', 'forensics', 'risk', 'timecost', 'reports', 'planlab', 'benchmark', 'addins', 'community', 'teamchat'], 'the 19 main tabs of the header today (Home first, Tutorials in Assist (F201), then PlanLab parity, Benchmark, the Add-ins Store, Community and Team chat: CPA CP01, CP06, ADR 0010)');
  const mt = HN.mappingTable();
  ok(mt.rows.length === 23 && mt.missing.length === 0, 'every one of the 23 tabs and Lab entries has a place (nothing missing)');
  ok(new Set(HN.GROUPS.flatMap(g => g.tabs)).size === HN.GROUPS.flatMap(g => g.tabs).length && HN.GROUPS.flatMap(g => g.tabs).length === 23, 'and each is in exactly one group (23: Home is its own group, Projects sits first in Plan, Team chat is Teams)');
  // nav merge (ADR 0009, NAV-001) plus Teams (ADR 0010): Resources folded into Schedule, Risk into Analyse, Tutorials and How it works into Learn
  eq(HN.GROUPS.map(g => g.id), ['home', 'plan', 'schedule', 'analyse', 'report', 'assist', 'addins', 'community', 'teams', 'learn'], 'ten groups (Home, Plan, Schedule, Analyse, Report, Assist, Add-ins, Community, Teams, Learn)');
  eq(['dash', 'gantt', 'timecost', 'risk', 'forensics', 'reports', 'sim', 'agent', 'projects'].map(HN.groupOf), ['plan', 'schedule', 'schedule', 'analyse', 'analyse', 'report', 'schedule', 'assist', 'plan'], 'group of each tab');
  eq(HN.breadcrumb('gantt'), [{ kind: 'home' }, { kind: 'group', id: 'schedule' }, { kind: 'tab', key: 'gantt' }], 'breadcrumb Schedule > Gantt');
  eq(HN.breadcrumb('projects'), [{ kind: 'home' }], 'Projects is the home');
  ok(HN.mappingTable([...all, 'zzz']).missing[0] === 'zzz', 'a tab with no group would be reported');
  // NAV-002 amended by ADR 0010: 80 px a group, all ten from 1360 px. 1280 px shows nine and folds Learn into More. 1100 px still shows six.
  ok(HN.visibleGroups(1100).shown.length === 6 && HN.visibleGroups(1100).more.length === 4 && HN.visibleGroups(1280).more.join() === 'learn' && HN.visibleGroups(1360).more.length === 0 && HN.visibleGroups(1920).shown.length === 10 && HN.visibleGroups(1279).more.length > 0 && HN.visibleGroups(1440).more.length === 0, 'narrow window: 1100 px shows six groups and folds four into More; 1280 px folds Learn; every width from 1360 px shows all ten');
  ok(HN.visibleGroups(400).shown.length === 2, 'never fewer than two groups');
  // App.jsx builds its tabs from the same lists
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  ok(/mainTabs: MAIN_TABS\.filter\(\(?k(?::\s*\w+)?\)?\s*=> visibleTab\(tenant, k\)\)/.test(app) && /LAB_TABS\.filter\(\(?k(?::\s*\w+)?\)?\s*=> visibleTab\(tenant, k\)\)\.map\(tabItem\)/.test(app), 'App.jsx builds the header tabs from MAIN_TABS / LAB_TABS');
  // header settings are validated like every other panel setting
  const st = mem(), hp = P.createPanels(st, 'h');
  eq(hp.get('header').nav, 'groups', 'the grouped ribbon (Option A) is the default navigation (owner choice 3 Oct); the flat tab row stays as nav tabs');
  hp.patch('header', { density: 'compact', kpi: 'line', nav: 'tabs' });
  eq(hp.get('header'), { density: 'compact', kpi: 'line', nav: 'tabs', navV: 2, max: null, last: {}, mode: 'solvarium', p6Skin: 'classic', p6Chrome: 'classic', ganttTheme: 'p6-default', focus: false, simple: false, simpleSample: false }, 'header options stored (mode is the Mode tab memory, Solvarium by default; Simple mode off)');
  eq(P.sanitize({ header: { nav: 'tabs' } }).header.nav, 'groups', 'a nav tabs stored before navV 2 (it was the default then) no longer overrides the ribbon');
  eq(P.sanitize({ header: { nav: 'tabs', navV: 2 } }).header.nav, 'tabs', 'an explicit tabs choice (navV 2) stays');
  hp.patch('header', { nav: 'weird', density: 3 }); eq([hp.get('header').nav, hp.get('header').density], ['groups', 'comfortable'], 'bad header options fall back to the defaults');
}

// ---------- activity centre (U11) ----------
{
  const j = AC.runningJobs({ mc: { done: 6200, total: 10000, mode: 'pre' }, drag: { done: 3, total: 12, pct: 25, mode: 'workers' }, opt: { running: true, paused: false, iter: 400 }, workers: 4 });
  eq(j.map(x => [x.id, x.pct]), [['mc', 62], ['drag', 25], ['opt', null]], 'running: Monte Carlo 6,200 of 10,000 is 62 percent, the RSC drag 25, the search has no total');
  ok(j[0].cancel && j[0].keepsPartial && j[0].detail === 'workers 4' && j[1].cancel && !j[1].keepsPartial && !j[2].cancel && j[2].pause, 'Monte Carlo cancel keeps the first n, the drag cancel keeps nothing, the search can pause');
  eq(AC.runningJobs({ mc: null, drag: null, opt: { running: false } }), [], 'nothing running');
  ok(AC.runningJobs({ mc: { done: 5, total: 0 } })[0].pct === 0 && AC.runningJobs({ mc: { done: 20, total: 10 } })[0].pct === 100, 'the percentage is clamped and safe without a total');
  const ups = [{ t: 3, kind: 'level', title: 'Leveled', detail: '93 to 107', when: new Date(3000) }, { t: 2, kind: 'import', title: 'Import', detail: '30 activities', when: new Date(2000) }, { t: 1, kind: 'version', title: 'Saved', detail: '', when: new Date(1000) }];
  const d = AC.doneItems(ups, { canUndo: true });
  ok(d.length === 3 && d[0].undo && d[0].report && !d[1].undo && !d[2].undo, 'done: Undo and Open report only on the newest undoable run');
  ok(!AC.doneItems(ups, { canUndo: false })[0].undo && !AC.doneItems([{ ...ups[1], when: new Date(5000) }, ...ups], { canUndo: true })[0].undo, 'no undo step, or the newest item is not undoable: no Undo');
  eq(AC.doneItems(ups, { clearedAt: 2500 }).map(x => x.id), ['3'], 'Clear all hides what is older than the clear time');
  ok(AC.doneItems(Array.from({ length: 30 }, (_, i) => ({ t: i, kind: 'data', title: 'x', when: new Date(i + 1) }))).length === AC.DONE_MAX, 'the done list is capped');
  const nf = AC.notifications({ problems: { error: 0, warn: 5 }, over: 29, proposal: { status: 'pending', summary: 'A12 duration +20%' }, imports: [{ id: 'a', title: 'XER', detail: '30 activities' }] });
  eq(nf.map(n => n.key), ['warnings', 'proposal', 'import'], 'notifications: warnings, a pending proposal, the import result');
  ok(nf[0].n === 5 && nf[0].over === 29 && nf[0].link.kind === 'problems' && nf[1].link.kind === 'agent' && nf[2].link.kind === 'projects', 'each carries a deep link');
  ok(AC.notifications({ problems: { error: 2, warn: 0 } })[0].sev === 'error' && AC.notifications({ proposal: { status: 'accepted', summary: 's' } }).length === 0, 'errors are red; a decided proposal is no notification');
  ok(AC.notifications({ problems: { error: 0, warn: 5 }, over: 29, dismissed: new Set([nf[0].id]) }).length === 0, 'a dismissed notification stays dismissed until the count changes');
  ok(AC.notifications({ problems: { error: 0, warn: 6 }, over: 29, dismissed: new Set([nf[0].id]) }).length === 1, 'and returns when the numbers change');
  ok(AC.isErrorToast('Not a readable Excel workbook') && AC.isErrorToast('Export to P6: failed') && !AC.isErrorToast('Level · 93 to 107 wd') && !AC.isErrorToast('Saved'), 'error toasts are told from the rest');
  let tl = AC.pushToast([], 'Saved', 1000); tl = AC.pushToast(tl, 'Saved', 1500); tl = AC.pushToast(tl, 'Import failed', 3000);
  ok(tl.length === 2 && tl[0].error && !tl[1].error && AC.pushToast(tl, '  ').length === 2, 'toast history: duplicates in a burst collapse, errors flagged, blanks ignored');
  ok(AC.pushToast(Array.from({ length: 30 }, (_, i) => ({ text: 't' + i, at: i })), 'new', 99999).length === AC.TOASTS_MAX, 'the toast history is capped');
  let burst = [];
  const burstIds = new Set();
  for (let index = 0; index < AC.TOASTS_MAX * 4; index++) {
    burst = AC.pushToast(burst, 'toast ' + index, 1000);
    burstIds.add(burst[0].id);
  }
  ok(burst.length === AC.TOASTS_MAX && burstIds.size === AC.TOASTS_MAX * 4, 'same-millisecond toast keys remain distinct at the cap');
  const s = AC.saveState({ unsaved: 3, updates: ups.concat([{ t: 0, kind: 'export', when: new Date(500) }]), canSave: true, autosave: { at: 800, ok: true, edits: 3 }, lastBackup: 900 });
  ok(s.state === 'dirty' && s.unsaved === 3 && s.lastSaved === 1000 && s.lastExport === 500 && s.canSave && s.lastAuto === 800 && s.lastBackup === 900, 'save state: 3 unsaved edits, the autosave, the last backup, last saved and last export from the feed');
  ok(AC.saveState({ unsaved: 1, autosave: { at: 5, ok: false } }).lastAuto === null && AC.saveState({}).lastBackup === null, 'a failed autosave is not shown as saved; no backup yet');
  ok(AC.saveState({ unsaved: 0 }).state === 'clean' && AC.saveState({}).lastSaved === null, 'clean state, nothing saved yet');
  ok(AC.badgeCount({ running: 1, notes: 2, errorToast: true }) === 4 && AC.badgeCount({}) === 0, 'the bell badge counts running jobs, notifications and a persistent error');
}

// ---------- canvas alignment: F5 maximise = fold the rails and the KPI strip, F5 again restores (SP-04-04) ----------
{
  const st = mem(), p = P.createPanels(st, 'max');
  p.patch('nav', { open: true }); p.patch('bottom', { open: true }); p.patch('header', { kpi: 'open' });
  const apply = (plan) => plan.forEach(([sec, patch]) => p.patch(sec, patch));
  apply(P.toggleMaximise(p.all()));
  ok(!p.get('nav').open && !p.get('insp').open && !p.get('bottom').open && p.get('header').kpi === 'line' && p.get('header').max, 'F5 folds the navigator, inspector, bottom dock and the KPI strip');
  apply(P.toggleMaximise(p.all()));
  ok(p.get('nav').open && !p.get('insp').open && p.get('bottom').open && p.get('header').kpi === 'open' && p.get('header').max === null, 'F5 again restores exactly what was open');
  apply(P.toggleMaximise(p.all()));
  ok(P.createPanels(st, 'max').get('header').max && P.createPanels(st, 'max').get('header').max.nav === true, 'the maximised state survives a reload (so F5 still restores)');
  st.s['airl.ws.panels.v1:bad2'] = '{"header":{"max":{"nav":1,"kpi":"zzz"}}}';
  eq(P.createPanels(st, 'bad2').get('header').max, { nav: true, insp: false, bottom: false, kpi: 'open' }, 'a corrupt maximise record is sanitised');
}

// ---------- canvas alignment: U05 follow the selection and the Gantt cursor date, chord keys, height cycle (SP-UX-05-02, -05) ----------
{
  const st = mem(), p = P.createPanels(st, 'fol');
  eq(p.get('bottom').follow, { row: true, cursor: true }, 'both follow toggles are on by default');
  p.patch('bottom', { follow: { row: false, cursor: 'x' } }); eq(p.get('bottom').follow, { row: false, cursor: true }, 'follow toggles are validated');
  ok(P.createPanels(st, 'fol').get('bottom').follow.row === false, 'and kept per user');
  // the usage on the cursor day, from the same series the histogram draws
  const rl = H.resourceLoad(proj, cpm.usage, cpm.makespan), day = 14;
  const at = H.usageAtDay(rl, day);
  ok(at.length === rl.length && at.every(r => r.use === rl.find(x => x.id === r.id).series[day] && r.over === (r.use > r.cap)), 'usage at the cursor day = the series value, over = above the limit');
  eq(H.usageAtDay(rl, -1), [], 'a cursor left of the project: nothing'); eq(H.usageAtDay(rl, 99999), [], 'right of the project: nothing');
  const worst = H.overloaded(rl);
  ok(worst.every(r => r.over > 0 && r.peak > r.cap) && worst.length === rl.filter(r => r.over > 0).length && worst.length > 0, 'report: resources whose peak is above the limit, with peak / limit / days');
  // keys: Ctrl+J then a number picks a tab, Ctrl+Shift+J cycles the height, Shift+Esc maximises
  const kk = (key, o = {}, ctx) => matchPanelKey({ key, code: o.code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...o }, ctx);
  eq(kk('3', {}, { chord: true }), { do: 'bottom-tab', tab: 'log' }, 'after Ctrl+J, 3 = the third tab');
  eq([kk('1', {}, { chord: true }).tab, kk('7', {}, { chord: true }).tab], ['report', 'notes'], 'Ctrl+J 1..7 keep the board order, Report .. Notes');
  eq([kk('8', {}, { chord: true }).tab, kk('9', {}, { chord: true }).tab, kk('0', {}, { chord: true }).tab], ['pred', 'succ', 'assign'], 'Ctrl+J 8, 9, 0 open the activity-detail tabs');
  eq([kk('D', { code: 'KeyD', altKey: true, shiftKey: true }).tab, kk('F', { code: 'KeyF', altKey: true, shiftKey: true }).tab, kk('A', { code: 'KeyA', altKey: true, shiftKey: true }).tab], ['pred', 'succ', 'assign'], 'Alt+Shift+D / F / A open Predecessors / Successors / Assignments');
  ok(kk('3') === null && kk('x', {}, { chord: true }) === null, 'a bare number does nothing; a letter after the chord is no tab');
  eq(kk('J', { ctrlKey: true, shiftKey: true }), { do: 'bottom-cycle' }, 'Ctrl+Shift+J cycles the dock height');
  eq(kk('Escape', { shiftKey: true }), { do: 'bottom-max' }, 'Shift+Esc maximises or restores the dock');
  ok(kk('Escape') === null, 'plain Esc is not a panel key');
  // height cycle 25 -> 50 -> 75 -> maximise -> 25
  eq(P.nextHeight({ h: 250, max: false }, 1000), { max: false, h: 500 }, '25 % -> 50 %'); eq(P.nextHeight({ h: 500, max: false }, 1000), { max: false, h: 750 }, '50 -> 75');
  eq(P.nextHeight({ h: 750, max: false }, 1000), { max: true }, '75 -> maximise'); eq(P.nextHeight({ h: 750, max: true }, 1000), { max: false, h: 250 }, 'maximised -> 25 %');
  eq(P.nextHeight({ h: 120, max: false }, 1000), { max: false, h: 250 }, 'below 25 % goes to 25 %');
  // reset the dock: height, hidden tabs and the per-view memory
  const q = P.createPanels(mem(), 'rs'); q.patch('bottom', { h: 600, hidden: ['eva'], max: true, follow: { row: false, cursor: false } }); q.patchView('bottom', 'gantt', { tab: 'notes' });
  q.patch('bottom', P.resetBottom(q.get('bottom')));
  ok(q.get('bottom').h === P.DEFAULTS.bottom.h && !q.get('bottom').hidden.length && !q.get('bottom').max && !Object.keys(q.get('bottom').byView).length && q.get('bottom').follow.row, 'Reset dock to default clears height, hidden tabs, per-view memory and the follow toggles');
}

// ---------- canvas alignment: U10 group keys and the last used screen of a group (SP-UX-10-01) ----------
{
  eq(Object.keys(HN.GO_KEYS).sort(), [...HN.MAIN_TABS.filter(t => t !== 'projects'), ...HN.LAB_TABS].sort(), 'every screen has a go-to key');
  eq([HN.GO_KEYS.dash, HN.GO_KEYS.gantt, HN.GO_KEYS.data, HN.GO_KEYS.agent, HN.GO_KEYS.models], ['D', 'G', 'T', 'A', 'M'], 'the board keys: G D Dashboard, G G Gantt, G T Data, G A Agent, G M Models');
  ok(new Set(Object.values(HN.GO_KEYS)).size === Object.keys(HN.GO_KEYS).length, 'go-to keys are unique');
  eq([HN.goTab('d'), HN.goTab('G'), HN.goTab('z')], ['dash', 'gantt', null], 'the letter after G finds the screen (any case)');
  // ADR 0009: the numbers follow the nine visible groups
  eq(HN.groupByNumber(1), 'home', 'Alt+Shift+1 = the first group, Home'); eq(HN.groupByNumber(2), 'plan', 'the second is Plan'); eq(HN.groupByNumber(4), 'analyse', 'the fourth'); eq(HN.groupByNumber(5), 'report', 'the fifth'); eq(HN.groupByNumber(6), 'assist', 'the sixth is Assist'); eq(HN.groupByNumber(8), 'community', 'the eighth is Community'); eq(HN.groupByNumber(9), 'teams', 'the ninth is Teams'); eq(HN.groupByNumber(10), 'learn', 'Alt+Shift+0 = the tenth, Learn'); eq(HN.groupByNumber(11), null, 'no eleventh');
  eq(layoutPatch('today').ribbon.collapsed, false, 'Today leaves the ribbon open');
  eq(layoutPatch('planner').nav.open && layoutPatch('planner').bottom.open && layoutPatch('planner').insp.panes.join(), true && 'props,agent', 'Planner opens the navigator, activity details, Properties and Agent');
  eq(layoutPatch('reviewer').insp.panes, ['props', 'why', 'notes'], 'Reviewer opens Properties, Why and Notes');
  eq(layoutPatch('presenting').insp, { open: false }, 'Presenting closes the right dock');
  eq(layoutPatch('nope'), null, 'an unknown layout does nothing');
  // the built-ins match the mock's PRESETS: Today = labelled ribbon open; the others fold it and leave the toolbar style alone
  eq([layoutPatch('today').ribbon, layoutPatch('planner').ribbon], [{ collapsed: false, icons: false }, { collapsed: true }], 'Today shows the labelled ribbon, Planner only folds it');
  eq([layoutPatch('today').bottom, layoutPatch('reviewer').bottom], [{ open: true, tab: 'pred', max: false }, { open: false }], 'the bottom dock opens on Predecessors, or closes');
  eq(['today', 'planner', 'reviewer', 'presenting'].map(i => [layoutPatch(i).nav.open, layoutPatch(i).bottom.open, layoutPatch(i).ribbon.collapsed, layoutPatch(i).insp.panes || []]),
    [[true, true, false, ['props', 'agent']], [true, true, true, ['props', 'agent']], [false, false, true, ['props', 'why', 'notes']], [false, false, true, []]], 'the four layouts: navigator, bottom, ribbon, panes');
  // custom templates (the current layout saved under a name)
  {
    const all = { ...P.sanitize(null), nav: { open: true, folded: false, tab: 'obs', w: 300 }, bottom: { ...P.DEFAULTS.bottom, open: true, tab: 'status', h: 333 }, insp: { open: true, folded: false, tab: 'why', w: 330, byView: {}, panes: ['props', 'why'], fold: ['props'], pw: { why: 400 } } };
    const snap = LP.snapshot({ panels: all, ribbon: { collapsed: true, icons: true }, tab: 'dash' }), taken = ['Today', 'Planner'];
    eq([snap.tab, snap.ribbon, snap.nav.tab, snap.bottom.tab, snap.bottom.h, snap.insp.panes, snap.insp.fold, snap.insp.pw], ['dash', { collapsed: true, icons: true }, 'obs', 'status', 333, ['props', 'why'], ['props'], { why: 400 }], 'the snapshot holds what is open now');
    const a = LP.saveCustom([], '  My review  ', snap, taken);
    ok(!a.error && a.list.length === 1 && a.list[0].name === 'My review' && a.list[0].id === a.id, 'save trims the name');
    eq([LP.saveCustom(a.list, '   ', snap, taken).error, LP.saveCustom(a.list, 'x'.repeat(41), snap, taken).error, LP.saveCustom(a.list, 'my REVIEW', snap, taken).error, LP.saveCustom(a.list, ' planner ', snap, taken).error], ['empty', 'long', 'dup', 'dup'], 'empty, too long, duplicate (any case) and built-in names are refused with a reason');
    ok(LP.saveCustom(a.list, 'x'.repeat(40), snap, taken).error === '' || !LP.saveCustom(a.list, 'x'.repeat(40), snap, taken).error, '40 characters are fine');
    let full = []; for (let i = 0; i < LP.MAX_CUSTOM; i++) full = LP.saveCustom(full, 'T' + i, snap, taken).list;
    eq([full.length, LP.saveCustom(full, 'one more', snap, taken).error], [LP.MAX_CUSTOM, 'full'], 'a full list refuses one more');
    const pt = layoutPatch(a.id, a.list);
    eq([pt.tab, pt.ribbon, pt.nav, pt.bottom, pt.insp.panes, pt.insp.fold, pt.insp.pw, pt.insp.open], ['dash', { collapsed: true, icons: true }, { open: true, folded: false, tab: 'obs', w: 300 }, { open: true, tab: 'status', h: 333, max: false }, ['props', 'why'], ['props'], { why: 400 }, true], 'a custom template applies the saved panels, ribbon and screen');
    const b = LP.saveCustom(a.list, 'Second', snap, taken), r = LP.renameCustom(b.list, a.id, 'First', taken);
    eq([r.list.map(x => x.name), r.list[0].id], [['First', 'Second'], a.id], 'rename keeps the id');
    eq([LP.renameCustom(b.list, a.id, 'second', taken).error, LP.renameCustom(b.list, a.id, 'MY review', taken).error || ''], ['dup', ''], 'rename: another template name is a duplicate, its own name in another case is fine');
    eq(LP.deleteCustom(b.list, a.id).map(x => x.name), ['Second'], 'delete removes one'); eq(LP.deleteCustom(b.list, 'zz'), b.list, 'an unknown id changes nothing');
    const st = mem(); LP.writeCustom(st, b.list);
    eq(LP.readCustom(st), b.list, 'stored per browser and read back');
    st.s[LP.KEY] = '[{"id":"c1","name":"ok","tab":"gantt","nav":{"open":1,"w":"x"},"bottom":{"tab":"zzz"},"insp":{"panes":["bogus"]},"ribbon":5},{"id":"c1","name":"dup"},{"name":""},7]';
    const bad = LP.readCustom(st); ok(bad.length === 1 && bad[0].nav.w === P.DEFAULTS.nav.w && bad[0].bottom.tab === 'report' && bad[0].insp.panes.join() === 'props', 'corrupt storage is cleaned field by field');
    st.s[LP.KEY] = '{not json'; eq(LP.readCustom(st), [], 'unparseable storage gives an empty list'); eq(LP.readCustom(null), [], 'no storage gives an empty list');
    LP.writeCustom({ setItem() { throw new Error('blocked'); } }, b.list); ok(true, 'blocked storage does not throw');
  }
  eq(HN.groupPick('schedule', 'projects', {}), { g: 'schedule', tab: 'gantt' }, 'a group click leaves Plan and opens Gantt');
  eq(HN.groupPick('schedule', 'sim', {}), { g: 'schedule', tab: 'sim' }, 'a group click stays when that group is already open');
  eq(HN.groupPick('plan', 'gantt', { plan: 'data' }), { g: 'plan', tab: 'data' }, 'a group click returns to the last screen of that group');
  eq(HN.groupPick('assist', 'projects', { assist: 'models' }), { g: 'assist', tab: 'agent' }, 'Assist opens the agent, not the Models settings page remembered earlier');
  eq(HN.groupPick('assist', 'models', {}), { g: 'assist', tab: 'agent' }, 'Assist leaves AI Provider Accounts for the agent');
  eq(HN.groupTarget('assist', { assist: 'models' }), 'agent', 'a remembered Models screen is not where Assist lands');
  eq(HN.groupTarget('plan', {}), 'projects', 'no memory: the first screen of the group');
  eq(HN.groupTarget('plan', { plan: 'data' }), 'data', 'opens the last used screen of the group'); eq(HN.groupTarget('plan', { plan: 'risk' }), 'projects', 'a remembered screen of another group is ignored');
  eq(HN.rememberLast({ plan: 'dash' }, 'timecost'), { plan: 'dash', schedule: 'timecost' }, 'the screen you open is remembered under its group (Resources folded into Schedule, ADR 0009)'); eq(HN.rememberLast({ plan: 'dash' }, 'projects'), { plan: 'projects' }, 'the home is the first screen of Plan');
  const st = mem(), p = P.createPanels(st, 'last'); p.patch('header', { last: { plan: 'data', zz: 'x', analyse: 'bogus' } });
  eq(p.get('header').last, { plan: 'data' }, 'stored last-used screens are validated against the groups');
}

// ---------- canvas alignment: U03 Customize rail, Esc clears the navigator filter, Save current view (SP-UX-03-04) ----------
{
  const c = R.customiseRows({ order: [], hidden: ['cat:plan'], pins: ['F10'] });
  ok(c.rows.length === R.SYSTEM_KEYS.length + 1 && c.rows[c.rows.length - 1].key === 'pin:F10' && c.rows.find(r => r.key === 'cat:plan').hidden, 'Customize rail lists every slot (system slots in order, then pins) and marks the hidden ones');
  ok(c.used === c.rows.filter(r => !r.hidden).length && c.max === R.RAIL_MAX && c.hidden === 1, 'N of 16 used, N hidden');
  eq(R.customiseRows({ order: ['cat:control'], hidden: [], pins: [] }).rows[0].key, 'cat:control', 'a stored order leads');
  ok(R.railFull({ used: 16 }) === true && R.railFull({ used: 15 }) === false, 'the rail is full at 16 slots');
  // saved views: a name for the current view, unique among the user's layouts
  eq(N.nextViewName(['My view', 'My view 2'], 'My view'), 'My view 3', 'a new saved view never reuses a name');
  eq(N.nextViewName([], ''), 'My view', 'blank = the default name'); eq(N.nextViewName(['A'], '  A  '), 'A 2', 'names are trimmed');
}

// ---------- canvas alignment: U04 more Properties rows, @ and # mentions, note authors, tab shortcuts (SP-UX-04-01 .. 04-05) ----------
{
  const rated = { ...proj, resources: proj.resources.map(r => ({ ...r, rate: 10 })) };
  const a7 = rated.activities.find(a => a.id === 'A7'), want = Object.entries(a7.req).reduce((t, [rid, q]) => t + q * 10 * a7.dur, 0);
  ok(I.activityCost(rated, 'A7') === want && want > 0, 'activity cost = units x rate x duration over its resources (A7)');
  ok(I.activityCost(proj, 'A7') === null || proj.resources.some(r => r.rate), 'no rates in the project: no cost row');
  const longer = { ...rated, activities: rated.activities.map(a => (a.id === 'A7' ? { ...a, dur: a.dur + 2 } : a)) };
  eq(I.costRow(longer, rated, 'A7'), { now: I.activityCost(longer, 'A7'), was: want }, 'the cost row carries the value before the last edit');
  eq(I.costRow(rated, rated, 'A7').was, null, 'unchanged: no was value'); ok(I.costRow(proj, null, 'A7') === null || proj.resources.some(r => r.rate), 'nothing to show without rates');
  const fmt = (d) => 'D' + d;
  eq(I.constraintLine({ cstr: { type: 'SNET', day: 3 } }, fmt), 'SNET D3', 'constraint line'); eq(I.constraintLine({ cstr: { type: 'SNET', day: 3 }, cstr2: { type: 'FNLT', day: 9 } }, fmt), 'SNET D3 · FNLT D9', 'two constraints'); eq(I.constraintLine({ cstr: { type: 'ALAP' } }, fmt), 'ALAP', 'no date'); eq(I.constraintLine({}, fmt), '', 'none');
  eq(I.calName({ id: 'wd5', name: '5-day week', week: [1, 1, 1, 1, 1, 0, 0] }), '5-day work week', 'calendar wording: Mon-Fri'); eq(I.calName({ id: 'all7', name: '24/7', week: [1, 1, 1, 1, 1, 1, 1] }), '7-day', 'calendar wording: every day'); eq(I.calName({ id: 'x', name: '24/7', week: [1, 1, 1, 1, 1, 0, 0] }), '24/7', 'a name that does not fit its days stays'); eq(I.calName({ id: 's', name: 'Shift 6 days', week: [1, 1, 1, 1, 1, 1, 0] }), 'Shift 6 days', 'other calendars keep their name'); eq(I.calName(null), '', 'no calendar');
  // typing # or @ offers activities or people
  const people = ['Ana Cruz', 'Budi Santoso'];
  const g1 = I.suggest('check #A1', 9, proj, people);
  ok(g1 && g1.trigger === '#' && g1.query === 'A1' && g1.items.length && g1.items.every(x => x.kind === 'act' && (x.id.toLowerCase().includes('a1') || x.label.toLowerCase().includes('a1'))), '# lists activities matching the text');
  const g2 = I.suggest('ask @bu', 7, proj, people);
  eq([g2.trigger, g2.query, g2.items.map(x => x.label)], ['@', 'bu', ['Budi Santoso']], '@ lists people');
  ok(I.suggest('plain text', 5, proj, people) === null && I.suggest('mail a@b.com', 12, proj, people) === null, 'no trigger, no list (an e-mail address is not a mention)');
  const ap = I.applySuggestion('check #A1', g1, g1.items[0]);
  ok(/^check #\S+ $/.test(ap.text) && ap.caret === ap.text.length, '# inserts the chip token and a space');
  eq(I.applySuggestion('ask @bu', g2, g2.items[0]).text, 'ask @"Budi Santoso" ', '@ inserts a quoted name');
  const m2 = I.mentions('ask @"Budi Santoso" about #A12', proj, people);
  eq(m2.filter(x => x.t === 'person').map(x => x.v), ['Budi Santoso'], '@ mentions render as person chips'); ok(m2.some(x => x.t === 'chip' && x.v === 'A12'), 'with the # chips');
  // author initials
  const e1 = I.addNote(null, 'A7', 'x', 5, 'Ana Cruz');
  eq([I.notesOf(e1, 'A7')[0].by, I.initialsOf('Ana Cruz'), I.initialsOf('local'), I.initialsOf('')], ['Ana Cruz', 'AC', 'ME', '?'], 'a note keeps its author; initials for the avatar');
  ok(I.notesOf(I.addNote(null, 'A7', 'x', 5), 'A7')[0].by === undefined, 'an old note without author still reads');
  // empty state: the agent step and the report
  eq(I.nextSteps({ problems: 2 }).map(x => x.key), ['select', 'problems', 'agent'], 'the Review warnings step stays; Ask the agent closes the list');
  eq(matchPanelKey({ key: 'l', code: 'KeyL', ctrlKey: true, altKey: true, shiftKey: false }), { do: 'insp-tab', tab: 'loading' }, 'Ctrl+Alt+L opens the Loading tab of the inspector');
  ok(matchPanelKey({ key: '1', code: 'Digit1', ctrlKey: true, altKey: true, shiftKey: false }) === null, 'Ctrl+Alt+digit stays the window host\'s');
  eq(P.INSP_KEYS, { P: 'props', W: 'why', N: 'notes', A: 'agent', L: 'loading' }, 'inspector tab keys Ctrl+Alt+P / W / N / A / L');
}

// ---------- canvas alignment: U11 jobs with a progress toast and Cancel, error Details / Retry, stack fold, proposal buttons (SP-UX-11-01 .. 11-05) ----------
{
  let t = 1000;
  const jobs = createJobs(() => t);
  let cancelled = 0;
  jobs.start({ id: 'level-1', kind: 'level', label: 'Variants', cancel: () => { cancelled++; } });
  eq(jobs.list().map(j => [j.id, j.kind, j.pct, j.cancel]), [['level-1', 'level', null, true]], 'a started job is listed with its Cancel');
  jobs.update('level-1', { pct: 40, label: 'Variant 4 of 10' });
  ok(jobs.list()[0].pct === 40 && jobs.list()[0].label === 'Variant 4 of 10', 'progress updates in place');
  eq(AC.progressToasts(jobs.list(), 1200).length, 0, 'no toast before 300 ms'); eq(AC.progressToasts(jobs.list(), 1300).map(j => j.id), ['level-1'], 'the progress toast shows after 300 ms');
  const run = AC.runningJobs({ mc: null, drag: null, opt: null, workers: 0, jobs: jobs.list() });
  ok(run.length === 1 && run[0].kind === 'level' && run[0].pct === 40 && run[0].cancel === true, 'the activity centre lists the job (Running section) with its percentage');
  jobs.cancel('level-1'); ok(cancelled === 1 && jobs.list()[0].stopping === true, 'Cancel calls the job\'s own cancel and marks it stopping');
  jobs.done('level-1'); eq(jobs.list(), [], 'a finished job leaves the list');
  jobs.start({ id: 'imp', kind: 'import', label: 'plan.xer' }); ok(jobs.list()[0].cancel === false && AC.runningJobs({ jobs: jobs.list() })[0].cancel === false, 'a job that cannot be cancelled shows no Cancel');
  let n = 0; const un = jobs.subscribe(() => n++); jobs.update('imp', { pct: 5 }); jobs.done('imp'); un(); ok(n === 2, 'subscribers hear every change');
  // error toast: Details and Retry
  const ts = createToastDetails();
  function createToastDetails() { const d = new Map(); return { set: (text, x) => d.set(text, x), get: (text) => d.get(text) || null }; }
  ts.set('Level failed', { details: 'no variant could be levelled', retry: () => 1 });
  const m = AC.errorToastModel('Level failed', ts.get('Level failed'));
  ok(m.error && m.details === 'no variant could be levelled' && m.canRetry, 'an error toast offers Details and Retry when it has them');
  eq(AC.errorToastModel('Saved A', null), { error: false, details: '', canRetry: false }, 'an ordinary toast offers neither');
  eq(AC.errorToastModel('Import failed', { details: 'x' }).canRetry, false, 'no retry without an action');
  // stack fold
  eq(AC.stackFold(5, 2), { shown: 2, more: 3 }, '5 earlier toasts: 2 shown, +3 more in the Activity centre'); eq(AC.stackFold(1, 2), { shown: 1, more: 0 }, 'nothing folded');
  // agent proposal buttons: the notification carries the message to decide on
  const nt = AC.notifications({ proposal: { status: 'pending', summary: 'Add 20 %', t: 77 } }).find(x => x.key === 'proposal');
  ok(nt && nt.msgT === 77, 'the proposal notification knows its message (Accept / Reject right in the centre)');
  eq(AC.AUTOSAVE_S, 30, 'autosave interval is shown as 30 s');
}

// ---------- strings ----------
{
  // every literal ws.* key the shell files use is defined (in any ws module), and every dynamic family has all its members
  const { readdirSync } = await import('node:fs');
  const dirs = ['../src/workspace/shell/', '../src/workspace/windows/'], files = [];
  for (const d of dirs) for (const f of readdirSync(new URL(d, import.meta.url))) if (/\.(jsx|js)$/.test(f) && (d.includes('shell') || /^U0[345]Window/.test(f))) files.push(new URL(d + f, import.meta.url));
  const known = new Set(Object.keys((await import('../src/i18n/ws/index.ts')).default.en));
  const missing = [];
  for (const u of files) {
    const src = readFileSync(u, 'utf8'), own = new Set();
    for (const [, name, path] of src.matchAll(/^import (\w+) from '(\.\.\/\.\.\/i18n\/ws\/[\w.]+\.json?)'(?: with \{ type: 'json' \})?;/gm)) if (src.includes('addStrings(' + name + ')')) for (const k of Object.keys((await import(new URL(path, u).href, path.endsWith('.json') ? { with: { type: 'json' } } : undefined)).default.en)) own.add(k);
    for (const m of src.matchAll(/\b(?:tr|t)\('(ws\.[a-z0-9_]+\.[a-z0-9_]*[a-z0-9])'/g)) if (!known.has(m[1]) && !own.has(m[1])) missing.push(m[1] + ' in ' + u.pathname.split('/').pop());
  }
  eq(missing, [], 'every ws.* key used by the shell panels is defined');
  const fam = (prefix, list) => list.filter(k => !known.has(prefix + k));
  eq([...fam('ws.hdr.g_', ['plan', 'rescost', 'analyse', 'control', 'report', 'lab']), ...fam('ws.hdr.h_', [...HN.MAIN_TABS.filter(t => t !== 'projects'), ...HN.LAB_TABS]),
    ...fam('ws.bp.tab_', P.BOTTOM_TABS), ...fam('ws.bp.r_', ['plan', 'finish', 'duration', 'vs_prev', 'vs_cpm', 'activities', 'critical', 'overload', 'problems']),
    ...fam('ws.insp.tab_', P.INSP_TABS), ...fam('ws.insp.err_', ['name', 'name_long', 'dur', 'cal', 'res', 'qty', 'link', 'lag', 'field']), ...fam('ws.nav.tab_', P.NAV_TABS),
    ...fam('ws.act.job_', ['montecarlo', 'rscdrag', 'optimize']), ...fam('ws.act.n_', ['errors', 'warnings', 'proposal', 'stale', 'import']), ...fam('ws.bp.pf_', ['all', 'error', 'warn']),
    ...fam('ws.insp.step_', ['select', 'level', 'problems', 'critical', 'agent'])], [], 'every dynamic string family is complete (groups, hints, tabs, errors, jobs, notifications)');
}
// the ribbon reaches every registry feature: each of the 8 groups lists its categories in the Features submenu; every menuBar entry is a command or submenu row
{
  const { loadFeatures } = await import('./lib-workspace.mjs');
  const { ribbonModel, CAT_GROUP, barOrder, moveBar } = await import('../src/workspace/logic/ribbon.ts');
  const { CATEGORY_IDS } = await import('../src/workspace/registry.js');
  const { buildMenuBar } = await import('../src/workspace/logic/menuBar.ts');
  const feats = (await loadFeatures()).map(x => x.d), features = new Map(feats.map(f => [f.id, f]));
  const t = (k) => k, ctx = { t, features, nameOf: (id) => (features.get(id) ? features.get(id).name : id), role: 'admin', tab: 'gantt', canUndo: true, canRedo: true, windows: [], panels: {} };
  eq(Object.keys(CAT_GROUP).sort(), [...CATEGORY_IDS].sort(), 'every registry category is mapped to a ribbon group');
  const seen = new Set(), rows = new Set();
  for (const g of HN.GROUPS) {
    const m = ribbonModel(g.id, ctx, {});
    m.featItem.rows.forEach(r => seen.add(r.key.slice(2)));
    m.flatMap(c => c.items).forEach(i => (i.rows || []).forEach(r => rows.add(r.key)));
  }
  eq(feats.filter(f => !seen.has(f.id)).map(f => f.id), [], 'every registry feature (F01..F75, U01..U12) is in a Features submenu');
  const direct = new Set(HN.GROUPS.flatMap(g => ribbonModel(g.id, ctx, {}).flatMap(c => c.items.map(i => i.key))));
  const bar = buildMenuBar(ctx).flatMap(g => g.items.map(i => [g.id, i.key]));
  eq(bar.filter(([, k]) => !(rows.has(k) || direct.has(k) || /^(tab:|w:)/.test(k) || (k.startsWith('f:') && seen.has(k.slice(2))))).map(x => x.join(':')), [], 'every menuBar entry is a ribbon command or a row of a ribbon submenu or Features submenu (screens and open windows aside)');
  const wnS = (await import('../src/i18n/ws/whatsnew.json', { with: { type: 'json' } })).default;
  eq(HN.GROUPS.flatMap(g => ribbonModel(g.id, ctx, {}).map(c => c.label)).filter(k => !(k in w2.en) && !(k in wnS.en)), [], 'every ribbon cluster caption has a translation');
  // sub-screens of the open analysis screen sit in the ribbon; the Analyse group lists the assurance flow in one menu
  const { AREAS } = await import('../src/analysis/context.ts');
  const an = ribbonModel('analyse', { ...ctx, tab: 'assurance', sub: { assurance: 'metrics' } }, { assurance: { label: 'Assurance' } });
  const subs = an.find(c => c.id === 'subs');
  eq(subs && subs.items.map(i => i.key), AREAS.assurance.subs.map(x => 'sub:assurance:' + x.key), 'the ribbon lists every sub-screen of the open analysis screen');
  ok(subs && subs.items.filter(i => i.on).map(i => i.key).join() === 'sub:assurance:metrics' && subs.label in w2.en, 'the open sub-screen is marked; the cluster caption has a translation');
  ok(!ribbonModel('schedule', ctx, { gantt: { label: 'Gantt' } }).some(c => c.id === 'subs'), 'a screen without sub-screens gets no cluster');
  const { fuseStrip } = await import('../src/workspace/logic/ribbon.ts');
  const flow = { rows: fuseStrip({ ...ctx, tab: 'assurance', sub: { assurance: 'metrics' } }, { data: { label: 'Data' } }) };
  ok(!an.flatMap(c => c.items).some(i => i.key === 'flow'), 'the Fuse tabs are a visible strip, not a menu of the Analyse group');
  eq(flow.rows.map(r => r.key), ['tab:projects', 'sub:assurance:fuse', 'sub:assurance:cleanse', 'sub:assurance:benchmark', 'sub:risk:acumen', 'sub:timecost:crash', 'tab:dash', 'sub:forensics:compare', 'sub:assurance:metrics', 'tab:data'], 'the assurance flow menu has the ten Acumen Fuse tabs in their order');
  eq(flow.rows.map(r => r.label), ['S1 // Projects', 'S2 // Diagnostics', 'S2 // Logic', 'S2 // Benchmarking', 'S3 // Risk', 'S4 // Acceleration', 'S5 // Dashboard', 'Forensics', 'Metrics', 'Fields'], 'every strip button carries the Acumen Fuse tab name');
  eq(flow.rows.filter(r => r.on).map(r => r.label), ['Metrics'], 'the strip marks the open screen');
  ok(flow.rows[9].tip === 'Fields · Data' && flow.rows[1].tip.startsWith('S2 // Diagnostics · '), 'the tooltip names the SchedMate screen');
  ok(flow.rows.every(r => r.act.do === 'tab' || AREAS[r.act.tab].subs.some(x => x.key === r.act.sub)), 'every flow row opens a real screen');
  // ADR 0009: the toolbar sets follow the nine groups (the Model set beside Schedule); 'risk' is no group any more, so it is dropped as unknown
  eq(barOrder(['analyse', 'nope', 'risk', 'analyse']), ['analyse', 'plan', 'schedule', 'model', 'report', 'assist', 'addins', 'community', 'teams', 'learn', 'edit'], 'toolbar order: unknown dropped, the rest follow, Teams before Learn, Edit last');
  eq(moveBar(['plan', 'schedule'], 'analyse', 'plan', false)[0], 'analyse', 'dragging a toolbar drops it before the target');
  eq(moveBar(barOrder([]), 'edit', 'edit', true), barOrder([]), 'dragging a toolbar onto itself changes nothing');
  const { dropEdge } = await import('../src/workspace/logic/ribbon.ts');
  const box = { left: 200, right: 900, top: 80, bottom: 120 };
  eq(dropEdge({ x: 40, y: 400 }, box, 1200), 'left', 'a toolbar let go on the left edge docks there');
  eq(dropEdge({ x: 1160, y: 400 }, box, 1200), 'right', 'a toolbar let go on the right edge docks there');
  eq(dropEdge({ x: 500, y: 200 }, box, 1200), 'bottom', 'a toolbar let go below the row docks to the bottom');
  eq(dropEdge({ x: 400, y: 100 }, box, 1200), null, 'a toolbar let go on the row stays in the row');
  // Icons mode loses no button: every command of the Ribbon mode (each group, any screen) is on some toolbar
  for (const tab of ['gantt', 'assurance', 'dash']) {
    const c2 = { ...ctx, tab }, ribbonKeys = new Set(HN.GROUPS.flatMap(g => ribbonModel(g.id, c2, {}).filter(c => c.id !== 'edit').flatMap(c => c.items.map(i => i.key))));
    const iconKeys = new Set([...barOrder([]).filter(id => id !== 'edit').flatMap(id => ribbonModel(id, c2, {}).filter(c => c.id !== 'edit').flatMap(c => c.items.map(i => i.key))), ...ribbonModel('schedule', c2, {}).filter(c => c.id === 'edit').flatMap(c => c.items.map(i => i.key))]);
    eq([...ribbonKeys].filter(k => !iconKeys.has(k)), [], 'icons mode keeps every ribbon command (' + tab + ')');
  }
  const { readRibbon, setRibbon } = await import('../src/workspace/logic/ribbonPref.js');
  const rst = mem();
  setRibbon({ icons: true, order: ['risk'], hidden: ['edit'], off: ['schedule|calc:level'] }, rst);
  setRibbon({ collapsed: true }, rst);
  eq(readRibbon(rst), { collapsed: true, menusHidden: false, icons: true, order: ['risk'], hidden: ['edit'], off: ['schedule|calc:level'], pins: null, edges: {}, maintain: null, peek: false }, 'the icon-toolbar choice survives the next ribbon change');
  setRibbon({ pins: ['calc:level', 5, 'calc:level', 'tab:gantt'] }, rst);
  eq(readRibbon(rst).pins, ['calc:level', 'tab:gantt'], 'pins keep strings only, no duplicates, and survive the next ribbon change');
  setRibbon({ pins: Array.from({ length: 12 }, (_, i) => 'x' + i) }, rst);
  eq(readRibbon(rst).pins.length, 8, 'at most 8 pins');
  setRibbon({ pins: [] }, rst);
  eq(readRibbon(rst).pins, [], 'an explicitly empty pin list stays empty (null is the only "never pinned")');
  // Maintain (owner order 10 Oct): one ribbon for every screen. null = the default, off in both modes (audit v2 decision #18: one contextual toolbar row); the toolbars come from the one ribbon model.
  const { maintainOn, toolbarBars, ribbonGroup } = await import('../src/workspace/logic/ribbon.ts');
  ok(!maintainOn({ icons: false, maintain: null }) && !maintainOn({ icons: true, maintain: null }) && maintainOn({ icons: true, maintain: true }) && !maintainOn({ icons: false, maintain: false }), 'Maintain defaults off in both modes (decision #18); an explicit choice wins');
  setRibbon({ maintain: false }, rst); setRibbon({ collapsed: false }, rst);
  eq(readRibbon(rst).maintain, false, 'the Maintain choice persists and survives the next ribbon change');
  setRibbon({ maintain: 'yes' }, rst);
  eq(readRibbon(rst).maintain, null, 'anything but true / false means "the mode default"');
  const mAll = (tab, g) => toolbarBars(g || 'plan', { ...ctx, tab }, {}, true).map(b => b.id);
  eq(mAll('gantt'), mAll('dash'), 'Maintain: the same toolbars on every screen');
  eq(mAll('gantt', 'plan'), mAll('gantt', 'analyse'), 'Maintain: the open group does not change the toolbars');
  // the Model set is a toolbar set beside Schedule (ADR 0009): it sorts with Schedule
  const mIds = mAll('gantt'), gi = (id) => (id === 'edit' ? HN.GROUPS.findIndex(g => g.id === 'schedule') : HN.GROUPS.findIndex(g => g.id === HN.canonGroup(id.split('.')[0])));
  ok(mIds.every((id, i) => !i || gi(mIds[i - 1]) <= gi(id)) && new Set(mIds).size === mIds.length && mIds.filter(id => id === 'edit').length === 1, 'Maintain: groups in the fixed order (Plan, Schedule, Resources, ...), no duplicate toolbar, one Edit');
  ok(toolbarBars('plan', ctx, {}, true).find(b => b.id === 'edit').c.items.some(i => i.key === 'cmd:insert-row'), 'Maintain: the Edit toolbar is the Schedule one (insert / delete rows, link)');
  eq(toolbarBars('schedule', ctx, {}, false).map(b => b.id), ribbonModel('schedule', ctx, {}).map(c => (c.id === 'edit' ? 'edit' : 'schedule.' + c.id)), 'Maintain off: the ribbon as before, the clusters of the active group only');
  { const keys = new Set(toolbarBars('plan', ctx, {}, true).flatMap(b => b.c.items.map(i => i.key))), want = HN.GROUPS.flatMap(g => ribbonModel(g.id, ctx, {}).filter(c => c.id !== 'edit').flatMap(c => c.items.map(i => i.key)));
    eq(want.filter(k => !keys.has(k)), [], 'Maintain keeps every command of every group'); }
  // ADR 0009 / NAV-004: no Fuse group any more; its toolbars come from styleBars while Guided review is on (test-style-bars, test-nav-ia)
  ok(!HN.BAR_GROUPS.some(g => g.id === 'fuse') && toolbarBars('analyse', { ...ctx, guided: true }, {}, false).every(b => !b.id.startsWith('fuse.')), 'no Fuse group: the generic toolbars never carry the Fuse style ones');
  eq(ribbonGroup({ state: { ribbonGrp: { g: 'report', tab: 'gantt' }, tab: 'gantt' } }), 'report', 'the group picked on the tab row still marks the open group');
  { const { guidedActive, fuseFlowTab } = await import('../src/workspace/logic/ribbon.ts');
    ok(fuseFlowTab('projects') && fuseFlowTab('forensics') && !fuseFlowTab('gantt'), 'Fuse flow targets are the strip tabs only');
    ok(guidedActive({ fuseMode: true, tab: 'projects' }) && !guidedActive({ fuseMode: true, tab: 'gantt' }) && !guidedActive({ tab: 'projects' }), 'Guided review is active only in fuseMode on a flow tab');
    // R2 (the header never lies): guided keeps the group of the open screen
    eq(ribbonGroup({ state: { fuseMode: true, tab: 'projects' } }), 'plan', 'Guided review on Projects marks Plan, its true group');
    eq(ribbonGroup({ state: { fuseMode: true, tab: 'assurance' } }), 'analyse', 'and on a health screen, Analyse');
    eq(ribbonGroup({ state: { fuseMode: true, tab: 'gantt' } }), 'schedule', 'leaving the flow falls back to the tab group'); }
  const QP = await import('../src/workspace/logic/quickPins.ts');
  const cat = QP.pinCatalog(ctx, { gantt: { label: 'Gantt' } });
  ok(QP.DEFAULT_PINS.filter(k => cat.has(k)).length >= 3, 'at least three default pins are real ribbon commands');
  ok(!cat.has('undo') && ![...cat.keys()].some(k => k.startsWith('m:') || k.startsWith('sub:')), 'special items, submenus and sub-screens are not pinnable');
  eq(QP.togglePin(['a'], 'b'), ['a', 'b'], 'toggle adds');
  eq(QP.togglePin(['a', 'b'], 'a'), ['b'], 'toggle removes');
  eq(QP.togglePin(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], 'i').length, 8, 'toggle will not pass the cap');
  eq(QP.movePin(['a', 'x', 'b'], 'b', -1, k => k !== 'x'), ['b', 'x', 'a'], 'move steps over a pin that is not drawn');
  eq(QP.movePin(['a', 'b'], 'a', -1), ['a', 'b'], 'move at the edge changes nothing');
}
ok(Object.keys(w2.en).sort().join('|') === Object.keys(w2.id).sort().join('|'), 'w2 en and id carry the same keys');

console.log('test-ws-w2: ' + n + ' checks passed');

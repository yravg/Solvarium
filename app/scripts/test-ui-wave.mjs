// UI wave (Track 4): UI-001 right actions + dated breadcrumb, UI-003 right views, UI-004 / WS-002 tenant tab set and workspace home, WS-001 address field,
// WS-003 project page columns, TLC-006 chart editor, REC-034 compare overlay, DRG-004 public drag tool. Pure logic and source wiring, node.
// Usage: node scripts/test-ui-wave.mjs
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import * as L from '../src/workspace/logic/lob.js';
import * as ED from '../src/workspace/logic/lobEdit.ts';
import * as T from '../src/workspace/logic/tenantConfig.ts';
import * as S from '../src/workspace/logic/schedulePage.ts';
import * as R from '../src/workspace/logic/rightViews.ts';
import * as H from '../src/workspace/logic/headerNav.js';
import * as D from '../src/workspace/logic/publicDrag.ts';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const src = (p) => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8');
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

console.log('TLC-006 chart editor');
{
  const { project, ext } = L.lobDemo();
  const cpm = E.solveCPM(project), setup = L.setupOf(ext);
  const model = L.lobModel(project, cpm, setup, ext);
  const seg = model.segments.find(s => s.id === 'L1'); // Earthworks 0 -> 800
  eq(ED.moveSeg(seg, 'end', 950, { min: 0, max: 3000 }), { xs: 0, xf: 950 }, 'drag the end handle: the finish location moves');
  eq(ED.moveSeg(seg, 'start', 100, { min: 0, max: 3000 }), { xs: 100, xf: 800 }, 'drag the start handle: the start location moves');
  eq(ED.moveSeg(seg, 'body', 300, { min: 0, max: 3000 }), { xs: 300, xf: 1100 }, 'drag the body: both ends move, the length stays');
  eq(ED.moveSeg(seg, 'body', 2900, { min: 0, max: 3000 }), { xs: 2200, xf: 3000 }, 'a body drag stops at the axis end and keeps its length');
  eq(ED.moveSeg(seg, 'end', 9999, { min: 0, max: 3000 }), { xs: 0, xf: 3000 }, 'a handle stops at the axis');
  const f2 = ED.fieldsWith(ext.F72.fields, setup, 'L1', { xs: 10, xf: 20 });
  ok(f2.xs.values.L1 === 10 && f2.xf.values.L1 === 20 && ext.F72.fields.xs.values.L1 === 0, 'the location fields get the new values, the old record is not mutated');
  const e2 = { F72: { ...ext.F72, fields: f2 } };
  const m2 = L.lobModel(project, cpm, L.setupOf(e2), e2);
  ok(m2.segments.find(s => s.id === 'L1').x2 === 20, 'the chart reads the edited location');
  // time never comes from a drag: the schedule dates are unchanged
  ok(m2.segments.find(s => s.id === 'L1').t1 === seg.t1 && m2.segments.find(s => s.id === 'L1').t2 === seg.t2, 'a location drag does not touch the dates');
  // pixels to location
  const scene = L.lobScene(model, { width: 900, height: 560 });
  const x = scene.X(1500);
  ok(Math.abs(ED.locAt(scene, model.axis, x) - 1500) < 1e-6 && ED.locAt(scene, model.axis, -50) === model.axis.xmin, 'pixel to location and back; outside the plot clamps');
  ok(ED.snap(1234.56, 10) === 1230 && ED.snap(7, 0) === 7, 'snap to a step');

  // decoupled activities (blocks on the chart that are not schedule activities)
  let free = ED.addFree([], { name: 'Scaffold', x1: 500, x2: 900, t1: 5, t2: 15, series: 'Temp' });
  ok(free.length === 1 && free[0].id && free[0].name === 'Scaffold' && free[0].t2 === 15, 'add a decoupled block');
  eq(ED.addFree(free, { name: '', x1: 'a', x2: 1, t1: 0, t2: 3 }), free, 'a block with no usable numbers is refused');
  eq(ED.addFree(free, { name: 'Back', x1: 0, x2: 1, t1: 9, t2: 3 }).length, 2, 'dates given backwards are put in order');
  ok(ED.addFree(free, { name: 'Back', x1: 0, x2: 1, t1: 9, t2: 3 })[1].t1 === 3, 'ordered');
  free = ED.patchFree(free, free[0].id, { x1: 600, t1: 6 });
  ok(free[0].x1 === 600 && free[0].t1 === 6, 'edit a decoupled block');
  const e3 = { F72: { ...ext.F72, free } };
  const s3 = L.setupOf(e3), m3 = L.lobModel(project, cpm, s3, e3);
  const fs = m3.segments.find(s => s.free);
  ok(fs && fs.x1 === 600 && fs.t1 === 6 && fs.id === 'free:' + free[0].id, 'the chart draws the decoupled block');
  ok(m3.total === model.total, 'a decoupled block is not a schedule activity (the count of activities stays)');
  ok(!m3.unplaced.includes(free[0].id), 'it is not listed as unplaced');
  const sc3 = L.lobScene(m3, { width: 900, height: 560 });
  ok(sc3.lines.some(l => l.kind === 'free' && l.id === 'seg-free:' + free[0].id), 'the scene carries it as its own line kind');
  eq(ED.removeFree(free, free[0].id), [], 'remove a decoupled block');
  eq(L.setupOf({ F72: { free: [{ id: 'a', x1: 1, x2: 2, t1: 0, t2: 4, name: 'ok' }, { id: 'b' }, null] } }).free.length, 1, 'stored junk is dropped');
  // editor sections
  eq(ED.EDITOR_TABS, ['activities', 'paths', 'locations'], 'Activities, Paths, Locations');
  const pr = ED.pathRows(m3);
  ok(pr.length === m3.series.length && pr.every(r => r.color && r.line && r.count >= 0), 'Paths lists the series with colour, line form and the number of blocks');
  const lr = ED.locationRows(L.setupOf(ext));
  ok(lr.points.length === 3 && Array.isArray(lr.zones) && Array.isArray(lr.refs), 'Locations lists points, zones and reference lines');
  const ar = ED.activityRows(m3);
  ok(ar.some(r => r.free) && ar.some(r => !r.free) && ar.every(r => r.x1 != null), 'Activities lists schedule blocks and decoupled ones');
}

console.log('REC-034 compare overlay');
{
  const { project, ext } = L.lobDemo();
  const cpm = E.solveCPM(project), setup = L.setupOf(ext);
  const other = { ...project, activities: project.activities.map(a => (a.id === 'L2' ? { ...a, dur: a.dur + 80 } : a)) };
  const oc = E.solveCPM(other);
  const g = ED.ghostSegments(other, oc, setup, ext);
  ok(g.length === L.lobModel(project, cpm, setup, ext).segments.length && g.every(s => s.ghost === true), 'one ghost per placed block, flagged');
  const model = L.lobModel(project, cpm, setup, ext, { ghost: g });
  ok(model.ghost.length === g.length && model.segments.every(s => !s.ghost), 'the overlay rides beside the segments, never in them');
  ok(model.clashes.length === L.lobModel(project, cpm, setup, ext).clashes.length, 'the ghost does not create clashes');
  const scene = L.lobScene(model, { width: 900, height: 560 });
  ok(scene.lines.filter(l => l.kind === 'ghost').length === g.length, 'the scene draws the ghost lines');
  const iGhost = scene.lines.findIndex(l => l.kind === 'ghost'), iSeg = scene.lines.findIndex(l => l.kind === 'seg');
  ok(iGhost < iSeg, 'ghost lines are behind the live blocks');
  const d = ED.overlayDelta(model.segments, g);
  ok(d.moved >= 1 && d.shifts.some(x => x.id === 'L3' && x.finish < 0) && d.finish < 0, 'delta: how many blocks moved and the finish shift (' + d.finish + ' d)');
  eq(ED.overlayDelta(model.segments, ED.ghostSegments(project, cpm, setup, ext)).moved, 0, 'the same schedule moves nothing');
  const base = { byId: Object.fromEntries(project.activities.map(a => [a.id, { S: 0, F: a.dur }])) };
  ok(ED.ghostFromBaseline(project, base, setup, ext).every(s => s.ghost), 'the change baseline (Gantt) can be the overlay too');
  eq(ED.overlayChoices([{ id: 's1', name: 'A' }, { id: 's2', name: 'B' }], { hasBaseline: true }).map(c => c.key), ['none', 'baseline', 's1', 's2'], 'choices: none, baseline, then every scenario');
  eq(ED.overlayChoices([], { hasBaseline: false }).map(c => c.key), ['none'], 'nothing to compare with: only None');
}

console.log('UI-001 chrome');
{
  eq(H.RIGHT_ACTIONS, ['changes', 'clone'], 'rail actions: Changes, Clone schedule; Agent and Panes are rail buttons, Share stays on the title row');
  ok(H.crumbLabel({ label: 'Update 2', cutoff_date: '2024-08-12' }) === 'Update 2 / 2024-08-12', 'breadcrumb segment: name / data date');
  ok(H.crumbLabel({ name: 'Fast', dataDate: '2024-09-01' }) === 'Fast / 2024-09-01' && H.crumbLabel({ name: 'Fast' }) === 'Fast', 'scenario segment likewise; no date, no slash');
  const q = src('workspace/quick/QuickStrip.jsx');
  ok(q.includes('crumbLabel') && q.includes('scheduleSwitcher'), 'the quick strip renders the dated breadcrumb and the combined schedule menu');
  const vers = [{ id: 'c1', label: 'Update 1', cutoff_date: '2024-07-15' }, { id: 'c2', label: 'Update 2', cutoff_date: '2024-08-12' }];
  const scs = [{ id: 's1', name: 'Fast', creator: 'agent' }, { id: 's2', name: 'Slow', creator: 'user' }];
  const both = H.scheduleSwitcher({ versions: vers, versionId: 'c2', baselineId: 'c1', scenarios: scs, scenarioId: 's1' });
  eq(both.filter(x => x.type === 'head').map(x => x.id), ['versions', 'scenarios'], 'one menu: versions, then scenarios');
  eq(both.filter(x => x.kind === 'version').map(x => x.on), [false, false], 'a scenario on screen leaves no version ticked');
  ok(both.find(x => x.key === 'vc1').baseline && both.find(x => x.key === 'ss1').on && both.some(x => x.kind === 'base'), 'baseline mark, the active scenario, and the way back to this schedule');
  eq(H.scheduleSwitcher({ versions: vers, versionId: 'c2', baselineId: 'c1' }).filter(x => x.type === 'item').map(x => x.on), [false, true], 'no scenarios: the open version is ticked, no way-back row');
  eq(H.scheduleSwitcher({ scenarios: scs }).filter(x => x.kind === 'scenario').map(x => x.key), ['ss1', 'ss2'], 'scenarios alone still list (SCN-002)');
}

console.log('UI-003 right views');
{
  eq(R.RIGHT_VIEWS.map(v => v.key), ['timeloc', 'combined', 'evaluation', 'summary', 'progress', 'poap', 'map'], 'seven views, PRD order');
  eq(R.RIGHT_VIEWS.filter(v => !v.id).map(v => v.key), ['poap'], 'only POAP has no window: the PRD never says what it shows');
  const combined = R.RIGHT_VIEWS.find(v => v.key === 'combined'), map = R.RIGHT_VIEWS.find(v => v.key === 'map');
  ok(combined.id === 'F72' && combined.props.view === 'combined' && map.id === 'F72' && map.props.view === 'map', 'Combined and Map are views of the F72 window');
  eq(R.viewOf({ id: 'F72', props: { view: 'map' } }), 'map', 'which view a window shows');
  eq(R.viewOf({ id: 'F72', props: {} }), 'timeloc', 'F72 alone is the time-location chart');
  eq(R.viewOf({ id: 'F10' }), 'summary', 'other windows map by id');
  eq(R.viewOf({ id: 'F01' }), null, 'not a right view');
}

console.log('UI-004 / WS-002 tenant set and workspace home');
{
  const st = mem();
  const c0 = T.readTenant(st, 'org1');
  eq(c0.hidden, [], 'default: nothing hidden'); eq(c0.checks, 'default', 'default: the app own name'); eq(c0.optimize, true, 'optimize on'); eq(c0.alerts, true, 'alerts on');
  T.saveTenant(st, 'org1', { hidden: ['risk', 'projects', 'gantt', 'nope'], checks: 'dcma', optimize: false, sections: ['wiki', 'bogus'] });
  const c1 = T.readTenant(st, 'org1');
  eq(c1.hidden, ['risk'], 'Projects and Gantt cannot be hidden, unknown names are dropped');
  ok(c1.checks === 'dcma' && c1.optimize === false, 'checks name and optimize saved');
  eq(c1.sections, ['wiki'], 'sections hidden');
  eq(T.readTenant(st, 'org2').hidden, [], 'another tenant has its own set');
  ok(T.visibleTab(c1, 'risk') === false && T.visibleTab(c1, 'gantt') === true, 'visibleTab');
  eq(T.readTenant({ getItem: () => '{bad' }, 'x').hidden, [], 'junk in storage falls back to the default');
  ok(T.checksName(c1) === 'DCMA Checks' && T.checksName({ checks: 'health' }) === 'Health Checks' && T.checksName(c0, 'Assurance') === 'Assurance', 'DCMA, Health or the own name');
  ok(T.ALERTS_FEATURE === 'F76', 'Alerts is the F76 window');
  const secs = T.homeSections(c1);
  eq(secs.map(s => s.id), ['projects', 'bookmarks', 'tlcharts', 'fragnets', 'templates', 'access', 'workflows', 'tags', 'skills', 'wiki', 'tasks'], 'the eleven sections of PRD 5.1, in order');
  ok(secs.find(s => s.id === 'wiki').hidden === true && secs.find(s => s.id === 'projects').hidden === false, 'a hidden section is flagged');
  ok(secs.every(s => s.open && (s.open.feature || s.open.tab)), 'every section opens something that exists');
  ok(T.homeSections({ ...c0, sections: ['projects'] }).find(s => s.id === 'projects').hidden === false, 'Projects can never be hidden');
  const reg = [...src('workspace/logic/tenantConfig.ts').matchAll(/feature: '(F\d+)'/g)].map(m => m[1]);
  ok(reg.every(f => existsSync(new URL('../src/workspace/features/' + f + '.js', import.meta.url)) || existsSync(new URL('../src/workspace/features/' + f + '.ts', import.meta.url))), 'every section feature is registered: ' + reg.join(' '));
  ok(existsSync(new URL('../src/workspace/features/F89.ts', import.meta.url)) && src('workspace/features/F89.ts').includes("'WS-002'"), 'F89 Workspace home exists and names WS-002');
  const app = src('App.jsx');
  ok(app.includes('visibleTab'), 'App filters the header tabs by the tenant set');
}

console.log('WS-001 workspace address');
{
  eq(T.subdomainProblem('acme-co'), null, 'valid label');
  ok(['', 'ab', 'a_b', '-abc', 'abc-', 'x'.repeat(33), 'www', 'API', 'Has Space'].every(s => T.subdomainProblem(s) !== null || s === ''), 'invalid: short, odd characters, edge hyphens, long, reserved');
  eq(T.subdomainProblem(''), null, 'empty clears the address');
  ok(T.workspaceHost('acme', 'schedmate.app') === 'acme.schedmate.app' && T.workspaceHost('', 'x.app') === null && T.workspaceHost('acme', '') === null, 'host of an address');
  const tm = src('state/team.ts') + src('workspace/windows/F89Window.tsx');
  ok(tm.includes('/subdomain') && tm.includes('f89-addr') && tm.includes('subdomainProblem'), 'the Workspace home has the address field, checks it and calls the API route');
  ok(existsSync(new URL('../../deploy/caddy/Caddyfile.tenants', import.meta.url)), 'the deploy kit carries the wildcard site (not live)');
}

console.log('WS-003 project page');
{
  const row = { code: 'P1', cutoffs: [
    { id: 1, ver: 1, label: 'Update 1', cutoff_date: '2024-07-15' },
    { id: 2, ver: 2, label: 'Update 2', cutoff_date: '2024-07-22', from: { id: 1, label: 'Update 1' }, fromHash: 'aaaa0000' },
    { id: 3, ver: 3, label: 'Update 3', cutoff_date: '2024-07-29', from: { id: 1, label: 'Update 1' }, fromHash: 'bbbb1111' },
  ] };
  const rows = S.scheduleRows(row, { openCid: 1, hashes: { 1: 'bbbb1111' }, bookmarks: [{ id: 'b1', name: 'x', view: { project: 'P1', version: 'Update 2' } }, { id: 'b2', name: 'y', view: { project: 'P1', version: 'Update 2' } }, { id: 'b3', name: 'z', view: { project: 'P9', version: 'Update 2' } }] });
  const by = Object.fromEntries(rows.filter(r => r.kind === 'schedule').map(r => [r.id, r]));
  eq([by[1].type, by[2].type, by[3].type], ['uploaded', 'cloned', 'cloned'], 'Type: Uploaded or Cloned');
  eq([by[1].outdated, by[2].outdated, by[3].outdated], [false, true, false], 'Outdated: the source changed since the clone was made');
  eq([by[1].bookmarks, by[2].bookmarks, by[3].bookmarks], [0, 2, 0], 'Bookmarks: saved views of that schedule in this project');
  eq(S.COLUMNS, ['actions', 'name', 'date', 'type', 'editors', 'last', 'baseline', 'outdated', 'bookmarks'], 'the columns of PRD 5.1, in order');
  eq(S.derivedPanel(rows, 1).map(r => r.id), [3, 2], 'Derived schedules of the selected one, newest first');
  eq(S.derivedPanel(rows, 3), [], 'none derived: the panel says so');
  const f = src('workspace/windows/F05Window.tsx');
  ok(f.includes('ws.ui6.col_type') && f.includes('ws.ui6.col_outdated') && f.includes('ws.ui6.col_bookmarks') && f.includes('f05-add-schedule') && f.includes('f05-upload') && f.includes('f05-derived'), 'F05 shows the columns, Add schedule, Upload schedule and the Derived panel');
  const st = src('projects/store.ts');
  ok(st.includes('fromHash'), 'a clone stores the hash of its source');
}

console.log('DRG-004 public drag tool');
{
  const p = E.buildConstruction();
  const out = D.dragRows(E, p, 'cpm');
  ok(out.rows.length > 5 && out.rows[0].drag >= out.rows[out.rows.length - 1].drag && out.makespan > 0, 'drag table, largest first (' + out.rows.length + ' rows)');
  ok(D.dragCsv(out.rows).split('\n')[0] === 'id,name,duration,drag,critical' && D.dragCsv(out.rows).split('\n').length === out.rows.length + 1, 'CSV export');
  ok(D.dragCsv([{ id: 'a', name: 'x, "y"', dur: 1, drag: 2, critical: true }]).includes('"x, ""y"""'), 'CSV quotes');
  ok(D.NO_UPLOAD.length >= 3, 'the page states its promise');
  const page = src('landing/DragPage.jsx') + src('workspace/logic/publicDrag.ts');
  ok(!/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|navigator\.sendBeacon/.test(page), 'the page cannot send the file anywhere (no network call in its code)');
  ok(page.includes('readSchedule') && page.includes('FileReader') || page.includes('arrayBuffer'), 'the file is read in the browser');
  const m = src('main.jsx');
  ok(m.includes('/drag') && m.includes("import('./landing/DragPage.jsx')"), 'main.jsx serves /drag, lazily');
}

console.log('ui-wave: ' + n + ' checks passed');

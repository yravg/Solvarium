// Audit v2 W1 navigation (AUD2-A1..A6, D5, D6), pure logic: the hash names the screens by their labels and keeps the old names (A5),
// sub-screen and group names route to a real screen (A3 / A4 / D6), an unknown name is one 404 screen with no toast (A3), a link to a demo
// project that this browser has not cloned yet still opens it (A2), leaving Risk closes the Monte Carlo window (A6), the palette knows the
// planner words (D5) and the Risk menu reaches Weather windows (D6). The browser half: scripts/test-aud2-nav-ui.mjs.
// Run: node scripts/test-aud2-nav.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; };
globalThis.localStorage = memStore();

const U = await import('../src/state/viewUrl.js');
console.log('A5 hash names follow the labels, old names stay');
{
  const { resolveTab, hashName, TABS } = U;
  eq(['dash', 'valid', 'sim', 'how', 'drag', 'assurance', 'forensics', 'risk', 'timecost'].map(hashName),
    ['dashboard', 'validation', 'simulate', 'how-it-works', 'solvadrag', 'solvahealth', 'solvaforensic', 'solvarisk', 'solvacost'], 'the hash names the screen as its label does');
  for (const k of TABS) { eq(resolveTab(hashName(k)), { tab: k }, 'new name ' + hashName(k) + ' opens ' + k); eq(resolveTab(k), { tab: k }, 'old name ' + k + ' still opens it'); }
  eq(['schedule', 'resources', 'analyse', 'assist', 'plan', 'report'].map(t => resolveTab(t).tab), ['gantt', 'timecost', 'assurance', 'agent', 'projects', 'reports'], 'a header group name opens the first screen of the group');
}
console.log('A3 / A4 / D6 sub-screens route, unknown is one 404');
{
  const { resolveTab } = U;
  eq(resolveTab('portfolio'), { tab: 'projects', sub: 'portfolio' }, 'portfolio = Projects > Portfolio');
  eq(resolveTab('weather'), { tab: 'risk', sub: 'weather' }, 'weather = Risk > Weather windows');
  eq(resolveTab('network'), { tab: 'timecost', sub: 'network' }, 'network = Time-cost > Network');
  eq(resolveTab('compare'), { tab: 'forensics', sub: 'compare' }, 'compare = Forensics > Compare');
  eq(resolveTab('TIA'), { tab: 'forensics', sub: 'tia' }, 'tia = Forensics > TIA (any case)');
  eq(resolveTab('xyz'), { tab: 'notfound', unknown: true }, 'an unknown name is the 404 screen, not the Gantt');
}
console.log('UI-002 mixin: apply, write, 404, demo link');
{
  const { viewUrlActions: A } = U;
  const calls = [], toasts = [];
  globalThis.window = { location: { hash: '', pathname: '/', search: '', href: 'https://x.test/' }, history: { replaceState: (a, b, u) => calls.push(u) }, addEventListener() {}, removeEventListener() {} };
  const self = { state: { tab: 'gantt', sub: {} }, _custom: null, scenarios: [], toastUndo: (m) => toasts.push(m), setState(s) { const p = typeof s === 'function' ? s(self.state) : s; self.state = { ...self.state, ...p }; } };
  for (const k of Object.keys(A)) self[k] = A[k].bind(self);
  await self.viewUrlApply({ tab: 'xyz' }); await self.viewUrlApply({ tab: 'network' }); await self.viewUrlApply({ tab: 'qqq' });
  eq([self.state.tab, self.state.notFound, toasts.length], ['notfound', 'qqq', 0], 'unknown names land on the one 404 screen, no toast, nothing stacks');
  eq(self.currentView().tab, 'qqq', 'the 404 keeps the typed name in the address');
  await self.viewUrlApply({ tab: 'weather' });
  eq([self.state.tab, self.state.sub.risk, self.state.sub.timecost], ['risk', 'weather', 'network'], 'a sub-screen name sets the tab and its sub-tab');
  self.state = { ...self.state, tab: 'timecost' }; eq(self.currentView().tab, 'solvacost', 'the address uses the new name');
  // A2: a link to the 1km road demo on a browser that has never cloned it opens the demo, then that version
  const opened = []; let rows = [];
  Object.assign(self, { projApi: {}, projLoad: () => Promise.resolve(rows), projOpen: (p, cid) => { opened.push([p.code, cid]); self._custom = { proj: { code: p.code, label: (p.cutoffs.find(c => c.id === cid) || p.cutoffs[0]).label } }; return Promise.resolve(true); },
    wsGuard: (fn) => fn(), projUiSet() {}, projErr(e) { throw e; } });
  self.projApi.createProject = () => { rows = [{ id: 7, kind: 'demo', code: 'SP-ROAD-5', cutoffs: [{ id: 71, label: 'Update 1' }] }]; return Promise.resolve({ id: 7 }); };
  await self.viewUrlApply({ tab: 'gantt', project: 'SP-ROAD-5', version: 'Update 1' });
  ok(opened.length >= 1 && opened.every(o => o[0] === 'SP-ROAD-5') && self._custom.proj.label === 'Update 1', 'a demo code in the link opens that demo and version (' + JSON.stringify(opened) + ')');
  toasts.length = 0; await self.viewUrlApply({ project: 'NOPE-1' });
  ok(toasts.length === 1 && toasts[0].includes('NOPE-1'), 'a project the link names but this browser does not have is said, not dropped silently');
  delete globalThis.window;
}
console.log('R= deep link opens the right window docked, never float');
{
  const { viewUrlActions: A } = U;
  globalThis.window = { location: { hash: '', pathname: '/', search: '', href: 'https://x.test/' }, history: { replaceState: () => {} }, addEventListener() {}, removeEventListener() {} };
  const openCalls = [];
  const self = {
    state: { tab: 'gantt', ws: { groups: [], wins: {} } },
    _custom: null, scenarios: [],
    gtSet() {}, agentSessionOpen() {},
    viewColsKey: () => 'cols',
    wsFeature: (id) => (id === 'F17' ? { id: 'F17', name: 'Resource master table' } : null),
    setState(s) { Object.assign(self.state, typeof s === 'function' ? s(self.state) : s); },
    wsOpen: (...a) => openCalls.push(a),
    wsMin: (...a) => openCalls.push(['wsMin', ...a]),
  };
  for (const k of Object.keys(A)) self[k] = A[k].bind(self);
  await self.viewUrlApply({ tab: 'gantt', right: 'F17' });
  ok(openCalls.some(c => Array.isArray(c) && c[0] === 'F17'), 'the linked F-window opens');
  const opened = openCalls.find(c => c[0] === 'F17' && c.length === 3);
  eq(opened, ['F17', undefined, 'dock-center'], 'a #r= link passes the shared dock mode to wsOpen');
  ok(!openCalls.some(c => c[2] === 'float'), 'no deep link call ever asks for float mode');
  delete globalThis.window;
}
console.log('A1 no tab opens another project');
{
  const shell = readFileSync(new URL('../src/views/analysis/Shell.jsx', import.meta.url), 'utf8');
  ok(!/useEffect\([^)]*openDemo\(\)/.test(shell) && !/SEEDED_TABS/.test(shell), 'the analysis shell never opens a project by itself (wave 8 cold-start seed removed)');
}
console.log('A6 leaving Risk closes Monte Carlo');
{
  const { DID_UPDATE } = await import('../src/state/didUpdate.js');
  const e = DID_UPDATE.find(x => x.id === 'riskMcClose');
  ok(e, 'a didUpdate effect closes it');
  const closed = [], app = { state: { tab: 'gantt' }, wsKeyOf: (id) => (id === 'F66' ? 'k1' : null), wsClose: (id) => closed.push(id) };
  e.run(app, { tab: 'risk' }); e.run({ ...app, state: { tab: 'risk' } }, { tab: 'gantt' }); e.run(app, { tab: 'dash' });
  eq(closed, ['F66'], 'only when the tab leaves Risk');
}
console.log('D5 planner vocabulary in the palette');
{
  const C = await import('../src/workspace/logic/commands.js');
  const views = ['projects', 'dash', 'gantt', 'assurance', 'forensics', 'risk', 'timecost', 'reports'].map(k => ({ key: k, label: k }));
  const features = ['F19', 'F36', 'F66'].map(id => ({ id, name: 'Screen ' + id, state: 'ready', minRole: 'viewer' }));
  const cmds = C.buildCommands({ app: {}, features, views, role: 'planner', projects: [] });
  const top = (q) => (C.searchCommands(cmds, q)[0] || { cmd: {} }).cmd.id;
  const want = {
    tia: 'sub:forensics.tia', 'time impact': 'sub:forensics.tia', fragnet: 'sub:forensics.tia', 'window analysis': 'sub:forensics.windows', 'windows analysis': 'sub:forensics.windows',
    claim: 'sub:forensics.eot', eot: 'sub:forensics.eot', 'extension of time': 'sub:forensics.eot', 'as-built': 'sub:forensics.compare', 'as built': 'sub:forensics.compare',
    'retained logic': 'open:F19', retained: 'open:F19', 'progress override': 'open:F19', oos: 'sub:assurance.quality', 'out-of-sequence': 'sub:assurance.quality', 'out of sequence': 'sub:assurance.quality',
    weather: 'sub:risk.weather', wow: 'sub:risk.weather', 'weather window': 'sub:risk.weather', 'float path': 'critical-path', portfolio: 'sub:projects.portfolio',
  };
  for (const [q, id] of Object.entries(want)) eq(top(q), id, '"' + q + '" -> ' + id);
  // after aud2-forensic merges: the same words land on its screens F110..F113 (fallbacks above until then)
  const NAMES = { F110: 'Calculation options', F111: 'Out-of-sequence progress', F112: 'As-planned vs as-built', F113: 'TIA wizard' };
  const F = ['F19', 'F36', 'F66', 'F110', 'F111', 'F112', 'F113'].map(id => ({ id, name: NAMES[id] || 'Screen ' + id, state: 'ready', minRole: 'viewer' }));
  const cmds2 = C.buildCommands({ app: {}, features: F, views, role: 'planner', projects: [] });
  const top2 = (q) => (C.searchCommands(cmds2, q)[0] || { cmd: {} }).cmd.id;
  const want2 = { 'retained logic': 'open:F110', 'progress override': 'open:F110', 'float path': 'open:F110', oos: 'open:F111', 'out-of-sequence': 'open:F111', 'as-built': 'open:F112',
    tia: 'open:F113', 'time impact': 'open:F113', 'window analysis': 'open:F113', claim: 'open:F113', fragnet: 'open:F113', weather: 'sub:risk.weather', windows: 'view:wm' };
  const hits2 = (q) => C.searchCommands(cmds2, q).map(r => r.cmd.id);
  eq(hits2('longest path').slice(0, 2).join(), 'critical-path,open:F110', 'with F110: "longest path" keeps the critical path first (label words), calculation options second');
  eq(hits2('eot').slice(0, 2).join(), 'sub:forensics.eot,open:F113', 'with F113: "eot" keeps the EoT register first (label word), the TIA wizard second');
  for (const [q, id] of Object.entries(want2)) eq(top2(q), id, 'with F110..F113: "' + q + '" -> ' + id);
  const app = { state: { tab: 'gantt', sub: {} }, setState(s) { const p = typeof s === 'function' ? s(app.state) : s; app.state = { ...app.state, ...p }; } };
  cmds.find(c => c.id === 'sub:risk.weather').run(app);
  eq([app.state.tab, app.state.sub.risk], ['risk', 'weather'], 'the Weather command opens Risk on Weather windows');
}
console.log('D6 Weather windows in the Risk menu');
{
  const MB = await import('../src/workspace/logic/menuBar.js');
  const menu = MB.buildMenuBar({ t: (k) => k, features: new Map(), nameOf: (id) => id, role: 'planner', windows: [], tab: 'gantt' });
  const it = menu.find(g => g.id === 'risk').items.find(i => i.act && i.act.sub === 'weather');
  ok(it && it.act.tab === 'risk', 'Risk menu has a Weather windows entry');
  const { runAct } = await import('../src/workspace/shell/barActions.js');
  const app = { state: { tab: 'gantt', sub: { risk: 'inputs' } }, setState(s) { const p = typeof s === 'function' ? s(app.state) : s; app.state = { ...app.state, ...p }; } };
  runAct(app, it.act);
  eq([app.state.tab, app.state.sub.risk], ['risk', 'weather'], 'and it opens Risk on that sub-tab');
}
console.log('\nOK ' + n + ' checks');

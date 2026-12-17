// PlanLab scenarios cluster (pl-scenarios): SCN, OPT-005/006/008, BLK-006, WS-008/009, UI-002, GEN-004/006/007, GNT-022, IMP-005. Pure logic, node.
// Usage: node scripts/test-ws-pls.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const mem = {}; globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
const p0 = E.buildConstruction();
const cl = (p) => JSON.parse(JSON.stringify({ ...p, calendars: undefined }));
const solve = (p) => E.solveCPM({ ...p, calendars: p0.calendars });

console.log('SCN scenario ops');
{
  const S = await import('../src/workspace/logic/scenarioOps.js');
  const base = cl(p0);
  const m1 = S.scenarioMeta([], { name: 'Fast', creator: 'agent', dataDate: '2024-07-15', parent: null });
  const m2 = S.scenarioMeta([m1], { name: 'Fast' });
  ok(m1.parent === null && m1.creator === 'agent' && m1.dataDate === '2024-07-15' && m1.id && m1.createdAt, 'SCN-001: parent, name, creator, data date, id');
  ok(m2.name === 'Fast 2' && m2.creator === 'user' && S.scenarioMeta([], {}).name === 'Scenario 1', 'unique, defaulted names');
  const sc = cl(p0); sc.activities[3].dur += 4; sc.activities[4].name = 'Renamed'; sc.activities[5].req = { ...sc.activities[5].req, LAB: 9 };
  sc.activities[6].preds = sc.activities[6].preds.map(l => ({ ...l, lag: 2 }));
  sc.activities.push({ id: 'X1', name: 'New', dur: 3, preds: [{ id: sc.activities[2].id, type: 'FS', lag: 0 }], req: {}, cal: 'wd5' });
  const gone = sc.activities.splice(8, 1)[0]; for (const a of sc.activities) a.preds = a.preds.filter(l => l.id !== gone.id); // a scenario holds no dangling link
  const items = S.changeSet(base, sc);
  ok(items.some(i => i.field === 'dur' && i.after === base.activities[3].dur + 4), 'change set: duration');
  ok(items.some(i => i.field === 'name') && items.some(i => i.field === 'req LAB') && items.some(i => i.field.startsWith('lag ')), 'change set: name, resource demand, lag');
  ok(items.some(i => i.id === 'X1' && i.kind === 'added') && items.some(i => i.id === gone.id && i.kind === 'removed'), 'change set: added and removed activity');
  ok(S.changeSet(base, base).length === 0, 'identical = no items');
  const groups = S.groupByActivity(items); ok(groups.length >= 6 && groups.every(g => g.items.every(i => i.id === g.id)), 'grouped by activity');
  const durKey = items.find(i => i.field === 'dur').key;
  const merged = S.applyItems(base, sc, [durKey]);
  eq(S.changeSet(base, merged).map(i => i.key), [durKey], 'SCN-005: accepting one item changes only that item in the parent');
  const all = S.applyItems(base, sc, items.map(i => i.key));
  eq(S.changeSet(all, sc), [], 'merge of every item reproduces the scenario');
  ok(!all.activities.some(a => a.id === gone.id) && all.activities.every(a => a.preds.every(l => all.activities.some(x => x.id === l.id))), 'a removed activity leaves no dangling link');
  ok(all.activities.find(a => a.id === 'X1').preds.length === 1, 'an added activity brings its link');
  const undone = S.applyItems(sc, base, [durKey]);
  ok(undone.activities[3].dur === base.activities[3].dur && undone.activities[4].name === 'Renamed', 'SCN-004: undo of one item leaves the others');
  const rows = S.compareRows([{ name: 'Parent', project: base }, { name: 'Merged', project: merged }, { name: 'Same', project: base }], solve, (p, r) => r.makespan * 100);
  ok(rows[0].delta === 0 && rows[2].delta === 0 && rows[1].delta === rows[1].finish - rows[0].finish && rows[1].delta !== 0, 'SCN-003: finish and delta vs the first row');
  ok(rows[1].costDelta === rows[1].delta * 100 && S.compareRows([{ name: 'a', project: base }], solve)[0].cost === null, 'cost only when a cost function is given');
}
console.log('UI-002 view state, WS-009 bookmarks');
{
  const V = await import('../src/workspace/logic/viewState.js');
  const view = { tab: 'gantt', scenario: 'sc1', cols: ['name', 'dur'], sort: 'start:asc', wiki: 'a b&c' };
  const h = V.encodeView(view);
  eq(V.decodeView(h), view, 'UI-002: a view survives the URL round trip, incl. a value with & and spaces');
  eq(V.decodeView('#tab=gantt&evil=1&sc=' + 'x'.repeat(500) + '&__proto__=1'), { tab: 'gantt' }, 'unknown keys and oversized values are dropped');
  eq(V.encodeView({}), '', 'empty view = empty hash'); ok(V.sameView(view, V.decodeView(h)), 'sameView');
  ok(V.shareUrl('https://x.test/app#old=1', view) === 'https://x.test/app' + h, 'share link replaces the old hash');
  let l = V.addBookmark([], 'Critical view', view); l = V.addBookmark(l, 'Critical view', { tab: 'dash' }); l = V.addBookmark(l, '  ', view);
  ok(l.length === 1 && l[0].view.tab === 'dash', 'WS-009: a bookmark has a name, same name replaces, blank name refused');
  V.saveBookmarks(l); eq(V.loadBookmarks().map(b => b.name), ['Critical view'], 'bookmarks persist'); mem['airl.bookmarks.v1'] = '{bad';
  eq(V.loadBookmarks(), [], 'corrupt storage reads as empty'); eq(V.removeBookmark(l, l[0].id), [], 'remove');
  const H = (t) => '#p=SP&v=U1&tab=' + t, T0 = 1e6;
  eq(V.urlStep(H('home'), H('home') + '&cols=a', { now: T0 }), { step: 'replace', passAt: 0, moved: false }, 'same screen, other change: replace');
  eq(V.urlStep('', H('home'), { now: T0 }), { step: 'replace', passAt: 0, moved: false }, 'the first write (no screen yet): replace');
  eq(V.urlStep(H('home'), H('solvacost'), { now: T0 }), { step: 'push', passAt: 0, moved: true }, 'aside 2026-12-13: a new screen is one pushed entry, so browser Back steps through screens');
  eq(V.urlStep(H('home'), H('gantt'), { navPass: T0 - 10, now: T0 }), { step: 'push', passAt: T0, moved: true }, 'the screen a group click lands on is pushed and marked a pass');
  eq(V.urlStep(H('gantt'), H('solvacost'), { passAt: T0, now: T0 + 500 }), { step: 'replace', passAt: 0, moved: true }, 'the next screen within PASS_MS replaces the pass screen');
  eq(V.urlStep(H('gantt'), H('solvacost'), { passAt: T0, now: T0 + 9000 }).step, 'push', 'after PASS_MS the pass screen stays an entry');
  eq(V.urlStep(H('solvacost'), H('gantt'), { navPass: T0 - 2000, now: T0 }).passAt, 0, 'a stale group click marks nothing');
  eq(V.urlStep('#p=A&v=U1&tab=gantt', '#p=B&v=U3&tab=gantt', { passAt: T0, now: T0 + 10 }), { step: 'push', passAt: 0, moved: true }, 'write review 2026-12-13: another project on the same screen is one pushed entry, never a pass');
  eq(V.urlStep('#p=A&v=U1&tab=gantt', '#p=A&v=U2&tab=gantt', { now: T0 }).step, 'push', 'another version of the same project too');
  eq(V.urlStep('#tab=home', '#p=A&v=U1&tab=home', { now: T0 }).step, 'replace', 'the first project opened replaces the start entry');
}
console.log('WS-008 derived schedules');
{
  const D = await import('../src/workspace/logic/derived.js');
  const src = cl(p0), rec = D.derivedRecord('v1', src, { id: 'd1', kind: 'optimised' });
  ok(D.derivedOf([rec, { ...rec, id: 'd2', sourceId: 'other' }], 'v1', src).length === 1 && !D.derivedOf([rec], 'v1', src)[0].outdated, 'lists only its own derived schedules, current at production');
  const moved = cl(p0); moved.activities[3].dur += 1;
  ok(D.derivedOf([rec], 'v1', moved)[0].outdated, 'source changed after production = Outdated');
  const viewOnly = { ...cl(p0), note: 'x' }; ok(!D.derivedOf([rec], 'v1', viewOnly)[0].outdated, 'a change outside the logic hash does not outdate');
  ok(!D.derivedOf([D.restamp(rec, moved)], 'v1', moved)[0].outdated, 'refresh re-stamps');
}
console.log('OPT-005/006/008 levers, exclusion, soft logic');
{
  const O = await import('../src/workspace/logic/optSoft.js');
  const base = cl(p0), a = base.activities;
  const lk = a[3].preds[0].id + '>' + a[3].id;
  const lv = O.normalizeLevers({ modeChange: [a[2].id, 'NOPE', a[2].id], softLinks: [lk, 'x>y'], scaleResources: ['LAB', 'ZZ'] }, base);
  eq(lv, { modeChange: [a[2].id], softLinks: [lk], scaleResources: ['LAB'] }, 'OPT-005: levers keep known ids only');
  ok(O.leverAllows(lv, 'modeChange', a[2].id) && !O.leverAllows(lv, 'modeChange', a[4].id) && O.leverAllows({ modeChange: [] }, 'modeChange', 'any'), 'a lever list restricts; empty = unrestricted');
  const sol = solve(base); let pair = null;
  for (const x of base.activities) for (const y of base.activities) if (!pair && x.id < y.id && x.dur > 0 && y.dur > 0 && sol.S[x.id] < sol.F[y.id] && sol.S[y.id] < sol.F[x.id]) pair = [x.id, y.id];
  ok(pair, 'the demo has two overlapping activities to exclude');
  const groups = [{ name: 'Pier 3 span', ids: pair }];
  eq(O.exclusionViolations(groups, sol).map(v => v.a + v.b), [pair[0] + pair[1]], 'OPT-006: overlap is reported');
  const r = O.resolveExclusion(base, groups, solve, 'run7');
  eq(r.violations, [], 'OPT-006: exclusion resolved through soft logic'); ok(r.links.length >= 1 && r.links.every(l => l.run === 'run7' && l.soft), 'links tagged with the run');
  ok(r.schedule.makespan >= sol.makespan, 'excluding work never shortens the plan');
  const again = O.resolveExclusion(r.project, groups, solve, 'run8');
  ok(O.softRuns(again.project).length === 1 && O.softRuns(again.project)[0] === 'run8', 'OPT-008: a re-run replaces the earlier run soft links');
  ok(r.project.activities.some(x => x.preds.some(p => p.soft && p.run === 'run7')) && !base.activities.some(x => x.preds.some(p => p.soft)), 'the source project is not mutated');
  eq(O.sequenceLinks(base, [a[1].id, a[2].id], 'r'), [], 'already-ordered pair gets no link');
  const w = O.writeSoftLogic(base, [{ from: pair[0], to: pair[1], type: 'FS', lag: 0 }], 'r1');
  ok(w.activities.find(x => x.id === pair[1]).preds.some(p => p.id === pair[0] && p.soft && p.run === 'r1'), 'writeSoftLogic adds the tagged link');
  ok(Number.isFinite(solve(w).makespan), 'the engine solves a project with soft links (an ordinary predecessor to every export)');
}
console.log('BLK-006 edit streaming');
{
  const { streamEdits } = await import('../src/workspace/logic/editStream.js');
  const { applyEdits } = await import('../src/agent/agent.js');
  const base = cl(p0), edits = [];
  for (let i = 0; i < 600; i++) edits.push({ activityId: base.activities[1 + (i % 10)].id, field: 'duration', after: 3 + (i % 7) });
  const seen = []; let yields = 0;
  const r = await streamEdits(base, edits, { chunk: 100, onChunk: (p, d) => seen.push(d), yieldFn: async () => { yields++; } });
  eq(seen, [100, 200, 300, 400, 500, 600], 'BLK-006: 600 edits arrive in six chunks, progress visible after each');
  ok(yields === 5 && !r.stopped, 'one yield between chunks');
  eq(r.project.activities.map(a => a.dur), applyEdits(base, edits).activities.map(a => a.dur), 'the stream equals one applyEdits call');
  let k = 0; const s = await streamEdits(base, edits, { chunk: 100, shouldStop: () => k++ >= 2, yieldFn: async () => {} });
  ok(s.stopped && s.done === 200, 'Cancel stops between chunks and keeps what was applied');
}
console.log('GEN-004/006/007 generated schedules and their source');
{
  const G = await import('../src/workspace/logic/genSource.js');
  const d = G.compareSourceDates([{ id: 'A', name: 'Pour', start: '2025-03-10', finish: '2025-03-20' }, { id: 'B', name: 'Cure', start: '2025-03-20', finish: '2025-03-27' }, { id: 'C', name: 'x', start: '2025-01-01', finish: '2025-01-02' }],
    { A: { start: '2025-03-10', finish: '2025-03-14' }, B: { start: '2025-03-18', finish: 'bad' } });
  eq(d.map(x => x.id + x.field + x.days), ['Afinish6', 'Bstart2'], 'GEN-004: only differing dates, largest first; bad dates and ids without a source date skipped');
  ok(/2 dates differ/.test(G.differenceReply(d)) && /CPM 2025-03-20 \(\+6 d\)/.test(G.differenceReply(d)) && /sama/.test(G.differenceReply([], 'id')), 'reply text, en + id');
  const p = G.withSourceRef({ activities: [{ id: 'A', name: 'a', note: 'keep' }, { id: 'B', name: 'b' }] }, { A: { doc: 'Spec.pdf', page: 12, table: '3' }, B: { doc: '' } });
  ok(p.activities[0].srcRef === 'Spec.pdf, p. 12, table 3' && p.activities[0].note === 'keep\nSource: Spec.pdf, p. 12, table 3' && p.activities[1].srcRef === undefined, 'GEN-007: source reference in srcRef and the note, empty ref ignored');
  ok(G.withSourceRef(p, { A: { doc: 'Spec.pdf', page: 12, table: '3' } }).activities[0].note === p.activities[0].note, 'idempotent');
  const T = { name: 'Tower {floors} floors', params: [{ key: 'floors', type: 'number', default: 3, min: 1, max: 100 }, { key: 'slab', type: 'number', default: 4 }],
    activities: [{ id: 'S', name: 'Start', dur: 0 }, { id: 'F', name: 'Frame', dur: '=slab+1', preds: ['S'], repeat: 'floors' }, { id: 'R', name: 'Roof', dur: '=floors*2', preds: ['F'] }] };
  const r = G.instantiateTemplate(T, { floors: 4 });
  eq(r.activities.map(a => a.id), ['S', 'F_1', 'F_2', 'F_3', 'F_4', 'R'], 'GEN-006: repeat expands by the parameter');
  ok(r.activities[2].dur === 5 && r.activities[5].dur === 8 && r.name === 'Tower 4 floors' && r.activities[2].name === 'Frame 2', 'formula durations from parameters, {key} in names');
  ok(r.activities[2].preds.some(q => q.id === 'F_1') && r.activities[5].preds[0].id === 'F_4' && r.problems.length === 0, 'copies chain; a link to a repeated activity points at the last copy');
  ok(solve({ ...cl(p0), activities: r.activities }).makespanWd === 4 * 5 + 8, 'the instantiated schedule solves: 4 x 5 + 8');
  const bad = G.instantiateTemplate(T, { floors: 500, slab: 'x' }); ok(bad.problems.some(q => q.kind === 'max') && bad.problems.some(q => q.kind === 'param') && bad.activities.length === 102, 'out-of-range and non-numeric parameters are reported and clamped');
  ok(G.instantiateTemplate({ params: [], activities: [{ id: 'A', name: 'a', dur: '=zzz(' }] }, {}).problems.some(q => q.kind === 'formula'), 'a broken formula is a problem, never a throw');
}
console.log('GNT-022 finish shift');
{
  const F = await import('../src/workspace/logic/finishShift.js');
  const base = cl(p0), cur = cl(p0); cur.activities.forEach(a => { if (a.dur > 3) a.dur += 1; });
  const r0 = solve(base), r1 = solve(cur), s = F.finishShift(r0, r1);
  ok(s.days === r1.makespan - r0.makespan && s.days > 0 && s.label === '+' + s.days + ' d' && s.tone === 'late', 'GNT-022: "+N d" and a late tone');
  ok(F.finishShift(r1, r0).label.startsWith('−') && F.finishShift(r0, r0).label === '±0 d' && F.finishShift(r0, r0).tone === 'same', 'early and unchanged');
  eq(F.finishShift({ makespan: 10, critical: ['a', 'b'] }, { makespan: 12, critical: new Set(['b', 'c']) }).newlyCritical, ['c'], 'the critical path recolours: newly critical');
  eq(F.finishShift({ makespan: 10, critical: ['a', 'b'] }, { makespan: 12, critical: ['b', 'c'] }).noLongerCritical, ['a'], 'and no longer critical');
  const fa = F.finishActivityId(cur, r1); ok(r1.F[fa] === Math.max(...Object.values(r1.F)), 'finish activity is the latest finisher');
}
console.log('IMP-005 OPC contract and stub');
{
  const C = await import('../src/workspace/logic/opc.js');
  const stub = C.createOpcStub({ schedule: { activities: [{ id: 'A' }] }, risks: [{ id: 'R1' }], permissions: ['view'] });
  eq(C.validateConnector(stub), [], 'the stub implements the contract'); eq(C.validateConnector({ pullSchedule() {} }), ['pullRisk', 'pushChanges', 'permissions'], 'missing methods named');
  eq([C.mapPermissions(['view']), C.mapPermissions(['Edit']), C.mapPermissions(['view', 'project.admin']), C.mapPermissions(null)], ['viewer', 'planner', 'admin', 'viewer'], 'OPC privileges map to the app roles');
  const pulled = await C.pullAll(stub, 'P1'); ok(pulled.role === 'viewer' && pulled.demo === true && pulled.risks.length === 1 && pulled.schedule.activities.length === 1, 'pull: schedule, risk register, inherited role, demo flag');
  const denied = await C.pushChanges(stub, 'P1', [{ key: 'A|dur' }]); ok(!denied.ok && stub.log.length === 0, 'a read-only OPC user cannot push: nothing is sent');
  const w = C.createOpcStub({ permissions: ['edit'] }); const sent = await C.pushChanges(w, 'P1', [{ key: 'A|dur' }, { key: 'B|dur' }]); ok(sent.ok && sent.sent === 2 && w.log.length === 1, 'an editor pushes the change set');
  let threw = false; try { await C.pullAll({}, 'P'); } catch { threw = true; } ok(threw, 'a connector that lacks methods is refused');
}
console.log('UI-002 App mixin');
{
  const { viewUrlActions: U } = await import('../src/state/viewUrl.js');
  const calls = []; globalThis.window = { location: { hash: '', pathname: '/', search: '', href: 'https://x.test/#a' }, history: { replaceState: (a, b, u) => { calls.push(u); } }, addEventListener() {}, removeEventListener() {} };
  const self = { state: { tab: 'gantt' }, _custom: { proj: { code: 'P1', label: 'Update 2' } }, activeScenarioId: 'sc9', scenarios: [{ id: 'sc9' }], restoreScenario(id) { calls.push('restore ' + id); }, setState(s) { calls.push(['set', s.tab]); } };
  for (const k of Object.keys(U)) self[k] = U[k].bind(self);
  eq(self.currentView(), { tab: 'gantt', project: 'P1', version: 'Update 2', scenario: 'sc9' }, 'current view: tab, project, version, scenario');
  self.viewUrlWrite(); ok(calls.length === 0, 'nothing is written before the link has been applied');
  self._viewUrlLive = true; self.viewUrlWrite(); eq(calls, ['/#p=P1&v=Update+2&sc=sc9&tab=gantt'], 'then the address follows the view');
  calls.length = 0; self.activeScenarioId = null; await self.viewUrlApply({ tab: 'data', scenario: 'sc9' }); eq(calls, [['set', 'data'], 'restore sc9'], 'a link sets the tab and restores a known scenario');
  // AUD2-A3 (was UX-08): an unknown tab opens the one 404 screen with no toast; an unknown scenario still restores nothing
  const toasts = []; self.toastUndo = (m) => toasts.push(m);
  calls.length = 0; await self.viewUrlApply({ tab: '<x>', scenario: 'nope' }); eq(calls, [['set', 'notfound']], 'an unknown tab opens the 404 screen and an unknown scenario restores nothing');
  ok(toasts.length === 0, 'no toast, so nothing stacks'); delete self.toastUndo;
  // left / right view, sort, columns, thread, wiki page
  const { normalizeSettings } = await import('../src/analysis/gantt/settings.js'), V = await import('../src/workspace/logic/viewState.js');
  Object.assign(self, { gtSet(k, v) { const g = self.state.gantt || {}; self.state.gantt = { ...g, [k]: normalizeSettings({ ...g, [k]: v })[k] }; }, agentSessionOpen(id) { if (id === 's1') self.state.agent = { sessionId: id }; },
    wsFeature: (id) => (['F87', 'F36'].includes(id) ? { id } : null), wsOpen(id) { calls.push(['open', id]); self.state.ws = { focus: 'k', wins: { k: { id } } }; } });
  const link = V.decodeView('#tab=gantt&l=res&r=F87&sort=tf%3Adesc&cols=ff%2Cdrag%2Cbogus&th=s1&wiki=pg7');
  calls.length = 0; await self.viewUrlApply(link);
  eq(calls, [['set', 'gantt'], ['open', 'F87']], 'a link opens the window in front');
  eq(self.currentView(), { tab: 'gantt', project: 'P1', version: 'Update 2', scenario: null, left: 'res', right: 'F87', sort: 'tf:desc', cols: ['ff', 'drag'], thread: 's1', wiki: 'pg7' }, 'left / right view, sort, columns, thread and wiki page come back from the app state; an unknown column is dropped');
  ok(V.sameView(V.decodeView(V.encodeView(self.currentView())), self.currentView()), 'and survive the URL round trip');
  self.viewWiki('pg9'); eq(self.currentView().wiki, 'pg9', 'the knowledge base reports the page it shows');
  calls.length = 0; self.state = { tab: 'gantt' }; await self.viewUrlApply({ left: 'nope', right: 'F999', sort: 'evil:x', cols: ['<x>'], thread: 'gone' });
  eq([calls, self.currentView()], [[], { tab: 'gantt', project: 'P1', version: 'Update 2', scenario: null }], 'unknown view, window, sort key, column or thread: nothing changes');
  delete globalThis.window;
}
console.log('S13 result: guards, critical path, measures');
{
  const O = await import('../src/workspace/logic/boardsOpt.js');
  const E2 = await import('../src/engine/engine.js');
  const a = E2.buildConstruction(), b = E2.buildConstruction(), ra = E2.solveCPM(a);
  const c = [...ra.critical].map(id => b.activities.find(x => x.id === id)).find(x => x.dur > 4); c.dur -= 3;
  const rb = E2.solveCPM(b), g = O.resultGuards(a, ra, b, rb);
  const check = (ok, m) => { console.log((ok ? '  ok  ' : '  FAIL ') + m); if (!ok) process.exitCode = 1; };
  check(g.pass && g.finish <= 0 && g.edits === 1 && g.linksAdded === 0, 'guards: pass, finish shift, edits, links');
  const t = O.evalTotal([{ key: 'finish', before: 100, after: 90 }, { key: 'time', before: 10, after: 8 }, { key: 'idle', before: 1, after: 2 }]);
  check(t.before === 11 && t.after === 10 && t.delta === -1, 'evaluation total leaves the finish days out');
  const cr = O.critRows(a, ra, b, rb);
  check(cr.every(r => (r.a === 'critical') !== (r.b === 'critical')), 'critical rows: only activities that joined or left');
  const m = O.measures(a, ra, b, rb, () => 80);
  check(m.find(x => x.key === 'links').delta === 0 && m.find(x => x.key === 'health').a === 80 && m.find(x => x.key === 'starts').a === 0, 'measures: critical, starts, links, health');
  const B = (await import('../src/i18n/ws/boards.json', { with: { type: 'json' } })).default, f80 = (await import('node:fs')).readFileSync(new URL('../src/workspace/windows/F80Window.jsx', import.meta.url), 'utf8');
  const tip = { en: B.en['ws.opt.runtime_tip'], id: B.id['ws.opt.runtime_tip'] }, wallClock = /budgetMs:/.test(f80) && !/maxEvals/.test(f80);
  check(!wallClock || (!/same (seed and )?runtime give the same result/i.test(tip.en) && /differ/i.test(tip.en) && /berbeda/i.test(tip.id) && !/waktu yang sama memberi hasil yang sama/i.test(tip.id)), 'the runtime is wall-clock seconds (budgetMs, no maxEvals), so its tooltip says results can differ between machines (EN, ID)');
}

console.log('\nOK ' + n + ' checks');

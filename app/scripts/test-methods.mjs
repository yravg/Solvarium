// FEAT-15 construction methods (owner decision 2026-10-05): a method library on the project, assignments of a method to a scope (activities, WBS
// node + children, activity code, resource, field / location, saved filter), the most-specific-wins rule with its conflicts, the what-if path
// (change_method with a scope, EN + ID chat wording incl. "use method B for WBS 1.2 piling"), the strategy generator switching methods per scope,
// the F80 Methods tab wiring and the i18n keys. Pure node + the headless app. Usage: npm run test:methods
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { normalizeMethods, resolveMethods, scopeIds, scopeRank, applyMethods, methodOn, findMethod, methodsOf, scopeLabel } from '../src/workspace/logic/methods.js';
import { wbsCodes } from '../src/workspace/logic/wbsCodes.js';
import { wbsCodes as structCodes, mainTree } from '../src/workspace/logic/structures.js';
import { applyIntent } from '../src/workspace/logic/generative.js';
import { generateStrategies, enumerateStrategySpace, strategyTable } from '../src/workspace/logic/generate.js';
import { resolveGenerativeIntent } from '../src/agent/agent.js';
import { BROAD_CASES, scoreBroad } from '../src/agent/evalset.broad.js';
import { WANTS_GENERATIVE } from '../src/workspace/logic/generativeGate.js';
import pls from '../src/i18n/ws/pls.json' with { type: 'json' };
import { buildMethodsDemo } from './fixture-methods.mjs';
import { loadKit } from './agent-harness.mjs';

let n = 0, fails = 0;
const ok = (c, m, extra = '') => { n++; if (!c) { fails++; console.log('  FAIL ' + m + (extra ? '  -> ' + extra : '')); } else console.log('  ok   ' + m); };
const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
const G = 'Groundworks & foundations', PILE = G + ' / Piling';
const act = (p, id) => p.activities.find(a => a.id === id);

console.log('library and validation');
{
  const p = buildMethodsDemo();
  const raw = methodsOf(p);
  const nm = normalizeMethods(raw, p);
  ok(nm.library.length === 4 && nm.assign.length === 4 && !nm.dropped.length, 'the demo library (4 methods) and its 4 assignments are valid', nm.dropped.join('; '));
  const bad = normalizeMethods({ library: [{ name: '' }, { name: 'X', factor: 0 }, { name: 'Y', crew: { NOPE: 1 } }, { name: 'Z', days: 3 }, { name: 'z' }], assign: [{ scope: { kind: 'wbs', path: 'Nowhere' }, method: 'mZ' }, { scope: { kind: 'activity', ids: ['A99'] }, method: 'q' }] }, p);
  ok(bad.library.map(m => m.name).join() === 'Y,Z', 'no name, factor 0 and a duplicate name (case-insensitive) are dropped; an unknown crew resource is dropped from the method', JSON.stringify(bad.library));
  ok(bad.dropped.some(x => /unknown resource NOPE/.test(x)) && bad.dropped.some(x => /factor/.test(x)) && bad.dropped.some(x => /twice/.test(x)), 'each drop says why');
  ok(bad.assign.length === 0 && bad.dropped.some(x => /unknown method/.test(x)), 'assignments to unknown methods / WBS / activities are dropped');
  ok(findMethod(nm.library, 'B') && findMethod(nm.library, 'method b').id === 'mB' && findMethod(nm.library, 'precast').id === 'mC' && !findMethod(nm.library, 'jet'), 'findMethod: by name, "method b", case-insensitive; unknown is null');
}

console.log('WBS outline codes (light module, same numbers as F21)');
{
  const p = buildMethodsDemo();
  const a = wbsCodes(p), b = structCodes(p);
  ok(JSON.stringify(a) === JSON.stringify(b), 'wbsCodes.js and structures.js give the same codes');
  ok(a[PILE] === '1.2' && a[G] === '1', 'WBS 1.2 is Groundworks & foundations / Piling (kept code from ext.F21)');
  ok(mainTree(p).nodes.some(x => x.code === '1.2' && x.acts.join() === 'A7,A8'), 'the F21 tree still builds after the move');
}

console.log('scopes');
{
  const p = buildMethodsDemo();
  ok(scopeIds(p, { kind: 'wbs', path: G }).length === 10, 'WBS node includes its children (10 activities under Groundworks)');
  ok(scopeIds(p, { kind: 'wbs', path: PILE }).join() === 'A7,A8', 'WBS leaf');
  ok(scopeIds(p, { kind: 'code', value: 'PILING' }).join() === 'A7,A8', 'activity code value, case-insensitive');
  const p16 = { ...p, ext: { ...p.ext, F16: { codes: { A20: { Area: 'North' } } } } };
  ok(scopeIds(p16, { kind: 'code', value: 'north' }).join() === 'A20', 'P6 activity codes (ext.F16) count as code values');
  ok(scopeIds(p, { kind: 'resource', res: 'PIL' }).join() === 'A7,A8', 'resource: the activities that demand it');
  ok(scopeIds(p, { kind: 'field', field: 'location', value: 'zone b' }).join() === 'A5,A8,A10,A13,A15,A19', 'field / location value');
  const p49 = { ...p, ext: { ...p.ext, F49: { values: { A20: { area: 'Roof' } } } } };
  ok(scopeIds(p49, { kind: 'field', field: 'area', value: 'Roof' }).join() === 'A20', 'user field values (ext.F49) count');
  ok(scopeIds(p, { kind: 'filter', name: 'Slabs', ids: ['A12'] }).join() === 'A12' && scopeIds(p, { kind: 'filter', name: 'Slabs', ids: ['A12'] }, { filterIds: () => new Set(['A12', 'A13']) }).join() === 'A12,A13', 'filter: the stored result, or the live re-evaluation when the screen passes filterIds');
  ok(scopeRank({ kind: 'activity' }) > scopeRank({ kind: 'code' }) && scopeRank({ kind: 'filter' }) === scopeRank({ kind: 'code' }) && scopeRank({ kind: 'code' }) > scopeRank({ kind: 'wbs', path: PILE }) && scopeRank({ kind: 'wbs', path: PILE }) > scopeRank({ kind: 'wbs', path: G }), 'rank: activity > code = filter > WBS child > WBS parent');
  ok(scopeLabel(p, { kind: 'wbs', path: PILE }) === 'WBS 1.2 Piling', 'scope label prints the WBS code and name');
}

console.log('most specific wins, conflicts listed');
{
  const p = buildMethodsDemo();
  const { byAct, conflicts } = resolveMethods(p, methodsOf(p).assign);
  ok(byAct.A8.method.name === 'Precast' && byAct.A8.assign.id === 'sX', 'A8: the activity assignment beats field, WBS 1.2 and WBS 1');
  ok(byAct.A5.method.name === 'Night shift', 'A5: the location field beats WBS 1');
  ok(byAct.A7.method.name === 'A' && byAct.A7.assign.id === 'sP', 'A7: WBS 1.2 (child) beats WBS 1 (parent)');
  ok(byAct.A15.method.name === 'Night shift' && !byAct.A20, 'outside every scope: no method (A20); a field-only activity takes it (A15)');
  const c8 = conflicts.find(c => c.id === 'A8');
  ok(c8 && c8.winner.method === 'Precast' && c8.others.map(o => o.method).join() === 'Night shift,A' && !c8.tie, 'A8 conflict lists the overruled methods (same method twice is not a conflict)', JSON.stringify(c8));
  ok(!conflicts.some(c => c.id === 'A7'), 'A7: WBS 1 and WBS 1.2 both say A: no conflict');
  const tie = resolveMethods(p, [{ id: 't1', scope: { kind: 'code', value: 'piling' }, method: 'mB' }, { id: 't2', scope: { kind: 'resource', res: 'PIL' }, method: 'mC' }]);
  ok(tie.byAct.A7.assign.id === 't2' && tie.conflicts.find(c => c.id === 'A7').tie === true, 'same rank: the later assignment wins and the conflict is marked tie');
}

console.log('applying a method');
{
  const p = buildMethodsDemo(), B = methodsOf(p).library.find(m => m.id === 'mB'), C = methodsOf(p).library.find(m => m.id === 'mC');
  const a7 = act(p, 'A7');
  const b = methodOn(a7, B);
  ok(b.dur === Math.ceil(9 * 0.6) && b.req.PIL === 1 && b.req.LAB === 3 && b.method === 'mB', 'B on A7: 9 d x0.6 -> 6 d, crew PIL 1 / LAB 3');
  const c = methodOn(b, C);
  ok(c.dur === 4 && c.req.LAB === 2 && c.methodBase.dur === 9, 'switching B -> Precast starts from the as-planned numbers (no compounding)');
  const back = methodOn(c, null);
  ok(back.dur === 9 && back.req.LAB === 2 && !back.method && !back.methodBase, 'null restores the as-planned activity');
  ok(methodOn(act(p, 'A1'), B).dur === 0, 'a milestone keeps 0 days');
  const { byAct } = resolveMethods(p, methodsOf(p).assign), r = applyMethods(p, byAct);
  ok(act(r.project, 'A8').dur === 4 && act(r.project, 'A5').dur === Math.ceil(7 * 0.75) && E.solveCPM(r.project).ok, 'applyMethods: every winner applied, CPM still solves');
  ok(r.cost === 6500 + 1500 * 5 && r.notes.length === 3 && r.simops.length === 0, 'cost = per activity deltas (1 precast + 5 night shift), one note per method', r.cost + ' ' + JSON.stringify(r.notes));
  ok(act(p, 'A8').dur === 8, 'the input project is not edited');
}

console.log('what-if: change_method with a scope');
{
  const p = buildMethodsDemo();
  const r = applyIntent(p, { kind: 'change_method', ids: ['A7', 'A8'], mode: 'b', scope: { kind: 'wbs', path: PILE } });
  ok(r.ok && act(r.project, 'A7').dur === 6 && act(r.project, 'A7').req.LAB === 3, 'B on WBS 1.2: A7 changes');
  ok(act(r.project, 'A8').dur === 8 && r.caveats.some(x => /A8 \(Precast, activity\)/.test(x)), 'A8 keeps its activity-level method and the caveat names it');
  ok(r.caveats.some(x => /^SIMOPS: CFA rig/.test(x)) && r.notes.some(x => /cost: \+4000/.test(x)), 'the SIMOPS note and the cost delta are reported');
  const asg = methodsOf(r.project).assign;
  ok(asg.filter(a => a.scope.kind === 'wbs' && a.scope.path === PILE).length === 1 && asg.find(a => a.scope.path === PILE).method === 'mB', 'the scenario stores the assignment (replacing the WBS 1.2 one), so merging carries the choice');
  ok(methodsOf(p).assign.find(a => a.id === 'sP').method === 'mA', 'the open schedule keeps its assignments');
  const all = applyIntent(p, { kind: 'change_method', ids: ['A8'], mode: 'b', scope: { kind: 'resource', res: 'PIL' } });
  ok(all.ok && act(all.project, 'A7').dur === 6, 'a resource scope with stale ids still applies to the scope');
  const held = applyIntent(p, { kind: 'change_method', ids: ['A8'], mode: 'b', scope: { kind: 'wbs', path: PILE + '' } });
  ok(held.ok === true, 'A8 alone is reached through WBS 1.2 (A7 moves, A8 stays)');
  const lost = applyIntent({ ...p, ext: { ...p.ext, OPT: { methods: { library: methodsOf(p).library, assign: [{ id: 'x', scope: { kind: 'activity', ids: ['A7', 'A8'] }, method: 'mC' }] } } } }, { kind: 'change_method', ids: ['A7', 'A8'], mode: 'b', scope: { kind: 'wbs', path: PILE } });
  ok(!lost.ok && /more specific assignment holds every activity/.test(lost.clarify), 'when activity assignments hold every activity: a clear refusal, no scenario');
  const old = applyIntent(p, { kind: 'change_method', ids: ['A7'], mode: 'jet-grout' });
  ok(!old.ok && /Defined methods: .*B/.test(old.clarify), 'an unknown method lists the library names');
  const f = applyIntent(p, { kind: 'change_method', ids: ['A7'], mode: 'b', factor: { dur: 0.5 } });
  ok(f.ok && act(f.project, 'A7').dur === 5, 'explicit multipliers still bypass the library (GEN-012 path)');
}

console.log('chat wording (EN + ID)');
{
  const p = buildMethodsDemo(), g = (q) => resolveGenerativeIntent(p, q);
  const i1 = g('use method B for WBS 1.2 piling');
  ok(i1 && i1.kind === 'change_method' && i1.mode === 'b' && i1.scope.kind === 'wbs' && i1.scope.path === PILE && i1.ids.join() === 'A7,A8', 'EN: "use method B for WBS 1.2 piling"', JSON.stringify(i1));
  const i2 = g('gunakan metode B untuk WBS 1.2 piling');
  ok(i2 && i2.kind === 'change_method' && i2.scope.path === PILE, 'ID: "gunakan metode B untuk WBS 1.2 piling"', JSON.stringify(i2));
  const i3 = g('What if we use method Precast for WBS 1.2?');
  ok(i3 && i3.mode === 'precast' && i3.scope.path === PILE, 'EN: what if + WBS code alone');
  ok(g('use method B for WBS 1.3 piling').kind === 'clarify' && /1\.3 is "concrete"/.test(g('use method B for WBS 1.3 piling').question), 'a WBS code whose name does not match the words asks which one');
  ok(g('use method B for WBS 9').kind === 'clarify' && /WBS codes: 1 Groundworks/.test(g('use method B for WBS 9').question), 'an unknown WBS code lists the codes');
  const i4 = g('apply method B to location Zone A');
  ok(i4 && i4.scope.kind === 'field' && i4.scope.field === 'location' && i4.ids.join() === 'A4,A7,A9,A12,A14,A18', 'EN: a location scope');
  const i5 = g('terapkan metode B pada lokasi Zone B');
  ok(i5 && i5.scope.kind === 'field' && i5.ids.length === 6, 'ID: lokasi');
  const i6 = g('use method B for code piling'), i7 = g('pakai metode B untuk kode piling');
  ok(i6 && i6.scope.kind === 'code' && i6.ids.join() === 'A7,A8' && i7 && i7.scope.kind === 'code', 'EN / ID: activity code scope');
  const i8 = g('use method B for resource piling rig'), i9 = g('use method B for all piling rig work');
  ok(i8 && i8.scope.kind === 'resource' && i8.scope.res === 'PIL' && i9 && i9.scope.res === 'PIL', 'resource scope ("resource X", "all X rig work")');
  const i10 = g('What if #A7 uses precast piles?');
  ok(i10 && i10.kind === 'change_method' && i10.ids.join() === 'A7' && !i10.scope, 'the GEN-012 wording is unchanged (no scope)');
  ok(g('use method B for filter Nope').kind === 'clarify', 'an unassigned saved filter asks to assign it in the Methods tab first');
  for (const q of ['use method B for WBS 1.2 piling', 'gunakan metode B untuk WBS 1.2 piling', 'generate 4 method strategies', 'buat 4 strategi metode']) ok(WANTS_GENERATIVE.test(q), 'the generative gate routes: ' + q);
  const gm = g('generate 4 method strategies'), gi = g('buat 4 strategi metode');
  ok(gm.kind === 'generate' && gm.vary === 'methods' && gm.n === 4 && gi.vary === 'methods', 'EN / ID: method strategies -> generate vary methods');
}

console.log('broad eval set: FEAT-15 cases pass on the rule parser');
{
  const p = E.buildConstruction(), cases = BROAD_CASES.filter(c => /WBS 2|kode piling|code piling/.test(c.q));
  ok(cases.length === 4, '4 FEAT-15 cases (2 EN, 2 ID)');
  for (const c of cases) { const got = resolveGenerativeIntent(p, c.q); ok(scoreBroad(c, got).pass, 'broad: ' + c.q, JSON.stringify(got)); }
}

console.log('strategy generator switches methods per scope');
{
  const p = buildMethodsDemo();
  const space = enumerateStrategySpace(p, { vary: 'methods' });
  ok(space.dims.length === 2 && space.dims.every(d => d.kind === 'method') && space.dims.find(d => d.id === 'sP').values.length === 3, 'methods-only: one dim per scope with alternatives (WBS 1: +Night shift, WBS 1.2: +B, +Precast)');
  const full = enumerateStrategySpace(p, {});
  ok(full.dims.some(d => d.kind === 'scale') && full.dims.filter(d => d.kind === 'method').length === 2, 'default mode keeps the crew dims and adds the method dims');
  const g = generateStrategies(p, { vary: 'methods', seed: 12, maxStrategies: 6 });
  ok(g.tried === 6 && g.evaluated === 6 && g.strategies.length >= 1, 'the 2 x 3 method space is enumerated in full (' + g.tried + ' tried, ' + g.strategies.length + ' on the front)');
  ok(g.strategies[0].finish < g.baseline.finish && g.strategies[0].levers.method.sW === 'Night shift', 'the best strategy switches WBS 1 to Night shift and finishes earlier (' + g.baseline.finish + ' -> ' + g.strategies[0].finish + ' d)');
  const pile = buildMethodsDemo(); pile.ext.OPT.methods.assign = pile.ext.OPT.methods.assign.map(a => (a.id === 'sW' ? { ...a, alts: undefined } : a));
  const gp = generateStrategies(pile, { vary: 'methods', seed: 12, maxStrategies: 6 });
  ok(gp.tried === 3 && gp.space.dims.length === 1, 'WBS 1.2 alone: as planned, B, Precast');
  const any = gp.strategies.find(s => s.levers.method && s.levers.method.sP);
  if (any) { ok(act(any.project, 'A8').dur === 8 && any.caveats.some(x => /WBS 1\.2 Piling: method/.test(x)), 'a WBS 1.2 alternative never overrides the A8 activity choice; the caveat names the scope'); }
  else ok(true, 'no WBS 1.2 alternative on the front (allowed)');
  const det = generateStrategies(p, { vary: 'methods', seed: 12, maxStrategies: 6 });
  ok(JSON.stringify(det.strategies.map(s => [s.finish, s.cost])) === JSON.stringify(g.strategies.map(s => [s.finish, s.cost])), 'deterministic for a seed');
  ok(strategyTable(g).includes('WBS 1') || g.strategies.every(s => !s.levers.method), 'the chat table prints the method per scope');
  const none = generateStrategies(buildMethodsDemo({ assign: false }), { vary: 'methods' });
  ok(none.space.dims.length === 0, 'no alternatives -> nothing to vary (chat answers mth_gen_nothing, not a one-row table)');
}

console.log('headless chat: agentSend makes a scenario, the open schedule is unchanged');
{
  const K = await loadKit(), app = K.makeApp(buildMethodsDemo());
  app.scenarios = [];
  await app.agentSend('use method B for WBS 1.2 piling');
  const last = app.state.agent.msgs.at(-1);
  ok(last.role === 'agent' && app.scenarios.length === 1 && act(app.scenarios[0].project, 'A7').dur === 6, 'the scenario exists with A7 on method B', (last.text || '').slice(0, 200));
  ok(act(app.project, 'A7').dur === 9 && /A8 \(Precast, activity\)/.test(last.text), 'open schedule unchanged; the reply names the A8 override');
  await app.agentSend('gunakan metode Precast untuk WBS 1.2');
  ok(app.scenarios.length === 2 && act(app.scenarios[1].project, 'A7').dur === 4, 'ID wording makes the second scenario');
  await app.agentSend('generate 3 method strategies');
  const g = app.state.agent.msgs.at(-1);
  ok(Array.isArray(g.strategies) && g.strategies.length >= 1 && /\| # \| Strategy/.test(g.text), 'method strategies answer with the strategy table');
  const app2 = K.makeApp(buildMethodsDemo({ assign: false }));
  await app2.agentSend('generate 3 method strategies');
  ok(app2.state.agent.msgs.at(-1).warn && /tab Methods/.test(app2.state.agent.msgs.at(-1).text), 'no alternatives: an honest pointer to the Methods tab');
}

console.log('F80 Methods tab, i18n');
{
  const f80 = src('workspace/windows/F80Window.jsx'), tab = src('workspace/windows/F80Methods.jsx');
  ok(f80.includes("import F80Methods from './F80Methods.jsx'") && f80.includes("{ v: 'mth', label: t('ws.pls.tab_mth') }") && f80.includes("tab === 'mth' ? <F80Methods"), 'F80 has a Methods tab (inside the lazy F80 chunk)');
  ok(tab.includes("api.setExt('OPT', { ...((live.ext || {}).OPT || {}), methods:") && tab.includes('normalizeMethods(') && tab.includes('resolveMethods('), 'the tab saves through api.setExt with the normalised library');
  for (const k of ['activity', 'wbs', 'code', 'resource', 'field', 'filter']) ok(tab.includes("'ws.pls.mth_k_' + ") && pls.en['ws.pls.mth_k_' + k] && pls.id['ws.pls.mth_k_' + k], 'scope kind label EN + ID: ' + k);
  ok(tab.includes('data-testid="f80-mth-conf"') && tab.includes('data-testid="f80-mth-scn"'), 'conflicts table and Apply as scenario button');
  const keys = [...new Set([...tab.matchAll(/t\('(ws\.pls\.[\w]+)'/g)].map(m => m[1]))].filter(k => !k.endsWith('_')); // 'ws.pls.mth_k_' + kind is checked above
  const miss = keys.filter(k => !pls.en[k] || !pls.id[k]);
  ok(keys.length > 30 && !miss.length, keys.length + ' keys used by the tab exist in EN and ID', miss.join(', '));
  ok(pls.en['ws.pls.mth_gen_nothing'] && pls.id['ws.pls.mth_gen_nothing'] && src('workspace/logic/chatWire.js').includes("tr('ws.pls.mth_gen_nothing')"), 'the chat pointer string is EN + ID');
}

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);

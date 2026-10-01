// Saved risk scenarios suite (T-54-10): save round trip, duplicate names, storage full and percentile
// differences against a baseline, plus an unchanged schedule. Usage: npm run test:scenarios
import * as E from '../src/engine/engine.js';
import { simulate } from '../src/analysis/risk/mc.js';
import * as S from '../src/analysis/risk/scenarios.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const mem = () => { const m = {}; return { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); }, m }; };
const P = E.datasets.construction(), before = JSON.stringify(P), detBefore = JSON.stringify(E.solveCPM(P).EF);
const inputs = Object.fromEntries(P.activities.filter(a => a.dur >= 3).map(a => [a.id, { o: Math.round(a.dur * 0.9), ml: a.dur, p: Math.round(a.dur * 1.4), dist: 'tri' }]));
const pOf = r => { const s = r.finish[0].slice().sort((a, b) => a - b), q = x => s[Math.ceil(x * s.length) - 1]; return { 10: q(0.1), 50: q(0.5), 80: q(0.8), 90: q(0.9) }; };

console.log('save round trip');
{ const st = mem(), key = S.scenarioStoreKey('RT'), r = simulate(P, { inputs }, { iterations: 500, seed: 3 });
  const rec = { id: 'a', name: 'Base', rev: 'Update 3', dataDate: '2024-07-01', seed: 3, iterations: 500, p: pOf(r), state: { inputs, seed: 3, iterations: 500 } };
  ok(S.addScenario(key, rec, st), 'save returns true');
  const back = S.listScenarios(key, st)[0];
  ok(JSON.stringify(back) === JSON.stringify(rec), 'a fresh read returns every field unchanged (name, revision, data date, seed, P-values, inputs)');
  const again = simulate(P, { inputs: back.state.inputs }, { iterations: back.state.iterations, seed: back.state.seed });
  ok(JSON.stringify(pOf(again)) === JSON.stringify(back.p), 'rerunning the stored inputs and seed reproduces the saved P50 / P80 / P90');
  ok(S.listScenarios(S.scenarioStoreKey('Other'), st).length === 0, 'scenarios are kept per project'); }

console.log('duplicate names');
{ const list = [{ id: 'a', name: 'Base' }, { id: 'b', name: 'Base (2)' }];
  ok(S.uniqueName(list, 'Base') === 'Base (3)' && S.uniqueName(list, ' base ') === 'base (3)' && S.uniqueName(list, 'Mitigated') === 'Mitigated', 'a new scenario named like an existing one gets the next free (n) suffix, case-insensitive');
  const st = mem(), key = S.scenarioStoreKey('Dup');
  S.writeScenarios(key, list, st);
  ok(!S.renameScenario(key, 'b', 'BASE', st) && S.listScenarios(key, st)[1].name === 'Base (2)', 'rename to a name another scenario has is refused and changes nothing');
  ok(S.renameScenario(key, 'a', 'Base', st) && S.renameScenario(key, 'a', 'Base case', st), 'rename to its own name or a free name works'); }

console.log('storage full');
{ const key = S.scenarioStoreKey('Full'), full = { getItem: () => '[{"id":"a","name":"Kept"}]', setItem: () => { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } };
  ok(S.addScenario(key, { id: 'b', name: 'New' }, full) === false && S.renameScenario(key, 'a', 'X', full) === false && S.deleteScenario(key, 'a', full) === false, 'save, rename and delete report false when storage is full, instead of throwing');
  ok(S.listScenarios(key, full).map(s => s.name).join() === 'Kept', 'the stored list is unchanged after a refused save');
  ok(S.listScenarios(key, { getItem: () => '{broken' }).length === 0, 'an unreadable list reads as empty');
  const st = mem(); for (let i = 0; i < S.SCENARIO_CAP + 5; i++) S.addScenario(key, { id: 's' + i, name: 'S' + i }, st);
  const kept = S.listScenarios(key, st); ok(kept.length === S.SCENARIO_CAP && kept[0].name === 'S5', `past ${S.SCENARIO_CAP} runs the oldest are dropped first`); }

console.log('percentile differences');
{ const base = simulate(P, { inputs }, { iterations: 1000, seed: 9 });
  const worse = simulate(P, { inputs, branches: [{ id: 'B1', name: 'Rework', prob: 0.5, after: 'A20', o: 30, ml: 40, p: 55, rejoin: 'A29' }] }, { iterations: 1000, seed: 9 });
  const a = { id: 'a', name: 'Base', rev: 'Update 3', p: pOf(base) }, b = { id: 'b', name: 'With rework', rev: 'Update 3', p: pOf(worse) };
  const cal = P.calendars[P.defaultCal], wd = t => E.wdBefore(cal, t), rows = S.compareRows([a, b], 'a', wd);
  ok(rows[0].base && [50, 80, 90].every(q => rows[0].d[q] === 0), 'the baseline row has no difference');
  ok([50, 80, 90].every(q => rows[1].d[q] === wd(b.p[q]) - wd(a.p[q])) && rows[1].d[80] > 0, `differences are working days against the baseline (ΔP80 = +${rows[1].d[80]} wd for a 50 % rework branch)`);
  const flip = S.compareRows([a, b], 'b', wd);
  ok(flip[0].d[80] === -rows[1].d[80], 'switching the baseline flips the sign (earlier = negative)');
  const tsv = S.compareTsv(rows, t => 'd' + t).split('\n');
  ok(tsv.length === 3 && tsv[1].includes('(baseline)') && tsv[2].endsWith(['+' + rows[1].d[50], '+' + rows[1].d[80], '+' + rows[1].d[90]].map(x => x.replace('+0', '0')).join('\t')), 'Copy table carries the dates and the signed differences');
  ok(S.compareRows([], 'x').length === 0 && S.compareRows([a], 'missing')[0].base, 'no scenarios → no rows; an unknown baseline falls back to the first scenario'); }

console.log('cost S-curve overlay (US-SC01)');
{ const full = { id: 'a', cost: { 50: 100, 80: 120, 90: 130 }, costCurve: Array.from({ length: 21 }, (_, i) => 80 + i * 3) };
  const part = { id: 'b', cost: { 50: 110, 80: 140, 90: 150 } }, none = { id: 'c', cost: null }, junk = { id: 'd', cost: { 50: 1, 80: NaN, 90: 3 } };
  const f = S.costPoints(full), pp = S.costPoints(part);
  ok(f.length === 21 && f[0][0] === 80 && f[20][0] === 140 && f[20][1] === 1 && f.every((p, i) => i === 0 || (p[0] >= f[i - 1][0] && p[1] > f[i - 1][1])), 'a saved cost curve gives 21 ascending (cost, probability) points');
  ok(pp.length === 3 && pp.map(p => p[1]).join() === '0.5,0.8,0.9' && pp[1][0] === 140, 'a scenario with only P50 / P80 / P90 costs gives those three points and nothing interpolated');
  ok(S.costPoints(none) === null && S.costPoints(junk) === null && S.costPoints(null) === null, 'no cost, a missing percentile or no scenario gives no curve');
  const ov = S.costOverlay([full, none, part]);
  ok(ov.length === 2 && ov[0].i === 0 && ov[1].i === 2, 'the overlay keeps only scenarios with cost and their position (so colours match the finish chart)'); }

console.log('schedule unchanged');
ok(JSON.stringify(P) === before && JSON.stringify(E.solveCPM(P).EF) === detBefore, 'saving and comparing scenarios never changes the schedule or its CPM dates');
{ const r = E.solveCPM(E.buildJ30()); ok(r.makespan === 38, 'engine self-test: j30 CPM 38'); }

console.log(fails ? `\n✗ ${fails} failed` : '\n✓ scenarios suite passed');
process.exit(fails ? 1 : 0);

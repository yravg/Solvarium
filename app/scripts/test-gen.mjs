// Intelligent Scheduling generator, stage S1 (docs/roadmap/intelligent-scheduling.md): the PRD rev B acceptance tests that need no UI.
// Synthetic inputs only. Usage: npm run test:gen
import { generate, toDayProject } from '../src/analysis/gen/generate.js';
import { toDays, lagToDays, toMinutes, pctLagHours } from '../src/analysis/gen/units.js';
import { solveCPM } from '../src/engine/engine.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const chain = (ids, extra = {}) => ids.slice(1).map((id, i) => ({ pred: ids[i], succ: id, type: 'FS', lag: 0, ...extra }));
const zoneSet = (id, names, o = {}) => ({ id, tag: id, items: names.map(n => ({ id: id + ':' + n, name: n, match: { [id]: n } })), links: [], ...o });

console.log('8.4a unit conversion and rounding (acceptance 8, 8 h per working day)');
ok(toMinutes(40) === 2400 && toDays(40, 8) === 5, 'default 40 h: Spider 2,400 min, day engines 5 d');
ok(toMinutes(3.2) === 192 && toDays(3.2, 8) === 1, 'daily-output result 3.2 h: Spider 192 min, day engines 1 d (minimum)');
ok(toDays(17, 8) === 3, '17 h: 3 d (rounded up, not 2)');
const l30 = pctLagHours(30, 56);
ok(Math.abs(l30 - 16.8) < 1e-9 && Math.abs(toMinutes(l30) - 1008) < 1e-9 && lagToDays(l30, 8) === 3, 'FS lag 30 % DUR on a 56 h predecessor: 16.8 h, Spider 1,008 min, day engines 3 d (not 2.1 rounded down)');
ok(lagToDays(0, 8) === 0 && lagToDays(-3, 8) === -1 && lagToDays(-9, 8) === -2, 'zero lag stays 0; a lead keeps its sign and its size is rounded up');

console.log('acceptance 1: road, 5 sections x 12 work types, 3 missing');
{ const types = Array.from({ length: 12 }, (_, i) => 'W' + String(i + 1).padStart(2, '0')), secs = ['S1', 'S2', 'S3', 'S4', 'S5'];
  const missing = new Set(['S2|W05', 'S3|W05', 'S4|W08']); // W05 missing twice in a row of sections, W08 once
  const scope = [];
  for (const s of secs) for (const w of types) if (!missing.has(s + '|' + w)) scope.push({ id: s + w, code: w, qty: 100, unit: 'm', tags: { sec: s } });
  const g = generate({
    scope, costItems: Object.fromEntries(types.map(w => [w, { unitCost: 10 }])),
    methodology: { items: types.map(w => ({ id: w, name: 'Work ' + w, level: 2, codes: [w] })), links: chain(types) },
    zoneSets: [zoneSet('sec', secs, { links: chain(secs.map(s => 'sec:' + s)) })],
    template: { rules: [{ kind: 'zone', set: 'sec' }, { kind: 'meth', level: 2 }] },
    settings: { defaultHours: 40, hoursPerDay: 8 },
  });
  ok(g.ok && g.leaves.length === 57, '57 leaves (' + (g.leaves && g.leaves.length) + ')');
  const has = new Set(g.leaves.map(l => l.key)), K = (w, s) => w + '|sec:' + s;
  ok(!has.has(K('W05', 'S2')) && has.has(K('W04', 'S2')), 'no leaf where the scope intersection is empty');
  const relink = g.links.filter(l => l.origin === 'relink');
  ok(relink.some(l => l.from === K('W04', 'S2') && l.to === K('W06', 'S2')) && relink.some(l => l.from === K('W07', 'S4') && l.to === K('W09', 'S4')), 'relink around a missing item: W04 -> W06 in S2, W07 -> W09 in S4, origin "relink"');
  const inn = new Set(g.links.map(l => l.to)), out = new Set(g.links.map(l => l.from));
  const starts = g.leaves.filter(l => !inn.has(l.key)).map(l => l.key), ends = g.leaves.filter(l => !out.has(l.key)).map(l => l.key);
  ok(starts.length === 1 && starts[0] === K('W01', 'S1') && ends.length === 1 && ends[0] === K('W12', 'S5'), 'no open ends except the project start (W01 S1) and finish (W12 S5): ' + starts.join(',') + ' / ' + ends.join(','));
  ok(g.leaves.every(l => l.key && l.name.includes('Work') && l.cost === 1000 && l.qty === 100), 'every leaf has a gen_key, a name, qty 100 and cost 100 x 10');
  ok(g.cycles.length === 0, 'no cycle');
  const p = toDayProject(g, { name: 'road' }), cpm = solveCPM(p);
  ok(cpm.ok && p.activities.length === 57 && p.activities.every(a => a.dur === 5 && a.gen && a.gen.key), 'the day-grid project solves with solveCPM; every 40 h leaf is 5 d and carries its gen_key');
}

console.log('acceptance 2 and 3: building, 2 buildings x 6 levels, constructive offset +1, stairs -1');
{ const meth = ['Foundations', 'Columns', 'Beams', 'Slabs', 'Walls', 'Stairs'], levels = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6'], blds = ['B1', 'B2'];
  const scope = [];
  for (const b of blds) for (const l of levels) for (const m of meth) if (!(m === 'Foundations' && l !== 'L1')) scope.push({ id: b + l + m, code: m, qty: 1, tags: { bld: b, lvl: l } });
  const g = generate({
    scope,
    methodology: { items: meth.map(m => ({ id: m, name: m, level: 2, codes: [m] })), links: [
      ...chain(['Foundations', 'Columns', 'Beams', 'Slabs', 'Walls']),
      { pred: 'Slabs', succ: 'Columns', type: 'FS', lag: 0, constructive: 1 },
      { pred: 'Slabs', succ: 'Stairs', type: 'FS', lag: 0, constructive: -1 },
    ] },
    zoneSets: [zoneSet('bld', blds), zoneSet('lvl', levels, { constructive: true })],
    template: { rules: [{ kind: 'zone', set: 'bld' }, { kind: 'zone', set: 'lvl' }, { kind: 'meth', level: 2 }] },
    settings: { defaultHours: 40, hoursPerDay: 8 },
  });
  const K = (m, b, l) => m + '|bld:' + b + '|lvl:' + l;
  ok(g.ok && g.leaves.length === 2 * (1 + 6 * 5), 'one foundation per building plus 5 items x 6 levels: ' + (g.leaves && g.leaves.length) + ' leaves');
  ok(g.links.some(l => l.from === K('Slabs', 'B1', 'L1') && l.to === K('Columns', 'B1', 'L2') && l.origin === 'constructive'), 'offset +1: Slabs(L1) -> Columns(L2)');
  ok(g.links.some(l => l.from === K('Slabs', 'B1', 'L2') && l.to === K('Stairs', 'B1', 'L1') && l.origin === 'constructive'), 'offset -1 (stairs): Slabs(L2) -> Stairs(L1)');
  ok(!g.links.some(l => l.origin === 'constructive' && l.from.includes('B1') && l.to.includes('B2')), 'constructive links stay inside one building');
  const p = toDayProject(g, { name: 'bld' }), cpm = solveCPM(p), id = new Map(p.activities.map(a => [a.gen.key, a.id]));
  ok(cpm.ok, 'the generated building solves with solveCPM');
  const ok2 = blds.every(b => levels.slice(1).every((l, i) => cpm.ES[id.get(K('Columns', b, l))] >= cpm.EF[id.get(K('Slabs', b, levels[i]))]));
  ok(ok2, 'no Columns(L n+1) starts before Slabs(L n) finishes');
  ok(cpm.ES[id.get(K('Stairs', 'B1', 'L1'))] >= cpm.EF[id.get(K('Slabs', 'B1', 'L2'))], 'Stairs(L1) starts after Slabs(L2) finishes');
}

console.log('acceptance 4: zone link FS with lag 30 % DUR, computed from the predecessor at generation');
{ const g = generate({
    scope: [{ id: 'a', code: 'X', qty: 1, tags: { bld: 'B1' } }, { id: 'b', code: 'X', qty: 1, tags: { bld: 'B2' } }],
    methodology: { items: [{ id: 'X', name: 'Concrete', level: 2, codes: ['X'], hours: 56 }], links: [] },
    zoneSets: [zoneSet('bld', ['B1', 'B2'], { links: [{ pred: 'bld:B1', succ: 'bld:B2', type: 'FS', lag: 30, lagType: 'pct' }] })],
    template: { rules: [{ kind: 'zone', set: 'bld' }, { kind: 'meth', level: 2 }] }, settings: { hoursPerDay: 8 },
  });
  const l = g.links.find(x => x.origin === 'zone');
  ok(l && Math.abs(l.lagH - 16.8) < 1e-9 && l.lagPct === 30, 'B1 -> B2: lag 16.8 h (30 % of 56 h), the percentage kept for a later recompute');
  const p = toDayProject(g, {}), b2 = p.activities.find(a => a.gen.key === 'X|bld:B2');
  ok(b2.preds.length === 1 && b2.preds[0].lag === 3 && b2.preds[0].type === 'FS', 'day grid: the lag is 3 d (16.8 h rounded up)');
}

console.log('8.2: duplicates and cycles');
{ const base = { scope: [{ id: 's', code: 'A', qty: 1, tags: {} }, { id: 't', code: 'B', qty: 1, tags: {} }], zoneSets: [], template: { rules: [{ kind: 'meth', level: 2 }] }, settings: { hoursPerDay: 8 } };
  const items = [{ id: 'A', name: 'A', level: 2, codes: ['A'] }, { id: 'B', name: 'B', level: 2, codes: ['B'] }];
  const d = generate({ ...base, methodology: { items, links: [{ pred: 'A', succ: 'B', type: 'FS', lag: 8 }, { pred: 'A', succ: 'B', type: 'FS', lag: 16 }] } });
  ok(d.links.length === 1 && d.links[0].lagH === 16, 'the same pred, succ and type twice: one link, the larger lag');
  const c = generate({ ...base, methodology: { items, links: [{ pred: 'A', succ: 'B', type: 'FS', lag: 0 }, { pred: 'B', succ: 'A', type: 'FS', lag: 0 }] } });
  ok(!c.ok && c.cycles.length === 1 && c.cycles[0].keys.length === 2 && c.cycles[0].rules.every(r => r === 'methodology'), 'a loop is reported with the rule that made it, and the result is not ok');
}

console.log('acceptance 7 (S1 part): 5,000 leaves');
{ const n = 50, m = 100, secs = Array.from({ length: n }, (_, i) => 'S' + i), types = Array.from({ length: m }, (_, i) => 'T' + i), scope = [];
  for (const s of secs) for (const t of types) scope.push({ id: s + t, code: t, qty: 1, tags: { sec: s } });
  const t0 = performance.now();
  const g = generate({ scope, methodology: { items: types.map(t => ({ id: t, name: t, level: 2, codes: [t] })), links: chain(types) },
    zoneSets: [zoneSet('sec', secs, { links: chain(secs.map(s => 'sec:' + s)) })], template: { rules: [{ kind: 'zone', set: 'sec' }, { kind: 'meth', level: 2 }] }, settings: { hoursPerDay: 8 } });
  const p = toDayProject(g, {}), ms = performance.now() - t0, cpm = solveCPM(p);
  ok(g.ok && g.leaves.length === 5000 && cpm.ok && ms < 30000, '5,000 leaves and ' + g.links.length + ' links generated and converted in ' + Math.round(ms) + ' ms (target under 30 s); CPM solves');
}

console.log(fails ? `\n✗ ${fails} failed` : '\n✓ generator suite passed');
process.exit(fails ? 1 : 0);

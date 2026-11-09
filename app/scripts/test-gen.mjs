// Intelligent Scheduling generator, stage S1 (docs/roadmap/intelligent-scheduling.md): the PRD rev B acceptance tests that need no UI.
// Synthetic inputs only. Usage: npm run test:gen
import { generate, toDayProject } from '../src/analysis/gen/generate.js';
import { toDays, lagToDays, toMinutes, pctLagHours } from '../src/analysis/gen/units.js';
import { solveCPM } from '../src/engine/engine.js';
import { boqRows, guessMapping, mappingKey, scopeFromRows, zoneSetsFrom, createRelations } from '../src/analysis/gen/boq.js';
import { rateDurations } from '../src/analysis/alice/rateDur.js';
import { writeXlsx } from '../src/analysis/quality/xlsx.js';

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

console.log('S2: BoQ scope, zone sets from location columns, "Create relations" (SOLIS-002, 030, 031)');
{ const csv = 'Item Code,Description,Qty,Unit,Unit Rate,Building,Level\r\n' +
    ['B1', 'B2'].flatMap(b => ['L1', 'L2', 'L3'].flatMap(l => [['COL', 'Columns', 12, 'm3', 300], ['SLB', 'Slab "flat"', 40, 'm2', 80]].map(r => [r[0], '"' + r[1].replace(/"/g, '""') + '"', r[2], r[3], r[4], b, l].join(',')))).join('\r\n') +
    '\r\n,Subtotal,,,,,\r\nCOL,bad row,twelve,m3,300,B1,L1\r\n';
  const read = boqRows(new TextEncoder().encode(csv));
  ok(read.ok && read.rows.length === 15 && read.rows[0][0] === 'Item Code', 'CSV rows read with the ALICE csvRows reader (quoted cells, doubled quotes): ' + (read.rows && read.rows.length));
  const head = read.rows[0], map = guessMapping(head);
  ok(map.code === 0 && map.desc === 1 && map.qty === 2 && map.unit === 3 && map.unitCost === 4 && map.zones.join() === '5,6', 'columns found by header name (case and spaces ignored): code, description, qty, unit, unit rate; Building and Level as zone columns');
  ok(mappingKey(head) === mappingKey(['item code', 'DESCRIPTION', 'qty', 'unit', 'unit rate', 'building', 'level']) && mappingKey(head) !== mappingKey(head.slice(0, 6)), 'a saved mapping is keyed by the header names, so the same BoQ layout finds it again');
  const sc = scopeFromRows(read.rows, map);
  ok(sc.scope.length === 12 && sc.skipped === 1 && sc.errors.length === 1 && /row 15/.test(sc.errors[0]), 'scope: 12 rows; the blank-code subtotal is skipped; a non-number quantity is an error naming its row (' + sc.errors.join('; ') + ')');
  ok(sc.costItems.COL.unitCost === 300 && sc.scope[0].tags.building === 'B1' && sc.scope[0].tags.level === 'L1', 'unit costs by code; each row tagged with its zone values');
  const zs = zoneSetsFrom(sc.scope, map, head);
  ok(zs.length === 2 && zs[0].id === 'building' && zs[1].items.map(i => i.name).join() === 'L1,L2,L3' && zs[1].items[0].match.level === 'L1', 'zone sets Building (B1, B2) and Level (L1-L3) in the order the BoQ lists them, each item matching its tag');
  const lv = createRelations(zs[1]);
  ok(lv.ok && lv.zoneSet.links.length === 2 && lv.zoneSet.links.every(l => l.type === 'FS' && l.copyToChildren) && lv.zoneSet.links[0].pred === 'level:L1', '"Create relations": FS chain L1 > L2 > L3, copied to children');
  ok(!createRelations(zs[1], ['level:L1', 'level:L9']).ok && /no zone level:L9/.test(createRelations(zs[1], ['level:L1', 'level:L9']).error), 'an unknown zone is refused');
  ok(/twice/.test(createRelations(zs[1], ['level:L1', 'level:L2', 'level:L1']).error || ''), 'a zone listed twice is refused');
  ok(/loop/.test(createRelations(lv.zoneSet, ['level:L3', 'level:L1']).error || ''), 'an order that loops with the links already there is refused');
  const g = generate({ scope: sc.scope, costItems: sc.costItems, zoneSets: [zs[0], lv.zoneSet],
    methodology: { items: [{ id: 'm1', name: 'Columns', level: 2, codes: ['COL'] }, { id: 'm2', name: 'Slab', level: 2, codes: ['SLB'] }], links: chain(['m1', 'm2']) },
    template: { rules: [{ kind: 'zone', set: 'building' }, { kind: 'zone', set: 'level' }, { kind: 'meth', level: 2 }] }, settings: { hoursPerDay: 8 } });
  ok(g.ok && g.leaves.length === 12 && g.leaves.find(l => l.key === 'm1|building:B1|level:L1').cost === 12 * 300 && g.links.filter(l => l.origin === 'zone').length === 2 * 2 * 2, 'the BoQ feeds generate() with no hand editing: 12 leaves, cost from the BoQ, level links in both buildings');
  const p = toDayProject(g, {});
  ok(p.activities.every(a => a.volume === a.gen.qty), 'generated activities carry the BoQ quantity as volume');
  p.resources = [{ id: 'crew', name: 'Concrete crew', kind: 'labour', cap: 4 }];
  for (const a of p.activities) a.req = { crew: 1 };
  const rd = rateDurations(p, { crew: 10 });
  ok(rd.project.activities.find(a => a.gen.key === 'm2|building:B1|level:L1').dur === 4, 'ALICE rateDurations sets durations from the BoQ quantity: 40 m2 at 10 per crew-day = 4 d');
  const x = boqRows(writeXlsx([{ name: 'BoQ', rows: read.rows.slice(0, 13) }]));
  ok(x.ok && x.rows.length === 13 && x.rows[1][2] === 12 && x.sheet === 'BoQ', 'an .xlsx BoQ reads through the same rows (sheet BoQ)');
  ok(!boqRows(new Uint8Array([0x50, 0x4b, 1, 2])).ok, 'a broken workbook is refused with a message, not thrown');
}

// later stages, one file each (exports run() -> failures); a stage file not written yet is skipped
for (const st of ['s3', 's4', 's5', 's6', 's7']) {
  let mod = null;
  try { mod = await import('./test-gen-' + st + '.mjs'); } catch (e) { if (!/Cannot find module|ERR_MODULE_NOT_FOUND/.test(String(e && (e.code || e.message)))) throw e; }
  if (mod) fails += await mod.run();
}

console.log(fails ? `\n✗ ${fails} failed` : '\n✓ generator suite passed');
process.exit(fails ? 1 : 0);

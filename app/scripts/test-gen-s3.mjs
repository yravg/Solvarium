// Intelligent Scheduling S3 (docs/roadmap/intelligent-scheduling.md; boards IS01, IS03-IS08, IS20): methodology tables, scope sets and the location
// check, template rules, settings, preview, cycle fix, the project written for api.commit, status-bar counts and the read-only assistant tools.
// Hand-computed, synthetic. Run through scripts/test-gen.mjs (npm run test:gen); exports run() -> failures.
import { generate } from '../src/analysis/gen/generate.js';
import { boqRows, guessMapping, scopeFromRows, zoneSetsFrom, createRelations } from '../src/analysis/gen/boq.js';
import { costItemList, fromCostItems, checkMethodology, setLink, removeLink, methCounts } from '../src/analysis/gen/methodology.js';
import { evalRule, orderCtx, matchSet, setsFromTag, chainage, locationCheck, applyFixes } from '../src/analysis/gen/scopeSets.js';
import { settingsOf, roundingTable, libraryOf, checkTemplate, moveRule, buildInput, treeOf, previewRows, cycleReport, writeGenerated, genCounts, genColours } from '../src/analysis/gen/template.js';
import { listTemplates, previewGeneration, explainLink } from '../src/analysis/gen/skedy.js';
import { solveCPM, makeCalendar } from '../src/engine/engine.js';

export async function run() {
  let fails = 0;
  const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
  const chain = (ids) => ids.slice(1).map((id, i) => ({ pred: ids[i], succ: id, type: 'FS', lag: 0, lagType: 'hours' }));

  console.log('S3: the road demo BoQ generates from the library, counts match S1 (IS07, IS08)');
  const SECS = ['Km 0+000', 'Km 0+200', 'Km 0+400', 'Km 0+600', 'Km 0+800'];
  const ITEMS = [['CLR', 'Clearing', 4000, 'm2', 1.2], ['EXC', 'Excavation', 1600, 'm3', 6.5], ['SUB', 'Subbase', 800, 'm3', 28], ['BAS', 'Base', 600, 'm3', 41], ['ASP', 'Asphalt', 3600, 'm2', 9.8]];
  const rows = SECS.flatMap(s => ITEMS.map(i => [i[0], i[1], i[2], i[3], i[4], s]));
  rows[12][2] = 'tbc'; // Km 0+400, SUB: not a number, left out
  const read = boqRows(new TextEncoder().encode(['Item Code,Description,Qty,Unit,Unit Rate,Section', ...rows.map(r => r.join(','))].join('\r\n')));
  const map = guessMapping(read.rows[0]), sc = scopeFromRows(read.rows, map), zs = createRelations(zoneSetsFrom(sc.scope, map, read.rows[0])[0]).zoneSet;
  const boq = { scope: sc.scope, costItems: sc.costItems, zoneSets: [zs] };
  const list = costItemList(boq.scope, boq.costItems);
  ok(list.length === 5 && list[2].code === 'SUB' && list[2].rows === 4 && list[2].qty === 3200 && list[0].unitCost === 1.2, 'cost items in BoQ order with rows, quantity and rate (SUB: 4 rows, 3,200 m3)');
  const items = fromCostItems(list);
  ok(items.length === 5 && items.every((x, i) => x.id === ITEMS[i][0] && x.level === 2 && x.codes[0] === ITEMS[i][0]), 'one methodology item per cost item');
  const road = { id: 'road', name: 'Road pavement', items, links: chain(items.map(i => i.id)) };
  const lib = libraryOf({ methodologies: [road], templates: [{ id: 't1', name: 'Road by section', methodology: 'road', rules: [{ kind: 'zone', set: 'section' }, { kind: 'meth', level: 2 }] }] }, boq);
  ok(lib.zoneSets.length === 1 && lib.zoneSets[0].fromBoq && lib.zoneSets[0].links.length === 4, 'zone sets made in BoQ to zones join the library');
  const input = buildInput(lib, boq, 't1'), g = generate(input);
  const direct = generate({ scope: sc.scope, costItems: sc.costItems, methodology: road, zoneSets: [zs], template: { rules: [{ kind: 'zone', set: 'section' }, { kind: 'meth', level: 2 }] }, settings: { defaultHours: 40, hoursPerDay: 8 } });
  ok(JSON.stringify(g.counts) === JSON.stringify(direct.counts) && g.leaves.map(l => l.key).join() === direct.leaves.map(l => l.key).join(), 'the wizard input gives the same leaves and counts as the S1 generator called directly');
  // 24 leaves; methodology 4 per section, Km 0+400 has CLR > EXC, EXC > BAS (relink), BAS > ASP = 3 -> 19; zone 5 x 4 = 20 less the two into / out of SUB at Km 0+400 = 18
  ok(g.counts.leaves === 24 && g.counts.links === 37 && g.counts.relinks === 1 && g.counts.summaries === 5 && g.counts.tasks === 29 && g.counts.maxLevel === 2 && g.counts.skipped === 1,
    'counts: 24 leaf, 37 relations (19 methodology incl. 1 relink + 18 zone), 5 summaries, 29 tasks, max level 2, 1 empty path skipped: ' + JSON.stringify(g.counts));
  ok(g.counts.duplicates === 0 && g.cycles.length === 0, 'no duplicate and no cycle');
  const w = writeGenerated(null, g, { template: 't1' });
  ok(w.ok && w.project.activities.length === 24 && solveCPM(w.project).ok, 'written as a day-grid project that solves (one full CPM)');

  console.log('S3: writing into the open schedule keeps manual tasks; a second write is refused (IS01, IS08)');
  { const H = 120, open = { key: 'custom', name: 'Site', unit: 'wd', horizon: H, defaultCal: 'c5', calendars: { c5: makeCalendar('c5', 'Mon-Fri', [1, 1, 1, 1, 1, 0, 0], 0, H) }, resources: [], activities: [{ id: 'G1', name: 'Tower crane', dur: 3, preds: [], req: {}, cal: 'c5' }], ext: { F186: boq } };
    const r = writeGenerated(open, g, { template: 't1' });
    const crane = r.project.activities.find(a => a.name === 'Tower crane'), gen = r.project.activities.filter(a => a.gen);
    ok(r.ok && crane && crane.id === 'G1' && gen.length === 24 && !gen.some(a => a.id === 'G1') && new Set(r.project.activities.map(a => a.id)).size === 25, 'the manual task keeps id G1; generated ids skip it; 25 unique ids');
    ok(r.project.ext.F186 === boq && r.project.calendars.c5 && solveCPM(r.project).ok, 'the BoQ input and the calendars stay; the schedule solves');
    ok(!writeGenerated(r.project, g).ok && /Regenerate/.test(writeGenerated(r.project, g).error), 'a schedule generated already is not written twice (Regenerate)');
    const c = genCounts(r.project);
    ok(c.leaf === 25 && c.generated === 24 && c.manual === 1 && c.relations === 37 && c.relinks === 1 && c.tasks === 30 && c.maxLevel === 2, 'status-bar counts: tasks 30, leaf 25, relations 37, generated 24, manual 1, relinks 1, max level 2');
    const col = genColours(r.project, 'meth'), byZone = genColours(r.project, 'zone:0');
    ok(col.size === 24 && !col.has('G1') && new Set(col.values()).size === 5 && new Set(byZone.values()).size === 5, 'colour by methodology: 5 colours, the manual task uncoloured; by zone: 5 colours');
  }

  console.log('S3: methodology tables (IS03)');
  { const m = { id: 'f', name: 'Frame', items: [{ id: 'g', name: 'Concrete works', level: 1 }, { id: 'A', name: 'A', level: 2, parent: 'g', codes: ['A'] }, { id: 'B', name: 'B', level: 2, parent: 'g', codes: ['B'] }], links: [] };
    let x = setLink(m, { pred: 'A', succ: 'B', type: 'FS', lag: 8 });
    x = setLink(x, { pred: 'A', succ: 'B', type: 'FS', lag: 16 });
    ok(x.links.length === 1 && x.links[0].lag === 16 && x.links[0].copyToChildren === true && x.links[0].lagType === 'hours', 'the same relation set twice is replaced, not doubled; copy to children on by default');
    x = setLink(x, { pred: 'B', succ: 'A', type: 'FS', lag: 0, constructive: 1 });
    ok(checkMethodology(x).ok, 'a constructive back link (B -> A on the next level) is not a loop');
    const loop = setLink(x, { pred: 'B', succ: 'A', type: 'SS', lag: 0 });
    ok(!checkMethodology(loop).ok && /loop/.test(checkMethodology(loop).errors.join()), 'a plain back link is a loop and is reported');
    ok(/unknown item/.test(checkMethodology(setLink(m, { pred: 'A', succ: 'Z' })).errors.join()) && /not FS/.test(checkMethodology(setLink(m, { pred: 'A', succ: 'B', type: 'XX' })).errors.join())
      && /level-1 groups/.test(checkMethodology(setLink(m, { pred: 'g', succ: 'B' })).errors.join()), 'unknown item, unknown type and a group link are refused');
    ok(/two levels/.test(checkMethodology({ items: [...m.items, { id: 'C', level: 2, parent: 'A' }], links: [] }).errors.join()), 'a third level is refused');
    const k = methCounts(x);
    ok(k.items === 2 && k.groups === 1 && k.relations === 2 && k.copy === 1 && k.constructive === 1 && removeLink(x, 0).links.length === 1, 'counts: 2 items, 1 group, 2 relations (1 copy to children, 1 constructive); delete removes one');
    const one = fromCostItems(costItemList(boq.scope, boq.costItems).slice(0, 2), { mode: 'one', name: 'Earthworks', group: 'Road' });
    ok(one.length === 2 && one[0].level === 1 && one[1].codes.join() === 'CLR,EXC' && one[1].parent === one[0].id, 'one item for all, under a new level-1 group');
  }

  console.log('S3: scope sets by rule (IS05), zone items by set and by chainage range (IS04)');
  { const scope = [];
    for (const b of ['B1', 'B2']) for (const l of ['L1', 'L2', 'L3', 'L4']) for (const [c, d] of [['SLB', 'RC slab'], ['WAL', 'Wall temporary']]) scope.push({ id: b + l + c, code: c, desc: d, qty: 10, tags: { building: b, level: l } });
    const ctx = orderCtx(scope), set = { id: 's1', rule: { conds: [{ field: 'code', op: 'is', value: 'slb' }, { field: 'tag:level', op: 'after', value: 'L2' }] } };
    const r = matchSet(set, scope, { SLB: { unitCost: 140 } });
    ok(r.n === 4 && r.qty === 40 && r.cost === 5600 && r.ids.every(id => /L[34]SLB$/.test(id)), 'Cost item is SLB and Level after L2: 4 items, 40 qty, cost 5,600 (order as the BoQ lists levels)');
    ok(evalRule({ any: true, conds: [{ field: 'desc', op: 'contains', value: 'TEMP' }, { field: 'qty', op: 'gte', value: 99 }] }, scope[1], ctx) && !evalRule({ conds: [{ field: 'desc', op: 'contains', value: 'temp', not: true }] }, scope[1], ctx), 'any of; contains ignores case; not');
    ok(evalRule({ not: true, groups: [{ conds: [{ field: 'code', op: 'is', value: 'WAL' }] }] }, scope[0], ctx) && !evalRule({ conds: [] }, scope[0], ctx), 'a negated group; an empty rule matches nothing');
    const per = setsFromTag(scope, 'level');
    ok(per.length === 4 && per[0].name === 'L1' && matchSet(per[0], scope).n === 4, 'one set per tag value, across buildings (Level L1: 4 items)');
    ok(chainage('0+180') === 180 && chainage('Km 1+250.5') === 1250.5 && chainage('12') === 12 && chainage('') === null && chainage('abc') === null, 'chainage 0+180 = 180, Km 1+250.5 = 1,250.5');
    const g2 = generate({ scope, scopeSets: [set], methodology: { items: [{ id: 'S', name: 'Slab', level: 2, codes: ['SLB'] }], links: [] },
      zoneSets: [{ id: 'hi', name: 'Upper', items: [{ id: 'hi:up', name: 'Upper slabs', set: 's1' }], links: [] }], template: { rules: [{ kind: 'zone', set: 'hi' }, { kind: 'meth', level: 2 }] } });
    ok(g2.leaves.length === 1 && g2.leaves[0].qty === 40, 'a zone item that points at a scope set takes its 4 members (qty 40)');
    const road2 = [10, 150, 199.9, 200, 450].map((ch, i) => ({ id: 'r' + i, code: 'ASP', qty: 1, tags: { ch: '0+' + String(ch).padStart(3, '0') } }));
    const g3 = generate({ scope: road2, methodology: { items: [{ id: 'A', name: 'Asphalt', level: 2, codes: ['ASP'] }], links: [] },
      zoneSets: [{ id: 'sec', name: 'Sections', items: [{ id: 'a', name: '0-200', range: { tag: 'ch', from: 0, to: 200 } }, { id: 'b', name: '200-400', range: { tag: 'ch', from: 200, to: 400 } }], links: [] }],
      template: { rules: [{ kind: 'zone', set: 'sec' }, { kind: 'meth', level: 2 }] } });
    ok(g3.leaves.map(l => l.qty).join() === '3,1', 'chainage ranges: 0+010, 0+150, 0+199.9 in 0-200 (3); 0+200 in 200-400 (from <= v < to); 0+450 in none');
    ok(generate({ ...buildInput(lib, boq, 't1'), settings: { nameJoiner: ' / ' } }).leaves[0].name === 'Km 0+000 / Clearing', 'the name joiner setting joins zone and item names');
  }

  console.log('S3: location check with fixes (IS05)');
  { const scope = [{ id: 'R1', code: 'WAL', tags: { level: 'L3' } }, { id: 'R2', code: 'WAL', tags: {} }, { id: 'R3', code: 'X', tags: { ch: '0+190' } }];
    const lvl = { id: 'level', name: 'Level', items: ['L1', 'L2', 'L3'].map(v => ({ id: 'level:' + v, name: v, match: { level: v } })), links: [] };
    const sec = { id: 'sec', name: 'Section', items: [{ id: 's1', name: 'S1', range: { tag: 'ch', from: 0, to: 200 } }, { id: 's2', name: 'S2', range: { tag: 'ch', from: 180, to: 400 } }], links: [] };
    const chk = locationCheck(scope, [lvl, sec]);
    const r2 = chk.rows.find(r => r.id === 'R2' && r.set === 'level'), r3 = chk.rows.find(r => r.id === 'R3' && r.set === 'sec');
    ok(r2 && r2.problem === 'none' && r2.fix.value === 'L3', 'R2 has no Level: the fix takes L3 from the row above');
    ok(r3 && r3.problem === 'many' && r3.zones.join() === 'S1,S2' && r3.fix.pin === 's1', 'R3 at 0+190 sits in S1 and S2: conflicting, the fix keeps the first');
    const fx = applyFixes(scope, chk.rows.filter(r => r.id !== 'R1'));
    ok(fx.scope[1].tags.level === 'L3' && fx.scope[2].zone.sec === 's1' && scope[1].tags.level === undefined, 'Apply fixes writes a copy (the input is not changed)');
    const g = generate({ scope: fx.scope, methodology: { items: [{ id: 'X', name: 'X', level: 2, codes: ['X'] }], links: [] }, zoneSets: [sec], template: { rules: [{ kind: 'zone', set: 'sec' }, { kind: 'meth', level: 2 }] } });
    ok(g.leaves.length === 1 && g.leaves[0].path[0] === 's1', 'the generator honours the pin: R3 is counted once, in S1');
    const after = locationCheck(fx.scope, [lvl, sec]).rows;
    ok(!after.some(r => (r.id === 'R2' && r.set === 'level') || (r.id === 'R3' && r.set === 'sec')) && after.filter(r => r.problem === 'none' && !r.fix).map(r => r.id).join() === 'R1,R2', 'after the fixes R2 and R3 are fine; R1 and R2 have no chainage and no fix, so they stay listed');
  }

  console.log('S3: template rules, tree, settings (IS06, IS07)');
  { const t = lib.templates[0];
    ok(checkTemplate(t, lib).ok && !checkTemplate({ ...t, rules: [{ kind: 'meth', level: 2 }, { kind: 'zone', set: 'section' }] }, lib).ok, 'methodology items must be the last rule');
    ok(/used twice/.test(checkTemplate({ ...t, rules: [{ kind: 'zone', set: 'section' }, { kind: 'zone', set: 'section' }, { kind: 'meth', level: 2 }] }, lib).errors.join())
      && /no zone set/.test(checkTemplate({ ...t, rules: [{ kind: 'zone', set: 'nope' }, { kind: 'meth', level: 2 }] }, lib).errors.join())
      && /no level-1 groups/.test(checkTemplate({ ...t, rules: [{ kind: 'meth', level: 1 }, { kind: 'meth', level: 2 }] }, lib).errors.join()), 'a set used twice, an unknown set, a level-1 rule without groups are refused');
    const mv = moveRule(t, 0, 1);
    ok(mv.rules[0].kind === 'meth' && moveRule(t, 0, -1) === t, 'Up / Down reorder; past the ends nothing moves');
    ok(buildInput(lib, { scope: [] }, 't1').error && buildInput(lib, boq, 'nope').error, 'no scope or no template: a message, no input');
    const tree = treeOf(g, { perLevel: 2 });
    ok(tree[0].text === 'Km 0+000' && tree[0].depth === 0 && tree[1].text === 'Km 0+000 – Clearing' && tree[1].depth === 1 && tree.some(x => x.text === '…' && x.more === 3), 'tree: section, then its tasks; "…" for the 3 more sections');
    const s = settingsOf({}), rt = roundingTable({ defaultHours: 40 });
    ok(s.defaultHours === 40 && s.nameJoiner === ' – ' && rt.map(r => r.days).join() === '5,1,2,2' && rt[0].minutes === 2400 && rt[3].hours === 12, 'defaults 40 h; rounding table: 40 h = 5 d (2,400 min), 6 h = 1 d, 12 h = 2 d, 30 % of 40 h = 12 h = 2 d');
  }

  console.log('S3: preview rows and the cycle report; remove one link and continue (IS08)');
  { const pr = previewRows(g, 6);
    ok(pr.length === 6 && pr[0].linksIn === 0 && pr.some(r => r.origin === 'relink' && r.name === 'Km 0+400 – Base') && pr.some(r => r.origin === 'zone'), 'sample rows: the start (no link in), a relink (Base at Km 0+400), a zone link');
    const scope = ['L1', 'L2', 'L3'].flatMap(l => ['S', 'C', 'B'].map(c => ({ id: l + c, code: c, qty: 1, tags: { lvl: l } })));
    const base = { scope, zoneSets: [{ id: 'lvl', name: 'Levels', constructive: true, items: ['L1', 'L2', 'L3'].map(l => ({ id: l, name: l, match: { lvl: l } })), links: [] }],
      methodology: { items: [{ id: 'C', name: 'Columns', level: 2, codes: ['C'] }, { id: 'B', name: 'Beams', level: 2, codes: ['B'] }, { id: 'S', name: 'Slabs', level: 2, codes: ['S'] }],
        links: [{ pred: 'C', succ: 'B', type: 'FS', lag: 0 }, { pred: 'B', succ: 'S', type: 'FS', lag: 0 }, { pred: 'S', succ: 'C', type: 'FS', lag: 0, constructive: 1 }, { pred: 'B', succ: 'S', type: 'FF', lag: -16, constructive: -1 }] },
      template: { rules: [{ kind: 'zone', set: 'lvl' }, { kind: 'meth', level: 2 }] } };
    const bad = generate(base), rep = cycleReport(bad);
    ok(!bad.ok && rep.length >= 1 && rep[0].rules.includes('constructive') && rep[0].rules.includes('methodology') && rep[0].links.every(l => l.from && l.to), 'a loop is listed with every rule that made a link in it (constructive and methodology)');
    ok(!writeGenerated(null, bad).ok, 'nothing is written while a cycle stands');
    const ff = rep.flatMap(c => c.links).filter(l => l.type === 'FF').map(l => l.key);
    const fixed = generate({ ...base, dropLinks: ff });
    ok(fixed.ok && fixed.counts.dropped === ff.length && !fixed.links.some(l => ff.includes(l.key)), 'remove the named FF links and continue: no cycle, ' + ff.length + ' dropped');
  }

  console.log('S3: assistant tools (IS20): list, preview, explain; nothing written');
  { ok(listTemplates(lib).length === 1 && listTemplates(lib)[0].name === 'Road by section', 'list_templates');
    const p = previewGeneration(lib, boq, 'road by section');
    ok(p.ok && p.counts.tasks === 29 && p.counts.links === 37 && p.cycles === 0 && !previewGeneration(lib, boq, 'x').ok, 'preview_generation by name: 29 tasks, 37 relations, 0 cycles; an unknown template is a message');
    const scope = ['L1', 'L2'].flatMap(l => ['S', 'C'].map(c => ({ id: l + c, code: c, qty: 1, tags: { lvl: l } })));
    const inp = { scope, zoneSets: [{ id: 'lvl', name: 'Levels', constructive: true, items: ['L1', 'L2'].map(l => ({ id: l, name: 'Level ' + l.slice(1), match: { lvl: l } })), links: [{ pred: 'L1', succ: 'L2', type: 'FS', lag: 30, lagType: 'pct' }] }],
      methodology: { items: [{ id: 'S', name: 'Slabs', level: 2, codes: ['S'] }, { id: 'C', name: 'Columns', level: 2, codes: ['C'] }], links: [{ pred: 'S', succ: 'C', type: 'FS', lag: 0, constructive: 1 }] },
      template: { rules: [{ kind: 'zone', set: 'lvl' }, { kind: 'meth', level: 2 }] } };
    const gg = generate(inp);
    const e1 = explainLink(inp, gg, 'S|L1>C|L2:FS'), e2 = explainLink(inp, gg, 'S|L1>S|L2:FS');
    ok(e1.ok && e1.text === 'constructive +1 from the methodology link Slabs → Columns on zone set Levels', 'explain_link: ' + e1.text);
    ok(e2.ok && /zone relation Level 1 → Level 2 of zone set Levels/.test(e2.text) && /30 %/.test(e2.text) && !explainLink(inp, gg, 'x').ok, 'explain_link: ' + e2.text);
  }
  return fails;
}

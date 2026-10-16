// Wave D / group work (Spider help: Group work, Distribute and Consolidate, Merging objects window, assign manager to a phase). Hand-computed on Fig 1 with two phases:
//   Site = A (3 d) -> B (5 d);  Roads = C (2 d), D (4 d), both after B (C finish-to-start, D start-to-start).  Project 10 d.
// Distribute makes one sub-project per phase and adds it to the programme; Consolidate merges the edited sub-projects back by the Merging objects choice
// (MERGE | EXIST | NEW, the same rule as the script command PROJCONSOLIDATEPHASE). Usage: node scripts/test-portfolio-group.mjs   (npm run test:portfolio-group)
import * as E from '../src/engine/engine.js';
import * as PF from '../src/workspace/logic/portfolio.js';
import * as GW from '../src/workspace/logic/groupWork.js';
import * as PP from '../src/workspace/logic/portfolioProps.js';
import * as M from '../src/workspace/logic/measure.js';
import { newOrg } from '../src/workspace/logic/access.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));

const master = () => { const p = E.buildDragFig1(); return { ...p, name: 'Fig1', startDate: '2024-09-02', activities: p.activities.map(a => ({ ...a, wbs: a.id === 'A' || a.id === 'B' ? 'Site' : 'Roads', preds: a.id === 'D' ? [{ id: 'B', type: 'SS', lag: 0 }] : a.preds })) }; };
const org = () => ({ ...newOrg('Org'), users: [{ id: 'u1', name: 'Ann', role: 'planner' }, { id: 'u2', name: 'Bo', role: 'planner' }, { id: 'u3', name: 'Cy', role: 'viewer' }] });
const span = (p) => E.solveCPM(p).makespan;
const base = { ...PF.newProgramme('G') };
const revive = (prog, id) => PP.fileLoader(E, prog, () => { throw new Error('base'); })({ id, src: 'file' });

console.log('phases and managers');
{
  const m = master();
  eq(GW.phasesOf(m), [{ phase: 'Site', activities: 2 }, { phase: 'Roads', activities: 2 }], 'two phases, two activities each');
  eq(GW.phasesOf({ ...m, activities: m.activities.map(a => ({ ...a, wbs: '' })) }), [], 'a project without a WBS has no phase');
  const r = GW.assignManagers(base, org(), 'Site', ['u1', 'u2', 'u1']);
  ok(r.ok, 'assign');
  eq(GW.managersOf(r.prog, org(), 'Site'), [{ id: 'u1', name: 'Ann' }, { id: 'u2', name: 'Bo' }], 'several managers, no duplicate, from the user table');
  ok(!GW.assignManagers(base, org(), 'Site', ['zz']).ok, 'a user that is not in the table is refused');
  ok(!GW.assignManagers(base, org(), '', ['u1']).ok, 'a phase is named');
  eq(GW.managersOf(GW.assignManagers(r.prog, org(), 'Site', []).prog, org(), 'Site'), [], 'an empty list clears the phase');
  ok(!('managers' in GW.assignManagers(r.prog, org(), 'Site', []).prog), 'cleared completely: the programme is as it was');
  eq(GW.managersOf(r.prog, { ...org(), users: [org().users[1]] }, 'Site'), [{ id: 'u1', name: 'u1' }, { id: 'u2', name: 'Bo' }], 'a user removed since is shown by id');
}

console.log('Distribute');
{
  const m = master(), g = GW.assignManagers(base, org(), 'Site', ['u1', 'u2']).prog;
  const r = GW.distributePhases(E, g, m, ['Site', 'Roads'], org());
  ok(r.ok, 'distributed');
  eq(r.prog.members.map(x => [x.id, x.name, x.src, x.props.type, x.props.manager, x.group.node]), [['fig1_site', 'Site', 'file', 'subproject', 'Ann, Bo', 'Site'], ['fig1_roads', 'Roads', 'file', 'subproject', '', 'Roads']], 'one sub-project per phase, type subproject, managers of the phase');
  const site = revive(r.prog, 'fig1_site'), roads = revive(r.prog, 'fig1_roads');
  eq([site.activities.map(a => a.id), span(site)], [['A', 'B'], 8], 'Site: A, B, 8 d');
  eq([roads.activities.map(a => a.id), roads.activities.map(a => a.preds.length), span(roads)], [['C', 'D'], [0, 0], 4], 'Roads: C, D; the links to B stay with the master; 4 d');
  ok(!('F75' in (site.ext || {})), 'the programme is not copied into its sub-projects');
  eq([site.ext.F67sub.master, site.ext.F67sub.node, site.ext.F67sub.base.length], ['Fig1', 'Site', 2], 'the sub-project knows its master, phase and base snapshot');
  const again = GW.distributePhases(E, r.prog, m, ['Site', 'Roads'], org());
  ok(again.ok, 'a phase already distributed is mailed again (see the version checks)');
  const one = GW.distributePhases(E, r.prog, m, ['Site', 'Nowhere'], org());
  ok(!one.ok, 'an unknown phase is refused and nothing is added');
  eq(GW.distributePhases(E, base, m, ['Roads'], org()).prog.members.map(x => x.props.manager), [''], 'no manager assigned: blank');
  eq(GW.distributedPhases(r.prog), ['Site', 'Roads'], 'the programme lists the phases it has distributed');
}

console.log('Consolidate (Merging objects)');
{
  const m = master(), d = GW.distributePhases(E, base, m, ['Site', 'Roads'], org()).prog;
  // the managers return edited sub-projects: Site gets B 5 -> 7 d and a new activity E after B; Roads renames C to Pave
  const siteP = revive(d, 'fig1_site'), roadsP = revive(d, 'fig1_roads');
  const site2 = { ...siteP, activities: [...siteP.activities.map(a => (a.id === 'B' ? { ...a, dur: 7 } : a)), { id: 'E', name: 'Extra', dur: 1, preds: [{ id: 'B', type: 'FS', lag: 0 }], req: {}, wbs: 'Site', cal: 'all7' }] };
  const roads2 = { ...roadsP, activities: roadsP.activities.map(a => (a.id === 'C' ? { ...a, name: 'Pave' } : a)) };
  let prog = GW.replaceSub(E, d, 'fig1_site', site2).prog;
  prog = GW.replaceSub(E, prog, 'fig1_roads', roads2).prog;
  eq(revive(prog, 'fig1_site').ext.F67sub.node, 'Site', 'a returned file keeps the sub-project record');

  const pv = GW.consolidatePreview(E, prog, m, 'MERGE');
  eq(pv.rows.map(r => [r.id, r.changed, r.added, r.removed, r.conflicts, r.stale]), [['fig1_site', 1, 1, 0, 0, false], ['fig1_roads', 1, 0, 0, 0, false]], 'MERGE preview: Site changes B and adds E, Roads changes C; master unchanged since the split');
  const merge = GW.consolidate(E, prog, m, 'MERGE');
  eq([merge.ok, merge.project.activities.length, merge.project.activities.find(a => a.id === 'B').dur, merge.project.activities.find(a => a.id === 'C').name, span(merge.project)], [true, 5, 7, 'Pave', 12], 'MERGE: B 7 d, C renamed, E added; project 12 d (A 3 + B 7 + C 2)');
  eq(merge.project.activities.find(a => a.id === 'E').preds, [{ id: 'B', type: 'FS', lag: 0 }], 'the added activity keeps its link');
  eq(merge.project.activities.find(a => a.id === 'C').preds.map(p => p.id), ['B'], 'the link to work outside the phase comes back from the base snapshot');
  const exist = GW.consolidate(E, prog, m, 'EXIST');
  eq([exist.project.activities.map(a => a.id), exist.project.activities.find(a => a.id === 'B').dur, exist.project.activities.find(a => a.id === 'C').name], [['A', 'B', 'C', 'D', 'E'], 5, 'C'], 'EXIST: existing objects are left, new ones added');
  const nw = GW.consolidate(E, prog, m, 'NEW');
  eq([nw.project.activities.map(a => a.id), nw.project.activities.find(a => a.id === 'B').dur, nw.project.activities.find(a => a.id === 'B_2').dur, nw.project.activities.find(a => a.id === 'C_2').name], [['A', 'B', 'C', 'D', 'E', 'B_2', 'C_2'], 5, 7, 'Pave'], 'NEW: changed objects come in as new ones, the old stay');
  eq(GW.consolidate(E, prog, m, 'MERGE', ['fig1_roads']).project.activities.map(a => a.id), ['A', 'B', 'C', 'D'], 'only the chosen sub-projects are merged');
  ok(!GW.consolidate(E, prog, m, 'BOTH').ok, 'an unknown mode is refused');
  ok(!GW.consolidate(E, base, m, 'MERGE').ok, 'nothing to consolidate without sub-projects');
  // the master moved since the split: a conflict keeps the master value
  const moved = { ...m, activities: m.activities.map(a => (a.id === 'B' ? { ...a, dur: 6 } : a)) };
  const cp = GW.consolidatePreview(E, prog, moved, 'MERGE');
  eq([cp.rows[0].stale, cp.rows[0].conflicts], [true, 1], 'the master changed B too: stale, one conflict');
  eq(GW.consolidate(E, prog, moved, 'MERGE').project.activities.find(a => a.id === 'B').dur, 6, 'the conflict keeps the master value');
  const other = { ...m, name: 'Other' };
  eq(GW.consolidatePreview(E, prog, other, 'MERGE').rows.length, 0, 'a sub-project of another master is left out');
  eq(M.mergeByMode(m, M.subFileOf(revive(prog, 'fig1_site')), 'MERGE').created, [], 'mergeByMode: nothing created in MERGE');
  eq(M.mergeByMode(m, M.subFileOf(revive(prog, 'fig1_site')), 'NEW').created, ['B_2'], 'mergeByMode: NEW lists the new ids');
}


console.log('Help cross-check: version per mailing, any WBS level, manager descent, responsible manager, delete unused');
{
  const m = master(), r1 = GW.distributePhases(E, base, m, ['Site', 'Roads'], org());
  eq(revive(r1.prog, 'fig1_site').ext.F67sub.masterVer, '1', 'the first mailing is version 1');
  const r2 = GW.distributePhases(E, r1.prog, m, ['Site'], org());
  ok(r2.ok && r2.prog.members.length === 2, 'a phase mailed again is replaced, not added');
  eq([revive(r2.prog, 'fig1_site').ext.F67sub.masterVer, revive(r2.prog, 'fig1_roads').ext.F67sub.masterVer], ['2', '1'], 'its version is the previous one plus 1; the other phase keeps its own');
  const deep = { ...m, activities: m.activities.map(a => ({ ...a, wbs: a.id === 'A' ? 'Site / North' : a.id === 'B' ? 'Site / South' : a.wbs })) };
  eq(GW.nodesOf(deep).map(n => [n.node, n.level, n.activities]), [['Site', 1, 2], ['Site / North', 2, 1], ['Site / South', 2, 1], ['Roads', 1, 2]], 'every WBS level is a node: path, level, activities');
  const dn = GW.distributePhases(E, base, deep, ['Site / North'], org());
  eq([dn.ok, dn.ok && revive(dn.prog, dn.prog.members[0].id).activities.map(a => a.id)], [true, ['A']], 'a second-level phase is distributed on its own');
  ok(!GW.distributePhases(E, base, deep, ['Site', 'Site / North'], org()).ok, 'a phase and one of its own sub-phases cannot go together');
  const gm = GW.assignManagers(base, org(), 'Site / South', ['u1']).prog;
  const ds = GW.distributePhases(E, gm, deep, ['Site'], org());
  eq(ds.ok && ds.prog.members.map(x => [x.group.node, x.props.manager]), [['Site / South', 'Ann']], 'no manager on Site: the program moves down to the phase that has one');
  const none = GW.distributePhases(E, GW.assignManagers(base, org(), 'Roads', ['u1']).prog, deep, ['Site'], org());
  ok(!none.ok && /manager/.test(none.error), 'managers are in use but none below Site has one: nothing is sent');
  const g2 = GW.assignManagers(base, org(), 'Site', ['u1', 'u2']).prog, d2 = GW.distributePhases(E, g2, m, ['Site'], org()).prog;
  ok(!GW.replaceSub(E, d2, 'fig1_site', revive(d2, 'fig1_site'), 'u2').ok, 'only the responsible manager (first in the list) returns a sub-project: the second is refused');
  ok(GW.replaceSub(E, d2, 'fig1_site', revive(d2, 'fig1_site'), 'u1').ok, 'the responsible manager is accepted');
  const rm = { ...m, resources: [{ id: 'R1', name: 'R1', cap: 1 }, { id: 'R2', name: 'R2', cap: 1 }], activities: m.activities.map(a => a.id === 'A' ? { ...a, req: { R1: 1 } } : a) };
  const keep = GW.distributePhases(E, base, rm, ['Site'], org()), drop = GW.distributePhases(E, base, rm, ['Site'], org(), { RES: true });
  eq([revive(keep.prog, 'fig1_site').resources.map(r => r.id), revive(drop.prog, 'fig1_site').resources.map(r => r.id)], [['R1', 'R2'], ['R1']], 'Delete unused resources: the sub-project keeps only the resources its activities use');
}

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);

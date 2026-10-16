// Round 3 of the assignment-row pop-up (help 272-273, 278-284, 298): skill pool rows, team rows, Color / Replace / Remove from skill / Cut / Paste. Hand-computed.
import { spiderToProject } from '../src/io/spider.js';
import { asgFile } from './gantt-asg-synth.mjs';
import { asgTree } from '../src/analysis/gantt/asgTree.js';
import { asgTarget, targetResources, deleteAsg, colorAsg, replaceAsg, removeFromSkill, cutAsg, pasteAsg } from '../src/workspace/logic/ganttAsgMenu.js';
import { readAssignments, setAssignment } from '../src/workspace/logic/resModel.js';
import { readSkills, readTeams } from '../src/workspace/logic/crews.js';
let fails = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) fails++; console.log((ok ? '  ok  ' : '  FAIL ') + m + (ok ? '' : '  got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b))); };
// Spider file: A = crew CRW (G, 2 W, pool BUL) + pool member B2 + X
const sp = spiderToProject(JSON.stringify(asgFile())).project, tree = asgTree(sp, 'A');
const row = (code, lvl) => tree.find(r => r.code === code && (lvl == null || r.lvl === lvl));
eq(asgTarget('A', row('BUL'), sp), { kind: 'asgMulti', key: 'A|c|CRW', act: 'A', skill: 'BUL' }, 'a pool inside a crew opens the crew assignment');
eq(asgTarget('A', row('B2', 2), sp), { kind: 'member', skill: 'BUL', res: 'B2', act: 'A' }, 'a pool member row is a member of skill BUL');
eq(asgTarget('A', row('G', 2), sp), null, 'a crew member row has no menu');
eq(asgTarget('A', row('X'), sp).canDelete, true, 'a resource of its own can be deleted');
const rm = removeFromSkill(sp, 'BUL', 'B2');
eq(readSkills(rm.project).find(s => s.code === 'BUL').members.map(m => m.res), ['B1'], 'Remove from skill drops B2 and keeps B1');
eq(removeFromSkill(rm.project, 'BUL', 'B1').error, 'members', 'the last member cannot leave the skill');
eq(removeFromSkill(sp, 'BUL', 'ZZ').error, 'unknown', 'a resource that is not a member is refused');
const col = colorAsg(sp, asgTarget('A', row('X'), sp), '#C8553D');
eq(col.project.resources.find(r => r.id === 'X').color, '#C8553D', 'Color sets the colour of the resource');
// day grid: A uses R1 (2) and R2 (1), team T on both
let p = { name: 't', defaultCal: 'C', calendars: { C: { work: [1, 1, 1, 1, 1, 0, 0] } },
  resources: [{ id: 'R1', name: 'Crew', cap: 3, rate: 80 }, { id: 'R2', name: 'Crane', cap: 2, rate: 200 }, { id: 'R3', name: 'Truck', cap: 1, rate: 50 }],
  activities: [{ id: 'A', name: 'A', dur: 3, preds: [], req: { R1: 2, R2: 1 } }, { id: 'B', name: 'B', dur: 2, preds: [], req: {} }], ext: {} };
p = setAssignment(p, 'A|r|R1', { team: 'T1' }).project; p = setAssignment(p, 'A|r|R2', { team: 'T1' }).project;
const t2 = asgTree(p, 'A');
eq(t2.map(r => [r.lvl, r.kind, r.code]), [[1, 'team', 'T1'], [2, 'res', 'R1'], [2, 'res', 'R2']], 'resources with a team label sit under a team row');
eq(t2[0].number, 2, 'the team row counts its members');
const tt = asgTarget('A', t2[0], p);
eq(tt, { kind: 'team', key: 'A|T1', team: 'T1', act: 'A' }, 'a team row opens the team properties key A|T1');
eq(asgTarget('A', t2[1], p), { kind: 'asg', key: 'A|r|R1', canDelete: true, res: 'R1', act: 'A' }, 'a resource under a team is a plain assignment');
eq(targetResources(p, tt), ['R1', 'R2'], 'a team row stands for its members');
const tc = colorAsg(p, tt, '#3B6EA5');
eq(readTeams(tc.project, 'A')[0].color, '#3B6EA5', 'Color on a team row colours the team');
eq(asgTree(tc.project, 'A')[0].color, '#3B6EA5', 'and the team row carries it');
const dt = deleteAsg(p, tt);
eq(readAssignments(dt.project).rows.map(r => r.key), [], 'Delete team removes its assignments');
eq(replaceAsg(p, asgTarget('A', t2[1], p), 'R3').project && readAssignments(replaceAsg(p, asgTarget('A', t2[1], p), 'R3').project).rows.map(r => r.key).sort(), ['A|r|R2', 'A|r|R3'], 'Replace swaps R1 for R3 on this activity');
eq(replaceAsg(p, asgTarget('A', t2[1], p), 'R1').error, 'same', 'replacing a resource by itself is refused');
const cut = cutAsg(p, asgTarget('A', t2[1], p));
eq([cut.clip, readAssignments(cut.project).rows.map(r => r.key)], [{ res: 'R1', number: 2 }, ['A|r|R2']], 'Cut removes the assignment and keeps { R1, 2 }');
const pasted = pasteAsg(cut.project, 'B', cut.clip);
eq(readAssignments(pasted.project).rows.filter(r => r.act === 'B').map(r => [r.key, r.number]), [['B|r|R1', 2]], 'Paste on B adds R1 x2');
const again = pasteAsg(pasted.project, 'B', cut.clip);
eq(readAssignments(again.project).rows.find(r => r.key === 'B|r|R1').number, 4, 'a second paste adds to the number: 2 + 2 = 4');
eq(pasteAsg(p, 'B', null).error, 'noclip', 'Paste with an empty clipboard is refused');
if (fails) { console.log(fails + ' failed'); process.exit(1); } console.log('all passed');

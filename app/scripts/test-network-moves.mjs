// Help wave E2: Activity Network Show WBS (one frame per phase) and the Shift-drag move of an activity between phases (help IDH_MoveOperInPert), hand-computed.
import assert from 'node:assert/strict';
import { layeredLayout, phaseMove, NODE } from '../src/workspace/logic/diagrams.js';
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const act = (id, wbs, preds = []) => ({ id, name: id, dur: 2, wbs, preds: preds.map(p => ({ id: p, type: 'FS', lag: 0 })) });
const proj = { name: 'T', activities: [act('A', 'P1'), act('B', 'P1', ['A']), act('C', 'P2', ['B'])] };

console.log('Show WBS layout');
const flat = layeredLayout(proj, {});
ok(!flat.scene.boxes.some(b => b.frame), 'without Show WBS there is no frame');
const L = layeredLayout(proj, { byPhase: true });
const frames = L.scene.boxes.filter(b => b.frame);
eq(frames.map(b => b.id), ['wbs:P1', 'wbs:P2'], 'one frame per phase, first appearance order');
ok(L.scene.boxes[0].frame && L.scene.boxes[1].frame, 'frames come first so the activities draw on top');
const step = NODE.w + NODE.gx, h1 = 22 + NODE.h + 10;
eq([frames[0].x, frames[0].y, frames[0].w, frames[0].h], [0, 0, 2 * step - NODE.gx + 20, h1], 'P1 frame spans ranks 0-1 with 10 padding and a 22 header');
eq([frames[1].x, frames[1].y], [2 * step, h1 + NODE.gy], 'P2 frame is stacked below, over rank 2');
const A = L.nodes.find(x => x.id === 'A'), C = L.nodes.find(x => x.id === 'C');
eq([A.x, A.y], [10, 22], 'A sits inside its frame, under the header');
eq([C.x, C.y], [2 * step + 10, h1 + NODE.gy + 22], 'C sits inside the P2 frame');
ok(L.scene.height === h1 + NODE.gy + (22 + NODE.h + 10), 'scene height is the two frames and the gap');

console.log('Shift-drag move');
const m1 = phaseMove(proj, 'A', 'wbs:P2');
ok(m1.ok && m1.project.activities.find(a => a.id === 'A').wbs === 'P2', 'drop on a phase frame moves the activity there');
ok(proj.activities[0].wbs === 'P1', 'the original project is untouched');
const m2 = phaseMove(proj, 'A', 'C');
ok(m2.ok && m2.phase === 'P2', 'drop on an activity of another phase uses that activity phase');
eq(phaseMove(proj, 'A', 'B'), { ok: false, reason: 'same' }, 'drop on an activity of its own phase changes nothing');
eq(phaseMove(proj, 'A', 'wbs:P1'), { ok: false, reason: 'same' }, 'drop on its own frame changes nothing');
eq(phaseMove(proj, 'Z', 'C').reason, 'unknown', 'unknown activity is refused');
eq(phaseMove(proj, 'A', 'nope').reason, 'unknown', 'unknown target is refused');
const m3 = phaseMove(proj, 'C', 'wbs:');
ok(m3.ok && !('wbs' in m3.project.activities[2]), 'drop on the no-phase frame takes the phase off');
eq(layeredLayout(m1.project, { byPhase: true }).scene.boxes.filter(b => b.frame).map(b => b.id), ['wbs:P2', 'wbs:P1'], 'layout follows the move: A now opens the P2 frame');
console.log(n + ' checks');

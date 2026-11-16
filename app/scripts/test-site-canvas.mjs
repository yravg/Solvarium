// G36 site canvas (docs/design/site-canvas, C-01 C-03 C-04 C-05 C-06 C-07 C-08): src/site/canvas.js, upload.js, paint.js. Hand-computed.
// Node only (fast gate).
import { GRID, snap, cleanCanvas, addBlock, moveBlock, resizeBlock, setShape, setText, renameBlock, removeBlock, blockAt, setPoints,
  tieTasks, untieTasks, tasksOf, blocksOf, addSequence, removeSequence, sequenceChains, setImage, setLock, setSnap, blocksFromWbs, blocksFromProperty } from '../src/site/canvas.js';
import { markupRects } from '../src/site/markup.js';
import { checkUpload, MAX_BYTES, MAX_PAGES, kindOf } from '../src/site/upload.js';
import { blockSpan, blockPaint, readable, blockStateAt, stepDay, frameDays, groupByBlock, filterByBlocks, staleTies, sequenceLinks, applySequence, STATUS_COLOURS } from '../src/site/paint.js';
import { makeCalendar } from '../src/engine/engine.js';
import { EN, ID } from '../src/site/strings.js';
import { solutionLapse } from '../src/site/lapse.js';
import { groupKeyOf, structuresAvailable, blockKeys } from '../src/analysis/gantt/filters.js';
import { normalizeSettings, STRUCTURES } from '../src/analysis/gantt/settings.js';
import { findSolutions } from '../src/agent/workflow/explore.js';
import * as E from '../src/engine/engine.js';
import { scheduleApi } from '../src/agent/scheduleApi.js';
import { checkSpec } from '../src/agent/scheduleBuilder.js';
import { packById } from '../src/agent/industry/index.js';
const { airl, solveCPM } = E;
import { readFileSync } from 'node:fs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

console.log('snap');
ok(GRID === 10, 'the grid is 10 plan units');
ok(snap(14) === 10 && snap(15) === 20 && snap(-4) === 0, 'snap rounds to the nearest 10 (15 up, -4 to 0)');
ok(snap(14, 10, false) === 14, 'snap off leaves the value');

console.log('clean (trust boundary)');
const e = cleanCanvas(null);
ok(eq(e.blocks, []) && e.snap === true && e.image === null && eq(e.seq, []) && e.by === 'crew' && e.days === 'working', 'nothing stored = empty canvas, snap on, colour by crew, working days');
const dirty = cleanCanvas({ blocks: [{ id: 'a', name: 'X', shape: 'star', x: 5000, y: -3, w: 0, h: 'q', text: { value: 'hi', size: 999 }, tasks: ['T1', 'T1', 7, ''] }, { id: 'a' }, null], by: 'nope', days: 'weeks', seq: [{ from: 'a', to: 'a' }, { from: 'a', to: 'zz' }] });
const b0 = dirty.blocks[0];
ok(dirty.blocks.length === 1, 'duplicate ids and non objects are dropped');
ok(b0.shape === 'rect' && b0.x === 990 && b0.y === 0 && b0.w === 10 && b0.h === 10, 'unknown shape = rect, coordinates clamp to the 1000 x 700 board, size at least 10');
ok(b0.text.size === 48 && b0.text.value === 'hi', 'text size clamps to 12..48');
ok(eq(b0.tasks, ['T1']), 'tasks: duplicates, numbers and empty strings dropped');
ok(dirty.by === 'crew' && dirty.days === 'working' && eq(dirty.seq, []), 'unknown colour / days fall back; a sequence to itself or to a missing block is dropped');

console.log('draw, move, resize, shape, text');
let c = cleanCanvas(null);
let r = addBlock(c, { x: 14, y: 26, w: 96, h: 44, name: 'Yard A slab' });
ok(r.id === 'b1', 'first block is b1');
let b = r.canvas.blocks[0];
ok(b.x === 10 && b.y === 30 && b.w === 100 && b.h === 40 && b.shape === 'rect', 'drawn with snap on: 14,26,96,44 -> 10,30,100,40');
r = addBlock(setSnap(r.canvas, false), { x: 14, y: 26, w: 96, h: 44 });
ok(r.id === 'b2' && r.canvas.blocks[1].x === 14 && r.canvas.blocks[1].w === 96, 'snap off places it freely');
c = r.canvas;
c = moveBlock(c, 'b2', 7, 7);
ok(c.blocks[1].x === 21 && c.blocks[1].y === 33, 'move with snap off adds the offset exactly (14+7, 26+7)');
c = moveBlock(setSnap(c, true), 'b2', 0, 0);
ok(c.blocks[1].x === 20 && c.blocks[1].y === 30, 'move with snap on lands on the grid (21 -> 20, 33 -> 30)');
c = moveBlock(c, 'b2', -999, 5000);
ok(c.blocks[1].x === 0 && c.blocks[1].y === 700 - c.blocks[1].h, 'a move cannot leave the board');
c = resizeBlock(c, 'b1', 33, 3);
ok(c.blocks[0].w === 30 && c.blocks[0].h === 10, 'resize snaps (33 -> 30) and keeps at least 10 (3 -> 10 after snap 0 -> 10)');
c = tieTasks(c, 'b1', ['B-210', 'B-220']);
c = setShape(c, 'b1', 'circle');
ok(c.blocks[0].shape === 'circle' && eq(c.blocks[0].tasks, ['B-210', 'B-220']), 'changing the shape keeps the tasks');
c = setShape(c, 'b1', 'custom');
ok(c.blocks[0].shape === 'custom' && c.blocks[0].pts.length === 4, 'custom starts as the 4-point diamond');
ok(eq(setShape(c, 'b1', 'star'), c), 'an unknown shape is ignored');
c = setPoints(c, 'b1', [[0, 0], [1, 0], [0.5, 1]]);
ok(eq(c.blocks[0].pts, [[0, 0], [1, 0], [0.5, 1]]), 'custom points set');
ok(eq(setPoints(c, 'b1', [[0, 0], [1, 1]]).blocks[0].pts, [[0, 0], [1, 0], [0.5, 1]]), 'fewer than 3 points are refused');
c = setText(c, 'b1', 'Stand here', 14);
ok(c.blocks[0].text.value === 'Stand here' && c.blocks[0].text.size === 14, 'text with a size');
c = setText(c, 'b1', 'Stand here', 2);
ok(c.blocks[0].text.size === 12, 'text size at least 12');
c = renameBlock(c, 'b1', '  Crane pad  ');
ok(c.blocks[0].name === 'Crane pad', 'rename trims');

console.log('hit test (topmost wins)');
let h = cleanCanvas(null);
h = addBlock(h, { x: 0, y: 0, w: 100, h: 100 }).canvas;
h = addBlock(h, { x: 50, y: 50, w: 100, h: 100 }).canvas;
ok(blockAt(h, 75, 75) === 'b2' && blockAt(h, 25, 25) === 'b1' && blockAt(h, 300, 300) === null, 'topmost block under the point, none outside');
h = setShape(h, 'b2', 'circle');
ok(blockAt(h, 52, 52) === 'b1', 'the corner of a circle block is not inside it (falls through to the block below)');
ok(blockAt(h, 100, 100) === 'b2', 'the centre of the circle is inside');

console.log('tie tasks to blocks (one task, many blocks)');
let t = cleanCanvas(null);
t = addBlock(t, { x: 0, y: 0, w: 50, h: 50, name: 'Yard A slab' }).canvas;
t = addBlock(t, { x: 100, y: 0, w: 50, h: 50, name: 'Shed frame' }).canvas;
t = tieTasks(t, 'b1', ['B-210', 'B-220']);
t = tieTasks(t, 'b2', ['B-220', 'D-410']);
ok(eq(tasksOf(t, 'b1'), ['B-210', 'B-220']) && eq(tasksOf(t, 'b2'), ['B-220', 'D-410']), 'a block holds many tasks');
ok(eq(blocksOf(t, 'B-220'), ['b1', 'b2']) && eq(blocksOf(t, 'B-210'), ['b1']) && eq(blocksOf(t, 'Z'), []), 'B-220 is on two blocks');
t = tieTasks(t, 'b1', ['B-210', 'X-1']);
ok(eq(tasksOf(t, 'b1'), ['B-210', 'B-220', 'X-1']), 'tying again adds only the new task');
t = untieTasks(t, 'b1', ['B-220']);
ok(eq(tasksOf(t, 'b1'), ['B-210', 'X-1']) && eq(blocksOf(t, 'B-220'), ['b2']), 'untie takes it off one block only');
ok(eq(tieTasks(t, 'nope', ['A']), t), 'tying to a missing block changes nothing');

console.log('sequence between blocks');
let s = cleanCanvas(null);
for (const n of ['Gate', 'Yard A', 'Shed', 'Yard B']) s = addBlock(s, { x: 0, y: 0, w: 20, h: 20, name: n }).canvas;
let q = addSequence(s, 'b1', 'b2'); ok(q.ok && q.canvas.seq.length === 1, 'Gate -> Yard A');
q = addSequence(q.canvas, 'b2', 'b3'); ok(q.ok, 'Yard A -> Shed');
q = addSequence(q.canvas, 'b1', 'b4'); ok(q.ok && q.canvas.seq.length === 3, 'Gate -> Yard B');
ok(addSequence(q.canvas, 'b1', 'b2').reason === 'duplicate', 'the same line twice is refused');
ok(addSequence(q.canvas, 'b3', 'b1').reason === 'cycle', 'Shed -> Gate would close a loop and is refused');
ok(addSequence(q.canvas, 'b1', 'b1').reason === 'self', 'a block cannot follow itself');
ok(addSequence(q.canvas, 'b1', 'zz').reason === 'missing', 'a missing block is refused');
const ch = sequenceChains(q.canvas);
ok(eq(ch.map(x => x.map(i => i)), [['b1', 'b2', 'b3'], ['b1', 'b4']]), 'chains read like the board: Gate -> Yard A -> Shed, Gate -> Yard B');
let z = removeBlock(q.canvas, 'b2');
ok(z.blocks.length === 3 && eq(z.seq, [{ from: 'b1', to: 'b4' }]), 'removing a block removes its lines');
ok(eq(removeSequence(q.canvas, 'b1', 'b4').seq, [{ from: 'b1', to: 'b2' }, { from: 'b2', to: 'b3' }]), 'one line removed');

console.log('image and lock');
let im = cleanCanvas(null);
ok(setLock(im, true).canvas === im && setLock(im, true).ok === false, 'lock stays off until an image is here');
im = setImage(im, { name: 'sample-yard.svg', kind: 'svg', pages: 1, data: 'data:image/svg+xml;base64,AA==' });
ok(im.image.name === 'sample-yard.svg' && im.image.page === 1 && im.image.locked === false, 'image set on page 1, not locked');
let lk = setLock(im, true);
ok(lk.ok && lk.canvas.image.locked === true, 'lock on once an image is here');
ok(eq(cleanCanvas({ image: { name: 'x', kind: 'exe', pages: 1, data: 'data:x' } }).image, null), 'an image of an unknown kind is dropped by clean');
ok(cleanCanvas({ image: { name: 'x', kind: 'pdf', pages: 99, page: 99, data: 'data:application/pdf;base64,AA==' } }).image.pages === 10, 'pages above 10 clamp on load');

console.log('upload check (type by content, size, pages)');
const bytes = (...a) => new Uint8Array(a);
const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0);
const jpg = bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0);
const pdf = new TextEncoder().encode('%PDF-1.4\n');
const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
ok(kindOf(png) === 'png' && kindOf(jpg) === 'jpg' && kindOf(pdf) === 'pdf' && kindOf(svg) === 'svg', 'kinds by content');
ok(kindOf(new TextEncoder().encode('hello notes')) === null, 'plain text is not an image');
ok(checkUpload({ name: 'plan.png', bytes: png }).ok, 'png accepted');
ok(checkUpload({ name: 'notes.txt', bytes: new TextEncoder().encode('hello') }).reason === 'type', 'notes.txt refused: type');
ok(checkUpload({ name: 'fake.png', bytes: new TextEncoder().encode('hello') }).reason === 'type', 'a text file named .png is still refused (content decides)');
ok(checkUpload({ name: 'big.png', bytes: png, size: MAX_BYTES + 1 }).reason === 'size', 'over the size cap refused');
ok(checkUpload({ name: 'a.pdf', bytes: pdf, pages: MAX_PAGES + 4 }).reason === 'pages', '14 pages refused (limit ' + MAX_PAGES + ')');
ok(checkUpload({ name: 'a.pdf', bytes: pdf, pages: 10 }).ok, '10 pages accepted');
ok(checkUpload({ name: 'a.svg', bytes: new TextEncoder().encode('<svg><script>alert(1)</script></svg>') }).reason === 'unsafe', 'SVG with a script is refused (it would run in the page)');
ok(checkUpload({ name: 'a.svg', bytes: new TextEncoder().encode('<svg onload="x()"></svg>') }).reason === 'unsafe', 'SVG with an event handler is refused');
ok(checkUpload({ name: 'a.png', bytes: new Uint8Array(0) }).reason === 'empty', 'an empty file is refused');

// ---- paint, days, timelapse, group and filter (C-06, C-07, C-08). Calendar: Monday start, Mon-Fri work, so day 5 and 6 are a weekend.
console.log('block span: working days and calendar days');
const cal = makeCalendar('wd5', 'Std', [1, 1, 1, 1, 1, 0, 0], 0, 100);
const act = (id, dur, req, preds) => ({ id, name: id, dur, req: req || {}, preds: preds || [], cal: 'wd5' });
const project = {
  defaultCal: 'wd5', calendars: { wd5: cal },
  resources: [{ id: 'LAB', name: 'Laborers' }, { id: 'ELE', name: 'Electricians', kind: 'crew', color: '#7D5BA6' }, { id: 'EXC', name: 'Excavators', kind: 'equipment', color: '#C88A2D' }, { id: 'CON', name: 'Concrete', kind: 'material' }],
  activities: [act('T1', 5, { LAB: 4, EXC: 1 }), act('T2', 5, { LAB: 2, CON: 10 }), act('T3', 3, { ELE: 4 }), act('T4', 4, {}), act('T5', 2, {})],
};
const cpm = { S: { T1: 0, T2: 7, T3: 12, T4: 15, T5: 20 }, F: { T1: 5, T2: 12, T3: 15, T4: 19, T5: 22 } };
let cv = cleanCanvas(null);
cv = addBlock(cv, { x: 0, y: 0, w: 50, h: 50, name: 'Gate' }).canvas;
cv = addBlock(cv, { x: 100, y: 0, w: 50, h: 50, name: 'Yard' }).canvas;
cv = addBlock(cv, { x: 200, y: 0, w: 50, h: 50, name: 'Shed' }).canvas;
cv = tieTasks(cv, 'b1', ['T1', 'T2']); cv = tieTasks(cv, 'b2', ['T2', 'T3']); cv = tieTasks(cv, 'b3', ['T4']);
let sp = blockSpan(project, cpm, cv.blocks[0]);
ok(sp.start === 0 && sp.finish === 12 && sp.calendar === 12 && sp.working === 10, 'Gate: days 0..12 = 12 calendar days, 10 working (days 5 and 6 are the weekend; day 12 is the exclusive finish)');
sp = blockSpan(project, cpm, cv.blocks[1]);
ok(sp.start === 7 && sp.finish === 15 && sp.calendar === 8 && sp.working === 6, 'Yard: days 7..15 = 8 calendar, 6 working (Sat 12 and Sun 13 off)');
ok(blockSpan(project, cpm, { tasks: [] }) === null && blockSpan(project, cpm, { tasks: ['nope'] }) === null, 'no scheduled task = no span');

console.log('colour by crew, equipment, material, status');
let pt = blockPaint(project, cpm, cv, { by: 'crew', day: 3 });
ok(pt.blocks[0].key === 'LAB' && pt.blocks[0].label === 'Laborers', 'Gate crew = Laborers (4x5 + 2x5 = 30 labourer-days)');
ok(pt.blocks[1].key === 'ELE' && pt.blocks[1].colour === '#7D5BA6', 'Yard crew = Electricians (4x3 = 12 beats Laborers 2x5 = 10), colour from the resource');
ok(pt.blocks[2].key === null && pt.blocks[2].colour === STATUS_COLOURS.none, 'Shed has no crew demand: neutral colour');
ok(eq(pt.legend.map(l => l.key), ['LAB', 'ELE']), 'legend lists only what is used, in block order');
pt = blockPaint(project, cpm, cv, { by: 'equipment', day: 3 });
ok(pt.blocks[0].key === 'EXC' && pt.blocks[1].key === null, 'equipment: Gate has the excavator, Yard none');
pt = blockPaint(project, cpm, cv, { by: 'material', day: 3 });
ok(pt.blocks[0].key === 'CON' && pt.blocks[1].key === 'CON' && pt.blocks[2].key === null, 'material: concrete on both Gate and Yard');
ok(blockPaint(project, cpm, cv, { by: 'crew', day: 3 }).blocks[0].colour !== '' && /^#[0-9A-F]{6}$/i.test(blockPaint(project, cpm, cv, { by: 'crew', day: 3 }).blocks[0].colour), 'a resource with no colour gets a palette colour');
pt = blockPaint(project, cpm, cv, { by: 'status', day: 3 });
ok(eq(pt.blocks.map(b => b.key), ['progress', 'notstarted', 'notstarted']) && pt.blocks[0].colour === STATUS_COLOURS.progress, 'status on day 3: Gate in progress, Yard and Shed not started');
ok(pt.blocks[0].working === 10 && pt.blocks[0].calendar === 12, 'every block carries both counts; the canvas chooses which one leads');

console.log('timelapse');
ok(blockStateAt(project, cpm, cv.blocks[0], 12) === 'done' && blockStateAt(project, cpm, cv.blocks[1], 12) === 'progress', 'day 12: Gate done (T1 and T2 finished), Yard in progress (T3 started)');
ok(blockStateAt(project, cpm, cv.blocks[1], 15) === 'done' && blockStateAt(project, cpm, cv.blocks[1], 6) === 'notstarted', 'Yard done on 15, not started on 6');
ok(blockStateAt(project, cpm, { tasks: [] }, 4) === 'unlinked', 'a block with no tasks is unlinked');
ok(stepDay(0, 'day', 1, 22) === 1 && stepDay(0, 'week', 1, 22) === 7 && stepDay(0, 'month', 1, 22) === 22, 'Day +1, Week +7, Month +30 capped at the last day (22)');
ok(stepDay(3, 'week', -1, 22) === 0 && stepDay(21, 'week', 1, 22) === 22, 'back stops at day 0; forward stops at the last day');
ok(eq(frameDays(15, 'week'), [0, 7, 14, 15]) && eq(frameDays(15, 'month'), [0, 15]) && frameDays(15, 'day').length === 16, 'frames: week 0,7,14 then the end; month 0 then the end; day 16 frames');
ok(frameDays(0, 'week').length === 1 && frameDays(-5, 'day').length === 1, 'a zero-length plan has one frame');

console.log('group and filter the Gantt by block');
const g = groupByBlock(project, cv);
ok(eq(g.groups.map(x => [x.id, x.name, x.ids]), [['b1', 'Gate', ['T1', 'T2']], ['b2', 'Yard', ['T2', 'T3']], ['b3', 'Shed', ['T4']]]), 'groups in block order, activities in project order, T2 on two blocks');
ok(eq(g.ungrouped, ['T5']), 'T5 is on no block');
ok(eq([...filterByBlocks(project, cv, ['b2'])].sort(), ['T2', 'T3']), 'filter to Yard = T2, T3');
ok(eq([...filterByBlocks(project, cv, ['b1', 'b3'])].sort(), ['T1', 'T2', 'T4']), 'filter to Gate and Shed = T1, T2, T4');
ok(filterByBlocks(project, cv, []) === null, 'no block ticked = no filter');
ok(eq(g.groups.map(x => x.ids.length), [2, 2, 1]), 'analysis list counts: Gate 2, Yard 2, Shed 1 activities');
ok(project.activities.length === 5, 'filtering and grouping never delete an activity');
ok(eq(staleTies(project, tieTasks(cv, 'b3', ['GONE'])), [{ block: 'b3', task: 'GONE' }]), 'a tie to a deleted activity is listed, not removed');

console.log('apply the drawn sequence (the only schedule edit)');
let sq = addSequence(cv, 'b1', 'b2').canvas; sq = addSequence(sq, 'b2', 'b3').canvas;
const pl = sequenceLinks(project, cpm, sq);
ok(eq(pl.map(x => [x.from, x.to, x.pred, x.succ, x.reason]), [['b1', 'b2', 'T2', 'T2', 'same'], ['b2', 'b3', 'T3', 'T4', '']]), 'Gate->Yard: latest finish in Gate is T2 and earliest start in Yard is also T2 (same, skipped); Yard->Shed: T3 -> T4');
const ap = applySequence(project, cpm, sq);
ok(ap.added.length === 1 && eq(ap.project.activities.find(a => a.id === 'T4').preds, [{ id: 'T3', type: 'FS', lag: 0 }]), 'one FS link T3 -> T4 added, lag 0');
ok(project.activities.find(a => a.id === 'T4').preds.length === 0, 'the open project is not changed (a new project comes back for api.commit)');
ok(eq(ap.skipped.map(x => x.reason), ['same']), 'the skipped line is reported');
ok(applySequence(ap.project, cpm, sq).added.length === 0 && applySequence(ap.project, cpm, sq).skipped.some(x => x.reason === 'exists'), 'applying twice adds nothing: the link exists');
const loopP = { ...project, activities: project.activities.map(a => (a.id === 'T3' ? { ...a, preds: [{ id: 'T5', type: 'FS', lag: 0 }] } : a.id === 'T5' ? { ...a, preds: [{ id: 'T4', type: 'FS', lag: 0 }] } : a)) }; // T4 -> T5 -> T3, so T3 -> T4 would close a loop
ok(applySequence(loopP, cpm, sq).skipped.some(x => x.reason === 'loop') && applySequence(loopP, cpm, sq).added.length === 0, 'a link that would close a loop in the schedule is skipped and reported');
ok(sequenceLinks(project, cpm, addSequence(cv, 'b3', 'b2').canvas)[0].pred === 'T4', 'Shed -> Yard: pred is Shed T4');
ok(sequenceLinks(project, cpm, addSequence(addBlock(cv, { x: 0, y: 100, w: 20, h: 20 }).canvas, 'b1', 'b4').canvas)[0].reason === 'no-tasks', 'a block with no tasks cannot carry a link');

console.log('generate blocks from the WBS (C-02, WBS source only)');
const wp = { activities: [{ id: 'A1', wbs: 'Site' }, { id: 'A2', wbs: 'Yard' }, { id: 'A3', wbs: 'Site' }, { id: 'A4' }] };
const gen = blocksFromWbs(cleanCanvas(null), wp);
ok(gen.added === 2 && gen.canvas.blocks.map(b => b.name).join() === 'Site,Yard', 'one block per distinct WBS name, in first-seen order; an activity with no WBS makes none');
ok(eq(gen.canvas.blocks.map(b => b.tasks), [['A1', 'A3'], ['A2']]), 'each block is tied to the activities of its WBS name');
ok(eq(gen.canvas.blocks.map(b => [b.x, b.y, b.w, b.h]), [[20, 20, 160, 90], [200, 20, 160, 90]]), 'laid out on the grid: 160 x 90 blocks, 20 apart, left to right');
const again = blocksFromWbs(gen.canvas, wp);
ok(again.added === 0 && again.canvas.blocks.length === 2, 'running it again adds no duplicate (a block with that name exists)');
ok(wp.activities.length === 4 && !('ext' in wp), 'activities are not edited');

console.log('generate blocks from a custom property (C-02)');
const pp = { activities: [{ id: 'A1', wbs: 'Site', codes: ['CIV', 'EXT'] }, { id: 'A2', codes: ['CIV'] }, { id: 'A3', codes: [] }, { id: 'A4', codes: ['MEP'] }] };
const byCode = blocksFromProperty(cleanCanvas(null), pp, { kind: 'code' });
ok(byCode.added === 3 && byCode.canvas.blocks.map(b => b.name).join() === 'CIV,EXT,MEP', 'code source: one block per distinct activity code value, first-seen order');
ok(eq(byCode.canvas.blocks.map(b => b.tasks), [['A1', 'A2'], ['A1'], ['A4']]), 'an activity with two codes sits on both blocks; one with no code on none');
const byField = blocksFromProperty(cleanCanvas(null), pp, { kind: 'field', values: { A1: 'North', A2: 'South', A3: '', A4: new Error('bad'), ghost: 'North' } });
ok(byField.added === 2 && byField.canvas.blocks.map(b => b.name).join() === 'North,South', 'field source: one block per distinct value; empty and Error values make none');
ok(eq(byField.canvas.blocks.map(b => b.tasks), [['A1'], ['A2']]), 'field source: values of an id the project does not have are ignored');
ok(blocksFromProperty(byField.canvas, pp, { kind: 'field', values: { A1: 'North', A2: 'East' } }).added === 1, 'field source skips a name that already has a block');
ok(blocksFromProperty(cleanCanvas(null), pp, { kind: 'field' }).added === 0 && blocksFromProperty(cleanCanvas(null), pp, { kind: 'nope' }).added === 0, 'a field source with no values, or an unknown source, adds nothing');
ok(eq(blocksFromProperty(cleanCanvas(null), wp, { kind: 'wbs' }), blocksFromWbs(cleanCanvas(null), wp)), 'the wbs source is blocksFromWbs');

console.log('timelapse of a solution (C-07)');
const sched = scheduleApi({ E });
const bp = packById('building'), sproj = checkSpec(sched, bp.reference.spec, bp.reference.answers, '2026-11-02').project;
const sols = findSolutions(sproj, {}, { seed: 1, n: 3, budget: 40 });
ok(sols.length >= 1, 'the explorer finds solutions on the small project');
const before = JSON.stringify(sproj), lp = solutionLapse(sproj, {}, sols[0]), replay = airl(lp.project, sols[0].order);
ok(eq(lp.cpm.S, replay.S) && eq(lp.cpm.F, replay.F), 'the lapse schedule is the solution replayed through plain airl');
ok(lp.last === replay.makespan && lp.last === sols[0].calendarDays, 'the last day is the solution\'s calendar length');
const lcv = tieTasks(addBlock(cleanCanvas(null), { x: 0, y: 0, w: 50, h: 50, name: 'B' }).canvas, 'b1', sproj.activities.map(a => a.id));
const endState = blockPaint(lp.project, lp.cpm, lcv, { by: 'status', day: lp.last }).blocks[0].state;
ok(endState === 'done' && blockPaint(lp.project, lp.cpm, lcv, { by: 'status', day: 0 }).blocks[0].state !== 'done', 'a block is done on the solution\'s last day and not on day 0');
ok(JSON.stringify(sproj) === before && solveCPM(sproj).ok, 'the open project is not edited');
ok(solutionLapse(sproj, {}, null) === null, 'no solution = no lapse');

console.log('Gantt rows grouped by canvas block (C-08)');
const gp = { activities: [{ id: 'A1' }, { id: 'A2' }, { id: 'A3' }], ext: { F193: { blocks: [{ id: 'b1', name: 'Gate', tasks: ['A2', 'A1'] }, { id: 'b2', name: '', tasks: ['A1', 'A3'] }, { id: 'b3', name: 'Empty', tasks: [] }] } } };
const bk = blockKeys(gp);
ok(bk.get('A1') === 'Gate' && bk.get('A2') === 'Gate' && bk.get('A3') === 'b2', 'an activity is grouped under its first block (an activity on two blocks stays in one band); an unnamed block uses its id');
ok(groupKeyOf('block', { id: 'A1' }, bk) === 'Gate' && groupKeyOf('block', { id: 'Z' }, bk) === 'No block' && groupKeyOf('block', { id: 'Z' }) === 'No block', 'row key by block; no block = "No block"');
ok(groupKeyOf('wbs', { wbs: 'P' }, bk) === 'P', 'the other structures ignore the block map');
ok(structuresAvailable(gp).block === true && structuresAvailable({ activities: gp.activities }).block === false && structuresAvailable({ activities: gp.activities, ext: { F193: { blocks: [{ id: 'b', tasks: [] }] } } }).block === false, 'block rows are offered only when a block has a task');
ok(STRUCTURES.includes('block') && normalizeSettings({ structure: 'block' }).structure === 'block', 'the Gantt setting accepts the block structure');
ok(blockKeys({ activities: [] }).size === 0 && blockKeys(null).size === 0 && blockKeys({ ext: { F193: { blocks: 'x' } } }).size === 0, 'no canvas or a damaged one = no keys, no throw');

console.log('pdf markup (C-02, hand-computed)');
// page 600 x 400 pt fits the 1000 x 700 board at 1000/600 = 1.6667 (wide side), centred: top gap (700 - 666.67) / 2 = 16.67
const mpg = { view: [0, 0, 600, 400], rotate: 0 };
const mq = { subtype: 'Square', rect: [60, 100, 180, 160], contentsObj: { str: 'Zone A' } };
let mr0 = markupRects([mq], mpg);
ok(eq(mr0, [{ name: 'Zone A', x: 100, y: 417, w: 200, h: 100 }]), 'square [60,100,180,160] -> x 100, y (400-160)*1.6667+16.67 = 417, 200 x 100');
ok(eq(markupRects([{ subtype: 'Square', rect: [60, 100, 180, 160] }], { view: [0, 0, 600, 400], rotate: 90 }).map(r => [r.x, r.y, r.w, r.h]), [[383, 70, 70, 140]]),
  'rotated 90: s = 1.1667, x = 100*s + 266.67 gap = 383, y = 60*s = 70, 70 x 140');
ok(markupRects([{ subtype: 'Square', rect: [160, 70, 190, 110] }], { view: [100, 50, 700, 450], rotate: 0 })[0].x === 100, 'page origin (100,50): rect left 160 -> (160-100)*1.6667 = 100');
const mkinds = markupRects([{ subtype: 'Polygon', rect: [0, 0, 30, 30] }, { subtype: 'Ink', rect: [0, 0, 30, 30] }, { subtype: 'FreeText', rect: [0, 0, 30, 30], contents: 'Note' },
  { subtype: 'Link', rect: [0, 0, 30, 30] }, { subtype: 'Text', rect: [0, 0, 30, 30] }, { subtype: 'Square' }, { subtype: 'Square', rect: [5, 5, 5, 40] }], mpg);
ok(mkinds.length === 3 && mkinds[2].name === 'Note', 'square, polygon, ink and free text only; a link, a sticky note, no rect and a zero-width rect are dropped');
ok(eq(mkinds.map(k => k.name), ['Polygon 1', 'Ink 2', 'Note']), 'unnamed markups are named by kind and order');
ok(eq(markupRects([{ subtype: 'Square', rect: [0, 0, 30, 30], contents: 'X' }, { subtype: 'Square', rect: [40, 0, 70, 30], contents: 'X' }], mpg).map(k => k.name), ['X', 'X (2)']), 'a repeated name stays unique so both make a block');
ok(eq(markupRects(null, mpg), []) && eq(markupRects([mq], null), []), 'no list or no page = none, no throw');
const mkb = blocksFromProperty(cleanCanvas(null), { activities: [] }, { kind: 'markup', rects: mr0 });
ok(mkb.added === 1 && mkb.canvas.blocks[0].name === 'Zone A' && mkb.canvas.blocks[0].x === 100 && mkb.canvas.blocks[0].w === 200 && mkb.canvas.blocks[0].tasks.length === 0, 'a markup makes one block at its place, tied to nothing');
ok(blocksFromProperty(mkb.canvas, { activities: [] }, { kind: 'markup', rects: mr0 }).added === 0, 'the same markup is not added twice');
ok(EN['ws.sc.src_markup'] && EN['ws.sc.gen_empty_markup'] === 'This PDF has no markups', 'strings: markup source and the empty state');

{
  const { markupPdf } = await import('./make-markup-pdf.mjs'), { readMarkups } = await import('../src/site/pdfRender.js');
  const got = await readMarkups(markupPdf(), 1);
  // Zone B [300,200,420,320]: x 300*1.6667 = 500, y (400-320)*1.6667+16.67 = 150, 200 x 200 (a Link on the same page is ignored)
  ok(eq(got, [{ name: 'Zone A', x: 100, y: 417, w: 200, h: 100 }, { name: 'Zone B', x: 500, y: 150, w: 200, h: 200 }]), 'a real PDF with a square, a polygon and a link: pdf.js reads two markups at the hand-computed places');
}
console.log('block label contrast (WCAG AA 4.5)');
// #3E7CB1: luminance 0.186 -> white 1.05/0.236 = 4.45 (fails), #1A1A1A 3.9 (fails); one 8% darkening = #3972A3: luminance 0.1556 -> white 5.11
ok(eq(readable('#3E7CB1'), { fill: '#3972A3', fg: '#FFFFFF' }), 'a blue that gives white 4.45:1 is darkened once to #3972A3 (5.11:1)');
ok(eq(readable('#A3A3A3'), { fill: '#A3A3A3', fg: '#1A1A1A' }), 'grey #A3A3A3: white 2.5:1, dark 6.9:1 -> dark text, fill kept');
ok(eq(readable('#2F6B4F'), { fill: '#2F6B4F', fg: '#FFFFFF' }), 'green #2F6B4F: white 6.3:1 -> unchanged');
ok(eq(readable('nope'), { fill: '#A3A3A3', fg: '#1A1A1A' }), 'a damaged colour falls back to the grey');
console.log('strings (en + id)');
ok(eq(Object.keys(EN).sort(), Object.keys(ID).sort()), 'en and id carry the same keys');
ok(Object.values(ID).every(v => typeof v === 'string' && v.length), 'no empty Indonesian string');
const src = readFileSync(new URL('../src/workspace/windows/F193Window.jsx', import.meta.url), 'utf8');
const used = new Set([...src.matchAll(/\bt\('([a-z_-]+)'/g)].map(m => 'ws.sc.' + m[1]));
const missing = [...used].filter(k => !k.endsWith('_') && !(k in EN)); // a key ending in _ is a family built at run time, checked below
ok(!missing.length, 'every t(key) in the window exists' + (missing.length ? ': ' + missing.join() : ''));
for (const pre of ['err_', 'skip_', 'seq_', 'st_', 'tl_', 'sh_', 'by_', 'l_']) ok(Object.keys(EN).some(k => k.startsWith('ws.sc.' + pre)), 'dynamic key family ' + pre + ' exists');
for (const k of ['err_type', 'err_size', 'err_pages', 'err_unsafe', 'err_empty', 'seq_self', 'seq_cycle', 'seq_duplicate', 'seq_missing', 'skip_same', 'skip_exists', 'skip_loop', 'skip_no-tasks']) ok('ws.sc.' + k in EN, 'refusal text ' + k);

console.log(fails ? '\nFAILED ' + fails : '\nall site canvas checks passed');
process.exit(fails ? 1 : 0);

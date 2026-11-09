// G36 site canvas (docs/design/site-canvas, C-01 C-03 C-04 C-05): src/site/canvas.js and src/site/upload.js. Hand-computed.
// Node only (fast gate).
import { GRID, snap, cleanCanvas, addBlock, moveBlock, resizeBlock, setShape, setText, renameBlock, removeBlock, blockAt, setPoints,
  tieTasks, untieTasks, tasksOf, blocksOf, addSequence, removeSequence, sequenceChains, setImage, setLock, setSnap } from '../src/site/canvas.js';
import { checkUpload, MAX_BYTES, MAX_PAGES, kindOf } from '../src/site/upload.js';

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
ok(b0.text.size === 48 && b0.text.value === 'hi', 'text size clamps to 8..48');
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
ok(c.blocks[0].text.size === 8, 'text size at least 8');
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

console.log(fails ? '\nFAILED ' + fails : '\nall site canvas checks passed');
process.exit(fails ? 1 : 0);

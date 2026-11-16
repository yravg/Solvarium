// G36 site canvas (docs/design/site-canvas; C-01 image + lock, C-03 blocks, C-04 ties, C-05 sequence). Pure, no React.
// Stored on the project as ext.F193 (api.setExt). Plan space is a 1000 x 700 board; the snap grid is 10 units.
//   canvas = { blocks, seq, image, snap, by, days }
//   block  = { id, name, shape: 'rect'|'circle'|'custom', x, y, w, h, pts?, text: { value, size }, tasks: [activity id] }
//   seq    = [{ from, to }]  block ids; a drawn line, never a schedule change by itself (applying it lives in paint.js).
//   image  = { name, kind: 'png'|'jpg'|'svg'|'pdf', pages, page, locked, data }  data is a data: URL kept in the project only.
// Every function returns a new canvas (the input is never changed). Anything that can fail returns { canvas, ok, reason }
// and leaves the canvas as it was. cleanCanvas is the one trust boundary: stored and imported values pass through it.
// A task may sit on many blocks and a block holds many tasks (ties). Changing the shape keeps the tasks.
// ASSUMED (the design shows no rule): a custom shape starts as a diamond; its points are 0..1 inside the block box.
export const GRID = 10;
export const BOARD = { w: 1000, h: 700 };
export const SHAPES = ['rect', 'circle', 'custom'];
export const COLOUR_BY = ['crew', 'equipment', 'material', 'status'];
export const DAYS = ['working', 'calendar'];
export const TEXT_MIN = 12, TEXT_MAX = 48, TEXT_DEFAULT = 14, MIN_SIZE = 10;
export const MAX_BLOCKS = 500;
export const IMAGE_KINDS = ['png', 'jpg', 'svg', 'pdf'];
export const MAX_PAGES = 10;
const DIAMOND = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]];

const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
export const snap = (v, grid = GRID, on = true) => (on ? Math.round(v / grid) * grid : v);

const ids = (list) => {
  const out = [], seen = new Set();
  for (const t of Array.isArray(list) ? list : []) {
    if (typeof t !== 'string' || !t || t.length > 80 || seen.has(t)) continue;
    seen.add(t); out.push(t);
    if (out.length >= 5000) break;
  }
  return out;
};
const cleanPts = (p) => (Array.isArray(p) && p.length >= 3 && p.length <= 64 && p.every(q => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite))
  ? p.map(q => [clamp(q[0], 0, 1), clamp(q[1], 0, 1)]) : null);

function cleanBlock(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id || raw.id.length > 40) return null;
  const w = Math.max(MIN_SIZE, Math.min(BOARD.w, num(raw.w, MIN_SIZE))), h = Math.max(MIN_SIZE, Math.min(BOARD.h, num(raw.h, MIN_SIZE)));
  const shape = SHAPES.includes(raw.shape) ? raw.shape : 'rect';
  const b = {
    id: raw.id, name: str(raw.name, 80), shape,
    x: clamp(num(raw.x, 0), 0, BOARD.w - w), y: clamp(num(raw.y, 0), 0, BOARD.h - h), w, h,
    text: { value: str(raw.text && raw.text.value, 200), size: clamp(Math.round(num(raw.text && raw.text.size, TEXT_DEFAULT)), TEXT_MIN, TEXT_MAX) },
    tasks: ids(raw.tasks),
  };
  if (shape === 'custom') b.pts = cleanPts(raw.pts) || DIAMOND.map(p => p.slice());
  return b;
}

function cleanImage(raw) {
  if (!raw || typeof raw !== 'object' || !IMAGE_KINDS.includes(raw.kind) || typeof raw.data !== 'string' || !raw.data.startsWith('data:')) return null;
  const pages = clamp(Math.round(num(raw.pages, 1)), 1, MAX_PAGES);
  return { name: str(raw.name, 120), kind: raw.kind, pages, page: clamp(Math.round(num(raw.page, 1)), 1, pages), locked: raw.locked === true, data: raw.data };
}

export function cleanCanvas(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const blocks = [], seen = new Set();
  for (const x of Array.isArray(r.blocks) ? r.blocks : []) {
    const b = cleanBlock(x);
    if (!b || seen.has(b.id)) continue;
    seen.add(b.id); blocks.push(b);
    if (blocks.length >= MAX_BLOCKS) break;
  }
  const seq = [], pair = new Set();
  for (const s of Array.isArray(r.seq) ? r.seq : []) {
    if (!s || !seen.has(s.from) || !seen.has(s.to) || s.from === s.to || pair.has(s.from + '>' + s.to)) continue;
    pair.add(s.from + '>' + s.to); seq.push({ from: s.from, to: s.to });
  }
  return {
    blocks, seq, image: cleanImage(r.image), snap: r.snap !== false,
    by: COLOUR_BY.includes(r.by) ? r.by : 'crew', days: DAYS.includes(r.days) ? r.days : 'working',
  };
}

const find = (c, id) => c.blocks.find(b => b.id === id);
const put = (c, id, fn) => (find(c, id) ? { ...c, blocks: c.blocks.map(b => (b.id === id ? cleanBlock(fn(b)) : b)) } : c);
const sn = (c, v) => snap(v, GRID, c.snap);

export const setSnap = (c, on) => ({ ...c, snap: !!on });

export function addBlock(c, { x = 0, y = 0, w = 100, h = 60, name = '', shape = 'rect' } = {}) {
  if (c.blocks.length >= MAX_BLOCKS) return { canvas: c, id: null };
  let n = c.blocks.length + 1;
  while (find(c, 'b' + n)) n++;
  const id = 'b' + n;
  const b = cleanBlock({ id, name, shape, x: sn(c, x), y: sn(c, y), w: Math.max(MIN_SIZE, sn(c, w)), h: Math.max(MIN_SIZE, sn(c, h)) });
  return { canvas: { ...c, blocks: [...c.blocks, b] }, id };
}
export const moveBlock = (c, id, dx, dy) => put(c, id, b => ({ ...b, x: sn(c, b.x + dx), y: sn(c, b.y + dy) }));
export const resizeBlock = (c, id, w, h) => put(c, id, b => ({ ...b, w: Math.max(MIN_SIZE, sn(c, w)), h: Math.max(MIN_SIZE, sn(c, h)) }));
export const renameBlock = (c, id, name) => put(c, id, b => ({ ...b, name }));
export const setText = (c, id, value, size) => put(c, id, b => ({ ...b, text: { value, size } }));
export function setShape(c, id, shape) {
  if (!SHAPES.includes(shape)) return c;
  return put(c, id, b => ({ ...b, shape, pts: shape === 'custom' ? (b.pts || DIAMOND.map(p => p.slice())) : undefined }));
}
export const setPoints = (c, id, pts) => put(c, id, b => (cleanPts(pts) ? { ...b, shape: 'custom', pts } : b));
export function removeBlock(c, id) {
  return { ...c, blocks: c.blocks.filter(b => b.id !== id), seq: c.seq.filter(s => s.from !== id && s.to !== id) };
}

function inside(b, px, py) {
  if (px < b.x || py < b.y || px > b.x + b.w || py > b.y + b.h) return false;
  if (b.shape === 'circle') { const rx = b.w / 2, ry = b.h / 2, dx = (px - b.x - rx) / rx, dy = (py - b.y - ry) / ry; return dx * dx + dy * dy <= 1; }
  if (b.shape === 'custom' && b.pts) { // even-odd rule on the polygon in plan space
    let hit = false;
    const P = b.pts.map(([u, v]) => [b.x + u * b.w, b.y + v * b.h]);
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const [xi, yi] = P[i], [xj, yj] = P[j];
      if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  }
  return true;
}
/** id of the topmost block under the point (the last drawn wins), or null */
export function blockAt(c, px, py) {
  for (let i = c.blocks.length - 1; i >= 0; i--) if (inside(c.blocks[i], px, py)) return c.blocks[i].id;
  return null;
}

// ties
export const tasksOf = (c, id) => { const b = find(c, id); return b ? b.tasks.slice() : []; };
export const blocksOf = (c, task) => c.blocks.filter(b => b.tasks.includes(task)).map(b => b.id);
export const tieTasks = (c, id, tasks) => put(c, id, b => ({ ...b, tasks: ids([...b.tasks, ...(Array.isArray(tasks) ? tasks : [])]) }));
export const untieTasks = (c, id, tasks) => { const drop = new Set(tasks || []); return put(c, id, b => ({ ...b, tasks: b.tasks.filter(t => !drop.has(t)) })); };

// sequence: a directed acyclic set of lines between blocks
const reaches = (seq, from, to) => {
  const stack = [from], seen = new Set();
  while (stack.length) {
    const n = stack.pop();
    if (n === to) return true;
    if (seen.has(n)) continue;
    seen.add(n);
    for (const s of seq) if (s.from === n) stack.push(s.to);
  }
  return false;
};
export function addSequence(c, from, to) {
  const fail = (reason) => ({ canvas: c, ok: false, reason });
  if (from === to) return fail('self');
  if (!find(c, from) || !find(c, to)) return fail('missing');
  if (c.seq.some(s => s.from === from && s.to === to)) return fail('duplicate');
  if (reaches(c.seq, to, from)) return fail('cycle');
  return { canvas: { ...c, seq: [...c.seq, { from, to }] }, ok: true };
}
export const removeSequence = (c, from, to) => ({ ...c, seq: c.seq.filter(s => !(s.from === from && s.to === to)) });
/** every path from a block with no incoming line to a block with no outgoing line, in drawing order: [['b1','b2','b3'], ['b1','b4']] */
export function sequenceChains(c) {
  const out = [], hasIn = new Set(c.seq.map(s => s.to));
  const walk = (id, path) => {
    const next = c.seq.filter(s => s.from === id);
    if (!next.length) { out.push(path); return; }
    for (const s of next) walk(s.to, [...path, s.to]);
  };
  for (const b of c.blocks) if (!hasIn.has(b.id) && c.seq.some(s => s.from === b.id)) walk(b.id, [b.id]);
  return out;
}

// image and lock (C-01)
export const setImage = (c, img) => ({ ...c, image: cleanImage({ ...img, page: 1, locked: false }) });
export function setLock(c, on) {
  if (!c.image) return { canvas: c, ok: false, reason: 'no-image' };
  return { canvas: { ...c, image: { ...c.image, locked: !!on } }, ok: true };
}
export const setPage = (c, page) => (c.image ? { ...c, image: { ...c.image, page: clamp(Math.round(num(page, 1)), 1, c.image.pages) } } : c);

// Generate blocks (C-02): one block per distinct value of a source, tied to its activities, laid out five to a row.
//   source { kind: 'wbs' }                   the activity's wbs name (ASSUMED: "WBS level 2" in the design = the engine's one wbs string per activity)
//   source { kind: 'code' }                  every activity code value; an activity with two codes sits on both blocks
//   source { kind: 'field', values }         a custom property (user field): values = { activityId: value }, empty and Error values make none
// A name that already has a block (same name) is not added again. At most 30 blocks fit the board; the rest are counted in `skipped`.
function groupsOf(project, source) {
  const acts = (project && project.activities) || [], groups = new Map();
  const add = (name, id) => { const n = str(name, 80); if (n) groups.set(n, [...(groups.get(n) || []).filter(x => x !== id), id]); };
  const kind = source && source.kind, vals = source && source.values && typeof source.values === 'object' ? source.values : {};
  for (const a of acts) {
    if (!a) continue;
    if (kind === 'wbs') add(a.wbs, a.id);
    else if (kind === 'code') for (const c of Array.isArray(a.codes) ? a.codes : []) add(c, a.id);
    else if (kind === 'field' && Object.prototype.hasOwnProperty.call(vals, a.id)) { const v = vals[a.id]; if (typeof v === 'string' || typeof v === 'number') add(String(v), a.id); }
  }
  return groups;
}
// source { kind: 'markup', rects }         PDF markups (markup.js): one block at each rectangle, tied to nothing
function blocksFromMarkup(c, rects) {
  const have = new Set(c.blocks.map(b => b.name));
  let out = c, added = 0, skipped = 0;
  for (const r of Array.isArray(rects) ? rects : []) {
    if (!r || have.has(str(r.name, 80))) continue;
    if (out.blocks.length >= 30) { skipped++; continue; }
    const m = addBlock({ ...out, snap: false }, { x: r.x, y: r.y, w: r.w, h: r.h, name: r.name });
    if (m.id) { out = { ...m.canvas, snap: c.snap }; added++; }
  }
  return { canvas: out, added, skipped };
}
export function blocksFromProperty(c, project, source) {
  if (source && source.kind === 'markup') return blocksFromMarkup(c, source.rects);
  const groups = groupsOf(project, source), have = new Set(c.blocks.map(b => b.name));
  let out = c, added = 0, skipped = 0;
  for (const [name, tasks] of groups) {
    if (have.has(name)) continue;
    const slot = out.blocks.length;
    if (slot >= 30) { skipped++; continue; }
    const r = addBlock({ ...out, snap: true }, { x: 20 + (slot % 5) * 180, y: 20 + Math.floor(slot / 5) * 110, w: 160, h: 90, name });
    out = { ...tieTasks(r.canvas, r.id, tasks), snap: c.snap };
    added++;
  }
  return { canvas: out, added, skipped };
}
export const blocksFromWbs = (c, project) => blocksFromProperty(c, project, { kind: 'wbs' });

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
export interface CanvasBlock {
  id: string;
  name: string;
  shape: 'rect' | 'circle' | 'custom';
  x: number;
  y: number;
  w: number;
  h: number;
  pts?: Array<[number, number]>;
  text: { value: string; size: number };
  tasks: string[];
}

export interface CanvasImage {
  name: string;
  kind: 'png' | 'jpg' | 'svg' | 'pdf';
  pages: number;
  page: number;
  locked: boolean;
  data: string;
}

export interface SiteCanvas {
  blocks: CanvasBlock[];
  seq: Array<{ from: string; to: string }>;
  image: CanvasImage | null;
  snap: boolean;
  by: string;
  days: string;
}

export const GRID = 10;
export const BOARD = { w: 1000, h: 700 };
export const SHAPES = ['rect', 'circle', 'custom'] as const;
export const COLOUR_BY = ['crew', 'equipment', 'material', 'status'] as const;
export const DAYS = ['working', 'calendar'] as const;
export const TEXT_MIN = 12, TEXT_MAX = 48, TEXT_DEFAULT = 14, MIN_SIZE = 10;
export const MAX_BLOCKS = 500;
export const IMAGE_KINDS = ['png', 'jpg', 'svg', 'pdf'] as const;
export const MAX_PAGES = 10;
const DIAMOND: Array<[number, number]> = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]];

const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const str = (v: unknown, n: number): string => (typeof v === 'string' ? v.trim().slice(0, n) : '');
export const snap = (v: number, grid = GRID, on = true): number => (on ? Math.round(v / grid) * grid : v);

const ids = (list: unknown): string[] => {
  const out: string[] = [], seen = new Set<string>();
  for (const t of Array.isArray(list) ? list : []) {
    if (typeof t !== 'string' || !t || t.length > 80 || seen.has(t)) continue;
    seen.add(t); out.push(t);
    if (out.length >= 5000) break;
  }
  return out;
};
const cleanPts = (p: unknown): Array<[number, number]> | null => (Array.isArray(p) && p.length >= 3 && p.length <= 64 && p.every(q => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite))
  ? p.map((q: number[]) => [clamp(q[0], 0, 1), clamp(q[1], 0, 1)] as [number, number]) : null);

function cleanBlock(raw: any): CanvasBlock | null {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id || raw.id.length > 40) return null;
  const w = Math.max(MIN_SIZE, Math.min(BOARD.w, num(raw.w, MIN_SIZE))), h = Math.max(MIN_SIZE, Math.min(BOARD.h, num(raw.h, MIN_SIZE)));
  const shape: CanvasBlock['shape'] = (SHAPES as readonly string[]).includes(raw.shape) ? raw.shape : 'rect';
  const b: CanvasBlock = {
    id: raw.id, name: str(raw.name, 80), shape,
    x: clamp(num(raw.x, 0), 0, BOARD.w - w), y: clamp(num(raw.y, 0), 0, BOARD.h - h), w, h,
    text: { value: str(raw.text && raw.text.value, 200), size: clamp(Math.round(num(raw.text && raw.text.size, TEXT_DEFAULT)), TEXT_MIN, TEXT_MAX) },
    tasks: ids(raw.tasks),
  };
  if (shape === 'custom') b.pts = cleanPts(raw.pts) || DIAMOND.map(p => [p[0], p[1]] as [number, number]);
  return b;
}

function cleanImage(raw: any): CanvasImage | null {
  if (!raw || typeof raw !== 'object' || !(IMAGE_KINDS as readonly string[]).includes(raw.kind) || typeof raw.data !== 'string' || !raw.data.startsWith('data:')) return null;
  const pages = clamp(Math.round(num(raw.pages, 1)), 1, MAX_PAGES);
  return { name: str(raw.name, 120), kind: raw.kind, pages, page: clamp(Math.round(num(raw.page, 1)), 1, pages), locked: raw.locked === true, data: raw.data };
}

export function cleanCanvas(raw?: any): SiteCanvas {
  const r = raw && typeof raw === 'object' ? raw : {};
  const blocks: CanvasBlock[] = [], seen = new Set<string>();
  for (const x of Array.isArray(r.blocks) ? r.blocks : []) {
    const b = cleanBlock(x);
    if (!b || seen.has(b.id)) continue;
    seen.add(b.id); blocks.push(b);
    if (blocks.length >= MAX_BLOCKS) break;
  }
  const seq: Array<{ from: string; to: string }> = [], pair = new Set<string>();
  for (const s of Array.isArray(r.seq) ? r.seq : []) {
    if (!s || !seen.has(s.from) || !seen.has(s.to) || s.from === s.to || pair.has(s.from + '>' + s.to)) continue;
    pair.add(s.from + '>' + s.to); seq.push({ from: s.from, to: s.to });
  }
  return {
    blocks, seq, image: cleanImage(r.image), snap: r.snap !== false,
    by: (COLOUR_BY as readonly string[]).includes(r.by) ? r.by : 'crew', days: (DAYS as readonly string[]).includes(r.days) ? r.days : 'working',
  };
}

const find = (c: SiteCanvas, id: string): CanvasBlock | undefined => c.blocks.find(b => b.id === id);
const put = (c: SiteCanvas, id: string, fn: (b: CanvasBlock) => any): SiteCanvas => (find(c, id) ? { ...c, blocks: c.blocks.map(b => (b.id === id ? (cleanBlock(fn(b)) || b) : b)) } : c);
const sn = (c: SiteCanvas, v: number): number => snap(v, GRID, c.snap);

export const setSnap = (c: SiteCanvas, on: boolean): SiteCanvas => ({ ...c, snap: !!on });

export function addBlock(c: SiteCanvas, { x = 0, y = 0, w = 100, h = 60, name = '', shape = 'rect' }: { x?: number; y?: number; w?: number; h?: number; name?: string; shape?: CanvasBlock['shape'] } = {}): { canvas: SiteCanvas; id: string | null } {
  if (c.blocks.length >= MAX_BLOCKS) return { canvas: c, id: null };
  let n = c.blocks.length + 1;
  while (find(c, 'b' + n)) n++;
  const id = 'b' + n;
  const b = cleanBlock({ id, name, shape, x: sn(c, x), y: sn(c, y), w: Math.max(MIN_SIZE, sn(c, w)), h: Math.max(MIN_SIZE, sn(c, h)) })!;
  return { canvas: { ...c, blocks: [...c.blocks, b] }, id };
}
export const moveBlock = (c: SiteCanvas, id: string, dx: number, dy: number): SiteCanvas => put(c, id, b => ({ ...b, x: sn(c, b.x + dx), y: sn(c, b.y + dy) }));
export const resizeBlock = (c: SiteCanvas, id: string, w: number, h: number): SiteCanvas => put(c, id, b => ({ ...b, w: Math.max(MIN_SIZE, sn(c, w)), h: Math.max(MIN_SIZE, sn(c, h)) }));
export const renameBlock = (c: SiteCanvas, id: string, name: string): SiteCanvas => put(c, id, b => ({ ...b, name }));
export const setText = (c: SiteCanvas, id: string, value: string, size: number): SiteCanvas => put(c, id, b => ({ ...b, text: { value, size } }));
export function setShape(c: SiteCanvas, id: string, shape: CanvasBlock['shape']): SiteCanvas {
  if (!(SHAPES as readonly string[]).includes(shape)) return c;
  return put(c, id, b => ({ ...b, shape, pts: shape === 'custom' ? (b.pts || DIAMOND.map(p => [p[0], p[1]] as [number, number])) : undefined }));
}
export const setPoints = (c: SiteCanvas, id: string, pts: unknown): SiteCanvas => put(c, id, b => (cleanPts(pts) ? { ...b, shape: 'custom', pts } : b));
export function removeBlock(c: SiteCanvas, id: string): SiteCanvas {
  return { ...c, blocks: c.blocks.filter(b => b.id !== id), seq: c.seq.filter(s => s.from !== id && s.to !== id) };
}

function inside(b: CanvasBlock, px: number, py: number): boolean {
  if (px < b.x || py < b.y || px > b.x + b.w || py > b.y + b.h) return false;
  if (b.shape === 'circle') { const rx = b.w / 2, ry = b.h / 2, dx = (px - b.x - rx) / rx, dy = (py - b.y - ry) / ry; return dx * dx + dy * dy <= 1; }
  if (b.shape === 'custom' && b.pts) {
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
export function blockAt(c: SiteCanvas, px: number, py: number): string | null {
  for (let i = c.blocks.length - 1; i >= 0; i--) if (inside(c.blocks[i], px, py)) return c.blocks[i].id;
  return null;
}

export const tasksOf = (c: SiteCanvas, id: string): string[] => { const b = find(c, id); return b ? b.tasks.slice() : []; };
export const blocksOf = (c: SiteCanvas, task: string): string[] => c.blocks.filter(b => b.tasks.includes(task)).map(b => b.id);
export const tieTasks = (c: SiteCanvas, id: string, tasks: readonly string[] | null | undefined): SiteCanvas => put(c, id, b => ({ ...b, tasks: ids([...b.tasks, ...(Array.isArray(tasks) ? tasks : [])]) }));
export const untieTasks = (c: SiteCanvas, id: string, tasks: readonly string[] | null | undefined): SiteCanvas => { const drop = new Set(tasks || []); return put(c, id, b => ({ ...b, tasks: b.tasks.filter(t => !drop.has(t)) })); };

const reaches = (seq: readonly { from: string; to: string }[], from: string, to: string): boolean => {
  const stack = [from], seen = new Set<string>();
  while (stack.length) {
    const n = stack.pop()!;
    if (n === to) return true;
    if (seen.has(n)) continue;
    seen.add(n);
    for (const s of seq) if (s.from === n) stack.push(s.to);
  }
  return false;
};
export function addSequence(c: SiteCanvas, from: string, to: string): { canvas: SiteCanvas; ok: boolean; reason?: string } {
  const fail = (reason: string) => ({ canvas: c, ok: false, reason });
  if (from === to) return fail('self');
  if (!find(c, from) || !find(c, to)) return fail('missing');
  if (c.seq.some(s => s.from === from && s.to === to)) return fail('duplicate');
  if (reaches(c.seq, to, from)) return fail('cycle');
  return { canvas: { ...c, seq: [...c.seq, { from, to }] }, ok: true };
}
export const removeSequence = (c: SiteCanvas, from: string, to: string): SiteCanvas => ({ ...c, seq: c.seq.filter(s => !(s.from === from && s.to === to)) });
export function sequenceChains(c: SiteCanvas): string[][] {
  const out: string[][] = [], hasIn = new Set(c.seq.map(s => s.to));
  const walk = (id: string, path: string[]) => {
    const next = c.seq.filter(s => s.from === id);
    if (!next.length) { out.push(path); return; }
    for (const s of next) walk(s.to, [...path, s.to]);
  };
  for (const b of c.blocks) if (!hasIn.has(b.id) && c.seq.some(s => s.from === b.id)) walk(b.id, [b.id]);
  return out;
}

export const setImage = (c: SiteCanvas, img: any): SiteCanvas => ({ ...c, image: cleanImage({ ...img, page: 1, locked: false }) });
export function setLock(c: SiteCanvas, on: boolean): { canvas: SiteCanvas; ok: boolean; reason?: string } {
  if (!c.image) return { canvas: c, ok: false, reason: 'no-image' };
  return { canvas: { ...c, image: { ...c.image, locked: !!on } }, ok: true };
}
export const setPage = (c: SiteCanvas, page: number): SiteCanvas => (c.image ? { ...c, image: { ...c.image, page: clamp(Math.round(num(page, 1)), 1, c.image.pages) } } : c);

function groupsOf(project: any, source: any): Map<string, string[]> {
  const acts = (project && project.activities) || [], groups = new Map<string, string[]>();
  const add = (name: unknown, id: string) => { const n = str(name, 80); if (n) groups.set(n, [...(groups.get(n) || []).filter(x => x !== id), id]); };
  const kind = source && source.kind, vals = source && source.values && typeof source.values === 'object' ? source.values : {};
  for (const a of acts) {
    if (!a) continue;
    if (kind === 'wbs') add(a.wbs, a.id);
    else if (kind === 'code') for (const c of Array.isArray(a.codes) ? a.codes : []) add(c, a.id);
    else if (kind === 'field' && Object.prototype.hasOwnProperty.call(vals, a.id)) { const v = vals[a.id]; if (typeof v === 'string' || typeof v === 'number') add(String(v), a.id); }
  }
  return groups;
}
function blocksFromMarkup(c: SiteCanvas, rects: any): { canvas: SiteCanvas; added: number; skipped: number } {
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
export function blocksFromProperty(c: SiteCanvas, project: any, source: any): { canvas: SiteCanvas; added: number; skipped: number } {
  if (source && source.kind === 'markup') return blocksFromMarkup(c, source.rects);
  const groups = groupsOf(project, source), have = new Set(c.blocks.map(b => b.name));
  let out = c, added = 0, skipped = 0;
  for (const [name, tasks] of groups) {
    if (have.has(name)) continue;
    const slot = out.blocks.length;
    if (slot >= 30) { skipped++; continue; }
    const r = addBlock({ ...out, snap: true }, { x: 20 + (slot % 5) * 180, y: 20 + Math.floor(slot / 5) * 110, w: 160, h: 90, name });
    out = { ...tieTasks(r.canvas, r.id!, tasks), snap: c.snap };
    added++;
  }
  return { canvas: out, added, skipped };
}
export const blocksFromWbs = (c: SiteCanvas, project: any) => blocksFromProperty(c, project, { kind: 'wbs' });

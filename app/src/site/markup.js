// G36 site canvas: PDF markups as block candidates (C-02). Pure. pdf.js annotations (page.getAnnotations()) to board rectangles.
//   markupRects(annots, page) -> [{ name, x, y, w, h }] in board units (BOARD 1000 x 700), unique names
// page = { view: [x0, y0, x1, y1] (PDF user space, origin bottom-left), rotate: 0|90|180|270 }. The page is fitted into the board the
// way the canvas draws it (xMidYMid meet). Only square, polygon, ink and free text markups count; each is taken as its bounding rect.
import { BOARD } from './canvas.js';

const KINDS = { Square: 'Square', Polygon: 'Polygon', Ink: 'Ink', FreeText: 'Free text' };
const fin = (a) => Array.isArray(a) && a.length === 4 && a.every(Number.isFinite);

export function markupRects(annots, page) {
  if (!Array.isArray(annots) || !page || !fin(page.view)) return [];
  const [x0, y0, x1, y1] = page.view, w = x1 - x0, h = y1 - y0, rot = ((page.rotate | 0) % 360 + 360) % 360;
  if (!(w > 0 && h > 0)) return [];
  const turned = rot === 90 || rot === 270, pw = turned ? h : w, ph = turned ? w : h;
  const s = Math.min(BOARD.w / pw, BOARD.h / ph), ox = (BOARD.w - pw * s) / 2, oy = (BOARD.h - ph * s) / 2;
  // pdf.js viewport rotation: 0 (u, h-v), 90 (v, u), 180 (w-u, v), 270 (h-v, w-u); u, v from the page origin
  const pt = (px, py) => {
    const u = px - x0, v = py - y0;
    return rot === 90 ? [v, u] : rot === 180 ? [w - u, v] : rot === 270 ? [h - v, w - u] : [u, h - v];
  };
  const out = [], used = new Set();
  for (const a of annots) {
    if (!a || !KINDS[a.subtype] || !fin(a.rect)) continue;
    const [ax, ay] = pt(a.rect[0], a.rect[1]), [bx, by] = pt(a.rect[2], a.rect[3]);
    const rw = Math.abs(bx - ax) * s, rh = Math.abs(by - ay) * s;
    if (!(rw > 0 && rh > 0)) continue;
    const text = (a.contentsObj && a.contentsObj.str) || a.contents || a.title || '';
    let name = String(text).trim().slice(0, 70) || KINDS[a.subtype] + ' ' + (out.length + 1), n = name, k = 2;
    while (used.has(n)) n = name + ' (' + k++ + ')';
    used.add(n);
    out.push({ name: n, x: Math.round(Math.min(ax, bx) * s + ox), y: Math.round(Math.min(ay, by) * s + oy), w: Math.round(rw), h: Math.round(rh) });
  }
  return out;
}

// G36 site canvas: PDF markups as block candidates (C-02). Pure. pdf.js annotations (page.getAnnotations()) to board rectangles.
import { BOARD } from './canvas.js';

export type MarkupSubtype = 'Square' | 'Polygon' | 'Ink' | 'FreeText';

export interface PdfAnnotationLike {
  subtype?: string;
  rect?: number[];
  contentsObj?: { str?: string } | null;
  contents?: string;
  title?: string;
}

export interface PdfPageLike {
  view?: number[];
  rotate?: number;
}

export interface MarkupBoardRect {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const KINDS: Record<MarkupSubtype, string> = { Square: 'Square', Polygon: 'Polygon', Ink: 'Ink', FreeText: 'Free text' };
const fin = (a: unknown): a is [number, number, number, number] => Array.isArray(a) && a.length === 4 && a.every(Number.isFinite);

export function markupRects(annots: PdfAnnotationLike[] | null | undefined, page: PdfPageLike | null | undefined): MarkupBoardRect[] {
  if (!Array.isArray(annots) || !page || !fin(page.view)) return [];
  const [x0, y0, x1, y1] = page.view, w = x1 - x0, h = y1 - y0, rot = (((page.rotate ?? 0) | 0) % 360 + 360) % 360;
  if (!(w > 0 && h > 0)) return [];
  const turned = rot === 90 || rot === 270, pw = turned ? h : w, ph = turned ? w : h;
  const s = Math.min(BOARD.w / pw, BOARD.h / ph), ox = (BOARD.w - pw * s) / 2, oy = (BOARD.h - ph * s) / 2;
  const pt = (px: number, py: number): [number, number] => {
    const u = px - x0, v = py - y0;
    return rot === 90 ? [v, u] : rot === 180 ? [w - u, v] : rot === 270 ? [h - v, w - u] : [u, h - v];
  };
  const out: MarkupBoardRect[] = [], used = new Set<string>();
  for (const a of annots) {
    const kind = a?.subtype ? KINDS[a.subtype as MarkupSubtype] : undefined;
    if (!a || !kind || !fin(a.rect)) continue;
    const [ax, ay] = pt(a.rect[0], a.rect[1]), [bx, by] = pt(a.rect[2], a.rect[3]);
    const rw = Math.abs(bx - ax) * s, rh = Math.abs(by - ay) * s;
    if (!(rw > 0 && rh > 0)) continue;
    const text = (a.contentsObj && a.contentsObj.str) || a.contents || a.title || '';
    const name = String(text).trim().slice(0, 70) || kind + ' ' + (out.length + 1);
    let n = name, k = 2;
    while (used.has(n)) n = name + ' (' + k++ + ')';
    used.add(n);
    out.push({ name: n, x: Math.round(Math.min(ax, bx) * s + ox), y: Math.round(Math.min(ay, by) * s + oy), w: Math.round(rw), h: Math.round(rh) });
  }
  return out;
}

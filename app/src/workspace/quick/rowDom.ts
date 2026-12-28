export interface VisibleRowEntry {
  id: string;
  el: HTMLElement | null;
}

export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Point2D {
  x: number;
  y: number;
}

const ROW = '[data-testid^="gt-row-"]';
const attr = (id: string): string => String(id).replace(/\\/g, '\\\\').replace(/"/g, '\\"');

export function rowIdOf(el: Element | null | undefined): string | null {
  if (!el || !el.closest) return null;
  const cell = el.closest(ROW);
  if (cell) return (cell.getAttribute('data-testid') || '').slice(7);
  const scroller = el.closest('[data-testid="gantt-scroll"]');
  if (scroller) {
    let n: Element | null = el;
    while (n && n !== scroller) {
      const first = n.querySelector && n.querySelector(':scope > ' + ROW);
      if (first) return (first.getAttribute('data-testid') || '').slice(7);
      n = n.parentElement;
    }
  }
  let n: Element | null = el;
  for (let i = 0; n && i < 6; i++, n = n.parentElement) {
    const ins = n.querySelectorAll ? n.querySelectorAll('[data-testid^="dur-"]') : [];
    if (ins.length === 1) return (ins[0].getAttribute('data-testid') || '').slice(4);
    if (ins.length > 1) break;
  }
  return null;
}

export function rowEl(id: string): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const cell = document.querySelector('[data-testid="gt-row-' + attr(id) + '"]');
  return cell ? cell.parentElement : null;
}

export function visibleRows(): VisibleRowEntry[] {
  if (typeof document === 'undefined') return [];
  return Array.from(document.querySelectorAll(ROW)).map((c) => ({
    id: (c.getAttribute('data-testid') || '').slice(7),
    el: c.parentElement,
  }));
}

export function paintSelection(ids: ReadonlyArray<string> | null | undefined, extra?: ReadonlyArray<string> | null): void {
  if (typeof document === 'undefined') return;
  const want = new Set(ids && ids.length > 1 ? ids : []);
  const found = new Set(extra || []);
  for (const { id, el } of visibleRows()) {
    if (!el) continue;
    if (want.has(id)) el.setAttribute('data-ws-sel', '1');
    else if (el.hasAttribute('data-ws-sel')) el.removeAttribute('data-ws-sel');
    if (found.has(id)) el.setAttribute('data-ws-found', '1');
    else if (el.hasAttribute('data-ws-found')) el.removeAttribute('data-ws-found');
  }
}

export function rowsRect(ids: ReadonlyArray<string>): ScreenRect | null {
  let r: ScreenRect | null = null;
  for (const id of ids) {
    const el = rowEl(id);
    if (!el) continue;
    const b = el.getBoundingClientRect();
    if (b.width === 0 && b.height === 0) continue;
    r = r
      ? { left: Math.min(r.left, b.left), top: Math.min(r.top, b.top), right: Math.max(r.right, b.right), bottom: Math.max(r.bottom, b.bottom) }
      : { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
  }
  return r;
}

export function clampPos(x: number, y: number, w: number, h: number, vw: number, vh: number, pad = 8): Point2D {
  return { x: Math.max(pad, Math.min(x, vw - w - pad)), y: Math.max(pad, Math.min(y, vh - h - pad)) };
}

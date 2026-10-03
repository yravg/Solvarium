// DOM helpers of the quick-access layer: find the activity a click / drag / menu landed on, list the visible rows, paint the
// multi-selection. The Gantt table cell carries data-testid="gt-row-<id>" and the Data tab inputs "dur-<id>"; the layer reads those
// instead of editing the views (the Gantt and Data tabs belong to other clusters).
const ROW = '[data-testid^="gt-row-"]';
const attr = (id) => String(id).replace(/\\/g, '\\\\').replace(/"/g, '\\"');

// Activity id under an element: a Gantt row (table side or bar side) or a Data-tab row. null elsewhere.
export function rowIdOf(el) {
  if (!el || !el.closest) return null;
  const cell = el.closest(ROW);
  if (cell) return cell.getAttribute('data-testid').slice(7);
  // the bar side of a Gantt row is a sibling of the table cell inside the row wrapper
  const scroller = el.closest('[data-testid="gantt-scroll"]');
  if (scroller) {
    let n = el;
    while (n && n !== scroller) {
      const first = n.querySelector && n.querySelector(':scope > ' + ROW);
      if (first) return first.getAttribute('data-testid').slice(7);
      n = n.parentElement;
    }
  }
  // Data tab: the row div holds exactly one duration input
  let n = el;
  for (let i = 0; n && i < 6; i++, n = n.parentElement) {
    const ins = n.querySelectorAll ? n.querySelectorAll('[data-testid^="dur-"]') : [];
    if (ins.length === 1) return ins[0].getAttribute('data-testid').slice(4);
    if (ins.length > 1) break;
  }
  return null;
}

// The Gantt row wrapper (table cell + bar) of an activity, or null when it is not on screen.
export function rowEl(id) {
  if (typeof document === 'undefined') return null;
  const cell = document.querySelector('[data-testid="gt-row-' + attr(id) + '"]');
  return cell ? cell.parentElement : null;
}

// Visible Gantt rows in screen order: [{ id, el }]
export function visibleRows() {
  if (typeof document === 'undefined') return [];
  return [...document.querySelectorAll(ROW)].map(c => ({ id: c.getAttribute('data-testid').slice(7), el: c.parentElement }));
}

// Mark the rows of a multi-selection (CSS in quick.css draws them). Rows of a single selection keep the Gantt's own highlight.
export function paintSelection(ids, extra) {
  if (typeof document === 'undefined') return;
  const want = new Set(ids && ids.length > 1 ? ids : []);
  const found = new Set(extra || []);
  for (const { id, el } of visibleRows()) {
    if (!el) continue;
    if (want.has(id)) el.setAttribute('data-ws-sel', '1'); else if (el.hasAttribute('data-ws-sel')) el.removeAttribute('data-ws-sel');
    if (found.has(id)) el.setAttribute('data-ws-found', '1'); else if (el.hasAttribute('data-ws-found')) el.removeAttribute('data-ws-found');
  }
}

// Screen rectangle spanning the given activities' visible rows ({ left, top, right, bottom }) or null.
export function rowsRect(ids) {
  let r = null;
  for (const id of ids) {
    const el = rowEl(id);
    if (!el) continue;
    const b = el.getBoundingClientRect();
    if (b.width === 0 && b.height === 0) continue;
    r = r ? { left: Math.min(r.left, b.left), top: Math.min(r.top, b.top), right: Math.max(r.right, b.right), bottom: Math.max(r.bottom, b.bottom) } : { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
  }
  return r;
}

// Keep a fixed popup of size (w, h) at (x, y) inside the viewport.
export function clampPos(x, y, w, h, vw, vh, pad = 8) {
  return { x: Math.max(pad, Math.min(x, vw - w - pad)), y: Math.max(pad, Math.min(y, vh - h - pad)) };
}

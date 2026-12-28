// Standard column resize for every table in the app. One document-level listener, nothing to wire per table.
//  - <table>: drag the right edge of any <th>.
//  - CSS-grid tables (header row + rows sharing one inline grid-template-columns): drag the right edge of a header cell.
//    Header = class .h / .th, or the first short row of a group of rows that share the same template.
// Widths are remembered for the session by template / header text, so remounted tabs and new rows keep them.
// The Gantt table has its own handles (gantt.colW) because its columns are flex widths.
const EDGE = 5, MIN = 28;
const gridSaved = new Map<string, string>(); // original template -> resized template
const tableSaved = new Map<string, number[]>(); // header text signature -> widths
let hot = false, drag = false;

interface TableHit {
  th: HTMLTableCellElement;
  table: HTMLTableElement;
}

interface GridHit {
  row: HTMLElement;
  g: HTMLElement[];
  i: number;
}

type ResizeHit = TableHit | GridHit;
type WindowWithColResize = Window & { __colResize?: boolean };

const tracks = (t: string): string[] => {
  const out: string[] = []; let d = 0, cur = '';
  for (const ch of t) {
    if (ch === '(') d++; else if (ch === ')') d--;
    if (ch === ' ' && !d) { if (cur) out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
};
const tpl = (e: HTMLElement): string => e.style && e.style.gridTemplateColumns;
const isGrid = (e: HTMLElement): boolean => { const t = tpl(e); return !!t && !t.includes('repeat(') && getComputedStyle(e).display === 'grid'; };
const sameTpl = (row: ParentNode, t: string): HTMLElement[] => Array.from(row.querySelectorAll<HTMLElement>('[style*="grid-template-columns"]')).filter(e => tpl(e) === t);

// the rows that share `row`'s template, from the nearest ancestor that holds more than the row itself
const groupOf = (row: HTMLElement): HTMLElement[] => {
  const t = tpl(row);
  for (let a = row.parentElement, n = 0; a && n < 4; a = a.parentElement, n++) {
    const g = sameTpl(a, t);
    if (g.length > 1) return g;
  }
  return [row];
};
const isHead = (row: HTMLElement, g: HTMLElement[]): boolean => row.classList.contains('h') || row.classList.contains('th') || (g[0] === row && g.length > 1 && row.offsetHeight <= 44);

// which resize edge is under the pointer, if any
function hit(ev: PointerEvent): ResizeHit | null {
  const t = ev.target instanceof HTMLElement ? ev.target : null;
  if (!t || !t.closest || t.closest('input, textarea, select, [contenteditable]')) return null;
  const th = t.closest('th');
  const rtlOf = (e: Element): boolean => getComputedStyle(e).direction === 'rtl';
  const near = (el: Element): boolean => { const r = el.getBoundingClientRect(); return Math.abs(ev.clientX - (rtlOf(el) ? r.left : r.right)) <= EDGE; };
  if (th) {
    const table = th.closest('table');
    if (table) return near(th) ? { th, table } : null;
  }
  let row: HTMLElement | null = t;
  for (let n = 0; row && n < 6 && !isGrid(row); n++) row = row.parentElement;
  if (!row || !isGrid(row)) return null;
  const cells = Array.from(row.children);
  if (cells.length !== tracks(tpl(row)).length) return null;
  const i = cells.findIndex(c => getComputedStyle(c).position !== 'absolute' && near(c));
  if (i < 0) return null;
  const g = groupOf(row);
  return isHead(row, g) ? { row, g, i } : null;
}

function startGrid({ row, g, i }: GridHit, ev: PointerEvent): (x: number) => void {
  const orig = row.dataset.crOrig || tpl(row), rtl = getComputedStyle(row).direction === 'rtl' ? -1 : 1;
  const px = getComputedStyle(row).gridTemplateColumns.split(' ').map(parseFloat);
  const tk = tracks(orig);
  let flex = -1; tk.forEach((k, j) => { if (j !== i && k.includes('fr')) flex = j; }); // the last other flexible column absorbs the change
  const x0 = ev.clientX, w0 = px[i];
  return (x: number) => {
    px[i] = Math.max(MIN, Math.round(w0 + rtl * (x - x0)));
    const next = px.map((w, j) => j === flex ? `minmax(${MIN}px, 1fr)` : Math.round(w) + 'px').join(' ');
    g.forEach(r => { r.style.gridTemplateColumns = next; r.dataset.crOrig = orig; });
    gridSaved.set(orig, next);
  };
}

const sig = (row: HTMLElement): string => Array.from(row.children).map(c => (c.textContent ?? '').trim()).join('|');
function fixTable(table: HTMLTableElement, row: HTMLElement, widths: number[]): void {
  table.dataset.cr = '1'; table.style.tableLayout = 'fixed';
  (Array.from(row.children) as HTMLElement[]).forEach((c, j) => { c.style.width = widths[j] + 'px'; });
  table.style.width = widths.reduce((a, b) => a + b, 0) + 'px';
  table.style.minWidth = '100%';
}
function startTable({ th, table }: TableHit, ev: PointerEvent): (x: number) => void {
  const row = th.parentElement as HTMLElement, s = sig(row), rtl = getComputedStyle(th).direction === 'rtl' ? -1 : 1;
  const widths = (Array.from(row.children) as HTMLElement[]).map(c => c.offsetWidth), i = th.cellIndex, x0 = ev.clientX, w0 = widths[i];
  return (x: number) => {
    widths[i] = Math.max(MIN, Math.round(w0 + rtl * (x - x0)));
    fixTable(table, row, widths);
    tableSaved.set(s, widths.slice());
  };
}

function reapply(): void {
  if (gridSaved.size) for (const e of Array.from(document.querySelectorAll<HTMLElement>('[style*="grid-template-columns"]'))) {
    const s = gridSaved.get(tpl(e)); if (s) { e.dataset.crOrig = tpl(e); e.style.gridTemplateColumns = s; }
  }
  if (tableSaved.size) for (const table of Array.from(document.querySelectorAll<HTMLTableElement>('table'))) {
    const th = table.querySelector('th');
    const row = th && th.parentElement;
    const w = row && tableSaved.get(sig(row));
    if (row && w && w.length === row.children.length && table.dataset.cr !== '1') fixTable(table, row, w);
  }
}

export function installColResize(): void {
  const win = typeof window !== 'undefined' ? (window as WindowWithColResize) : null;
  if (typeof document === 'undefined' || !win || win.__colResize) return;
  win.__colResize = true;
  const cls = (n: string, on: boolean): void => { document.body.classList.toggle(n, on); };
  document.addEventListener('pointermove', (ev) => {
    if (drag || ev.buttons) return;
    const h = !!hit(ev);
    if (h !== hot) { hot = h; cls('cr-hot', h); }
  }, true);
  document.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    const h = hit(ev); if (!h) return;
    ev.preventDefault();
    const move = 'table' in h ? startTable(h, ev) : startGrid(h, ev);
    drag = true; cls('cr-drag', true);
    const onMove = (e: PointerEvent): void => move(e.clientX);
    const up = (): void => {
      window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', up);
      drag = false; cls('cr-drag', false);
      const eat = (c: MouseEvent): void => { c.stopPropagation(); c.preventDefault(); };
      document.addEventListener('click', eat, true); setTimeout(() => document.removeEventListener('click', eat, true), 0);
    };
    window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', up);
  }, true);
  let raf = 0;
  new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; reapply(); }); })
    .observe(document.body, { childList: true, subtree: true });
}

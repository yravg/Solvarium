// The name of a control, as far as the page can tell: what the shared tooltip shows and what the coverage audit counts as "has a tip". DOM only.
// Order: the tip the screen set (data-tip), a title set aside by the tip layer, aria-label, placeholder, a <label>, aria-labelledby, the visible text of a
// button or link, then for a form field: the column header above it (tables) or the label text that sits right before it in the same row.
const txt = (n: Node | null | undefined): string => (n && n.textContent ? n.textContent.replace(/\s+/g, ' ').trim() : '');
const FIELD = /^(INPUT|SELECT|TEXTAREA)$/;

export function ctrlName(el: Element | null | undefined): string {
  if (!el || !el.getAttribute) return '';
  const own = (el.getAttribute('data-tip') || el.getAttribute('data-wq-title') || el.getAttribute('title') || el.getAttribute('aria-label') || el.getAttribute('placeholder') || '').trim();
  if (own) return own;
  const doc = el.ownerDocument;
  if (el.id) { const l = doc.querySelector('label[for="' + el.id + '"]'); if (txt(l)) return txt(l); }
  const wrap = el.closest('label');
  if (wrap && txt(wrap)) return txt(wrap);
  const lb = el.getAttribute('aria-labelledby');
  if (lb && txt(doc.getElementById(lb))) return txt(doc.getElementById(lb));
  if (!FIELD.test(el.tagName)) return txt(el);
  const cell = el.closest('td, th') as HTMLTableCellElement | null;
  if (cell) {
    const table = cell.closest('table') as HTMLTableElement | null, i = cell.cellIndex, head = table && table.tHead && table.tHead.rows[0] && table.tHead.rows[0].cells[i];
    if (txt(head)) return txt(head);
  }
  let p = el.previousElementSibling;
  while (p && !txt(p)) p = p.previousElementSibling;
  if (p && txt(p).length <= 40 && !FIELD.test(p.tagName)) return txt(p);
  const par = el.parentElement;
  if (par) for (const n of par.childNodes) if (n.nodeType === 3 && n.textContent && n.textContent.trim() && n.textContent.trim().length <= 40) return n.textContent.trim();
  return '';
}

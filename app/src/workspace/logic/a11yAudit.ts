// F56 automated accessibility check: a small in-browser audit of the serious rules that need no colour maths (the colour rules are the contrast table in a11y.js).
//   auditDom(root, { skip })  -> { checked, serious: [{ rule, node }] }   for the elements of `root` that are on screen
//   AUDIT_TABS       the four screens the card reports: projects, gantt, data, reports
// Rules (axe names): button-name, link-name, input-name (label), image-alt, role-img-alt, html-has-lang, aria-hidden-focus. It is not axe: it
// covers these rules only, and the card says so; CI may run axe on top of it.
export type AuditTabId = 'projects' | 'gantt' | 'data' | 'reports';

export interface AuditFinding {
  rule: string;
  node: string;
}

export interface AuditDomOptions {
  skip?: string;
}

export interface AuditDomResult {
  checked: number;
  serious: AuditFinding[];
}

export const AUDIT_TABS: readonly AuditTabId[] = ['projects', 'gantt', 'data', 'reports'];

const on = (el: Element): boolean => !!(el.getClientRects && el.getClientRects().length) && getComputedStyle(el).visibility !== 'hidden';
const txt = (el: Element): string => (el.textContent || '').replace(/\s+/g, ' ').trim();
const byId = (el: Element, id: string): string => { const n = el.ownerDocument?.getElementById(id); return n ? txt(n) : ''; };
/** The accessible name of an element: aria-labelledby, aria-label, a label, alt, its text (buttons and links), title. '' when it has none. */
export function accName(el: Element): string {
  const lb = el.getAttribute('aria-labelledby');
  if (lb) { const s = lb.split(/\s+/).map(i => byId(el, i)).join(' ').trim(); if (s) return s; }
  const al = (el.getAttribute('aria-label') || '').trim();
  if (al) return al;
  const tag = el.tagName.toLowerCase();
  if (tag === 'img') { const a = el.getAttribute('alt'); if (a) return a; }
  const labelled = el as HTMLInputElement;
  if (labelled.labels && labelled.labels.length) { const s = [...labelled.labels].map(txt).join(' ').trim(); if (s) return s; }
  if (['button', 'a'].includes(tag) || el.getAttribute('role') === 'button' || el.getAttribute('role') === 'img') {
    const t = txt(el); if (t) return t;
    const im = el.querySelector('img[alt]:not([alt=""]), svg title'); if (im) return im.getAttribute('alt') || txt(im);
  }
  if (tag === 'input' && ['button', 'submit', 'reset'].includes(labelled.type) && labelled.value) return labelled.value;
  return (el.getAttribute('title') || el.getAttribute('placeholder') || '').trim();   // title and a non-empty placeholder both name a field (axe: non-empty-title, non-empty-placeholder)
}
const desc = (el: Element): string => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.getAttribute('data-testid') ? '[' + el.getAttribute('data-testid') + ']' : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.split(/\s+/)[0] : '');

export function auditDom(root: Document | Element = document, o: AuditDomOptions = {}): AuditDomResult {
  const doc = ('ownerDocument' in root && root.ownerDocument) ? root.ownerDocument : (root as Document);
  const out: AuditFinding[] = [];
  let checked = 0;
  const add = (rule: string, el: Element): void => { out.push({ rule, node: desc(el) }); };
  // an aria-hidden subtree is out of the accessibility tree, so the name rules skip it
  const skip = (el: Element): boolean => !!(o.skip && el.closest(o.skip));   // o.skip: a selector of what is not a screen (floating windows)
  const each = (sel: string, rule: string, test: (el: Element) => boolean): void => { for (const el of root.querySelectorAll(sel)) { if (!on(el) || skip(el) || el.closest('[aria-hidden="true"]')) continue; checked++; if (test(el)) add(rule, el); } };
  each('button, [role="button"]', 'button-name', (e) => !accName(e));
  each('a[href]', 'link-name', (e) => !accName(e));
  each('input:not([type="hidden"]):not([type="button"]):not([type="submit"]):not([type="reset"]), select, textarea', 'input-name', (e) => !accName(e));
  each('input[type="button"], input[type="submit"], input[type="reset"]', 'button-name', (e) => !accName(e));
  each('img', 'image-alt', (e) => !e.hasAttribute('alt') && !accName(e));
  each('[role="img"]', 'role-img-alt', (e) => !accName(e));
  for (const el of root.querySelectorAll('[aria-hidden="true"] a[href], [aria-hidden="true"] button, [aria-hidden="true"] input, [aria-hidden="true"] [tabindex]:not([tabindex="-1"])')) { if (!on(el) || skip(el)) continue; checked++; if (!(el as HTMLButtonElement).disabled) add('aria-hidden-focus', el); }
  checked++; if (!(doc.documentElement.getAttribute('lang') || '').trim()) out.push({ rule: 'html-has-lang', node: 'html' });
  return { checked, serious: out };
}

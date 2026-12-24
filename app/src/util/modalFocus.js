// T-17-14 (QA-18): one focus manager for every dialog, installed once from main.jsx (like colResize), so the 30+ dialogs need no hook each.
import { bestEffort } from './safe.js';
//   - a dialog appears ([role=dialog] or [role=alertdialog]): remember what had focus; for a modal one (aria-modal=true) move focus inside
//     unless the dialog already placed it (autoFocus);
//   - Tab / Shift+Tab inside the top-most open modal wrap around inside it, and Tab from outside it is pulled back in;
//   - the dialog leaves the DOM: focus goes back to the element that had it on open (when focus was lost to <body> and that element is still there).
// Non-modal floating windows (WindowHost role=dialog without aria-modal) are not trapped; they only get focus back on close.
export const FOCUSABLE = 'a[href],area[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),iframe,[contenteditable="true"],[tabindex]:not([tabindex="-1"])';
const DIALOG = '[role="dialog"],[role="alertdialog"]';

/** Pure: where Tab goes in a list of n focusables from index i (-1 = focus is not on one of them). */
export function wrapIndex(n, i, back) {
  if (n <= 0) return -1;
  if (i < 0) return back ? n - 1 : 0;
  if (back) return i === 0 ? n - 1 : -1; // -1: let the browser move normally
  return i === n - 1 ? 0 : -1;
}

const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
export const focusablesIn = (root) => [...root.querySelectorAll(FOCUSABLE)].filter(el => visible(el) && !el.closest('[inert]'));
const isModal = (el) => el.getAttribute('aria-modal') === 'true';

export function installModalFocus(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || doc.__modalFocus) return null;
  const opener = new WeakMap(), open = new Set();
  let lastFocus = null;
  const onFocusIn = (e) => {
    const owner = e.target.closest?.(DIALOG);
    const top = topModal();
    if (top && !top.contains(e.target) && !(owner && isModal(owner) && !open.has(owner))) {
      focusIn(top);
      return;
    }
    if (!owner) lastFocus = e.target;
  };
  const topModal = () => { let top = null; for (const d of open) if (d.isConnected && isModal(d)) top = d; return top; };
  const focusIn = (d) => {
    if (!isModal(d)) return;
    if (d !== topModal() || d.contains(doc.activeElement) || !visible(d)) return;
    const first = focusablesIn(d)[0];
    if (!first && !d.hasAttribute('tabindex')) d.tabIndex = -1;
    (first || d).focus({ preventScroll: true });
  };
  const onFocusOut = (e) => {
    if (!topModal()?.contains(e.target)) return;
    queueMicrotask(() => {
      const top = topModal();
      if (top && !top.contains(doc.activeElement)) focusIn(top);
    });
  };
  const added = (d) => {
    if (open.has(d)) return;
    open.add(d);
    const a = doc.activeElement, prev = a && a !== doc.body && !d.contains(a) ? a : lastFocus; // autoFocus may already be inside the dialog
    if (prev && !d.contains(prev)) opener.set(d, prev);
    focusIn(d);
  };
  const removed = (d) => {
    if (!open.delete(d)) return;
    const back = opener.get(d);
    const lost = !doc.activeElement || doc.activeElement === doc.body || !doc.activeElement.isConnected;
    if (back && back.isConnected && lost) { try { back.focus({ preventScroll: true }); } catch (e) { bestEffort('modal focus restore')(e); } }
  };
  const scan = (node, fn) => { if (node.nodeType !== 1) return; if (node.matches(DIALOG)) fn(node); node.querySelectorAll(DIALOG).forEach(fn); };
  const mo = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'attributes') { const t = m.target; if (t.matches && t.matches(DIALOG)) { if (!open.has(t)) added(t); else focusIn(t); } else removed(t); continue; }
      m.removedNodes.forEach(n => scan(n, removed));
      m.addedNodes.forEach(n => scan(n, added));
    }
    for (const d of [...open]) if (!d.isConnected) removed(d);
    const top = topModal();
    if (top && !top.contains(doc.activeElement)) focusIn(top);
  });
  const onKey = (e) => {
    if (e.key !== 'Tab' || e.defaultPrevented) return;
    const d = topModal(); if (!d) return;
    const f = focusablesIn(d);
    if (!f.length) { e.preventDefault(); return; }
    const i = f.indexOf(doc.activeElement);
    if (i < 0 && d.contains(doc.activeElement)) return; // focus on a non-tabbable part of the dialog: the browser finds the next one inside
    const j = wrapIndex(f.length, i, e.shiftKey);
    if (j >= 0) { e.preventDefault(); f[j].focus(); }
  };
  mo.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['role', 'aria-modal'] });
  doc.querySelectorAll(DIALOG).forEach(added);
  doc.addEventListener('focusout', onFocusOut, true);
  doc.addEventListener('focusin', onFocusIn, true);
  doc.addEventListener('keydown', onKey, true);
  const off = () => { mo.disconnect(); doc.removeEventListener('focusout', onFocusOut, true); doc.removeEventListener('focusin', onFocusIn, true); doc.removeEventListener('keydown', onKey, true); delete doc.__modalFocus; };
  doc.__modalFocus = { off, open };
  return off;
}

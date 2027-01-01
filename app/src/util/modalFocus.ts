// T-17-14 (QA-18): one focus manager for every dialog, installed once from main.jsx (like colResize), so the 30+ dialogs need no hook each.
import { bestEffort } from './safe.js';
//   - a dialog appears ([role=dialog] or [role=alertdialog]): remember what had focus; for a modal one (aria-modal=true) move focus inside
//     unless the dialog already placed it (autoFocus);
//   - Tab / Shift+Tab inside the top-most open modal wrap around inside it, and Tab from outside it is pulled back in;
//   - the dialog leaves the DOM: focus goes back to the element that had it on open (when focus was lost to <body> and that element is still there).
// Non-modal floating windows (WindowHost role=dialog without aria-modal) are not trapped; they only get focus back on close.
export const FOCUSABLE = 'a[href],area[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),iframe,[contenteditable="true"],[tabindex]:not([tabindex="-1"])';
const DIALOG = '[role="dialog"],[role="alertdialog"]';

export interface ModalFocusState {
  off: () => void;
  open: Set<HTMLElement>;
}

type DocumentWithModalFocus = Document & { __modalFocus?: ModalFocusState };

/** Pure: where Tab goes in a list of n focusables from index i (-1 = focus is not on one of them). */
export function wrapIndex(n: number, i: number, back: boolean): number {
  if (n <= 0) return -1;
  if (i < 0) return back ? n - 1 : 0;
  if (back) return i === 0 ? n - 1 : -1; // -1: let the browser move normally
  return i === n - 1 ? 0 : -1;
}

const visible = (el: HTMLElement): boolean => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
export const focusablesIn = (root: ParentNode): HTMLElement[] => Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(el => visible(el) && !el.closest('[inert]'));
const isModal = (el: Element): boolean => el.getAttribute('aria-modal') === 'true';

export function installModalFocus(doc: DocumentWithModalFocus | null = typeof document !== 'undefined' ? (document as DocumentWithModalFocus) : null): (() => void) | null {
  if (!doc || doc.__modalFocus) return null;
  const opener = new WeakMap<HTMLElement, HTMLElement>(), open = new Set<HTMLElement>();
  const selection = new WeakMap<HTMLElement, HTMLElement>();
  let lastFocus: HTMLElement | null = null;
  const onFocusIn = (e: FocusEvent): void => {
    const target = e.target instanceof HTMLElement ? e.target : null;
    if (!target) return;
    const owner = target.closest<HTMLElement>(DIALOG);
    const top = topModal();
    if (top && !top.contains(target) && !(owner && isModal(owner) && !open.has(owner))) {
      focusIn(top);
      if (top.contains(doc.activeElement)) e.stopImmediatePropagation();
      return;
    }
    if (owner && isModal(owner)) selection.set(owner,target);
    if (!owner) lastFocus = target;
  };
  const topModal = (): HTMLElement | null => { let top: HTMLElement | null = null; for (const d of open) if (d.isConnected && isModal(d) && (!top || (top.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING))) top = d; return top; };
  const focusIn = (d: HTMLElement): void => {
    if (!isModal(d)) return;
    if (d !== topModal() || d.contains(doc.activeElement) || !visible(d)) return;
    const previous = selection.get(d);
    const choices = focusablesIn(d);
    const first = previous && choices.includes(previous) ? previous : choices[0];
    if (!first && !d.hasAttribute('tabindex')) d.tabIndex = -1;
    (first || d).focus({ preventScroll: true });
  };
  const onFocusOut = (e: FocusEvent): void => {
    const target = e.target instanceof Node ? e.target : null;
    if (!topModal()?.contains(target)) return;
    // UX-021: a focus change whose destination (relatedTarget) is still inside the dialog is
    // an internal move (Tab / Shift+Tab between controls) and must be left to the browser to
    // commit. relatedTarget is set synchronously and is the reliable signal here;
    // document.activeElement is transiently stale mid-move (it still reads the pre-move state),
    // so consulting it alone misjudged internal moves as escapes and snapped focus back to the
    // origin element, making every other control in the dialog unreachable by keyboard.
    const to = e.relatedTarget;
    if (to instanceof Node && topModal()?.contains(to)) return;
    queueMicrotask(() => {
      const top = topModal();
      if (top && !top.contains(doc.activeElement)) focusIn(top);
    });
  };
  const added = (d: HTMLElement): void => {
    if (open.has(d)) return;
    open.add(d);
    const a = doc.activeElement instanceof HTMLElement ? doc.activeElement : null;
    const prev = a && a !== doc.body && !d.contains(a) ? a : lastFocus; // autoFocus may already be inside the dialog
    if (prev && !d.contains(prev)) opener.set(d, prev);
    focusIn(d);
  };
  const removed = (d: HTMLElement): void => {
    if (!open.delete(d)) return;
    selection.delete(d);
    const back = opener.get(d);
    const lost = !doc.activeElement || doc.activeElement === doc.body || !doc.activeElement.isConnected;
    if (back && back.isConnected && lost) { try { back.focus({ preventScroll: true }); } catch (e) { bestEffort('modal focus restore')(e); } }
  };
  const scan = (node: Node, fn: (el: HTMLElement) => void): void => {
    if (node.nodeType !== 1) return;
    const el = node as HTMLElement;
    if (el.matches(DIALOG)) fn(el);
    el.querySelectorAll<HTMLElement>(DIALOG).forEach(fn);
  };
  const mo = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'attributes') {
        const t = m.target as HTMLElement;
        if (t.matches && t.matches(DIALOG)) { if (!open.has(t)) added(t); else focusIn(t); } else removed(t);
        continue;
      }
      m.removedNodes.forEach(n => scan(n, removed));
      m.addedNodes.forEach(n => scan(n, added));
    }
    for (const d of [...open]) if (!d.isConnected) removed(d);
    const top = topModal();
    if (top && !top.contains(doc.activeElement)) focusIn(top);
  });
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Tab' || e.defaultPrevented) return;
    const d = topModal(); if (!d) return;
    const f = focusablesIn(d);
    if (!f.length) { e.preventDefault(); return; }
    const active = doc.activeElement instanceof HTMLElement ? doc.activeElement : null;
    const i = active ? f.indexOf(active) : -1;
    if (i < 0 && d.contains(doc.activeElement)) return; // focus on a non-tabbable part of the dialog: the browser finds the next one inside
    const j = wrapIndex(f.length, i, e.shiftKey);
    if (j >= 0) { e.preventDefault(); f[j].focus(); }
  };
  mo.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['role', 'aria-modal'] });
  doc.querySelectorAll<HTMLElement>(DIALOG).forEach(added);
  doc.addEventListener('focusout', onFocusOut, true);
  doc.addEventListener('focusin', onFocusIn, true);
  doc.addEventListener('keydown', onKey, true);
  const off = (): void => { mo.disconnect(); doc.removeEventListener('focusout', onFocusOut, true); doc.removeEventListener('focusin', onFocusIn, true); doc.removeEventListener('keydown', onKey, true); delete doc.__modalFocus; };
  doc.__modalFocus = { off, open };
  return off;
}

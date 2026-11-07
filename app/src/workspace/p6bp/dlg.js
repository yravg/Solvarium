// Focus trap for the Activity Details dialogs. Esc closes; Tab stays inside; focus returns to whatever opened it.
import { useEffect, useRef } from 'react';

const FOCUSABLE = 'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])';

export function useDialog(open, onClose) {
  const ref = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.activeElement;
    const root = ref.current;
    const items = () => (root ? [...root.querySelectorAll(FOCUSABLE)].filter(el => !el.disabled) : []);
    const marked = root ? root.querySelector('[data-default="true"]') : null;
    const first = marked && !marked.disabled ? marked : items()[0];
    if (first) first.focus();
    const onKey = (e) => {
      if (!root || !root.contains(e.target)) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close.current(); return; }
      if (e.key !== 'Tab') return;
      const list = items();
      if (!list.length) return;
      const i = list.indexOf(document.activeElement), last = list.length - 1;
      if (e.shiftKey && i <= 0) { e.preventDefault(); list[last].focus(); }
      else if (!e.shiftKey && (i < 0 || i === last)) { e.preventDefault(); list[0].focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      if (prev && prev.focus) prev.focus();
    };
  }, [open]);
  return ref;
}

// Focus trap for the Activity Details dialogs. Esc closes; Tab stays inside; focus returns to whatever opened it.
import { useEffect, useRef } from 'react';
import type { MutableRefObject } from 'react';

const FOCUSABLE = 'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])';

export type DialogRef = MutableRefObject<HTMLDivElement | null>;

export function useDialog(open: boolean, onClose: () => void): DialogRef {
  const ref = useRef<HTMLDivElement | null>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.activeElement as HTMLElement | null;
    const root = ref.current;
    const items = (): HTMLElement[] => (root ? ([...root.querySelectorAll(FOCUSABLE)] as HTMLElement[]).filter(el => !(el as HTMLButtonElement).disabled) : []);
    const marked = root ? (root.querySelector('[data-default="true"]') as HTMLElement | null) : null;
    const first = marked && !(marked as HTMLButtonElement).disabled ? marked : items()[0];
    if (first) first.focus();
    const onKey = (e: KeyboardEvent) => {
      if (!root || !root.contains(e.target as Node | null)) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close.current(); return; }
      if (e.key !== 'Tab') return;
      const list = items();
      if (!list.length) return;
      const i = list.indexOf(document.activeElement as HTMLElement), last = list.length - 1;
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

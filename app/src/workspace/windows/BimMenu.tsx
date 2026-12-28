// F187 context menu, shared by the Building Explorer node menu (BIM-123) and the viewport right-click (BIM-153): role menu, focus on
// the first item, arrows / Home / End move, Escape or Tab closes, a press outside closes; kept inside the window's viewport.
// items: [{ label, head?, off?, title?, checked? }] (head = a group heading); testids: <testid> and <prefix><slug(label)>.
import React, { useRef, useState, useEffect } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';

const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export interface BimMenuItem {
  label: string;
  text?: string;
  head?: boolean;
  off?: boolean;
  title?: string;
  checked?: boolean | null;
}

export interface BimMenuProps {
  at: [number, number];
  label: string;
  items: BimMenuItem[];
  testid?: string;
  prefix: string;
  onPick: (label: string) => void;
  onClose: () => void;
}

export default function BimMenu({ at, label, items, testid, prefix, onPick, onClose }: BimMenuProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<[number, number]>(at);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => { // once per open: fit on screen, focus the first item; a press outside closes
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos([Math.max(4, Math.min(at[0], window.innerWidth - r.width - 4)), Math.max(4, Math.min(at[1], window.innerHeight - r.height - 4))]);
    const b = el.querySelector<HTMLButtonElement>('button:not([aria-disabled])');
    if (b) b.focus();
    const out = (e: MouseEvent) => {
      if (ref.current && e.target instanceof Node && !ref.current.contains(e.target)) close.current();
    };
    document.addEventListener('mousedown', out);
    return () => document.removeEventListener('mousedown', out);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const key = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const all = Array.from(el.querySelectorAll<HTMLButtonElement>('button'));
    if (!all.length) return;
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') all[(i + 1) % all.length].focus();
    else if (e.key === 'ArrowUp') all[(i - 1 + all.length) % all.length].focus();
    else if (e.key === 'Home') all[0].focus();
    else if (e.key === 'End') all[all.length - 1].focus();
    else if (e.key === 'Escape' || e.key === 'Tab') onClose();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <div ref={ref} className="bim-menu-ctx" role="menu" aria-label={label} style={{ left: pos[0], top: pos[1] }} data-testid={testid} onKeyDown={key}>
      {items.map((m) =>
        m.head ? (
          <div key={'h-' + m.label} className="bim-menu-h" role="presentation">{m.label}</div>
        ) : (
          <button
            type="button"
            role={m.checked == null ? 'menuitem' : 'menuitemcheckbox'}
            aria-checked={m.checked == null ? undefined : m.checked}
            key={m.label}
            data-testid={prefix + slug(m.label)}
            aria-disabled={m.off ? 'true' : undefined}
            title={m.title}
            onClick={m.off ? undefined : () => onPick(m.label)}
          >
            {m.text || m.label}
          </button>
        ),
      )}
    </div>
  );
}

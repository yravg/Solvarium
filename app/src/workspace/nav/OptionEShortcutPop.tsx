import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import NavGlyph from './NavGlyph.tsx';
import type { OptionEFeatureDescriptor, OptionEMenuGroup } from './optionETypes.ts';

export interface OptionEShortcutPopProps {
  open: boolean;
  anchorEl: HTMLElement | null;
  menu: OptionEMenuGroup | null;
  features: ReadonlyArray<OptionEFeatureDescriptor>;
  selected: ReadonlyArray<string>;
  onToggle: (fid: string) => void;
  onClose: () => void;
}

export default function OptionEShortcutPop({
  open,
  anchorEl,
  menu,
  features,
  selected,
  onToggle,
  onClose,
}: OptionEShortcutPopProps) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!open || typeof window === 'undefined') {
      setPos(null);
      return;
    }
    const r = anchorEl ? anchorEl.getBoundingClientRect() : null;
    const width = Math.min(380, window.innerWidth - 16);
    const left = r ? Math.max(8, Math.min(r.left - 8, window.innerWidth - width - 8)) : Math.max(8, window.innerWidth - width - 12);
    const band = anchorEl?.closest('.oe-ribbon-band')?.getBoundingClientRect();
    const top = r ? Math.min((band?.bottom ?? r.bottom) + 4, window.innerHeight - 200) : 212;
    setPos({ left, top });
  }, [open, anchorEl]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return undefined;
    }
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (boxRef.current && target && boxRef.current.contains(target)) return;
      if (anchorEl && target && anchorEl.contains(target)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
        anchorEl?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open, anchorEl, onClose]);

  useLayoutEffect(() => {
    if (open && pos) searchRef.current?.focus();
  }, [open, pos]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...features].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
    const hits = q
      ? sorted.filter((f) => f.id.toLowerCase().includes(q) || f.name.toLowerCase().includes(q) || String(f.category || '').toLowerCase().includes(q))
      : sorted;
    return hits.slice(0, 80);
  }, [features, query]);

  if (!open || !pos || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={boxRef}
      className="oe-pop-card oe-shortcut-pop"
      role="dialog"
      aria-label="Add shortcuts"
      data-testid="oe-shortcut-pop"
      style={{ left: pos.left, top: pos.top }}
    >
      <div className="oe-pop-hd">
        <span>Add shortcuts{menu ? ` · ${menu.label}` : ''}</span>
        <button
          type="button"
          className="oe-tb-btn"
          data-testid="oe-shortcut-close"
          aria-label="Close Add shortcuts"
          onClick={onClose}
        >
          <NavGlyph n="close" s={13} />
        </button>
      </div>
      <div className="oe-pop-body">
        <input
          ref={searchRef}
          type="search"
          className="oe-cust-search"
          data-testid="oe-shortcut-search"
          value={query}
          placeholder="Search by F-number or screen name (e.g. F57, F66, Monte Carlo)..."
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)}
        />
        <div className="oe-cust-list" data-testid="oe-shortcut-list">
          {rows.map((f) => (
            <label key={f.id} className="oe-cust-chk">
              <input
                type="checkbox"
                checked={selected.includes(f.id)}
                data-testid={`oe-shortcut-pick-${f.id}`}
                onChange={() => onToggle(f.id)}
              />
              <span className="oe-drop-hint">{f.id}</span>
              <span className="oe-drop-lbl">{f.name}</span>
            </label>
          ))}
        </div>
      </div>
      <div className="oe-pop-ft">
        <span className="oe-exp-meta">
          {selected.length ? `${selected.length} shortcut${selected.length > 1 ? 's' : ''} on this toolbar` : 'Shortcuts show on this menu toolbar only'}
        </span>
        <button
          type="button"
          className="oe-tb-btn pri"
          data-testid="oe-shortcut-done"
          onClick={onClose}
        >
          Done
        </button>
      </div>
    </div>,
    document.body,
  );
}

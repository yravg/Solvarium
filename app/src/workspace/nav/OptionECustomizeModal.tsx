import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import NavGlyph from './NavGlyph.tsx';
import {
  defaultOptionECustomPrefs,
  togglePinnedFeature,
  toggleToolbarButton,
  menuToolbarButtonVisible,
  setMenuToolbarButtonVisible,
} from './optionEModel.ts';
import type {
  OptionECustomPrefs,
  OptionEFeatureDescriptor,
  OptionEMenuGroup,
  OptionEToolbarButton,
} from './optionETypes.ts';

export interface OptionECustomizeModalProps {
  open: boolean;
  prefs: OptionECustomPrefs;
  defaultButtons: ReadonlyArray<OptionEToolbarButton>;
  features: ReadonlyArray<OptionEFeatureDescriptor>;
  menu?: OptionEMenuGroup;
  shortcuts?: ReadonlyArray<string>;
  onToggleShortcut?: (fid: string) => void;
  onChange: (next: OptionECustomPrefs) => void;
  onClose: () => void;
}

export default function OptionECustomizeModal({
  open,
  prefs,
  defaultButtons,
  features,
  menu,
  shortcuts,
  onToggleShortcut,
  onChange,
  onClose,
}: OptionECustomizeModalProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  const filteredFeatures = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...features].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
    if (!q) return sorted.slice(0, 60);
    return sorted
      .filter((f) => f.id.toLowerCase().includes(q) || f.name.toLowerCase().includes(q) || f.category.toLowerCase().includes(q))
      .slice(0, 80);
  }, [features, query]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="oe-modal-bg"
      data-testid="oe-customize-backdrop"
      onClick={(e: React.MouseEvent<HTMLElement>) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="oe-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Customize Toolbar"
        data-testid="oe-customize-modal"
      >
        <div className="oe-pop-hd">
          <span>{menu ? `Customize ${menu.label} Toolbar` : 'Customize Desktop Toolbar'}</span>
          <button
            type="button"
            className="oe-tb-btn"
            data-testid="oe-customize-close"
            aria-label="Close Customize Toolbar"
            onClick={onClose}
          >
            <NavGlyph n="close" s={14} />
          </button>
        </div>
        <div className="oe-modal-body">
          <div>
            <div className="oe-tbar-glbl" style={{ marginBottom: 6 }}>Default Labelled Buttons</div>
            <div className="oe-cust-grid">
              {defaultButtons.map((btn) => {
                const visible = menu ? menuToolbarButtonVisible(prefs, menu.id, btn.id) : !prefs.hiddenIds.includes(btn.id);
                return (
                  <label key={btn.id} className="oe-cust-chk">
                    <input
                      type="checkbox"
                      checked={visible}
                      data-testid={`oe-cust-btn-${btn.id}`}
                      onChange={(e) => onChange(menu ? setMenuToolbarButtonVisible(prefs, menu.id, btn.id, e.currentTarget.checked) : toggleToolbarButton(prefs, btn.id))}
                    />
                    <NavGlyph n={btn.icon} s={14} />
                    <span>{btn.label}</span>
                  </label>
                );
              })}
            </div>
          </div>
          <div>
            <div className="oe-tbar-glbl" style={{ marginBottom: 6 }}>{onToggleShortcut ? `Shortcuts on the ${menu ? menu.label + ' ' : ''}toolbar` : 'Pin Any F-Number Screen to Toolbar'}</div>
            <input
              type="search"
              className="oe-cust-search"
              data-testid="oe-cust-search"
              value={query}
              placeholder="Search by F-number or screen name (e.g. F66, F211, Monte Carlo)..."
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)}
            />
            <div className="oe-cust-list" style={{ marginTop: 6 }}>
              {filteredFeatures.map((f) => {
                const pinned = onToggleShortcut ? !!(shortcuts && shortcuts.includes(f.id)) : prefs.pinnedFids.includes(f.id);
                return (
                  <label key={f.id} className="oe-cust-chk">
                    <input
                      type="checkbox"
                      checked={pinned}
                      data-testid={`oe-cust-pin-${f.id}`}
                      onChange={() => (onToggleShortcut ? onToggleShortcut(f.id) : onChange(togglePinnedFeature(prefs, f.id)))}
                    />
                    <span className="oe-drop-hint">{f.id}</span>
                    <span className="oe-drop-lbl">{f.name}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
        <div className="oe-pop-ft">
          <button
            type="button"
            className="oe-tb-btn"
            data-testid="oe-customize-reset"
            onClick={() => onChange(defaultOptionECustomPrefs())}
          >
            Reset Defaults
          </button>
          <button
            type="button"
            className="oe-tb-btn pri"
            data-testid="oe-customize-done"
            onClick={onClose}
          >
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

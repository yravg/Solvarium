import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import NavGlyph from './NavGlyph.tsx';
import type {
  OptionEAction,
  OptionEMenuGroup,
  OptionEMenuItem,
  OptionEToolbarButton,
} from './optionETypes.ts';

export interface OptionEMobileDrawerProps {
  menus: ReadonlyArray<OptionEMenuGroup>;
  quickButtons: ReadonlyArray<OptionEToolbarButton>;
  onAction: (act: OptionEAction, sourceEl?: HTMLElement | null) => void;
}

function flattenItems(items: ReadonlyArray<OptionEMenuItem>): OptionEMenuItem[] {
  const out: OptionEMenuItem[] = [];
  for (const it of items) {
    if (it.sub && it.sub.length) {
      out.push(...flattenItems(it.sub));
    } else {
      out.push(it);
    }
  }
  return out;
}

export default function OptionEMobileDrawer({
  menus,
  quickButtons,
  onAction,
}: OptionEMobileDrawerProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [expandedMenu, setExpandedMenu] = useState<string>('file');
  const [filter, setFilter] = useState('');

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const filteredMenus = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return menus.map((m) => ({ ...m, flat: flattenItems(m.items) }));
    return menus
      .map((m) => ({
        ...m,
        flat: flattenItems(m.items).filter(
          (it) =>
            it.label.toLowerCase().includes(q) ||
            (it.fid && it.fid.toLowerCase().includes(q)) ||
            (it.hint && it.hint.toLowerCase().includes(q)),
        ),
      }))
      .filter((m) => m.flat.length > 0);
  }, [menus, filter]);

  const runAndClose = (act: OptionEAction, el?: HTMLElement | null) => {
    setDrawerOpen(false);
    onAction(act, el);
  };

  return (
    <>
      <div className="oe-mob-bar" data-testid="oe-mob-bar" role="toolbar" aria-label="Mobile quick actions">
        <button
          type="button"
          className="oe-tb-btn pri"
          data-testid="oe-mob-menu-btn"
          aria-expanded={drawerOpen ? 'true' : 'false'}
          aria-controls="oe-mob-drawer"
          onClick={() => setDrawerOpen((o) => !o)}
        >
          <NavGlyph n="menu" s={14} />
          <span>Menu</span>
        </button>
        {quickButtons.map((btn) => (
          <button
            key={btn.id}
            type="button"
            className={'oe-tb-btn' + (btn.tone === 'pri' ? ' pri' : btn.tone === 'hi' ? ' hi' : '') + (btn.active ? ' on' : '')}
            data-testid={`oe-mob-${btn.id.replace(/[:]/g, '-')}`}
            disabled={btn.disabled}
            title={btn.title}
            onClick={(e: React.MouseEvent<HTMLElement>) => onAction(btn.act, e.currentTarget)}
          >
            <NavGlyph n={btn.icon} s={14} />
            <span>{btn.shortLabel}</span>
          </button>
        ))}
      </div>
      {drawerOpen && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="oe-mob-drawer-bg"
              data-testid="oe-mob-drawer-bg"
              onClick={(e: React.MouseEvent<HTMLElement>) => {
                if (e.target === e.currentTarget) setDrawerOpen(false);
              }}
            >
              <nav
                id="oe-mob-drawer"
                className="oe-mob-drawer"
                aria-label="Classic 10-menu mobile navigation"
                data-testid="oe-mob-drawer"
              >
                <div className="oe-mob-drawer-hd">
                  <span>All Menus (File - Help)</span>
                  <button
                    type="button"
                    className="oe-tb-btn"
                    data-testid="oe-mob-drawer-close"
                    aria-label="Close Menu Drawer"
                    onClick={() => setDrawerOpen(false)}
                  >
                    <NavGlyph n="close" s={15} />
                  </button>
                </div>
                <div style={{ padding: '8px 8px 0' }}>
                  <input
                    type="search"
                    className="oe-cust-search"
                    data-testid="oe-mob-search"
                    value={filter}
                    placeholder="Filter menus or F-number (e.g. F209, F218)..."
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFilter(e.target.value)}
                  />
                </div>
                <div className="oe-mob-drawer-body">
                  {filteredMenus.map((group) => {
                    const isOpen = filter.trim().length > 0 || expandedMenu === group.id;
                    return (
                      <div key={group.id} className="oe-mob-acc" data-testid={`oe-mob-acc-${group.id}`}>
                        <button
                          type="button"
                          className="oe-mob-acc-btn"
                          data-testid={`oe-mob-acc-btn-${group.id}`}
                          aria-expanded={isOpen ? 'true' : 'false'}
                          onClick={() => setExpandedMenu((cur) => (cur === group.id ? '' : group.id))}
                        >
                          <span>{group.label}</span>
                          <NavGlyph n={isOpen ? 'chevu' : 'chevd'} s={12} />
                        </button>
                        {isOpen ? (
                          <div className="oe-mob-acc-list">
                            {group.flat.map((it) => (
                              <button
                                key={it.key}
                                type="button"
                                className={'oe-drop-item' + (it.highlight ? ' hi' : '')}
                                disabled={it.disabled}
                                data-testid={`oe-mob-item-${it.key.replace(/[^a-zA-Z0-9_-]/g, '-')}`}
                                onClick={(e: React.MouseEvent<HTMLElement>) => runAndClose(it.act, e.currentTarget)}
                              >
                                <span className="oe-drop-ico"><NavGlyph n={it.icon || 'doc'} s={14} /></span>
                                <span className="oe-drop-lbl">{it.label}</span>
                                {it.hint ? <span className="oe-drop-hint">{it.hint}</span> : null}
                              </button>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </nav>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

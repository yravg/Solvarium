import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { FEATURES } from '../features.js';
import { bestEffort } from '../../util/safe.ts';
import { recentExports } from '../../analysis/reports/manifest.ts';
import NavGlyph from './NavGlyph.tsx';
import { usePanels } from '../shell/adapter.js';
import * as D from '../logic/dock.js';
import { getQuick } from '../logic/quick.js';
import {
  buildOptionEMenuBar,
  buildOptionEToolbar,
  buildOptionEMenuToolbar,
  menuToolbarDefaults,
  defaultToolbarButtons,
  OPTION_E_MENUS,
  readOptionECustomPrefs,
  writeOptionECustomPrefs,
  menuShortcutFids,
  menuShortcutButtons,
  toggleMenuShortcut,
} from './optionEModel.ts';
import { runOptionEAction } from './optionEActions.ts';
import OptionECustomizeModal from './OptionECustomizeModal.tsx';
import OptionERecentExportsPop from './OptionERecentExportsPop.tsx';
import OptionEShortcutPop from './OptionEShortcutPop.tsx';
import OptionEMobileDrawer from './OptionEMobileDrawer.tsx';
import type {
  OptionEAction,
  OptionEAppLike,
  OptionECustomPrefs,
  OptionEFeatureDescriptor,
  OptionEMenuGroup,
  OptionEMenuId,
  OptionEMenuItem,
  OptionEModelCtx,
  OptionERecentExportEntry,
  OptionEToolbarButton,
  OptionEViewLike,
} from './optionETypes.ts';
import './nav-option-e.css';

export interface OptionENavBarProps {
  app: OptionEAppLike;
  v?: OptionEViewLike | null;
  splitMenus?: boolean;
  combinedRibbon?: boolean;
  onSelectMenu?: () => void;
  ribbon?: (menu: OptionEMenuGroup, run: (act: OptionEAction) => void) => React.ReactNode;
  utilities?: React.ReactNode;
}

interface DropdownProps {
  group: OptionEMenuGroup;
  anchorEl: HTMLElement | null;
  onPick: (item: OptionEMenuItem) => void;
  onClose: () => void;
  onStepMenu: (dir: -1 | 1) => void;
  focusOnOpen: boolean;
}

function renderAccel(label: string, accel: string): React.ReactNode {
  const idx = label.toLowerCase().indexOf(accel.toLowerCase());
  if (idx < 0) return label;
  return (
    <>
      {label.slice(0, idx)}
      <u>{label[idx]}</u>
      {label.slice(idx + 1)}
    </>
  );
}

function OptionEDropdown({ group, anchorEl, onPick, onClose, onStepMenu, focusOnOpen }: DropdownProps) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [sub, setSub] = useState<{ key: string; left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    setSub(null);
    if (!anchorEl || typeof window === 'undefined') return;
    const r = anchorEl.getBoundingClientRect();
    const estW = 290;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - estW - 8));
    setPos({ left, top: r.bottom + 2 });
  }, [anchorEl, group.id]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (boxRef.current && target && boxRef.current.contains(target)) return;
      if (anchorEl && target && anchorEl.contains(target)) return;
      onClose();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [anchorEl, onClose]);

  useLayoutEffect(() => {
    if (pos && focusOnOpen) boxRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }, [pos, focusOnOpen]);

  const openSub = (it: OptionEMenuItem, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const subW = 290;
    const left = r.right + subW > window.innerWidth - 8 ? Math.max(8, r.left - subW) : r.right - 2;
    const top = Math.max(8, Math.min(r.top - 4, window.innerHeight - 260));
    setSub({ key: it.key, left, top });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (sub) {
        setSub(null);
      } else {
        onClose();
        anchorEl?.focus();
      }
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (sub) {
        setSub(null);
      } else {
        onStepMenu(-1);
      }
      return;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const el = document.activeElement as HTMLElement | null;
      const key = el?.dataset?.itemKey;
      const found = key ? group.items.find((x) => x.key === key) : null;
      if (found && found.sub && el) {
        openSub(found, el);
      } else {
        onStepMenu(1);
      }
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const menuEl = (document.activeElement as HTMLElement | null)?.closest('[role="menu"]') || boxRef.current;
      if (!menuEl) return;
      const btns = Array.from(menuEl.querySelectorAll<HTMLButtonElement>(':scope > button:not(:disabled)'));
      if (!btns.length) return;
      const cur = btns.indexOf(document.activeElement as HTMLButtonElement);
      const next = (cur + (e.key === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length;
      btns[next].focus();
    }
  };

  if (!pos || typeof document === 'undefined') return null;

  const subItem = sub ? group.items.find((x) => x.key === sub.key) : null;

  const renderRows = (items: ReadonlyArray<OptionEMenuItem>, nested: boolean) =>
    items.flatMap((it) => {
      const out: React.ReactElement[] = [];
      if (it.sep) {
        out.push(<div key={`${it.key}__sep`} className="oe-drop-sep" role="separator" />);
      }
      out.push(
        <button
          key={it.key}
          type="button"
          role="menuitem"
          className={'oe-drop-item' + (it.highlight ? ' hi' : '') + (sub && sub.key === it.key ? ' sub-open' : '')}
          disabled={it.disabled}
          title={it.disabled && it.reason ? it.reason : it.fid ? `${it.label} (${it.fid})` : it.label}
          data-item-key={it.key}
          data-fid={it.fid || undefined}
          data-testid={`oe-item-${it.key.replace(/[^a-zA-Z0-9_-]/g, '-')}`}
          aria-haspopup={it.sub ? 'menu' : undefined}
          aria-expanded={it.sub ? (sub && sub.key === it.key ? 'true' : 'false') : undefined}
          onMouseEnter={(e: React.MouseEvent<HTMLElement>) => {
            if (nested) return;
            if (it.sub && !it.disabled) {
              openSub(it, e.currentTarget);
            } else if (sub) {
              setSub(null);
            }
          }}
          onClick={(e: React.MouseEvent<HTMLElement>) => {
            if (it.sub) {
              if (sub && sub.key === it.key) setSub(null);
              else openSub(it, e.currentTarget);
            } else {
              onPick(it);
            }
          }}
        >
          <span className="oe-drop-ck">{it.on ? '✓' : ''}</span>
          <span className="oe-drop-ico"><NavGlyph n={it.icon || 'doc'} s={15} /></span>
          <span className="oe-drop-lbl">{it.label}</span>
          {it.hint ? <span className="oe-drop-hint">{it.hint}</span> : null}
          {it.sub ? <span className="oe-drop-ar" aria-hidden="true">▸</span> : null}
        </button>,
      );
      return out;
    });

  return createPortal(
    <div
      ref={boxRef}
      className="oe-drop"
      role="menu"
      aria-label={`${group.label} menu`}
      data-testid={`oe-dropdown-${group.id}`}
      style={{ left: pos.left, top: pos.top }}
      onKeyDown={onKeyDown}
    >
      {renderRows(group.items, false)}
      {subItem && subItem.sub && sub ? (
        <div
          className="oe-drop oe-drop-sub"
          role="menu"
          aria-label={subItem.label}
          data-testid={`oe-sub-${subItem.key.replace(/[^a-zA-Z0-9_-]/g, '-')}`}
          style={{ left: sub.left, top: sub.top }}
        >
          {renderRows(subItem.sub, true)}
        </div>
      ) : null}
    </div>,
    document.body,
  );
}

export default function OptionENavBar({ app, v, splitMenus = false, combinedRibbon = false, onSelectMenu, ribbon, utilities }: OptionENavBarProps) {
  const P = usePanels();
  const panelRevision = P.version();
  const quick = getQuick();
  const titleBarHidden = useSyncExternalStore(quick.subscribe, () => !!(quick.get().chromeMin || quick.get().focusMode), () => false);
  const [selected, setSelected] = useState<OptionEMenuId>('schedule');
  const [openMenu, setOpenMenu] = useState<OptionEMenuId | null>(null);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [exportsOpen, setExportsOpen] = useState(false);
  const [exportsAnchor, setExportsAnchor] = useState<HTMLElement | null>(null);
  const [shortcutOpen, setShortcutOpen] = useState(false);
  const [shortcutAnchor, setShortcutAnchor] = useState<HTMLElement | null>(null);
  const [customPrefs, setCustomPrefs] = useState<OptionECustomPrefs>(() => readOptionECustomPrefs());
  const showMenuRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const searchRef = useRef<HTMLButtonElement | null>(null);
  const restoreRef = useRef<HTMLButtonElement | null>(null);
  const menuBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const exportsBtnRef = useRef<HTMLButtonElement | null>(null);
  const addShortcutBtnRef = useRef<HTMLButtonElement | null>(null);

  const featureList: ReadonlyArray<OptionEFeatureDescriptor> = useMemo(() => {
    const base =
      app && app._wsFeatureList && app._wsFeatureList.length
        ? app._wsFeatureList
        : (FEATURES as ReadonlyArray<OptionEFeatureDescriptor>);
    const extra = app && Array.isArray(app._wsExtra) ? app._wsExtra : [];
    return extra.length ? [...base, ...extra] : base;
  }, [app]);

  const exportEntries: ReadonlyArray<OptionERecentExportEntry> = useMemo(() => {
    try {
      return recentExports().list() as OptionERecentExportEntry[];
    } catch (e) {
      bestEffort('optionE read recent exports')(e);
      return [];
    }
  }, [app?.state?.tab, exportsOpen]);

  const ctx: OptionEModelCtx = useMemo(() => {
    const ws = (app && app.state && app.state.ws) || D.emptyWs();
    const p = P.all();
    let canUndo = !!(app && app._undo);
    let canRedo = false;
    if (app && typeof app.histInfo === 'function') {
      const info = app.histInfo();
      if (info) {
        canUndo = !!info.canUndo || !!app._undo;
        canRedo = !!info.canRedo;
      }
    }
    const winsMap = ((ws && ws.wins) || {}) as Record<string, { id: string }>;
    const wins = D.visibleOrder(ws)
      .filter((k: string) => !!winsMap[k])
      .map((k: string) => ({
        key: k,
        id: winsMap[k].id,
        name: app && app.wsFeatureName ? app.wsFeatureName(winsMap[k].id) : winsMap[k].id,
        on: ws.focus === k,
      }));
    const critOn = !!(v && typeof v.gtLayoutId === 'string' && v.gtLayoutId.startsWith('b:critical'));
    return {
      features: featureList,
      role: app && app.wsRole ? app.wsRole() : 'planner',
      tab: (app && app.state && app.state.tab) || 'gantt',
      noProject: !(app && app.project),
      canUndo,
      canRedo,
      criticalOn: critOn,
      recentExportsCount: exportEntries.length,
      windows: wins,
      panels: {
        nav: !!(p.nav.open && !p.nav.folded),
        insp: !!p.insp.open,
        bottom: !!p.bottom.open,
        status: !!(ws.panels && ws.panels.status !== false),
        max: !!(p.header && p.header.max),
      },
      titleBarHidden: splitMenus ? titleBarHidden : undefined,
    };
  }, [app, app?.project, app?.state?.tab, app?.state?.ws, v, P, panelRevision, featureList, exportEntries.length, splitMenus, titleBarHidden]);

  const menus = useMemo(() => buildOptionEMenuBar(ctx), [ctx]);
  const defaultBtns = useMemo(() => defaultToolbarButtons(ctx), [ctx]);
  const selectedMenu = splitMenus ? menus.find((menu) => menu.id === selected) : undefined;
  const menuDefaults = useMemo(() => selectedMenu ? menuToolbarDefaults(ctx, selectedMenu, defaultBtns) : [], [ctx, selectedMenu, defaultBtns]);
  const toolbarGroups = useMemo(() => selectedMenu
    ? buildOptionEMenuToolbar(ctx, selectedMenu, customPrefs, menuDefaults)
    : buildOptionEToolbar(ctx, customPrefs), [ctx, customPrefs, selectedMenu, menuDefaults]);

  const shared = toolbarGroups.find(group => group.id === 'toolbar');
  const contextual = toolbarGroups.filter(group => group !== shared);
  const customize = shared?.buttons.find(button => button.id === 'tb:customize');
  const integrated = combinedRibbon && customize && contextual.length > 0;
  const shortcutFids = integrated && selectedMenu ? menuShortcutFids(customPrefs, selectedMenu.id) : [];
  const shortcutButtons = useMemo(() => (integrated && selectedMenu ? menuShortcutButtons(ctx, selectedMenu.id, customPrefs) : []), [ctx, customPrefs, selectedMenu, integrated]);
  // Every split menu shows its own contextual groups only: the old shared Toolbar group (pins) is gone.
  // User shortcuts join the last group beside its Customize button, followed by the + button.
  const ribbonGroups = integrated
    ? contextual.map((group, index) => index === contextual.length - 1
      ? { ...group, buttons: [...group.buttons, ...shortcutButtons, customize] } : group)
    : toolbarGroups;

  const mobileQuickButtons = useMemo(() => {
    const wanted = new Set(['tb:schedule', 'tb:level', 'tb:baseline', 'tb:progress', 'tb:lookahead', 'tb:dcma', 'tb:reports', 'tb:recent-exports']);
    return defaultBtns.filter((b) => wanted.has(b.id));
  }, [defaultBtns]);

  const handleSavePrefs = useCallback((next: OptionECustomPrefs) => {
    setCustomPrefs(writeOptionECustomPrefs(next));
  }, []);

  const toggleShortcut = useCallback((fid: string) => {
    if (!selectedMenu) return;
    setCustomPrefs((cur) => writeOptionECustomPrefs(toggleMenuShortcut(cur, selectedMenu.id, fid)));
  }, [selectedMenu]);

  const handleAction = useCallback(
    (act: OptionEAction, sourceEl?: HTMLElement | null) => {
      setOpenMenu(null);
      runOptionEAction(app, v, act, {
        onToggleRecentExports: () => {
          setExportsAnchor(sourceEl || exportsBtnRef.current);
          setExportsOpen((cur) => !cur);
        },
        onOpenCustomize: () => {
          setExportsOpen(false);
          setShortcutOpen(false);
          setCustomizeOpen(true);
        },
      });
      if (act.do === 'title-bar') {
        requestAnimationFrame(() => (restoreRef.current || searchRef.current)?.focus());
      }
    },
    [app, v],
  );

  const openDesktopMenu = useCallback((id: OptionEMenuId, toggle = false) => {
    setExportsOpen(false);
    if (splitMenus) setSelected(id);
    setOpenMenu((cur) => toggle && cur === id ? null : id);
  }, [splitMenus]);

  const stepMenu = (dir: -1 | 1, from: OptionEMenuId = openMenu || selected) => {
    const idx = OPTION_E_MENUS.findIndex((m) => m.id === from);
    const next = OPTION_E_MENUS[(idx + dir + OPTION_E_MENUS.length) % OPTION_E_MENUS.length].id;
    menuBtnRefs.current[next]?.focus();
    if (openMenu || !splitMenus) openDesktopMenu(next);
  };

  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const key = e.key.toUpperCase();
      const match = OPTION_E_MENUS.find((m) => m.accel === key)
        || OPTION_E_MENUS.find((m) => e.code === `Key${m.accel}`);
      if (!match) return;
      e.preventDefault();
      if (e.eventPhase === Event.CAPTURING_PHASE) e.stopImmediatePropagation();
      else e.stopPropagation();
      openDesktopMenu(match.id);
      (showMenuRefs.current[match.id] || menuBtnRefs.current[match.id])?.focus();
    };
    const onMenuKey = (e: KeyboardEvent) => {
      const target = e.target;
      if (splitMenus && target instanceof Element && target.closest('[data-testid="oe-menubar"]')) onKey(e);
    };
    window.addEventListener('keydown', onMenuKey, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onMenuKey, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [openDesktopMenu, splitMenus]);

  const activeGroup = openMenu ? menus.find((m) => m.id === openMenu) || null : null;

  const renderTbButton = (btn: OptionEToolbarButton) => {
    const isRecent = btn.id === 'tb:recent-exports';
    return (
      <button
        key={btn.id}
        ref={isRecent ? exportsBtnRef : undefined}
        type="button"
        className={
          'oe-tb-btn' +
          (btn.tone === 'pri' ? ' pri' : btn.tone === 'hi' ? ' hi' : '') +
          (btn.active || (isRecent && exportsOpen) ? ' on' : '')
        }
        disabled={btn.disabled}
        aria-pressed={btn.active}
        aria-expanded={isRecent ? (exportsOpen ? 'true' : 'false') : undefined}
        title={btn.title}
        aria-label={combinedRibbon ? btn.label : undefined}
        data-testid={`oe-tb-${btn.id.replace(/[^a-zA-Z0-9_-]/g, '-')}`}
        data-fid={btn.fid || undefined}
        onClick={(e: React.MouseEvent<HTMLElement>) => handleAction(btn.act, e.currentTarget)}
      >
        <NavGlyph n={btn.icon} s={combinedRibbon ? 12 : 14} />
        {combinedRibbon ? null : <span>{btn.label}</span>}
        {isRecent && typeof btn.badgeCount === 'number' ? (
          <span className="oe-tb-badge" data-testid="oe-recent-exports-count">{btn.badgeCount}</span>
        ) : null}
      </button>
    );
  };

  return (
    <div className={combinedRibbon ? 'oe-nav oe-combined' : 'oe-nav'} data-testid="option-e-nav" data-screen="S05" data-feature="NAV17">
      <div className="oe-mbar" role="menubar" aria-label="Classic desktop menubar" data-testid="oe-menubar">
        <div className="oe-menu-scroll" role="presentation">
          {menus.map((g) => {
            const isOpen = openMenu === g.id;
            const menuButton = (
              <button
                key={g.id}
                type="button"
                ref={(el) => { menuBtnRefs.current[g.id] = el; }}
                role="menuitem"
                className={'oe-mbar-btn' + (isOpen ? ' open' : '')}
                aria-current={splitMenus && selected === g.id ? 'true' : undefined}
                aria-haspopup={splitMenus ? undefined : 'menu'}
                aria-expanded={splitMenus ? undefined : isOpen}
                data-testid={`oe-menu-${g.id}`}
                data-menu-id={g.id}
                onClick={() => {
                  if (splitMenus) {
                    setOpenMenu(null);
                    setExportsOpen(false);
                    setShortcutOpen(false);
                    setSelected(g.id);
                    onSelectMenu?.();
                  } else openDesktopMenu(g.id, true);
                }}
                onMouseEnter={() => {
                  if (!splitMenus && openMenu && openMenu !== g.id) setOpenMenu(g.id);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                    e.preventDefault();
                    stepMenu(e.key === 'ArrowRight' ? 1 : -1, g.id);
                  } else if (e.key === 'ArrowDown' || (!splitMenus && (e.key === 'Enter' || e.key === ' '))) {
                    e.preventDefault();
                    openDesktopMenu(g.id);
                  } else if (e.key === 'Escape' && openMenu) {
                    e.preventDefault();
                    setOpenMenu(null);
                  }
                }}
              >
                {renderAccel(g.label, g.accel)}
              </button>
            );
            return splitMenus ? (
              <div key={g.id} role="presentation" className="oe-menu-pair" data-selected={selected === g.id}>
                {menuButton}
                <button
                  type="button"
                  role="menuitem"
                  ref={(el) => { showMenuRefs.current[g.id] = el; }}
                  className="oe-mbar-btn oe-menu-arrow"
                  data-testid={`oe-open-${g.id}`}
                  aria-label={`${g.label} menu`}
                  title={`${g.label} menu (Alt+${g.accel})`}
                  aria-haspopup="menu"
                  aria-expanded={isOpen}
                  onClick={() => openDesktopMenu(g.id, true)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      openDesktopMenu(g.id);
                    }
                  }}
                >
                  <NavGlyph n="chevd" s={11} />
                </button>
              </div>
            ) : menuButton;
          })}
        </div>
        <span className="oe-mbar-spacer" aria-hidden="true" />
        {utilities}
        {splitMenus && titleBarHidden ? (
          <button ref={restoreRef} type="button" className="oe-mbar-find oe-title-restore" data-testid="oe-show-title-bar" onClick={() => handleAction({ do: 'title-bar' })}>
            <NavGlyph n="chevd" s={12} />
            Show title bar
          </button>
        ) : null}
        <button
          ref={searchRef}
          type="button"
          className="oe-mbar-find"
          data-testid="oe-search-btn"
          title="Open Command Palette (Ctrl+K) to jump to any screen or F-number"
          onClick={() => handleAction({ do: 'command-palette' })}
        >
          <NavGlyph n="search" s={12} />
          <span>Search menus &amp; F# (Ctrl+K)</span>
        </button>
      </div>

      <div className={combinedRibbon ? 'rb-row oe-ribbon-band' : undefined}>
      <div className="oe-tbar" role="toolbar" aria-label={selectedMenu ? `${selectedMenu.label} toolbar` : "Labelled desktop toolbar"} data-active-menu={selectedMenu?.id} data-testid="oe-toolbar" data-feature="NAV18">
        {ribbonGroups.map((grp) => (
          <div key={grp.id} className="oe-tbar-grp" data-testid={`oe-tb-group-${grp.id}`}>
            <span className="oe-tbar-glbl">{grp.label}</span>
            <div className="oe-tbar-gbtns">
              {grp.buttons.map((btn) => renderTbButton(btn))}
              {integrated && grp === ribbonGroups[ribbonGroups.length - 1] ? (
                <button
                  type="button"
                  ref={addShortcutBtnRef}
                  className="oe-tb-btn oe-tb-add"
                  title="Add a shortcut to this toolbar"
                  aria-label="Add shortcut"
                  aria-haspopup="dialog"
                  aria-expanded={shortcutOpen ? 'true' : 'false'}
                  data-testid="oe-tb-add-shortcut"
                  onClick={(e) => {
                    setExportsOpen(false);
                    setShortcutAnchor(e.currentTarget);
                    setShortcutOpen((cur) => !cur);
                  }}
                >
                  <NavGlyph n="plus" s={12} />
                </button>
              ) : null}
            </div>
          </div>
        ))}
      </div>
      {ribbon && selectedMenu ? <div className="rb-main">{ribbon(selectedMenu, handleAction)}</div> : null}
      </div>

      <OptionEMobileDrawer menus={menus} quickButtons={mobileQuickButtons} onAction={handleAction} />

      {activeGroup ? (
        <OptionEDropdown
          group={activeGroup}
          anchorEl={showMenuRefs.current[activeGroup.id] || menuBtnRefs.current[activeGroup.id] || null}
          focusOnOpen={splitMenus}
          onPick={(it) => handleAction(it.act)}
          onClose={() => setOpenMenu(null)}
          onStepMenu={stepMenu}
        />
      ) : null}

      <OptionEShortcutPop
        open={shortcutOpen && !!integrated}
        anchorEl={shortcutAnchor || addShortcutBtnRef.current}
        menu={selectedMenu || null}
        features={featureList}
        selected={shortcutFids}
        onToggle={toggleShortcut}
        onClose={() => setShortcutOpen(false)}
      />

      <OptionERecentExportsPop
        open={exportsOpen}
        anchorEl={exportsAnchor || exportsBtnRef.current}
        entries={exportEntries}
        onOpenReports={() => handleAction({ do: 'tab', tab: 'reports' })}
        onOpenExportCenter={() => handleAction({ do: 'open', id: 'F159' })}
        onOpenLookAhead={() => handleAction({ do: 'open', id: 'F218', props: { mode: 'lookahead', horizon: '3w' } })}
        onClose={() => setExportsOpen(false)}
      />

      <OptionECustomizeModal
        open={customizeOpen}
        prefs={customPrefs}
        defaultButtons={selectedMenu ? menuDefaults.flatMap((group) => group.buttons) : defaultBtns}
        menu={selectedMenu}
        features={featureList}
        shortcuts={integrated && selectedMenu ? shortcutFids : undefined}
        onToggleShortcut={integrated && selectedMenu ? toggleShortcut : undefined}
        onChange={handleSavePrefs}
        onClose={() => setCustomizeOpen(false)}
      />
    </div>
  );
}

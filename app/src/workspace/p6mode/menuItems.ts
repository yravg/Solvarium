// P6 Mode menu items logic (PM-002, PM-021..026): converts P6 menu rows to ContextMenu items.
import { MENUS, enabledIn } from './menu.js';
import { ACTIONS } from './actions.ts';
import { PRESETS } from './actionsView.ts';
import { keyOf, REASONS, groupOf, pickOf, liveCheck, SPLIT, RECENT_MAX, prefsOf, noteUsed, shortOn, setShort } from './mechanics.ts';
import type { P6PrefsStore, RibbonPrefLike } from './mechanics.ts';
import { setMode, MODE_MENU } from '../logic/modes.js';
import { getPanels } from '../logic/panels.js';
import { tr } from '../../i18n/index.ts';
import { runAct } from '../shell/barActions.ts';
import { sideSchedules } from '../logic/homeMenu.js';
import { readRibbon, setRibbon } from '../logic/ribbonPref.js';
import { hasImportRollback, undoLastImport } from '../../io/slvUndoImport.ts';

export interface P6RawMenuNode {
  cap: string;
  sc?: string;
  sep?: boolean;
  sub?: boolean;
  id?: string | null;
  en?: string;
  ck?: boolean | null;
  icon?: string | null;
  kids?: P6RawMenuNode[];
}

export interface P6ContextMenuItem {
  type: 'item';
  key: string;
  useKey?: string | null;
  testid: string;
  label: string;
  hint?: string;
  note?: string;
  accel?: string;
  sep?: boolean;
  icon?: string | null;
  role?: 'menuitem' | 'menuitemcheckbox' | 'menuitemradio';
  on?: boolean;
  disabled?: boolean;
  reason?: string;
  split?: boolean;
  sub?: P6ContextMenuItem[];
  subTestid?: string;
  keep?: boolean;
  run?: () => unknown;
}

export interface P6MenuBuildContext {
  path?: string[];
  prefs?: P6PrefsStore;
  bottom?: { open?: boolean; p6?: { mode?: string } };
  rp?: RibbonPrefLike;
}

const MENU_HINTS: Record<string, string> = {
  dxBarButtonCut: 'Ctrl+X',
  dxBarButtonCopy: 'Ctrl+C',
  dxBarButtonPaste: 'Ctrl+V',
  dxBarButtonAdd: 'Ins',
  dxBarButtonDelete: 'Del',
  mnuLinkActivities: 'Ctrl+L',
  mnuUnlinkActivities: 'Ctrl+Shift+L',
  dxBarButtonExpandAll: 'Alt++',
  dxBarButtonCollapseAll: 'Alt+-',
  dxBarButtonShowOnBottomNoBottomLayout: 'Ctrl+J',
  mnuToolsUpdateProgress: 'F34 / F218',
};

function recentItem(n: P6RawMenuNode, L: string, app: any, onClose?: () => void): P6ContextMenuItem {
  const dis = !enabledIn(n, L);
  const all = sideSchedules(app && app.state && app.state.projRows, RECENT_MAX + 1) as Array<{ id: string; name: string }>;
  const go = (id: string) => () => {
    if (onClose) onClose();
    const p = ((app.state && app.state.projRows) || []).find((x: { id: string }) => x.id === id);
    if (p && app.projGo) app.projGo(p);
    else if (p && app.projOpen) app.projOpen(p);
  };
  const sub: P6ContextMenuItem[] = all.slice(0, RECENT_MAX).map((r, i) => ({
    type: 'item',
    key: 'p6-recent-' + r.id,
    testid: 'p6-item-recent-' + i,
    label: (i + 1) + ' ' + r.name,
    accel: String(i + 1),
    run: go(r.id),
  }));
  if (all.length > RECENT_MAX) {
    sub.push({ type: 'item', key: 'p6-recent-more', testid: 'p6-item-recent-more', label: 'More...', sep: true, run: () => { if (onClose) onClose(); runAct(app, { do: 'home' }); } });
  }
  const id = n.id || 'dxBarSubItemRecentProjects';
  return {
    type: 'item',
    key: id,
    useKey: id,
    testid: 'p6-item-' + id,
    label: n.cap,
    hint: n.sc || '',
    sep: !!n.sep,
    icon: null,
    role: 'menuitem',
    disabled: dis,
    reason: dis ? tr('ws.p6mode.not_available') : undefined,
    sub: sub.length ? sub : undefined,
    run: sub.length ? undefined : () => { if (onClose) onClose(); runAct(app, { do: 'home' }); },
  };
}

function presetItems(key: string, app: any, onClose: (() => void) | undefined, prefs: P6PrefsStore): P6ContextMenuItem[] {
  return PRESETS[key](app).map((p) => ({
    type: 'item',
    key: key + ':' + p.key,
    testid: 'p6-preset-' + key + '-' + p.key.replace(/[^a-z0-9]+/gi, '-'),
    label: p.label,
    role: 'menuitemradio',
    on: !!p.on,
    run: () => { if (onClose) onClose(); noteUsed(prefs, key); p.run(); },
  }));
}

export function toContextMenuItems(items: P6RawMenuNode[], L: string, app: any, onClose?: () => void, ctx: P6MenuBuildContext = {}): P6ContextMenuItem[] {
  const top = (MENUS as Array<{ name: string; items: P6RawMenuNode[] }>).find((m) => m.items === items);
  const path = ctx.path || (top ? [top.name] : []);
  const prefs = ctx.prefs || prefsOf(app);
  const bottom = ctx.bottom || getPanels().get('bottom');
  const rp = ctx.rp || readRibbon();
  return items.map((n, i) => {
    if (n.id === 'dxBarSubItemRecentProjects') return recentItem(n, L, app, onClose);
    const fillOn = n.id === 'dxBarButton3' && !!(app && app.gtFillReady && app.gtFillReady());
    const dis = fillOn ? false : !enabledIn(n, L);
    const hasKids = !!(n.kids && n.kids.length > 0);
    const key = keyOf(n, path);
    const act = key ? ACTIONS[key] : null;
    const wired = !!act;
    const split = !!(wired && !hasKids && key && SPLIT.includes(key) && PRESETS[key]);
    const group = groupOf(key);
    const kidCtx: P6MenuBuildContext = { path: [...path, n.cap], prefs, bottom, rp };

    const disabled = dis || !wired;
    const reason = !wired && key && REASONS[key] ? tr(REASONS[key]) : dis ? tr('ws.p6mode.not_available') : (!wired ? tr('ws.p6mode.not_yet') : undefined);
    const live = key ? liveCheck(key, app, rp) : undefined;
    const role: P6ContextMenuItem['role'] = group ? 'menuitemradio' : (n.ck === true || n.ck === false ? 'menuitemcheckbox' : 'menuitem');
    const on = group ? pickOf(group, app, bottom) === key : (live !== undefined && wired ? live : n.ck === true);

    return {
      type: 'item',
      key: n.id || key || (n.cap + i),
      useKey: key,
      testid: key ? 'p6-item-' + key.replace(/[^a-z0-9_]+/gi, '-') : ('p6-item-' + i),
      label: n.cap,
      hint: n.sc || (key ? MENU_HINTS[key] : '') || '',
      sep: !!n.sep,
      icon: n.icon ? (n.icon.startsWith('p6:') ? n.icon : 'p6:' + n.icon) : null,
      role,
      on,
      disabled: hasKids ? dis : disabled,
      reason: hasKids ? (dis ? reason : undefined) : reason,
      split: split && !disabled ? true : undefined,
      sub: hasKids ? toContextMenuItems(n.kids!, L, app, onClose, kidCtx) : (split && !disabled && key ? presetItems(key, app, onClose, prefs) : undefined),
      subTestid: split && key ? 'p6-presets-' + key : undefined,
      run: wired && !dis && !hasKids && act ? () => { if (onClose) onClose(); noteUsed(prefs, key); act(app); } : undefined,
    };
  });
}

export function getSolvariumMenuItems(app: any, onClose?: () => void): P6ContextMenuItem[] {
  const prefs = prefsOf(app);
  return [
    {
      type: 'item',
      key: 'solv-mode',
      testid: 'p6-solv-mode',
      label: tr('ws.p6mode.m_mode'),
      note: tr('ws.p6mode.back_mode'),
      icon: 'p6:checker',
      run: () => {
        if (onClose) onClose();
        setMode('solvarium');
        if (app && app.setState) app.setState({ menu: MODE_MENU, ribbonGrp: null });
      },
    },
    {
      type: 'item',
      key: 'solv-fill-down',
      testid: 'p6-solv-fill-down',
      label: tr('ws.p6mode.m_fill_down'),
      hint: 'Ctrl+E',
      sep: true,
      icon: 'p6:export',
      run: () => { if (onClose) onClose(); runAct(app, { do: 'open', id: 'F47' }); },
    },
    {
      type: 'item',
      key: 'solv-replace',
      testid: 'p6-solv-replace',
      label: tr('ws.p6mode.m_replace'),
      hint: 'Ctrl+R',
      icon: 'p6:risks',
      run: () => { if (onClose) onClose(); runAct(app, { do: 'open', id: 'F43', props: { tab: 'targets' } }); },
    },
    {
      type: 'item',
      key: 'solv-find',
      testid: 'p6-solv-find',
      label: tr('ws.p6mode.m_find'),
      hint: 'F7',
      icon: 'p6:find',
      run: () => { if (onClose) onClose(); return runAct(app, { do: 'cmd', id: 'find' }); },
    },
    {
      type: 'item',
      key: 'solv-local-help',
      testid: 'p6-solv-local-help',
      label: tr('ws.p6mode.m_local_help'),
      hint: 'Ctrl+F1',
      icon: 'p6:hints',
      run: () => { if (onClose) onClose(); setRibbon({ collapsed: !readRibbon().collapsed }); },
    },
    {
      type: 'item',
      key: 'solv-fav-script',
      testid: 'p6-solv-fav-script',
      label: tr('ws.p6mode.m_fav_script'),
      hint: 'F10',
      icon: 'p6:commit',
      run: () => { if (onClose) onClose(); runAct(app, { do: 'script', what: 'fav' }); },
    },
    {
      type: 'item',
      key: 'solv-undo-import',
      testid: 'p6-solv-undo-import',
      label: hasImportRollback() ? 'Undo Last Import (Ready)' : 'Undo Last Import',
      sep: true,
      run: () => {
        if (onClose) onClose();
        const r = undoLastImport(app);
        if (app && app.wsApi) { const a = app.wsApi(); if (a && a.toast) a.toast(r.ok ? 'Last import undone' : (r.error || 'No import to undo')); }
      },
    },
    {
      type: 'item',
      key: 'solv-f213',
      testid: 'p6-solv-f213',
      label: 'Enterprise Dictionaries (F213)',
      run: () => { if (onClose) onClose(); runAct(app, { do: 'open', id: 'F213' }); },
    },
    {
      type: 'item',
      key: 'solv-short',
      testid: 'p6-solv-short',
      label: tr('ws.p6mode.m_short'),
      role: 'menuitemcheckbox',
      on: shortOn(prefs),
      sep: true,
      run: () => { if (onClose) onClose(); setShort(prefs, !shortOn(prefs)); },
    },
  ];
}

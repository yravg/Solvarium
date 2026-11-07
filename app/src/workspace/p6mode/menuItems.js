// P6 Mode menu items logic (PM-002, PM-024, PM-025, PM-026): converts P6 menu items to ContextMenu items.
import { MENUS, enabledIn } from './menu.js';
import { ACTIONS } from './actions.js';
import { setMode } from '../logic/modes.js';
import { tr } from '../../i18n/index.js';
import { runAct } from '../shell/barActions.js';
import { sideSchedules } from '../logic/homeMenu.js';
import { readRibbon, setRibbon } from '../logic/ribbonPref.js';

function recentItem(n, L, app, onClose) {
  const dis = !enabledIn(n, L);
  const rows = sideSchedules(app && app.state && app.state.projRows, 9);
  const sub = rows.map((r, i) => ({
    type: 'item',
    key: 'p6-recent-' + r.id,
    testid: 'p6-item-recent-' + i,
    label: (i + 1) + ' ' + r.name,
    run: () => {
      if (onClose) onClose();
      const p = ((app.state && app.state.projRows) || []).find(x => x.id === r.id);
      if (p && app.projGo) app.projGo(p);
      else if (p && app.projOpen) app.projOpen(p);
    },
  }));
  return {
    type: 'item',
    key: n.id,
    testid: 'p6-item-' + n.id,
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

export function toContextMenuItems(items, L, app, onClose) {
  return items.map((n, i) => {
    if (n.id === 'dxBarSubItemRecentProjects') return recentItem(n, L, app, onClose);
    const dis = !enabledIn(n, L);
    const hasKids = n.kids && n.kids.length > 0;

    const id = n.id || (n.cap === 'About Primavera P6 Professional' ? 'mnuHelpAbout' : null);
    const act = id ? ACTIONS[id] : null;
    const wiredAction = act ? () => act(app) : null;

    const disabled = dis || !wiredAction;
    const reason = dis ? tr('ws.p6mode.not_available') : (!wiredAction ? tr('ws.p6mode.not_yet') : undefined);
    const role = n.ck === true || n.ck === false ? 'menuitemcheckbox' : 'menuitem';

    return {
      type: 'item',
      key: n.id || (n.cap + i),
      testid: n.id ? 'p6-item-' + n.id : ('p6-item-' + i),
      label: n.cap,
      hint: n.sc || '',
      sep: !!n.sep,
      icon: n.icon ? (n.icon.startsWith('p6:') ? n.icon : 'p6:' + n.icon) : null,
      role,
      on: n.ck === true,
      disabled: hasKids ? dis : disabled,
      reason: hasKids ? (dis ? reason : undefined) : reason,
      sub: hasKids ? toContextMenuItems(n.kids, L, app, onClose) : undefined,
      run: wiredAction && !dis ? () => { if (onClose) onClose(); wiredAction(); } : undefined, // PM-021: a row greyed by its letter never runs
    };
  });
}

export function getSolvariumMenuItems(app, onClose) {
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
        if (app && app.setState) app.setState({ tab: 'mode', menu: null });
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
  ];
}

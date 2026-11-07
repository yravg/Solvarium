// P6 Mode menu items logic (PM-002, PM-024, PM-025, PM-026): converts P6 menu items to ContextMenu items.
import { MENUS, enabledIn } from './menu.js';
import { runAct } from '../shell/barActions.js';
import { openHelp } from '../../help/open.js';
import { setMode } from '../logic/modes.js';
import { tr } from '../../i18n/index.js';

export function toContextMenuItems(items, L, app, onClose) {
  return items.map((n, i) => {
    const dis = !enabledIn(n, L);
    const hasKids = n.kids && n.kids.length > 0;

    // The four one-line calls wired in M1:
    let wiredAction = null;
    if (n.id === 'dxBarButtonLayoutOpen') {
      wiredAction = () => {
        if (app && app.wsOpen) runAct(app, { do: 'layout-open' });
      };
    } else if (n.id === 'mnuToolsScheduling') {
      wiredAction = () => {
        if (app && app.wsOpen) app.wsOpen('F19');
        else runAct(app, { do: 'open', id: 'F19' });
      };
    } else if (n.id === 'mnuHelpContents' || n.id === 'mnuHelpContentsOnLine') {
      wiredAction = () => openHelp('help');
    } else if (n.id === 'mnuHelpWhatsNew') {
      wiredAction = () => openHelp('notes');
    }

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
      run: wiredAction ? () => { if (onClose) onClose(); wiredAction(); } : undefined,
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
      icon: 'p6:fill-down',
      disabled: true,
      reason: tr('ws.p6mode.not_yet'),
    },
    {
      type: 'item',
      key: 'solv-replace',
      testid: 'p6-solv-replace',
      label: tr('ws.p6mode.m_replace'),
      hint: 'Ctrl+R',
      icon: 'p6:replace',
      disabled: true,
      reason: tr('ws.p6mode.not_yet'),
    },
    {
      type: 'item',
      key: 'solv-find',
      testid: 'p6-solv-find',
      label: tr('ws.p6mode.m_find'),
      hint: 'F7',
      icon: 'p6:find',
      disabled: true,
      reason: tr('ws.p6mode.not_yet'),
    },
    {
      type: 'item',
      key: 'solv-local-help',
      testid: 'p6-solv-local-help',
      label: tr('ws.p6mode.m_local_help'),
      hint: 'Ctrl+F1',
      icon: 'p6:hints',
      disabled: true,
      reason: tr('ws.p6mode.not_yet'),
    },
    {
      type: 'item',
      key: 'solv-fav-script',
      testid: 'p6-solv-fav-script',
      label: tr('ws.p6mode.m_fav_script'),
      hint: 'F10',
      icon: 'p6:commit',
      disabled: true,
      reason: tr('ws.p6mode.not_yet'),
    },
  ];
}

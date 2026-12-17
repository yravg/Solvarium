// P6 Mode dropdown menu (PM-002, PM-023..026). With "Show recently used commands first" on (M8, off by default) a menu opens in its
// short form: the rows used recently plus the » chevron, which unfolds the full menu in place; the next open is short again.
import React, { useState } from 'react';
import ContextMenu from '../quick/LazyContextMenu.jsx';
import { MENUS } from './menu.js';
import { toContextMenuItems, getSolvariumMenuItems } from './menuItems.js';
import { getAiAgentsContextItems } from './actionsAiAgents.js';
import { prefsOf, shortOn, usedOf, shortForm } from './mechanics.js';
import { tr } from '../../i18n/index.js';

export default function P6Menu({ menuName, anchor, L, onClose, app }) {
  const [full, setFull] = useState(false);
  if (!menuName || !anchor) return null;
  const rect = anchor.getBoundingClientRect();
  let items = [];
  if (menuName === 'Solvarium') items = getSolvariumMenuItems(app, onClose);
  else if (menuName === 'AI Agents') items = getAiAgentsContextItems(app, onClose);
  else {
    const p6m = MENUS.find(m => m.name === menuName);
    items = p6m ? toContextMenuItems(p6m.items, L, app, onClose) : [];
    const prefs = prefsOf(app);
    const short = !full && shortOn(prefs) ? shortForm(items, usedOf(prefs)) : null;
    if (short) items = [...short, { type: 'item', key: 'p6-more', testid: 'p6-menu-more', label: '»', note: tr('ws.p6mode.more'), keep: true, run: () => setFull(true) }];
  }

  return (
    <ContextMenu
      key={full ? 'full' : 'short'}
      menu={{
        anchor,
        x: rect.left,
        y: rect.bottom,
        items,
        label: menuName,
        testid: 'p6-menu-' + menuName.toLowerCase().replace(/\s+/g, '-'),
        scroll: true,
      }}
      onClose={onClose}
    />
  );
}

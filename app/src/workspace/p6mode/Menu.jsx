// P6 Mode dropdown menu (PM-002, PM-024, PM-025, PM-026).
import React from 'react';
import ContextMenu from '../quick/ContextMenu.jsx';
import { MENUS } from './menu.js';
import { toContextMenuItems, getSolvariumMenuItems } from './menuItems.js';

export default function P6Menu({ menuName, anchor, L, onClose, app }) {
  if (!menuName || !anchor) return null;
  const rect = anchor.getBoundingClientRect();
  const items = menuName === 'Solvarium'
    ? getSolvariumMenuItems(app, onClose)
    : (() => {
        const p6m = MENUS.find(m => m.name === menuName);
        return p6m ? toContextMenuItems(p6m.items, L, app, onClose) : [];
      })();

  return (
    <ContextMenu
      menu={{
        anchor,
        x: rect.left,
        y: rect.bottom,
        items,
        label: menuName,
        testid: 'p6-menu-' + menuName.toLowerCase(),
        scroll: true,
      }}
      onClose={onClose}
    />
  );
}

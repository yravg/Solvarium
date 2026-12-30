// P6 Mode dropdown menu (PM-002, PM-023..026). With "Show recently used commands first" on (M8, off by default) a menu opens in its
// short form: the rows used recently plus the » chevron, which unfolds the full menu in place; the next open is short again.
import React, { useState } from 'react';
import type { ReactElement } from 'react';
import ContextMenu from '../quick/LazyContextMenu.tsx';
import { MENUS } from './menu.js';
import { toContextMenuItems, getSolvariumMenuItems } from './menuItems.ts';
import { getAiAgentsContextItems } from './actionsAiAgents.ts';
import { prefsOf, shortOn, usedOf, shortForm } from './mechanics.ts';
import { tr } from '../../i18n/index.ts';

export interface P6MenuProps {
  menuName?: string | null;
  anchor?: HTMLElement | null;
  L?: unknown;
  onClose: () => void;
  app?: unknown;
}

interface P6MenuDef {
  name: string;
  items: unknown[];
}

export default function P6Menu({ menuName, anchor, L, onClose, app }: P6MenuProps): ReactElement | null {
  const [full, setFull] = useState(false);
  if (!menuName || !anchor) return null;
  const rect = anchor.getBoundingClientRect();
  let items: Record<string, unknown>[] = [];
  if (menuName === 'Solvarium') items = getSolvariumMenuItems(app as never, onClose) as unknown as Record<string, unknown>[];
  else if (menuName === 'AI Agents') items = getAiAgentsContextItems(app as never, onClose) as unknown as Record<string, unknown>[];
  else {
    const p6m = (MENUS as P6MenuDef[]).find((m) => m.name === menuName);
    items = p6m ? (toContextMenuItems(p6m.items as never, L as never, app as never, onClose) as unknown as Record<string, unknown>[]) : [];
    const prefs = prefsOf(app as never);
    const short = !full && shortOn(prefs) ? shortForm(items as never, usedOf(prefs)) : null;
    if (short) items = [...(short as Record<string, unknown>[]), { type: 'item', key: 'p6-more', testid: 'p6-menu-more', label: '»', note: tr('ws.p6mode.more'), keep: true, run: () => setFull(true) }];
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

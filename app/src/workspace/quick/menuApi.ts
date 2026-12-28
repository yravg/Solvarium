import { getQuick } from '../logic/quick.js';
import { buildMenu } from '../logic/contextMenu.js';

export interface ContextMenuCustomItem {
  label: string;
  onClick?: () => unknown;
  disabled?: boolean;
  reason?: string;
  shortcut?: string;
  [key: string]: unknown;
}

export interface ContextMenuGroup {
  id: string;
  title?: string;
  items: ReadonlyArray<string | ContextMenuCustomItem>;
}

export interface OpenContextMenuOptions {
  x: number;
  y: number;
  title?: string;
  groups: ReadonlyArray<ContextMenuGroup>;
}

export function openContextMenu({ x, y, title, groups }: OpenContextMenuOptions): boolean {
  const q = getQuick();
  const ctx = q.hooks.ctx && q.hooks.ctx();
  if (!ctx) return false;
  const items = buildMenu(groups, ctx);
  if (!items.length) return false;
  q.menu({ x, y, title, items });
  return true;
}

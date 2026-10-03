// The shared context menu API: any screen opens a uniform menu (groups in the same order, shortcut hints from the command registry).
//   import { openContextMenu } from '../quick/menuApi.js';
//   openContextMenu({ x: e.clientX, y: e.clientY, title: 'A14', groups: [{ id, title, items: ['delete-rows', { label, onClick }] }] });
// Items given as a command id take label, shortcut, disabled state and reason from the registry (logic/contextMenu.js).
import { getQuick } from '../logic/quick.js';
import { buildMenu } from '../logic/contextMenu.js';

export function openContextMenu({ x, y, title, groups }) {
  const q = getQuick(), ctx = q.hooks.ctx && q.hooks.ctx();
  if (!ctx) return false;
  const items = buildMenu(groups, ctx);
  if (!items.length) return false;
  q.menu({ x, y, title, items });
  return true;
}
export const closeContextMenu = () => getQuick().closeMenu();

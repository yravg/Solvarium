// Spider Mode menu bar model (PRD SM-002, SM-003, S2, S5). Pure: no React, no DOM, no storage.
//
//   composeBar(groups, winId)  groups = logic/menuBar.js buildMenuBar(ctx) ([{ id, label, items }], Spider's Activity Gantt menus, already
//                              wired to Solvarium actions) -> the menus of Spider window winId, in that window's order (spidermode/menu.js)
//   solvariumItems(t)          the "Solvarium" menu at the end of the bar (S2): back to the Mode tab; S3 adds the Solvarium commands a Spider key shadows
//   windowById(id)             a window of menu.js, the Activity Gantt for an unknown id
import { WINDOWS } from './menu.js';

export const DEFAULT_WINDOW = 'gantt-act';
export const windowById = (id) => WINDOWS.find(w => w.id === id) || WINDOWS.find(w => w.id === DEFAULT_WINDOW);

export function composeBar(groups, winId) {
  const by = new Map((Array.isArray(groups) ? groups : []).map(g => [g.id, g]));
  return windowById(winId).menus.map(id => by.get(id)).filter(Boolean);
}

export function solvariumItems(t) {
  return [{ key: 'sp-mode', label: t('ws.spmode.m_mode'), note: t('ws.spmode.back_mode'), act: { do: 'sp-mode' } }];
}

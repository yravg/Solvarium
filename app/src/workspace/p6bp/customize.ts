// Customize Activity Details: move tabs between Available and Display, reorder Display, apply, P6 default.
import { P6_ACTIVE, P6_DEFAULT } from './tabs.ts';

export interface CustomizeTabsView {
  all: string[];
  available: string[];
  display: string[];
  active: string;
}

export interface AppliedTabsState {
  display: string[];
  active: string;
}

export function viewOf(all: string[], display: string[] | null | undefined, active?: string | null): CustomizeTabsView {
  const disp: string[] = [];
  for (const id of display || []) if (all.includes(id) && !disp.includes(id)) disp.push(id);
  const have = new Set(disp);
  const on = active && disp.includes(active) ? active : (disp[0] || '');
  return { all, available: all.filter(id => !have.has(id)), display: disp, active: on };
}

function put(view: CustomizeTabsView, display: string[], active?: string | null): CustomizeTabsView {
  return viewOf(view.all, display, active == null ? view.active : active);
}

export function moveTabs(view: CustomizeTabsView, ids: string[] | null | undefined, to: 'display' | 'available'): CustomizeTabsView {
  const from = to === 'display' ? view.available : view.display;
  const pick = (ids || []).filter(id => from.includes(id));
  if (!pick.length) return view;
  if (to === 'display') return put(view, [...view.display, ...pick]);
  const drop = new Set(pick);
  return put(view, view.display.filter(id => !drop.has(id)));
}

export function moveAllTabs(view: CustomizeTabsView, to: 'display' | 'available'): CustomizeTabsView {
  return moveTabs(view, to === 'display' ? view.available : view.display, to);
}

export function reorderTabs(view: CustomizeTabsView, id: string, dir: number): CustomizeTabsView {
  const i = view.display.indexOf(id), j = i + dir;
  if (i < 0 || j < 0 || j >= view.display.length) return view;
  const display = view.display.slice();
  const [x] = display.splice(i, 1);
  display.splice(j, 0, x);
  return { ...view, display };
}

export function applyTabs(view: CustomizeTabsView): AppliedTabsState {
  return { display: view.display.slice(), active: view.display.includes(view.active) ? view.active : (view.display[0] || '') };
}

export function defaultTabs(all: string[]): CustomizeTabsView {
  return viewOf(all, P6_DEFAULT, P6_ACTIVE);
}

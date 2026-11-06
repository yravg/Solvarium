// Customize Activity Details: move tabs between Available and Display, reorder Display, apply, P6 default.
// Pure. `all` is the registry order; Available always follows it.
import { P6_ACTIVE, P6_DEFAULT } from './tabs.js';

export function viewOf(all, display, active) {
  const disp = [];
  for (const id of display || []) if (all.includes(id) && !disp.includes(id)) disp.push(id);
  const have = new Set(disp);
  const on = disp.includes(active) ? active : (disp[0] || '');
  return { all, available: all.filter(id => !have.has(id)), display: disp, active: on };
}

function put(view, display, active) {
  return viewOf(view.all, display, active == null ? view.active : active);
}

export function moveTabs(view, ids, to) {
  const from = to === 'display' ? view.available : view.display;
  const pick = (ids || []).filter(id => from.includes(id));
  if (!pick.length) return view;
  if (to === 'display') return put(view, [...view.display, ...pick]);
  const drop = new Set(pick);
  return put(view, view.display.filter(id => !drop.has(id)));
}

export function moveAllTabs(view, to) {
  return moveTabs(view, to === 'display' ? view.available : view.display, to);
}

export function reorderTabs(view, id, dir) {
  const i = view.display.indexOf(id), j = i + dir;
  if (i < 0 || j < 0 || j >= view.display.length) return view;
  const display = view.display.slice();
  const [x] = display.splice(i, 1);
  display.splice(j, 0, x);
  return { ...view, display };
}

export function applyTabs(view) {
  return { display: view.display.slice(), active: view.display.includes(view.active) ? view.active : (view.display[0] || '') };
}

export function defaultTabs(all) {
  return viewOf(all, P6_DEFAULT, P6_ACTIVE);
}

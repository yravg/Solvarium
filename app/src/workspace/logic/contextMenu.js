// Uniform context menus (U06 SP-UX-06-02): every table, bar and panel menu is a list of groups in the same order (Edit, Clipboard,
// Logic and resources, View), and every item shows the shortcut the command registry gives it. The component (quick/ContextMenu.jsx)
// is shared: any screen opens a menu with
//     import { openContextMenu } from '../quick/menuApi.js';   openContextMenu({ x, y, title, groups: [...] })
// where a group is { id, title, items: [ 'command-id' | { key, label, hint?, disabled?, reason?, danger?, onClick } ] }.
// A string item is looked up in the registry: label, shortcut hint, disabled + reason (viewer role, nothing selected ...) and the
// handler all come from there. Pure: node tests build menus on a stub app.
import { formatCombo, effectiveKeys } from './keys.js';
import { stateOf } from './commands.js';

// groups -> flat menu model [{ type: 'head', title } | { type: 'item', key, label, hint, disabled, reason, danger, run }], empty groups dropped
export function buildMenu(groups, ctx) {
  const { cmds, app, keymap, platform = 'win' } = ctx;
  const byId = new Map(cmds.map(c => [c.id, c]));
  const out = [];
  for (const g of groups) {
    const rows = [];
    for (const it of g.items || []) {
      if (typeof it === 'string') {
        const c = byId.get(it);
        if (!c) continue;
        const st = stateOf(c, app), k = effectiveKeys(c, keymap)[0];
        rows.push({ type: 'item', key: c.id, label: c.label, hint: k ? formatCombo(k, platform) : '', disabled: !st.ok, reason: st.reason, danger: c.id === 'delete-rows' || c.id === 'cut', run: () => c.run && c.run(app) });
      } else if (it && it.label) {
        rows.push({ type: 'item', key: it.key || it.label, label: it.label, hint: it.hint || '', disabled: !!it.disabled, reason: it.reason || '', danger: !!it.danger, run: it.onClick });
      }
    }
    if (rows.length) out.push({ type: 'head', title: g.title, id: g.id }, ...rows);
  }
  return out;
}

// The row menu of a table or bar: the same four groups everywhere. Extra items (resource assignment, delay) come from the caller
// because they need a dialog; `extra` = { assign, delay, duration } handlers.
export function rowMenuGroups(t, extra = {}) {
  return [
    { id: 'edit', title: t('ws.cm.edit'), items: ['insert-row', 'duplicate', 'delete-rows'] },
    { id: 'clip', title: t('ws.cm.clipboard'), items: ['cut', 'copy', 'paste'] },
    { id: 'logic', title: t('ws.cm.logic'), items: [
      'link-selected', 'unlink-selected',
      extra.assign ? { key: 'assign', label: t('ws.cm.assign'), hint: '', onClick: extra.assign } : null,
      extra.duration ? { key: 'duration', label: t('ws.cm.duration'), hint: '', onClick: extra.duration } : null,
      extra.delay ? { key: 'delay', label: t('ws.cm.delay'), hint: '', onClick: extra.delay } : null,
    ].filter(Boolean) },
    { id: 'view', title: t('ws.cm.view'), items: ['driving-path', 'filter-selection', 'goto', 'edit-cell'] },
  ];
}

// Keyboard model of an open menu: index of the next enabled item in a direction (wraps). -1 when none is enabled.
export function stepMenu(items, from, dir) {
  const idx = items.map((it, i) => (it.type === 'item' && !it.disabled ? i : -1)).filter(i => i >= 0);
  if (!idx.length) return -1;
  if (from < 0) return dir > 0 ? idx[0] : idx[idx.length - 1];
  const pos = idx.indexOf(from);
  if (pos < 0) return idx.find(i => (dir > 0 ? i > from : i < from)) ?? idx[dir > 0 ? 0 : idx.length - 1];
  return idx[(pos + dir + idx.length) % idx.length];
}

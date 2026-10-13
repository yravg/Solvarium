// T-02-08 (UX-12): the ribbon's MENUS group as ONE '☰ Menus' dropdown. Pure: turns the 11 classic menus of menuBar.js (and the group's
// Features submenu of ribbon.js) into the item shape of the shared keyboard menu (quick/ContextMenu.jsx, logic/contextMenu.js stepMenu):
//   [{ type: 'item', key, label, testid, sub: [ { type: 'item' | 'head', ... } ], subTestid }]
// Same ids as before: the menu entries keep `bar-<menu>` / `bar-menu-<menu>` / `bar-item-<key>` test ids and run the same `act` through
// `pick` (barActions.runAct), so nothing is re-implemented and the Ctrl+K command registry is untouched.

// one menuBar.js entry -> one menu row (a `sep` entry starts a new block: drawn as a rule above it)
const row = (it, pick, tid) => ({
  type: 'item', key: it.key, label: it.label, hint: it.hint || '', on: !!it.on, sep: !!it.sep,
  disabled: !!it.disabled, locked: it.locked || '', reason: it.reason || '', testid: tid + it.key, run: () => pick(it), ...(it.badge ? { badge: it.badge } : {}), ...(it.note ? { note: it.note } : {}),
  ...(it.sub ? { sub: it.sub.map(x => row(x, pick, tid)), subTestid: 'bar-sub-' + it.key } : {}), // a submenu entry (Risk, Action > Script)
});

export function menusDropdown(bar, featItem, pick, reports) {
  const out = (bar || []).map(g => ({
    type: 'item', key: 'bar:' + g.id, label: g.label, testid: 'bar-' + g.id, subTestid: 'bar-menu-' + g.id,
    sub: g.items.map(it => row(it, pick, 'bar-item-')),
  })).filter(g => g.sub.length);
  if (featItem && featItem.rows && featItem.rows.length) {
    const sub = [];
    for (const it of featItem.rows) { if (it.hd) sub.push({ type: 'head', title: it.hd }); sub.push(row(it, pick, 'bar-item-')); }
    out.push({ type: 'item', key: 'rb:feat', label: featItem.label, testid: featItem.testid, subTestid: 'rb-menu-feat', sub });
  }
  if (reports) out.push(reports); // T-59-13: the Spider Reports and diagrams group (logic/reportsMenu.js), the 12th menu
  return out;
}

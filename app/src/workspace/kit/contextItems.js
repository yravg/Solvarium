// The context-menu contributions of the quick-access kit (U06 SP-UX-06-02): the same four groups, in the same order, on Gantt rows and bars, Data grids,
// the Problems / Resources tables and the dock tabs. Unavailable items stay visible and greyed with the reason. Other clusters add their entries with
// api.contextMenu.register; they edit none of this.
//   scopes: 'gantt:row' | 'gantt:bar' (GanttInteract.jsx adds the contributions to its own menu) | 'data:row' | 'table:row' | 'win:tab' | 'win:title'
import { registerContextMenu } from '../logic/contextMenu.js';
import { COMMANDS, commandName, commandState } from '../logic/commands.js';

const find = (id) => COMMANDS.find(c => c.id === id);

/** the menu item of a command: label, the live key of its hotkey def, role / selection reason, handler */
export function commandItem(id, group, ctx, o = {}) {
  const c = find(id), st = ctx.state ? commandState(c, ctx.state) : { disabled: false, reason: '' };
  return {
    key: o.key || id, label: ctx.t(commandName(id)), group, hotkey: c.keyId || (c.keys ? id : undefined), disabled: st.disabled, reason: st.reason ? (/^ws\./.test(st.reason) ? ctx.t(st.reason) : st.reason) : '',
    run: () => { if (!st.disabled && c.run) c.run(ctx.state); }, order: o.order,
  };
}

let done = false;
/** Register once (idempotent). */
export function registerKitContext() {
  if (done) return;
  done = true;
  const rowish = (ctx) => {
    const g = ctx.host === 'gantt'; // the Gantt menu already has these entries
    const item = (id, group, o) => commandItem(id, group, ctx, o);
    return [
      ...(g ? [] : [item('edit.new-after', 'edit')]),
      item('edit.duplicate', 'edit'),
      ...(g ? [] : [item('edit.delete', 'edit')]),
      item('na.cut', 'clipboard'),
      ...(g ? [] : [item('edit.copy', 'clipboard')]),
      item('edit.paste', 'clipboard'),
      item('edit.rename', 'clipboard'),
      item('edit.link', 'logic'), item('edit.unlink', 'logic'), item('edit.assign', 'logic'), item('edit.delay', 'logic'),
      ...(g ? [] : [item('edit.why', 'view')]),
      item('view.filter-selection', 'view'),
      ...(g ? [] : [item('edit.properties', 'view')]),
    ];
  };
  const barish = (ctx) => {
    const item = (id, group, o) => commandItem(id, group, ctx, o);
    return [
      item('edit.duplicate', 'edit'), item('edit.rename', 'clipboard'),
      { ...item('edit.link', 'logic', { key: 'bar.link' }), label: ctx.t('ws.cmd.link_from_here') },
      item('edit.assign', 'logic'), item('edit.delay', 'logic'), item('view.filter-selection', 'view'),
    ];
  };
  registerContextMenu({ id: 'kit.rows', scope: ['gantt:row', 'data:row', 'table:row'], order: 50, items: rowish });
  registerContextMenu({ id: 'kit.bars', scope: ['gantt:bar'], order: 50, items: barish });
  // dock tabs and window titles (U02): where a window goes and how it is shown
  const winItems = (ctx) => {
    const { app, el } = ctx.state ? { app: ctx.state.app, el: ctx.el } : {};
    if (!app || !el || !app.wsDock) return [];
    const frame = el.closest ? el.closest('[data-ws-gid]') : null, gid = frame && frame.getAttribute('data-ws-gid');
    if (!gid) return [];
    const t = ctx.t;
    return [
      ...['left', 'right', 'bottom', 'center'].map(z => ({ key: 'dock.' + z, label: t('ws.win.dock_' + z), group: 'view', run: () => app.wsDock(gid, z) })),
      { key: 'dock.float', label: t('ws.win.float'), group: 'view', run: () => app.wsDrop(gid, { kind: 'float' }) },
      { key: 'dock.max', label: t('ws.win.maximise'), group: 'view', run: () => app.wsToggleMax(gid) },
      { key: 'dock.close', label: t('ws.win.close'), group: 'edit', run: () => { const k = (frame.getAttribute('data-testid') || '').replace(/^ws-win-/, ''); app.wsClose(k); } },
    ];
  };
  registerContextMenu({ id: 'kit.windows', scope: ['win:tab', 'win:title'], order: 50, items: winItems });
}

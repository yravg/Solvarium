// The command list of the palette (F28) and of the key dispatcher: every menu action the app has that is not a feature window, as data with a name, a menu path,
// its keys, a role need, a reason when it cannot run now and the handler. A command that has no handler says why (`na`); a test fails when one has neither.
// Feature windows are not repeated here: the palette lists them from the feature registry (workspace/registry.js), with their own hotkey.
//
//   COMMANDS                      [{ id, group, keys?, keyId?, scope?, needs?, typing?, rows?, when?(ctx) -> '' | reason key, run(ctx), na? }]
//   commandName(id) / groupName(g)  i18n keys ('ws.cmd.<id>', 'ws.cmd.g_<group>')
//   commandState(cmd, ctx)        -> { disabled, reason }   role, selection, undo stack, saved project ...
//   defineCommandKeys(hotkeys, ctx?)  registers every command that carries keys (+ the keys other owners already handle) in a hotkey registry
//   coverage(commands)            -> { total, withHandler, notAvailable, missing }   missing must be empty (test)
// ctx = { app, api, t, tabs?, platform? }; api = workspace/api.js makeApi(app). Calculations load calcCommands.js on first use (it pulls the Spider engines);
// the row edits load quickEdit.js on first use, so neither is in the first-load bundle.
import { kitEmit } from './kitBus.js';
import { openHelp } from '../../help/open.js';
import { getPanels } from './panels.js';

const qe = () => import('./quickEdit.js');
const sel = (c) => c.api.selection();
const rowsTab = (c) => ['gantt', 'data'].includes(c.app.state && c.app.state.tab);
const needSel = (n = 1) => (c) => (sel(c).length >= n ? '' : n > 1 ? 'ws.cmd.r_select_two' : 'ws.cmd.r_select');
const role = (c) => c.api.role();

// Commit a plan from quickEdit.js: a refusal is a toast with its reason, a success is one undo step; `then` re-selects the rows afterwards.
function commit(c, p, then) {
  if (!p.ok) { c.api.toast(c.t('ws.q.no_' + p.reason)); return false; }
  const r = c.api.commit(p.edited, p.label);
  if (!r.ok) { c.api.toast(r.error || c.t('ws.q.no_solve')); return false; }
  if (then) c.api.select(then);
  if (p.skipped && p.skipped.length) c.api.toast(c.t('ws.q.skipped', { n: p.skipped.length }));
  return true;
}

// the rows the copy / paste commands pass between them (a page-wide row clipboard; text goes to the system clipboard as well)
export const rowClip = { ids: [] };
const copyText = (text) => { try { if (typeof navigator !== 'undefined' && navigator.clipboard) navigator.clipboard.writeText(text); } catch { /* clipboard blocked: the row clipboard still works */ } };

const calc = (cmd) => async (c) => {
  try {
    const m = await import('./calcCommands.js');
    const rec = m.runCommand(c.api, cmd, {}, {});
    const fin = rec.finishText || (rec.finishWd != null ? rec.finishWd + ' wd' : '');
    c.api.toast(rec.status === 'aborted' ? c.t('ws.cmd.calc_aborted', { name: c.t('ws.cmd.calc_' + cmd) }) : c.t('ws.cmd.calc_done', { name: c.t('ws.cmd.calc_' + cmd), finish: fin }));
    return rec;
  } catch (e) { c.api.toast(c.t('ws.cmd.calc_failed', { reason: (e && e.message) || String(e) })); return null; }
};

/** Whether the Gantt draws link arrows (the same default as the Gantt: on up to 60 activities). */
export const linksOn = (app) => { const g = (app.state && app.state.gantt) || {}, p = app.project; return g.links == null ? !!p && p.activities.length <= 60 : !!g.links; };
const gantt = (c, fn) => { const s = c.app.state.gantt || {}; c.app.setState({ gantt: fn({ ...s }) }); };

export const COMMANDS = [
  // ---- file
  { id: 'file.open-file', group: 'file', keys: 'Ctrl+Shift+O', typing: true, run: (c) => { const r = c.app.smFileRef && c.app.smFileRef.current; if (r) r.click(); } },
  { id: 'file.save', group: 'file', keys: 'Ctrl+S', typing: true, needs: 'planner',
    when: (c) => (c.app.projActive && c.app.projActive() ? '' : 'ws.cmd.r_no_saved'),
    run: (c) => { const a = c.app.projActive(); if (a) return c.app.projSaveVersion(a.cutoff.id); } },
  { id: 'file.import-text', group: 'file', keys: 'F4', typing: true, needs: 'planner', run: (c) => c.api.open('F16') },
  { id: 'file.export', group: 'file', run: (c) => c.api.open('F12') },
  // ---- edit
  { id: 'edit.undo', group: 'edit', keyId: 'history.undo', when: (c) => (c.app._undo ? '' : 'ws.cmd.r_no_undo'), run: (c) => c.app.undo() },
  { id: 'edit.redo', group: 'edit', keyId: 'history.redo', when: (c) => (c.app.histInfo && c.app.histInfo().canRedo ? '' : 'ws.cmd.r_no_redo'), run: (c) => c.app.redo && c.app.redo() },
  { id: 'edit.select-all', group: 'edit', keys: 'Ctrl+A', rows: true, run: (c) => { const p = c.api.project(); if (p) c.api.select(p.activities.map(a => a.id)); } },
  { id: 'edit.copy', group: 'edit', keys: ['Ctrl+C', 'Ctrl+Insert'], rows: true, when: needSel(), run: (c) => {
    const p = c.api.project(), ids = sel(c), m = new Map(p.activities.map(a => [a.id, a]));
    rowClip.ids = ids.filter(i => m.has(i));
    copyText(rowClip.ids.map(i => [i, m.get(i).name, m.get(i).dur].join('\t')).join('\n'));
    c.api.toast(c.t('ws.q.copied', { n: rowClip.ids.length }));
  } },
  { id: 'edit.paste', group: 'edit', keys: ['Ctrl+V', 'Shift+Insert'], rows: true, needs: 'planner', when: (c) => (rowClip.ids.length ? '' : 'ws.cmd.r_no_clip'),
    run: async (c) => { const QE = await qe(), ids = sel(c); const p = QE.duplicateActivities(c.api.project(), rowClip.ids, { role: role(c), after: ids[ids.length - 1] || null }); commit(c, p, p.ok ? p.ids : null); } },
  { id: 'edit.duplicate', group: 'edit', keys: 'Ctrl+D', rows: true, needs: 'planner', when: needSel(),
    run: async (c) => { const QE = await qe(); const p = QE.duplicateActivities(c.api.project(), sel(c), { role: role(c) }); commit(c, p, p.ok ? p.ids : null); } },
  { id: 'edit.delete', group: 'edit', keys: 'Delete', rows: true, needs: 'planner', when: needSel(),
    run: async (c) => { const QE = await qe(); commit(c, QE.deleteActivities(c.api.project(), sel(c), { role: role(c) })); } },
  { id: 'edit.new-after', group: 'edit', keys: 'Insert', rows: true, needs: 'planner', when: needSel(),
    run: async (c) => { const QE = await qe(), ids = sel(c); const p = QE.newAfter(c.api.project(), ids[ids.length - 1], { role: role(c) }); commit(c, p, p.ok ? [p.id] : null); } },
  { id: 'edit.rename', group: 'edit', needs: 'planner', when: needSel(), run: (c) => kitEmit('rename', { id: sel(c)[0] }) },
  { id: 'edit.link', group: 'edit', keys: 'Ctrl+L', rows: true, needs: 'planner', when: needSel(2),
    run: async (c) => { const QE = await qe(), ids = sel(c); commit(c, QE.linkSelected(c.api.project(), c.api.cpm(), ids, { role: role(c) }), ids); } },
  { id: 'edit.unlink', group: 'edit', keys: 'Ctrl+Alt+L', rows: true, needs: 'planner', when: needSel(2),
    run: async (c) => { const QE = await qe(), ids = sel(c); commit(c, QE.unlinkSelected(c.api.project(), ids, { role: role(c) }), ids); } },
  { id: 'edit.assign', group: 'edit', keys: 'Ctrl+R', rows: true, needs: 'planner', when: needSel(), run: () => kitEmit('quick', { do: 'assign' }) },
  { id: 'edit.duration', group: 'edit', needs: 'planner', when: needSel(), run: () => kitEmit('quick', { do: 'duration' }) },
  { id: 'edit.delay', group: 'edit', keys: 'Ctrl+Alt+D', rows: true, needs: 'planner', when: needSel(), run: () => kitEmit('quick', { do: 'delay' }) },
  { id: 'edit.move-up', group: 'edit', keys: 'Alt+Up', rows: true, needs: 'planner', when: needSel(),
    run: async (c) => { const QE = await qe(), id = sel(c)[0]; commit(c, QE.stepRow(c.api.project(), id, -1, { role: role(c) }), [id]); } },
  { id: 'edit.move-down', group: 'edit', keys: 'Alt+Down', rows: true, needs: 'planner', when: needSel(),
    run: async (c) => { const QE = await qe(), id = sel(c)[0]; commit(c, QE.stepRow(c.api.project(), id, 1, { role: role(c) }), [id]); } },
  { id: 'edit.copy-sum', group: 'edit', keys: 'Ctrl+Shift+C', rows: true, when: needSel(), run: (c) => {
    const set = new Set(sel(c)), rows = c.api.project().activities.filter(a => set.has(a.id)), wd = rows.reduce((t, a) => t + (a.dur | 0), 0);
    copyText(String(wd)); c.api.toast(c.t('ws.q.sum_copied', { n: rows.length, wd }));
  } },
  { id: 'edit.properties', group: 'edit', keyId: 'feature:F01', when: needSel(), run: (c) => c.api.open('F01', { id: sel(c)[0] }) },
  { id: 'edit.why', group: 'edit', keys: 'Ctrl+Shift+Y', rows: true, when: needSel(), run: (c) => { const id = sel(c)[0]; if (c.app.whyOpen) c.app.whyOpen(id, 'start'); else c.api.open('F53', { id, field: 'start' }); } },
  // ---- find and go to
  { id: 'find.go-to', group: 'find', keys: 'Ctrl+G', typing: true, run: () => kitEmit('goto') },
  { id: 'find.open', group: 'find', keys: ['Ctrl+F', 'F7'], typing: true, run: () => kitEmit('find') },
  { id: 'find.next', group: 'find', keys: 'F3', typing: true, run: () => kitEmit('find-next') },
  { id: 'find.prev', group: 'find', keys: 'Shift+F3', typing: true, run: () => kitEmit('find-prev') },
  { id: 'view.filter-selection', group: 'find', keys: ['Ctrl+Shift+F', 'Alt+S'], rows: true, when: needSel(), run: (c) => {
    const ids = sel(c); c.app.setState(s => ({ tab: s.tab === 'data' ? 'data' : 'gantt', gantt: { ...(s.gantt || {}), focus: { ids, label: c.t('ws.q.selection') } } }));
  } },
  { id: 'view.clear-filter', group: 'find', keys: 'Alt+C', rows: true, run: (c) => { c.app.setState(s => ({ gantt: { ...(s.gantt || {}), focus: null, openFilter: 'none', filterRes: '', selMode: 'all' } })); } },
  // ---- calculate
  { id: 'calc.cpm', group: 'calc', keys: 'F9', typing: true, run: calc('cpm') },
  { id: 'calc.level', group: 'calc', keys: 'Ctrl+F9', typing: true, needs: 'planner', run: calc('level') },
  { id: 'calc.cost', group: 'calc', keys: 'F8', typing: true, run: calc('costs') },
  { id: 'calc.peaks', group: 'calc', keys: 'Ctrl+F8', typing: true, run: async (c) => { await calc('peaks')(c); c.api.open('F14'); } },
  { id: 'calc.optimize', group: 'calc', needs: 'planner', run: (c) => c.app.runOptimize && c.app.runOptimize() },
  { id: 'calc.back-to-cpm', group: 'calc', run: (c) => c.app.reset && c.app.reset() },
  // ---- view
  { id: 'view.palette', group: 'view', keys: 'Ctrl+K', typing: true, run: () => kitEmit('palette') },
  { id: 'view.hotkeys', group: 'help', run: (c) => c.api.open('F28') },
  { id: 'view.back', group: 'view', keys: 'Alt+Left', main: true, typing: false, run: () => kitEmit('nav', { dir: -1 }) },
  { id: 'view.forward', group: 'view', keys: 'Alt+Right', main: true, typing: false, run: () => kitEmit('nav', { dir: 1 }) },
  { id: 'view.main-window', group: 'view', keys: 'Alt+Home', typing: true, run: (c) => c.api.goTab('gantt') },
  { id: 'view.autofit-all', group: 'view', keys: ['Ctrl+Shift+W', 'Ctrl+Alt+W'], rows: true, run: (c) => gantt(c, g => ({ ...g, colW: {} })) },
  { id: 'view.links', group: 'view', keys: 'L', scope: 'gantt', bare: true, run: (c) => gantt(c, g => ({ ...g, links: !linksOn(c.app) })) },
  { id: 'view.density', group: 'view', run: () => { const P = getPanels(), h = P.get('header'); P.patch('header', { density: h.density === 'compact' ? 'comfortable' : 'compact' }); } },
  { id: 'view.calendar-days', group: 'view', keys: 'D', scope: 'gantt', bare: true, run: (c) => { const g = c.api.prefs('U06'); g.set('calDays', !g.get('calDays', false)); kitEmit('quick-prefs'); } },
  { id: 'view.project-window', group: 'view', keyId: 'shell.project-window', run: (c) => c.api.open('U01') },
  { id: 'view.windows', group: 'view', run: (c) => c.api.open('U02') },
  // ---- help
  // F1 on a control that carries a scope (data-ctx) explains that control, else the help centre
  { id: 'help.help', group: 'help', keys: 'F1', typing: true, run: (c) => { const el = typeof document !== 'undefined' ? document.activeElement : null, sc = el && el.closest ? (el.closest('[data-ctx]') || { getAttribute: () => '' }).getAttribute('data-ctx') : ''; if (sc) c.api.tip.whatIsThis(sc); else openHelp('help'); } },
  { id: 'help.notes', group: 'help', run: () => openHelp('notes') },
  { id: 'help.api', group: 'help', run: (c) => c.api.open('F38', { section: 'schema' }) },
  // ---- Spider keys the app does not carry, each with its reason (the hotkey sheet and the palette show it)
  { id: 'na.cut', group: 'edit', na: 'ws.cmd.why_cut' },
  { id: 'na.phase-same', group: 'edit', na: 'ws.cmd.why_phase' },
  { id: 'na.phase-below', group: 'edit', na: 'ws.cmd.why_phase' },
  { id: 'na.distribute', group: 'edit', na: 'ws.cmd.why_distribute' },
  { id: 'na.favourite-script', group: 'edit', na: 'ws.cmd.why_script' },
  { id: 'na.exit', group: 'file', na: 'ws.cmd.why_exit' },
  { id: 'na.all-windows', group: 'view', na: 'ws.cmd.why_windows' },
  { id: 'na.sort', group: 'view', na: 'ws.cmd.why_sort' },
  { id: 'na.filter-value', group: 'view', na: 'ws.cmd.why_filter_value' },
  { id: 'na.row-order', group: 'view', na: 'ws.cmd.why_row_order' },
  { id: 'na.hide-selected', group: 'view', na: 'ws.cmd.why_hide' },
  { id: 'na.invert-filter', group: 'view', na: 'ws.cmd.why_invert' },
  { id: 'na.autofit-col', group: 'view', na: 'ws.cmd.why_autofit_col' },
];

export const commandName = (id) => 'ws.cmd.' + id.replace(/[.-]/g, '_');
export const groupName = (g) => 'ws.cmd.g_' + g;

/** { disabled, reason } of a command now: not available (na), role, selection, undo stack ... reason is an i18n key or text. */
export function commandState(cmd, ctx) {
  if (cmd.na) return { disabled: true, reason: cmd.na, na: true };
  const R = { viewer: 0, planner: 1, admin: 2 };
  if (cmd.needs && (R[ctx.api.role()] || 0) < (R[cmd.needs] || 0)) return { disabled: true, reason: 'ws.cmd.r_viewer' };
  if (cmd.when) { let r = ''; try { r = cmd.when(ctx) || ''; } catch { r = 'ws.cmd.r_unavailable'; } if (r) return { disabled: true, reason: r }; }
  return { disabled: false, reason: '' };
}

export function coverage(list = COMMANDS) {
  const withHandler = list.filter(c => typeof c.run === 'function').length;
  const notAvailable = list.filter(c => c.na).length;
  return { total: list.length, withHandler, notAvailable, missing: list.filter(c => typeof c.run !== 'function' && !c.na).map(c => c.id) };
}

/** Register the commands with keys in a hotkey registry; `run(ctx, e)` of a def is the command's handler. */
export function defineCommandKeys(hotkeys) {
  const offs = [];
  for (const c of COMMANDS) {
    if (!c.keys || c.na) continue;
    offs.push(hotkeys.define({
      id: c.id, label: commandName(c.id), group: c.group, scope: c.scope || (c.rows || c.main ? 'main' : 'global'), owner: 'hk', keys: c.keys, typing: !!c.typing, bare: !!c.bare, rows: !!c.rows,
      run: (ctx) => c.run(ctx),
    }));
  }
  return () => offs.forEach(f => f());
}

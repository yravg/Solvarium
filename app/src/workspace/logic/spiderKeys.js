// The Spider 17.6 shortcut table (SP-17-01, F28 board): the 52 rows in Spider's order, each with the registry id that carries it in SchedMate. The status is
// COMPUTED from the live registry, never written by hand:
//   built   a bound key of that def matches Spider's first key (a remap away from it turns the row to 'alt')
//   alt     the def is bound to another key (the browser reserves Spider's key, or the user remapped it)
//   na      the command is missing; `reason` is the i18n key that says why
//
//   SPIDER_ROWS                              [{ n, spider, action, ref, refKind, na? }]
//   spiderRows(hotkeys, o) -> [{ n, spider, actionKey, status, mine, ref, reason?, changed }]   o.platform: 'win' | 'mac'
//   rowCounts(rows)                          { all, built, alt, na }
//   searchRows(rows, q, t) / PLATFORM_ROWS   the search of the sheet and the per-platform conflict table
import { expandKeys, formatCombo } from './hotkeys.js';
import { COMMANDS } from './commands.js';

const R = (n, spider, action, ref, o = {}) => ({ n, spider, action, ref, ...o });
export const SPIDER_ROWS = [
  R(1, 'F1', 'help', 'help.help'), R(2, 'Ctrl+S', 'save', 'file.save'),
  R(3, 'F3 / Ctrl+N', 'repeat_search', 'find.next'), R(4, 'Ctrl+O / F12', 'open_storage', 'feature:F05'),
  R(5, 'F4', 'import_text', 'file.import-text'), R(6, 'Ctrl+Shift+O / Ctrl+F12', 'open_file', 'file.open-file'),
  R(7, 'F5', 'maximise', 'shell.maximise'), R(8, 'Ctrl+P', 'print', 'feature:F47'),
  R(9, 'Shift+F5 / Ctrl+F5', 'all_windows', 'na.all-windows'), R(10, 'Ctrl+Z / Alt+BkSp', 'undo', 'history.undo'),
  R(11, 'F6 / Ctrl+F6', 'next_window', 'shell.next-view'), R(12, 'Ctrl+A', 'select_all', 'edit.select-all'),
  R(13, 'F7 / Ctrl+F', 'search', 'find.open'), R(14, 'Ctrl+C / Ctrl+Ins', 'copy', 'edit.copy'),
  R(15, 'F8', 'cost_calc', 'calc.cost'), R(16, 'Ctrl+V / Shift+Ins', 'paste', 'edit.paste'),
  R(17, 'Ctrl+F8', 'peaks', 'calc.peaks'), R(18, 'Ctrl+D / Ctrl+Shift+Ins', 'paste_same', 'edit.duplicate'),
  R(19, 'F9', 'cpm', 'calc.cpm'), R(20, 'Ctrl+X / Shift+Del', 'cut', 'na.cut'),
  R(21, 'Ctrl+F9', 'rcs', 'calc.level'), R(22, 'Ctrl+W', 'autofit_col', 'view.autofit-all'),
  R(23, 'F10', 'fav_script', 'na.favourite-script'), R(24, 'Ctrl+Shift+W', 'autofit_all', 'view.autofit-all'),
  R(25, 'Shift+F10', 'context', 'kit.context-key'), R(26, 'Ctrl+M', 'material', 'gantt.materials'),
  R(27, 'F11', 'main_window', 'view.main-window'), R(28, 'Ctrl+Shift+C', 'copy_total', 'edit.copy-sum'),
  R(29, 'Ins', 'new_row', 'edit.new-after'), R(30, 'Ctrl+ / Ctrl-', 'expand_collapse', 'gantt.collapse'),
  R(31, 'Del', 'delete_row', 'edit.delete'), R(32, 'Ctrl+Shift+', 'expand_next', 'gantt.expand-next'),
  R(33, 'Alt+Ins', 'phase_same', 'na.phase-same'), R(34, 'Ctrl*', 'invert', 'gantt.invert'),
  R(35, 'Ctrl+Alt+Ins', 'phase_below', 'na.phase-below'), R(36, 'Alt+1...9', 'level_n', 'gantt.level'),
  R(37, 'Alt+R', 'formulas', 'feature:F49'), R(38, 'Shift+Alt+1...9', 'level_sel', 'gantt.level-sel'),
  R(39, 'Alt+F', 'filter', 'feature:F24'), R(40, 'Alt+O', 'sort', 'na.sort'),
  R(41, 'Alt+V', 'filter_value', 'na.filter-value'), R(42, 'Alt+Shift+O', 'row_order', 'na.row-order'),
  R(43, 'Alt+S', 'show_selected', 'view.filter-selection'), R(44, 'Alt+D', 'distribute', 'na.distribute'),
  R(45, 'Alt+H', 'hide_selected', 'na.hide-selected'), R(46, 'Alt+C', 'cancel_filter', 'view.clear-filter'),
  R(47, 'Alt+I', 'invert_filter', 'na.invert-filter'), R(48, 'Alt+X / Alt+F4', 'exit', 'na.exit'),
  R(49, 'Alt+Shift+E / R', 'language', 'lang', { refKind: 'f50' }), R(50, 'Shift+wheel', 'hscroll', null, { refKind: 'native' }),
  R(51, 'Enter / F2', 'edit_cell', 'gantt.edit-bar'), R(52, 'Dbl-click col. border', 'autofit_dbl', null, { refKind: 'na', na: 'ws.cmd.why_autofit_col' }),
];

// a Spider key 'F3 / Ctrl+N' -> combos [F3, Ctrl+N]; 'Alt+1...9' -> Alt+1..9; 'Ctrl+ / Ctrl-' and 'Ctrl+Shift+' name the plus key
function spiderCombos(text) {
  return text.split(' / ').flatMap(part => {
    const t = part.trim().replace(/\.\.\.9$/, '..9').replace(/^Ctrl\+$/, 'Ctrl++').replace(/^Ctrl-$/, 'Ctrl+-').replace(/^Ctrl\*$/, 'Ctrl+*').replace(/^Ctrl\+Shift\+$/, 'Ctrl+Shift++').replace(/^Ctrl\+Ins$/, 'Ctrl+Insert').replace(/^Shift\+Ins$/, 'Shift+Insert').replace(/^Ctrl\+Shift\+Ins$/, 'Ctrl+Shift+Insert').replace(/^Shift\+Del$/, 'Shift+Delete').replace(/^Del$/, 'Delete').replace(/^Ins$/, 'Insert').replace(/^Alt\+Ins$/, 'Alt+Insert').replace(/^Ctrl\+Alt\+Ins$/, 'Ctrl+Alt+Insert').replace(/^Alt\+Shift\+E$/, 'Alt+Shift+E').replace(/^Alt\+Shift\+R$/, 'Alt+Shift+R');
    return expandKeys(t);
  });
}

export function spiderRows(hk, o = {}) {
  const platform = o.platform || 'win';
  return SPIDER_ROWS.map(r => {
    const base = { n: r.n, spider: r.spider, actionKey: 'ws.hk.s_' + r.action, ref: r.ref };
    if (r.refKind === 'native') return { ...base, status: 'built', mine: '', native: true, reason: '', changed: false };
    if (r.refKind === 'na') return { ...base, status: 'na', mine: '', reason: r.na, changed: false };
    if (r.refKind === 'f50') {
      const langs = hk.list().filter(d => d.owner === 'F50');
      return { ...base, status: langs.length ? 'alt' : 'na', mine: langs.map(d => d.keys[0]).join(' / '), reason: langs.length ? '' : 'ws.hk.r_lang', changed: false };
    }
    const d = hk.get(r.ref);
    if (r.ref.startsWith('na.') || !d) return { ...base, status: 'na', mine: '', reason: (COMMANDS.find(c => c.id === r.ref) || {}).na || 'ws.cmd.r_unavailable', changed: false };
    const want = spiderCombos(r.spider);
    const mine = d.keys.map(k => formatCombo(k, platform));
    const hit = d.keys.some(k => want.includes(k)) || (d.defaults.length > 8 && d.keys.length > 8 && want.length > 1 && want.every(w => d.keys.includes(w)));
    if (d.shadowedBy) return { ...base, status: 'alt', mine: mine.join(' / '), reason: '', shadowedBy: d.shadowedBy, changed: d.changed };
    if (!d.bound) return { ...base, status: 'na', mine: '', reason: 'ws.hk.r_unbound', changed: d.changed };
    return { ...base, status: hit ? 'built' : 'alt', mine: mine.slice(0, 9).join(' / ') + (mine.length > 9 ? ' ...' : ''), reason: '', changed: d.changed };
  });
}

export const rowCounts = (rows) => ({ all: rows.length, built: rows.filter(r => r.status === 'built').length, alt: rows.filter(r => r.status === 'alt').length, na: rows.filter(r => r.status === 'na').length });

/** Search by key text, action text, status word or row number (the sheet's search box). `t` translates a key. */
export function searchRows(rows, q, t = (k) => k) {
  const s = String(q || '').trim().toLowerCase();
  if (!s) return rows;
  const toks = s.split(/\s+/);
  return rows.filter(r => { const hay = [String(r.n), r.spider, r.mine, t(r.actionKey), r.status].join(' ').toLowerCase(); return toks.every(x => hay.includes(x)); });
}

/** The browser-reserved Spider keys and where they go in SchedMate (the board's per-platform table). `ref` = the registry id whose live key is shown. */
export const PLATFORM_ROWS = [
  { spider: 'F1', action: 'help', takes: 'help', ref: 'help.help', how: 'intercepted' },
  { spider: 'F3', action: 'repeat_search', takes: 'find_next', ref: 'find.next', how: 'intercepted' },
  { spider: 'F5', action: 'maximise', takes: 'reload', ref: 'shell.maximise', how: 'alt' },
  { spider: 'F6', action: 'next_window', takes: 'address_bar', ref: 'shell.next-view', how: 'intercepted' },
  { spider: 'F7', action: 'search', takes: 'caret_browse', ref: 'find.open', how: 'intercepted' },
  { spider: 'F10', action: 'fav_script', takes: 'menu_focus', ref: 'na.favourite-script', how: 'na' },
  { spider: 'F11', action: 'main_window', takes: 'full_screen', ref: 'view.main-window', how: 'alt' },
  { spider: 'Ctrl+W', action: 'autofit_col', takes: 'closes_tab', ref: 'view.autofit-all', how: 'alt' },
  { spider: 'Ctrl+N', action: 'repeat_search', takes: 'new_window', ref: 'find.next', how: 'alt' },
  { spider: 'Ctrl+P', action: 'print', takes: 'print', ref: 'feature:F47', how: 'intercepted' },
];

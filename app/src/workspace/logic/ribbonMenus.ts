// T-02-08 (UX-12): the ribbon's MENUS group as ONE '☰ Menus' dropdown. Pure: turns the 11 classic menus of menuBar.js (and the group's
// Features submenu of ribbon.js) into the item shape of the shared keyboard menu (quick/ContextMenu.jsx, logic/contextMenu.js stepMenu):
//   [{ type: 'item', key, label, testid, sub: [ { type: 'item' | 'head', ... } ], subTestid }]
// Same ids as before: the menu entries keep `bar-<menu>` / `bar-menu-<menu>` / `bar-item-<key>` test ids and run the same `act` through
// `pick` (barActions.runAct), so nothing is re-implemented and the Ctrl+K command registry is untouched.
// PM-026 (owner 2026-11-07): every item shows an icon, resolving to the P6 icon set (logic/p6Icons.js).
import { P6_ICONS } from './p6Icons.ts';

export interface RibbonMenuRow {
  type: 'item';
  key: string;
  label: string;
  hint: string;
  on: boolean;
  sep: boolean;
  disabled: boolean;
  locked: string;
  reason: string;
  testid: string;
  run: () => void;
  badge?: any;
  note?: any;
  icon: string;
  sub?: RibbonMenuRow[];
  subTestid?: string;
}

export interface RibbonDropdownGroup {
  type: 'item';
  key: string;
  label: string;
  testid: string;
  subTestid: string;
  icon: string;
  sub: Array<RibbonMenuRow | { type: 'head'; title: string }>;
}

export const FEATURE_TO_ICON: Record<string, string> = {
  F01: 'activities', F03: 'calendar', F04: 'g-tag', F05: 'baseline-assign',
  F06: 'sc-large-float', F07: 'gantt', F09: 'table', F10: 'reports',
  F101: 'layout-open', F103: 'import', F108: 'g-term', F110: 'sc-settings',
  F12: 'export', F142: 'currency', F15: 'assign-pred', F16: 'import',
  F174: 'users', F185: 'step-templates', F186: 'wbs', F187: 'box-template',
  F19: 'sc-settings', F20: 'columns', F21: 'wbs', F22: 'rel-lines',
  F23: 'user-prefs', F24: 'filter', F25: 'integrity', F26: 'global-change',
  F27: 'refdocs', F28: 'g-key', F29: 'admin-prefs', F31: 'g-history',
  F36: 'tracking', F38: 'doc-public', F42: 'hints', F43: 'risks',
  F44: 'level', F46: 'sc-res-cost', F47: 'print-preview', F48: 'step-templates',
  F49: 'assign-code', F52: 'thresholds', F53: 'trace-logic', F54: 'tracking',
  F55: 'network', F60: 'g-layers', F61: 'g-route', F62: 'table',
  F63: 'g-trend', F66: 'g-play', F69: 'g-pause', F71: 'g-term',
  F72: 'timescaled', F99: 'report-batch-run', F190: 'project-new', U02: 'layout-open'
};

export const KEY_TO_ICON: Record<string, string> = {
  home: 'projects', new: 'project-new', close: 'close-all', closeall: 'close-all',
  'pj:notify': 'discussion', 'pj:books': 'refdocs',
  'gv:act': 'activities', 'gv:res': 'res-sheet', 'gv:tl': 'timescaled',
  gtopts: 'g-sliders', undo: 'undo', redo: 'g-redo',
  'as:script': 'g-term', 'as:new': 'layout-new', 'as:file': 'refdocs', 'as:proj': 'projects', 'as:fav': 'g-spark',
  clear: 'filter',
  'opt:cpm': 'sc-settings', 'calc:cpm': 'schedule',
  'opt:level': 'level', 'calc:level': 'level',
  'opt:costs': 'sc-res-cost', 'calc:costs': 'recalc-costs',
  'opt:peaks': 'g-peaks', 'calc:peaks': 'g-peaks',
  'rep:phase': 'wbs', 'rep:dept': 'obs', 'rep:resdates': 'calendar', 'rep:workloads': 'act-profile',
  'tab:risk': 'risks', 'sub:risk.weather': 'shifts',
  'rk:scen': 'columns', 'rk:import': 'import', 'rk:export': 'export',
  'rk:setopt': 'sc-settings', 'rk:setpes': 'sc-settings', 'rk:mc': 'g-play',
  'rk:setvals': 'g-sliders', 'rk:delmc': 'delete', 'rk:impact': 'g-trend',
  'rk:imp': 'g-trend', 'rk:cmp': 'g-trend', 'rk:delimp': 'delete', 'rk:delall': 'delete',
  'tab:reports': 'reports',
  pw: 'projects', vm: 'layout-open', 'p:nav': 'hide-left', 'p:insp': 'details', 'p:bottom': 'no-bottom',
  'p:status': 'g-display', max: 'g-restore',
  next: 'move-right', prev: 'move-left', cascade: 'tabs-merge', tile: 'tabs-v',
  help: 'help', hk: 'g-key', 'hp:api': 'g-term', 'hp:news': 'whats-new',
  'hp:support': 'help-online', 'hp:tour': 'g-spark',
  'sp-mode': 'checker', 'sp-solv-insp': 'details', 'sp-solv-pw': 'projects',
  'sp-solv-f49': 'assign-code', 'sp-solv-fill': 'export',
  'sp:view': 'gantt', 'sp:layout': 'layout-open',
  'sp:layout:load': 'import', 'sp:layout:save-file': 'export',
  'sp:layout:save-current': 'commit', 'sp:layout:save-new': 'layout-new',
  'sp:layout:save-existing': 'layout-open',
  'sp:diagram:print': 'print-preview', 'sp:diagram:settings': 'sc-settings',
  'sp:diagram:template': 'box-template', 'sp:diagram:highlight': 'find',
  'sp:diagram:unhighlight': 'filter', 'sp:diagram:res-only': 'filter',
  'sp:table:open': 'table', 'sp:table:stc': 'import', 'sp:table:folder': 'refdocs',
  'sp:dashboard:open': 'reports', 'sp:perfinput:open': 'tracking',
  'sp:perfinput:settings': 'sc-settings', 'sp:portfolio:open': 'projects',
  'sp:document:open': 'doc-public', 'sp:document:transfer': 'export'
};

export const GROUP_ICON: Record<string, string> = {
  project: 'projects', gantt: 'gantt', action: 'action', filter: 'filter',
  calc: 'schedule', risk: 'risks', reports: 'reports', compare: 'tracking',
  view: 'table', window: 'tabs-h', help: 'help',
  table: 'table', diagram: 'network', dashboard: 'reports', perfinput: 'tracking',
  portfolio: 'projects', document: 'doc-public', solvarium: 'checker'
};

export function itemIcon(it: { key?: string; act?: { do?: string; id?: string }; icon?: string }): string {
  if (it.key && it.key.startsWith('f:')) {
    const fid = it.key.slice(2).split(':')[0];
    if (FEATURE_TO_ICON[fid]) return 'p6:' + FEATURE_TO_ICON[fid];
  }
  if (it.key && it.key.startsWith('bar:')) return 'p6:' + (GROUP_ICON[it.key.slice(4)] || 'g-spark');
  if (it.key === 'rb:feat') return 'p6:g-spark';
  if (it.key && KEY_TO_ICON[it.key]) return 'p6:' + KEY_TO_ICON[it.key];
  if (it.act && it.act.do === 'open' && it.act.id && FEATURE_TO_ICON[it.act.id]) return 'p6:' + FEATURE_TO_ICON[it.act.id];
  if (it.key && it.key.startsWith('w:')) return 'p6:reports';
  if (it.icon) {
    const raw = it.icon.replace(/^p6:/, '');
    if ((P6_ICONS as Record<string, any>)[raw]) return 'p6:' + raw;
  }
  return 'p6:g-spark';
}

// one menuBar.js entry -> one menu row (a `sep` entry starts a new block: drawn as a rule above it)
const row = (it: any, pick: (it: any) => void, tid: string): RibbonMenuRow => ({
  type: 'item', key: it.key, label: it.label, hint: it.hint || '', on: !!it.on, sep: !!it.sep,
  disabled: !!it.disabled, locked: it.locked || '', reason: it.reason || '', testid: tid + it.key, run: () => pick(it), ...(it.badge ? { badge: it.badge } : {}), ...(it.note ? { note: it.note } : {}),
  icon: itemIcon(it),
  ...(it.sub ? { sub: it.sub.map((x: any) => row(x, pick, tid)), subTestid: 'bar-sub-' + it.key } : {}), // a submenu entry (Risk, Action > Script)
});

export function menusDropdown(bar: any[] | null | undefined, featItem: any, pick: (it: any) => void, reports?: any): any[] {
  const out: any[] = (bar || []).map((g: any) => ({
    type: 'item', key: 'bar:' + g.id, label: g.label, testid: 'bar-' + g.id, subTestid: 'bar-menu-' + g.id,
    icon: itemIcon({ key: 'bar:' + g.id }),
    sub: g.items.map((it: any) => row(it, pick, 'bar-item-')),
  })).filter((g: any) => g.sub.length);
  if (featItem && featItem.rows && featItem.rows.length) {
    const sub: Array<RibbonMenuRow | { type: 'head'; title: string }> = [];
    for (const it of featItem.rows) { if (it.hd) sub.push({ type: 'head', title: it.hd }); sub.push(row(it, pick, 'bar-item-')); }
    out.push({ type: 'item', key: 'rb:feat', label: featItem.label, testid: featItem.testid, subTestid: 'rb-menu-feat', icon: 'p6:g-spark', sub });
  }
  if (reports) out.push(reports); // T-59-13: the Spider Reports and diagrams group (logic/reportsMenu.js), the 12th menu
  return out;
}

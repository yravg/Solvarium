import { bestEffort } from '../../util/safe.ts';
import { canOpen, ROLES } from '../registry.js';
import type {
  OptionECustomPrefs,
  OptionEFeatureDescriptor,
  OptionEMenuGroup,
  OptionEMenuId,
  OptionEMenuItem,
  OptionEModelCtx,
  OptionEToolbarButton,
  OptionEToolbarGroup,
  OptionEToolbarGroupId,
} from './optionETypes.ts';

export const OPTION_E_CUSTOM_KEY = 'solv.navOptionE.tb.v1';

export const OPTION_E_MENUS: ReadonlyArray<{ id: OptionEMenuId; label: string; accel: string }> = [
  { id: 'file', label: 'File', accel: 'F' },
  { id: 'edit', label: 'Edit', accel: 'E' },
  { id: 'view', label: 'View', accel: 'V' },
  { id: 'project', label: 'Project', accel: 'P' },
  { id: 'schedule', label: 'Schedule', accel: 'S' },
  { id: 'resources', label: 'Resources', accel: 'R' },
  { id: 'analysis', label: 'Analysis', accel: 'A' },
  { id: 'reports', label: 'Reports', accel: 'O' },
  { id: 'tools', label: 'Tools', accel: 'T' },
  { id: 'help', label: 'Help', accel: 'H' },
];

export const OPTION_E_TOOLBAR_GROUPS: ReadonlyArray<{ id: OptionEToolbarGroupId; label: string }> = [
  { id: 'schedule', label: 'Schedule' },
  { id: 'tracking', label: 'Tracking' },
  { id: 'edit', label: 'Edit & Crew' },
  { id: 'quality', label: 'Quality & Reports' },
  { id: 'toolbar', label: 'Toolbar' },
];

const CATEGORY_TO_MENU: Record<string, { menu: OptionEMenuId; subKey: string; subLabel: string; icon: string }> = {
  exchange: { menu: 'file', subKey: 'sub:exchange', subLabel: 'Exchange & Workbook Screens', icon: 'dl' },
  plan: { menu: 'project', subKey: 'sub:plan', subLabel: 'Planning, BIM & Standards Screens', icon: 'layers' },
  workspace: { menu: 'view', subKey: 'sub:workspace', subLabel: 'Workspace & Layout Screens', icon: 'panes' },
  control: { menu: 'schedule', subKey: 'sub:control', subLabel: 'Progress, Control & Field Screens', icon: 'flag' },
  resources: { menu: 'resources', subKey: 'sub:resources', subLabel: 'Resources, Vessels & Crews', icon: 'users' },
  cost: { menu: 'resources', subKey: 'sub:cost', subLabel: 'Cost, Materials & Funding', icon: 'dollar' },
  risk: { menu: 'analysis', subKey: 'sub:risk', subLabel: 'Risk, Scenarios & Buffers', icon: 'shield' },
  compare: { menu: 'analysis', subKey: 'sub:compare', subLabel: 'Comparison, Diagrams & Excel Sync', icon: 'sort' },
  automation: { menu: 'tools', subKey: 'sub:automation', subLabel: 'Automation, Scripts & Extensions', icon: 'spark' },
  help: { menu: 'help', subKey: 'sub:help', subLabel: 'Reference, Benchmarks & Community', icon: 'help' },
};

const ICON_BY_CATEGORY: Record<string, string> = {
  exchange: 'dl',
  plan: 'layers',
  workspace: 'panes',
  control: 'flag',
  resources: 'users',
  cost: 'dollar',
  risk: 'shield',
  compare: 'sort',
  automation: 'spark',
  help: 'help',
};

function canEdit(role: string): boolean {
  const idx = ROLES.indexOf(role);
  return idx < 0 || idx >= ROLES.indexOf('planner');
}

function makeFeatureItem(
  fMap: Map<string, OptionEFeatureDescriptor>,
  id: string,
  role: string,
  placed: Set<string>,
  opts?: {
    key?: string;
    label?: string;
    hint?: string;
    icon?: string;
    highlight?: boolean;
    sep?: boolean;
    props?: Record<string, unknown>;
  },
): OptionEMenuItem {
  const f = fMap.get(id);
  placed.add(id);
  const label = opts?.label || (f ? f.name : id);
  const icon = opts?.icon || (f && f.icon ? String(f.icon) : f ? ICON_BY_CATEGORY[f.category] || 'doc' : 'doc');
  const hint = opts?.hint || (f && f.hotkey ? `${id} · ${f.hotkey}` : id);
  if (!f) {
    return {
      key: opts?.key || `f:${id}`,
      label,
      fid: id,
      hint,
      icon,
      highlight: opts?.highlight,
      sep: opts?.sep,
      act: { do: 'open', id, ...(opts?.props ? { props: opts.props } : {}) },
    };
  }
  const gate = canOpen(f, role);
  return {
    key: opts?.key || `f:${id}`,
    label,
    fid: id,
    hint,
    icon,
    highlight: opts?.highlight,
    sep: opts?.sep,
    disabled: !gate.ok && !gate.edition,
    reason: !gate.ok ? gate.reason : undefined,
    act: { do: 'open', id, ...(opts?.props ? { props: opts.props } : {}) },
  };
}

export function buildOptionEMenuBar(ctx: OptionEModelCtx): OptionEMenuGroup[] {
  const fMap = new Map<string, OptionEFeatureDescriptor>();
  for (const f of ctx.features) fMap.set(f.id, f);
  const placed = new Set<string>();
  const viewer = !canEdit(ctx.role);
  const fi = (
    id: string,
    opts?: {
      key?: string;
      label?: string;
      hint?: string;
      icon?: string;
      highlight?: boolean;
      sep?: boolean;
      props?: Record<string, unknown>;
    },
  ) => makeFeatureItem(fMap, id, ctx.role, placed, opts);

  const exportCountSuffix = ctx.recentExportsCount > 0 ? ` (${ctx.recentExportsCount})` : '';
  const noWin = ctx.windows.length === 0;
  const P = ctx.panels || {};

  const buckets: Record<OptionEMenuId, OptionEMenuItem[]> = {
    file: [
      fi('F190', { label: 'New Schedule', hint: 'F190 · Ctrl+N', icon: 'plus' }),
      { key: 'file:projects', label: 'Open / Projects (EPS)', fid: 'F05', hint: 'F05 · F11', icon: 'folder', act: { do: 'home' }, on: ctx.tab === 'projects' },
      fi('F05', { label: 'Save As & Versions', icon: 'save' }),
      {
        key: 'file:save',
        label: 'Save Version',
        hint: 'Ctrl+S',
        icon: 'save',
        disabled: viewer || !!ctx.saveOff,
        reason: viewer ? 'Viewer mode is read-only' : ctx.saveOff || undefined,
        act: { do: 'save' },
      },
      fi('F16', { label: 'Import Schedule (XER / XML / SPRJ / Excel)', icon: 'dl', sep: true }),
      fi('F12', { label: 'Export Schedule', icon: 'dl' }),
      fi('F159', { label: 'Export Center', icon: 'dl' }),
      {
        key: 'file:recent-exports',
        label: `Recent Exports${exportCountSuffix}`,
        hint: 'Above Fold',
        icon: 'history',
        highlight: true,
        act: { do: 'recent-exports' },
      },
      fi('F181', { label: 'Project Folders', icon: 'folder', sep: true }),
      fi('F202', { label: 'Files', icon: 'doc' }),
      fi('F65', { label: 'Publish Schedule', icon: 'share' }),
      { key: 'file:close', label: 'Close Project', icon: 'close', sep: true, disabled: ctx.noProject, act: { do: 'close-project' } },
    ],
    edit: [
      {
        key: 'edit:undo',
        label: 'Undo',
        hint: 'Ctrl+Z',
        icon: 'undo',
        disabled: viewer || !ctx.canUndo,
        reason: viewer ? 'Viewer mode is read-only' : !ctx.canUndo ? 'Nothing to undo' : undefined,
        act: { do: 'undo' },
      },
      {
        key: 'edit:redo',
        label: 'Redo',
        hint: 'Ctrl+Y',
        icon: 'redo',
        disabled: viewer || !ctx.canRedo,
        reason: viewer ? 'Viewer mode is read-only' : !ctx.canRedo ? 'Nothing to redo' : undefined,
        act: { do: 'redo' },
      },
      {
        key: 'edit:add',
        label: 'Add Activity',
        hint: 'Ins',
        icon: 'plus',
        sep: true,
        disabled: viewer || ctx.noProject,
        act: { do: 'add-activity' },
      },
      fi('F01', { label: 'Activity Properties', icon: 'sliders' }),
      fi('F15', { label: 'Links (FS / SS / FF)', icon: 'link' }),
      fi('F26', { label: 'Bulk Editing', icon: 'layers', sep: true }),
      fi('F211', { label: 'Global Change', icon: 'spark', highlight: true }),
      fi('F49', { label: 'User Fields & Formulas', icon: 'tag' }),
      fi('F108', { label: 'Formulas', icon: 'calc' }),
      fi('F21', { label: 'WBS & Structures', icon: 'tree', sep: true }),
      fi('F04', { label: 'Activity Types', icon: 'tag' }),
      fi('F69', { label: 'Interruptions & Constraints', icon: 'pause' }),
      fi('F160', { label: 'Activity Audit Log', icon: 'history', sep: true }),
      fi('F31', { label: 'Undo List & Logbook', icon: 'history' }),
    ],
    view: [
      { key: 'view:gantt', label: 'Activity Gantt', fid: 'F07', hint: 'F07 · G G', icon: 'gantt', on: ctx.tab === 'gantt', act: { do: 'tab', tab: 'gantt' } },
      fi('F07', { label: 'Open Gantt Window', icon: 'gantt' }),
      { key: 'view:data', label: 'Activities Table', fid: 'F09', hint: 'F09 · G T', icon: 'rows', on: ctx.tab === 'data', act: { do: 'tab', tab: 'data' } },
      fi('F09', { label: 'Open Table Window', icon: 'rows' }),
      fi('F55', { label: 'WBS / OBS / Network Diagrams', icon: 'org' }),
      fi('F72', { label: 'Time-Location Chart', icon: 'trend' }),
      fi('F20', { label: 'Layouts & Columns', icon: 'views', sep: true }),
      fi('F24', { label: 'Filters & Sort', icon: 'filter' }),
      {
        key: 'view:crit',
        label: 'Critical Path Filter',
        icon: 'route',
        on: ctx.criticalOn,
        act: { do: 'critical-filter' },
      },
      { key: 'view:clear-filter', label: 'Clear Active Filter', icon: 'clearf', act: { do: 'clear-filter' } },
      ...(ctx.titleBarHidden === undefined ? [] : [{
        key: 'view:title-bar',
        label: ctx.titleBarHidden ? 'Show title bar' : 'Hide title bar',
        icon: ctx.titleBarHidden ? 'chevd' : 'chevu',
        act: { do: 'title-bar' } as const,
      }]),
      { key: 'view:p-nav', label: 'Left Navigator Panel', hint: 'Alt+1', icon: 'tree', sep: true, on: !!P.nav, act: { do: 'panel', sec: 'nav' } },
      { key: 'view:p-insp', label: 'Right Inspector Dock', hint: 'Alt+I', icon: 'panes', on: !!P.insp, act: { do: 'panel', sec: 'insp' } },
      { key: 'view:p-bottom', label: 'Bottom Details Panel', hint: 'Ctrl+J', icon: 'panesH', on: !!P.bottom, act: { do: 'panel', sec: 'bottom' } },
      { key: 'view:p-status', label: 'Status Bar', icon: 'display', on: P.status !== false, act: { do: 'status-bar' } },
      { key: 'view:max', label: P.max ? 'Restore Panels' : 'Maximise Workspace', hint: 'F5', icon: 'max', act: { do: 'maximise-ui' } },
      fi('U01', { label: 'Project Window (All Screens)', hint: 'U01 · F2', icon: 'views', sep: true }),
      fi('U02', { label: 'Windows & Layouts', icon: 'panes' }),
      { key: 'view:tile', label: 'Tile Windows', icon: 'views', disabled: noWin, act: { do: 'tile' } },
      { key: 'view:cascade', label: 'Cascade Windows', icon: 'layers', disabled: noWin, act: { do: 'cascade' } },
      { key: 'view:closeall', label: 'Close All Windows', icon: 'close', disabled: noWin, act: { do: 'close-all' } },
      ...(ctx.windows.length
        ? ctx.windows.map((w, idx) => ({
            key: `view:win:${w.key}`,
            label: `${w.name}`,
            fid: w.id,
            hint: w.id,
            icon: 'panes',
            on: w.on,
            sep: idx === 0,
            act: { do: 'focus' as const, key: w.key },
          }))
        : []),
    ],
    project: [
      fi('F23', { label: 'Project Properties', icon: 'info' }),
      fi('F03', { label: 'Calendars & Shifts', icon: 'cal' }),
      fi('F209', { label: 'Baselines Manager (Set / Assign)', icon: 'layers', highlight: true, sep: true }),
      fi('F36', { label: 'Compare Versions & Baselines', icon: 'sort' }),
      fi('F75', { label: 'Portfolio & Programme Gantt', icon: 'folder', sep: true }),
      fi('F214', { label: 'EPS & Multi-Project Workspace', icon: 'org' }),
      fi('F130', { label: 'Contract Dates & Milestones', icon: 'flag', sep: true }),
      fi('F189', { label: 'Contract Workspace', icon: 'doc' }),
      fi('F67', { label: 'Measurement Round', icon: 'clock' }),
      fi('F48', { label: 'Fragnets & Reference Books', icon: 'layers', sep: true }),
      fi('F103', { label: 'Data Transfer', icon: 'dl' }),
      fi('F101', { label: 'Notifications & Standard Books', icon: 'bell' }),
    ],
    schedule: [
      {
        key: 'sched:cpm',
        label: 'Schedule (CPM)',
        hint: 'F9',
        icon: 'calc',
        highlight: true,
        disabled: viewer,
        reason: viewer ? 'Viewer mode is read-only' : undefined,
        act: { do: 'calc', cmd: 'cpm' },
      },
      {
        key: 'sched:level',
        label: 'Level Resources (SolvaLevel AIRL)',
        hint: 'Ctrl+F9',
        icon: 'level',
        highlight: true,
        disabled: viewer,
        reason: viewer ? 'Viewer mode is read-only' : undefined,
        act: { do: 'level' },
      },
      {
        key: 'sched:peaks',
        label: 'Resource Peaks',
        hint: 'Ctrl+F8',
        icon: 'peaks',
        disabled: viewer,
        act: { do: 'calc', cmd: 'peaks' },
      },
      {
        key: 'sched:costs',
        label: 'Calculate Costs',
        hint: 'F8',
        icon: 'dollar',
        disabled: viewer,
        act: { do: 'calc', cmd: 'costs' },
      },
      fi('F218', { label: 'Update Weekly Progress', icon: 'check', highlight: true, sep: true, props: { mode: 'progress' } }),
      {
        ...fi('F218', { key: 'sched:lookahead', label: 'Look-Ahead (2W / 3W / 6W)', icon: 'cal', highlight: true, props: { mode: 'lookahead', horizon: '3w' } }),
      },
      fi('F34', { label: 'Performance Input & Archive', icon: 'clock' }),
      fi('F111', { label: 'Out-of-Sequence Progress', icon: 'alert' }),
      fi('F19', { label: 'Scheduling Options', icon: 'sliders', sep: true }),
      fi('F18', { label: 'Levelling Options', icon: 'level' }),
      fi('F110', { label: 'Calculation Options', icon: 'calc' }),
      fi('F10', { label: 'Calculation Report (Why This Date?)', icon: 'info' }),
      fi('F219', { label: 'Recovery Lab & Simple TIA', icon: 'trend', highlight: true, sep: true }),
      fi('F208', { label: 'Now vs Levelled', icon: 'sort' }),
      fi('F192', { label: 'Optimize Schedule', icon: 'spark' }),
      fi('F191', { label: 'Logic Review', icon: 'check' }),
      fi('F207', { label: 'Pipeline', icon: 'route' }),
    ],
    resources: [
      fi('F17', { label: 'Resources Dictionary', icon: 'users' }),
      fi('F11', { label: 'Assignments Grid', icon: 'rows' }),
      fi('F14', { label: 'Resource Usage & Loading', icon: 'bars' }),
      fi('F51', { label: 'Crews, Skills & Teams', icon: 'users' }),
      fi('F44', { label: 'Levelling Results', icon: 'level' }),
      fi('F57', { label: 'Resource Periods & Availability', icon: 'cal', sep: true }),
      fi('F210', { label: 'Curves & Financial Periods', icon: 'trend' }),
      fi('F213', { label: 'Enterprise Shared Dictionaries', icon: 'org' }),
      fi('F32', { label: 'Cost Components & Calculation', icon: 'dollar', sep: true }),
      fi('F58', { label: 'Cost Centres', icon: 'dollar' }),
      fi('F59', { label: 'Materials & Supply', icon: 'layers' }),
      fi('F64', { label: 'Funding & Currencies', icon: 'dollar' }),
      fi('F73', { label: 'Investment Analysis & Payments', icon: 'trend' }),
    ],
    analysis: [
      fi('F85', { label: 'Schedule Quality (DCMA 14-Point)', icon: 'shield', highlight: true }),
      fi('F06', { label: 'Float, Drag & Criticality', icon: 'route' }),
      fi('F53', { label: 'Why? Logic Trace', icon: 'info' }),
      fi('F66', { label: 'Monte Carlo Risk (P50 / P80)', icon: 'shield', sep: true }),
      fi('F43', { label: 'Analyze Risks', icon: 'alert' }),
      fi('F60', { label: 'Three Scenarios', icon: 'layers' }),
      fi('F63', { label: 'Targets, Buffers & Trends', icon: 'flag' }),
      fi('F98', { label: 'Risk Results', icon: 'bars' }),
      fi('F80', { label: 'Scenarios & Bookmarks', icon: 'layers', sep: true }),
      fi('F112', { label: 'As-Planned vs As-Built', icon: 'sort' }),
      fi('F113', { label: 'Time Impact Analysis (TIA) Wizard', icon: 'trend' }),
      fi('F84', { label: 'Schedule Changes', icon: 'history' }),
      fi('F76', { label: 'Alerts & Recommendations', icon: 'bell' }),
      fi('F212', { label: 'Engine Benchmark & Scale', icon: 'bars', sep: true }),
      fi('F90', { label: 'PlanLab Parity', icon: 'check' }),
    ],
    reports: [
      {
        key: 'rep:recent',
        label: `Recent Exports${exportCountSuffix}`,
        hint: 'Above Fold',
        icon: 'history',
        highlight: true,
        act: { do: 'recent-exports' },
      },
      { key: 'rep:tab', label: 'Reports Workspace', fid: 'F47', hint: 'F47 · G P', icon: 'doc', on: ctx.tab === 'reports', act: { do: 'tab', tab: 'reports' } },
      fi('F47', { label: 'Report Templates & Print Preview', icon: 'print' }),
      fi('F116', { label: '1-Page RAG Status Pack (Word / PDF / PPT)', icon: 'doc', highlight: true }),
      fi('F46', { label: 'Earned Value & S-Curve', icon: 'trend' }),
      {
        ...fi('F218', { key: 'rep:lookahead-xls', label: 'Look-Ahead Excel Export', icon: 'cal', highlight: true, props: { mode: 'lookahead', horizon: '3w' } }),
      },
      fi('F99', { label: 'General Report Builder', icon: 'doc', sep: true }),
      fi('F198', { label: 'Drafts (Email / Narrative / Letter / Slides)', icon: 'note' }),
      fi('F62', { label: 'Trend & Variance Tables', icon: 'trend' }),
      fi('F134', { label: 'Report Standards', icon: 'shield' }),
      fi('F115', { label: 'Workbook Viewer', icon: 'views', sep: true }),
      fi('F114', { label: 'Excel Sync', icon: 'dl' }),
    ],
    tools: [
      fi('F217', { label: 'Skedy Schedule Chat', hint: 'F217 · F8', icon: 'spark', highlight: true }),
      fi('F215', { label: 'AI & Agents Hub', icon: 'spark' }),
      fi('F206', { label: 'Skills & Playbooks', icon: 'layers' }),
      fi('F173', { label: 'Agents & External MCP Clients', icon: 'link' }),
      fi('F216', { label: 'Check Setup Doctor', icon: 'check' }),
      fi('F171', { label: 'Add-ins & Extensions Store', icon: 'layers', sep: true }),
      fi('F71', { label: 'Script Editor & Library', icon: 'term' }),
      fi('F100', { label: 'Execute Script', icon: 'play' }),
      fi('F28', { label: 'Command Palette & Hotkeys', hint: 'F28 · Ctrl+K', icon: 'search', sep: true }),
      fi('F30', { label: 'Headless CLI & Run Console', icon: 'term' }),
      fi('F35', { label: 'Command Registry & Policy', icon: 'sliders' }),
      fi('F205', { label: 'People & Access', icon: 'users', sep: true }),
      fi('F74', { label: 'Users, Roles & Notifications', icon: 'key' }),
      fi('F184', { label: 'Mods Manager', icon: 'gear' }),
      {
        key: 'tools:customize',
        label: 'Customize Toolbar...',
        icon: 'sliders',
        sep: true,
        act: { do: 'customize-toolbar' },
      },
    ],
    help: [
      fi('F220', { label: 'How-to Center (Task & Screen Guides)', icon: 'help', highlight: true }),
      fi('F221', { label: 'Practice Lessons (Hands-On Sandbox)', icon: 'play', highlight: true }),
      { key: 'help:glossary', label: 'P6 / MS Project / Spider Glossary', fid: 'F27', hint: 'F27', icon: 'info', act: { do: 'glossary' } },
      fi('F27', { label: 'Open Glossary Window', icon: 'info' }),
      { key: 'help:checklist', label: 'Start Here Checklist', icon: 'check', sep: true, act: { do: 'checklist' } },
      { key: 'help:tour', label: 'Start Guided Tour', icon: 'route', act: { do: 'tour' } },
      { key: 'help:welcome', label: 'Welcome & Role Picker', icon: 'users', act: { do: 'welcome' } },
      fi('F92', { label: 'Help Pages, Hotkeys & Support', icon: 'help', sep: true }),
      fi('F102', { label: "What's New", icon: 'bell' }),
      fi('F174', { label: 'Community', icon: 'users' }),
      fi('F201', { label: 'Tutorials', icon: 'play' }),
      fi('F204', { label: 'Feedback Inbox', icon: 'note' }),
      fi('F38', { label: 'Documentation Hub', icon: 'doc', sep: true }),
      fi('F29', { label: 'About, Offline & Privacy', icon: 'info' }),
    ],
  };

  const remainingByCat = new Map<string, OptionEFeatureDescriptor[]>();
  const sortedFeatures = [...ctx.features]
    .filter((f) => !!f && typeof f.id === 'string')
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
  for (const f of sortedFeatures) {
    if (placed.has(f.id)) continue;
    const cat = CATEGORY_TO_MENU[f.category] ? f.category : 'automation';
    const arr = remainingByCat.get(cat) || [];
    arr.push(f);
    remainingByCat.set(cat, arr);
  }

  for (const [cat, list] of remainingByCat.entries()) {
    if (!list.length) continue;
    const cfg = CATEGORY_TO_MENU[cat] || CATEGORY_TO_MENU.automation;
    const subItems = list.map((f) => makeFeatureItem(fMap, f.id, ctx.role, placed));
    buckets[cfg.menu].push({
      key: cfg.subKey,
      label: `${cfg.subLabel} (${list.length})`,
      icon: cfg.icon,
      sep: true,
      act: { do: 'submenu' },
      sub: subItems,
    });
  }

  return OPTION_E_MENUS.map((m) => ({
    id: m.id,
    label: m.label,
    accel: m.accel,
    items: buckets[m.id],
  }));
}

export function collectReachableFids(groups: ReadonlyArray<OptionEMenuGroup>): Set<string> {
  const out = new Set<string>();
  const visit = (items: ReadonlyArray<OptionEMenuItem>) => {
    for (const it of items) {
      if (it.fid) out.add(it.fid);
      if (it.act.do === 'open') out.add(it.act.id);
      if (it.sub && it.sub.length) visit(it.sub);
    }
  };
  for (const g of groups) visit(g.items);
  return out;
}

export function defaultOptionECustomPrefs(): OptionECustomPrefs {
  return { hiddenIds: [], pinnedFids: [] };
}

function cleanMenuShortcuts(input: unknown): Record<string, string[]> | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return undefined;
  const out: Record<string, string[]> = {};
  for (const [menu, list] of Object.entries(input as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    const fids = [...new Set(list.filter((x): x is string => typeof x === 'string' && x.length > 0))];
    if (fids.length) out[menu] = fids;
  }
  return Object.keys(out).length ? out : undefined;
}

export function readOptionECustomPrefs(storage?: Storage | null): OptionECustomPrefs {
  try {
    const s = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    const raw = s && s.getItem ? s.getItem(OPTION_E_CUSTOM_KEY) : null;
    if (!raw) return defaultOptionECustomPrefs();
    const parsed = JSON.parse(raw) as Partial<OptionECustomPrefs>;
    const menuVisibility = Object.fromEntries(Object.entries(parsed.menuVisibility || {})
      .filter(([, value]) => typeof value === 'boolean'));
    const menuShortcuts = cleanMenuShortcuts(parsed.menuShortcuts);
    return {
      ...(Object.keys(menuVisibility).length ? { menuVisibility } : {}),
      ...(menuShortcuts ? { menuShortcuts } : {}),
      hiddenIds: Array.isArray(parsed.hiddenIds) ? parsed.hiddenIds.filter((x): x is string => typeof x === 'string') : [],
      pinnedFids: Array.isArray(parsed.pinnedFids) ? parsed.pinnedFids.filter((x): x is string => typeof x === 'string') : [],
    };
  } catch (e) {
    bestEffort('optionE read custom prefs')(e);
    return defaultOptionECustomPrefs();
  }
}

export function writeOptionECustomPrefs(prefs: OptionECustomPrefs, storage?: Storage | null): OptionECustomPrefs {
  const menuShortcuts = cleanMenuShortcuts(prefs.menuShortcuts);
  const clean: OptionECustomPrefs = {
    hiddenIds: [...new Set(prefs.hiddenIds)],
    pinnedFids: [...new Set(prefs.pinnedFids)],
    ...(prefs.menuVisibility ? { menuVisibility: prefs.menuVisibility } : {}),
    ...(menuShortcuts ? { menuShortcuts } : {}),
  };
  try {
    const s = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (s && s.setItem) s.setItem(OPTION_E_CUSTOM_KEY, JSON.stringify(clean));
  } catch (e) {
    bestEffort('optionE write custom prefs')(e);
  }
  return clean;
}

export function menuShortcutFids(prefs: OptionECustomPrefs, menu: OptionEMenuId): string[] {
  return prefs.menuShortcuts?.[menu] || [];
}

export function toggleMenuShortcut(prefs: OptionECustomPrefs, menu: OptionEMenuId, fid: string): OptionECustomPrefs {
  const cur = menuShortcutFids(prefs, menu);
  const next = cur.includes(fid) ? cur.filter((x) => x !== fid) : [...cur, fid];
  const all: Record<string, string[]> = { ...(prefs.menuShortcuts || {}) };
  if (next.length) all[menu] = next;
  else delete all[menu];
  const menuShortcuts = cleanMenuShortcuts(all);
  const out: OptionECustomPrefs = { hiddenIds: prefs.hiddenIds, pinnedFids: prefs.pinnedFids };
  if (prefs.menuVisibility) out.menuVisibility = prefs.menuVisibility;
  if (menuShortcuts) out.menuShortcuts = menuShortcuts;
  return out;
}

export function menuShortcutButtons(
  ctx: OptionEModelCtx, menu: OptionEMenuId, prefs: OptionECustomPrefs,
): OptionEToolbarButton[] {
  const fMap = new Map<string, OptionEFeatureDescriptor>();
  for (const f of ctx.features) fMap.set(f.id, f);
  return menuShortcutFids(prefs, menu).flatMap((fid): OptionEToolbarButton[] => {
    const f = fMap.get(fid);
    if (!f) return [];
    const shortName = f.name.split(/[·:(]/)[0].trim().slice(0, 18) || f.id;
    return [{
      id: `tb:pin:${f.id}`,
      groupId: 'toolbar',
      label: shortName,
      shortLabel: f.id,
      icon: f.icon ? String(f.icon) : ICON_BY_CATEGORY[f.category] || 'doc',
      tone: 'std',
      fid: f.id,
      title: `${f.name} (${f.id})`,
      act: { do: 'open', id: f.id },
    }];
  });
}

export function toggleToolbarButton(prefs: OptionECustomPrefs, buttonId: string): OptionECustomPrefs {
  const has = prefs.hiddenIds.includes(buttonId);
  return {
    ...prefs,
    hiddenIds: has ? prefs.hiddenIds.filter((x) => x !== buttonId) : [...prefs.hiddenIds, buttonId],
  };
}

export function togglePinnedFeature(prefs: OptionECustomPrefs, fid: string): OptionECustomPrefs {
  const has = prefs.pinnedFids.includes(fid);
  return {
    ...prefs,
    pinnedFids: has ? prefs.pinnedFids.filter((x) => x !== fid) : [...prefs.pinnedFids, fid],
  };
}

export function defaultToolbarButtons(ctx: OptionEModelCtx): OptionEToolbarButton[] {
  const viewer = !canEdit(ctx.role);
  return [
    {
      id: 'tb:schedule',
      groupId: 'schedule',
      label: 'Schedule (F9)',
      shortLabel: 'F9',
      icon: 'calc',
      tone: 'pri',
      hint: 'F9',
      title: 'Run CPM Schedule (F9)',
      disabled: viewer,
      act: { do: 'calc', cmd: 'cpm' },
    },
    {
      id: 'tb:level',
      groupId: 'schedule',
      label: 'Level',
      shortLabel: 'Level',
      icon: 'level',
      tone: 'std',
      hint: 'Ctrl+F9',
      title: 'Level Resources with SolvaLevel AIRL (Ctrl+F9)',
      disabled: viewer,
      act: { do: 'level' },
    },
    {
      id: 'tb:critical',
      groupId: 'schedule',
      label: 'Critical Path',
      shortLabel: 'Crit',
      icon: 'route',
      tone: 'std',
      active: ctx.criticalOn,
      title: 'Toggle Critical Path highlight & filter',
      act: { do: 'critical-filter' },
    },
    {
      id: 'tb:baseline',
      groupId: 'tracking',
      label: 'Baseline',
      shortLabel: 'Base',
      icon: 'layers',
      tone: 'hi',
      fid: 'F209',
      title: 'Open Baselines Manager (F209)',
      act: { do: 'open', id: 'F209' },
    },
    {
      id: 'tb:progress',
      groupId: 'tracking',
      label: 'Update Progress',
      shortLabel: 'Prog',
      icon: 'check',
      tone: 'hi',
      fid: 'F218',
      title: 'Open Weekly Progress Update (F218)',
      act: { do: 'open', id: 'F218', props: { mode: 'progress' } },
    },
    {
      id: 'tb:lookahead',
      groupId: 'tracking',
      label: 'Look-Ahead',
      shortLabel: 'Look',
      icon: 'cal',
      tone: 'hi',
      fid: 'F218',
      title: 'Open 2W / 3W / 6W Look-Ahead (F218)',
      act: { do: 'open', id: 'F218', props: { mode: 'lookahead', horizon: '3w' } },
    },
    {
      id: 'tb:add',
      groupId: 'edit',
      label: 'Add',
      shortLabel: 'Add',
      icon: 'plus',
      tone: 'std',
      hint: 'Ins',
      title: 'Add Activity (Ins)',
      disabled: viewer || ctx.noProject,
      act: { do: 'add-activity' },
    },
    {
      id: 'tb:link',
      groupId: 'edit',
      label: 'Link',
      shortLabel: 'Link',
      icon: 'link',
      tone: 'std',
      fid: 'F15',
      title: 'Link Activities FS / SS / FF (F15)',
      act: { do: 'open', id: 'F15' },
    },
    {
      id: 'tb:resources',
      groupId: 'edit',
      label: 'Resources',
      shortLabel: 'Res',
      icon: 'users',
      tone: 'std',
      fid: 'F17',
      title: 'Open Resources & Crews Dictionary (F17)',
      act: { do: 'open', id: 'F17' },
    },
    {
      id: 'tb:dcma',
      groupId: 'quality',
      label: 'DCMA Check',
      shortLabel: 'DCMA',
      icon: 'shield',
      tone: 'std',
      fid: 'F85',
      title: 'Open Schedule Quality — DCMA 14-Point Check (F85)',
      act: { do: 'open', id: 'F85' },
    },
    {
      id: 'tb:reports',
      groupId: 'quality',
      label: 'Reports',
      shortLabel: 'Rep',
      icon: 'doc',
      tone: 'std',
      fid: 'F47',
      title: 'Open Reports & Status Pack (F47)',
      act: { do: 'tab', tab: 'reports' },
    },
    {
      id: 'tb:recent-exports',
      groupId: 'quality',
      label: 'Recent Exports',
      shortLabel: 'Exp',
      icon: 'history',
      tone: 'hi',
      badgeCount: ctx.recentExportsCount,
      title: 'View Recent Exports above the fold',
      act: { do: 'recent-exports' },
    },
  ];
}

export function buildOptionEToolbar(
  ctx: OptionEModelCtx,
  prefs: OptionECustomPrefs = defaultOptionECustomPrefs(),
): OptionEToolbarGroup[] {
  const hidden = new Set(prefs.hiddenIds || []);
  const allDefaults = defaultToolbarButtons(ctx).filter((b) => !hidden.has(b.id));
  const fMap = new Map<string, OptionEFeatureDescriptor>();
  for (const f of ctx.features) fMap.set(f.id, f);

  const pinnedButtons: OptionEToolbarButton[] = (prefs.pinnedFids || [])
    .map((fid): OptionEToolbarButton | null => {
      const f = fMap.get(fid);
      if (!f) return null;
      const shortName = f.name.split(/[·:(]/)[0].trim().slice(0, 18) || f.id;
      return {
        id: `tb:pin:${f.id}`,
        groupId: 'toolbar',
        label: shortName,
        shortLabel: f.id,
        icon: f.icon ? String(f.icon) : ICON_BY_CATEGORY[f.category] || 'doc',
        tone: 'std',
        fid: f.id,
        title: `${f.name} (${f.id})`,
        act: { do: 'open', id: f.id },
      };
    })
    .filter((x): x is OptionEToolbarButton => x !== null);

  const customizeBtn: OptionEToolbarButton = {
    id: 'tb:customize',
    groupId: 'toolbar',
    label: 'Customize...',
    shortLabel: 'Cust',
    icon: 'sliders',
    tone: 'std',
    title: 'Customize which buttons and F-numbers appear on the toolbar',
    act: { do: 'customize-toolbar' },
  };

  return OPTION_E_TOOLBAR_GROUPS.map((g) => {
    if (g.id === 'toolbar') {
      return { id: g.id, label: g.label, buttons: [...pinnedButtons, customizeBtn] };
    }
    return {
      id: g.id,
      label: g.label,
      buttons: allDefaults.filter((b) => b.groupId === g.id),
    };
  }).filter((g) => g.buttons.length > 0);
}

type MenuShortcut = [key: string, label: string, primary?: boolean];
type MenuToolbarSection = [label: string, shortcuts: MenuShortcut[]];

const MENU_TOOLBARS: Record<OptionEMenuId, MenuToolbarSection[]> = {
  file: [
    ['Project files', [['f:F190', 'New Schedule', true], ['file:projects', 'Open / Projects'], ['file:save', 'Save Version']]],
    ['Interchange', [['f:F16', 'Import Schedule'], ['f:F12', 'Export Schedule'], ['file:recent-exports', 'Recent Exports']]],
  ],
  edit: [
    ['Edit history', [['edit:undo', 'Undo'], ['edit:redo', 'Redo']]],
    ['Activities', [['edit:add', 'Add Activity', true], ['f:F01', 'Activity Properties'], ['f:F15', 'Links'], ['f:F26', 'Bulk Editing']]],
  ],
  view: [
    ['Views', [['view:gantt', 'Activity Gantt', true], ['view:data', 'Activities Table'], ['f:F20', 'Layouts & Columns'], ['f:F24', 'Filters & Sort'], ['view:crit', 'Critical Path Filter']]],
    ['Panels', [['view:title-bar', 'Title bar'], ['view:p-insp', 'Inspector Dock']]],
  ],
  project: [
    ['Project setup', [['f:F23', 'Project Properties', true], ['f:F03', 'Calendars & Shifts'], ['f:F214', 'Multi-Project Workspace']]],
    ['Reference plan', [['f:F209', 'Baselines'], ['f:F36', 'Compare Versions']]],
  ],
  schedule: [
    ['Calculate', [['sched:cpm', 'Schedule (F9)', true], ['sched:level', 'Level'], ['f:F19', 'Scheduling Options'], ['f:F10', 'Calculation Report']]],
    ['Track', [['f:F218', 'Update Progress'], ['sched:lookahead', 'Look-Ahead']]],
  ],
  resources: [
    ['People & assignments', [['f:F17', 'Resources Dictionary', true], ['f:F11', 'Assignments Grid'], ['f:F51', 'Crews, Skills & Teams']]],
    ['Demand & cost', [['f:F14', 'Resource Usage'], ['f:F44', 'Levelling Results'], ['f:F32', 'Cost Components']]],
  ],
  analysis: [
    ['Quality & logic', [['f:F85', 'DCMA Check', true], ['f:F06', 'Float & Criticality'], ['f:F53', 'Logic Trace']]],
    ['Risk & comparison', [['f:F66', 'Monte Carlo'], ['f:F112', 'As-Planned vs As-Built'], ['f:F113', 'Time Impact Analysis']]],
  ],
  reports: [
    ['Publish', [['rep:tab', 'Reports Workspace', true], ['f:F47', 'Print Preview'], ['rep:recent', 'Recent Exports']]],
    ['Progress reporting', [['f:F116', 'RAG Status Pack'], ['f:F46', 'Earned Value'], ['rep:lookahead-xls', 'Look-Ahead Excel']]],
  ],
  tools: [
    ['Assist & automate', [['f:F217', 'Skedy (F8)', true], ['f:F206', 'Skills & Playbooks'], ['f:F173', 'MCP Clients']]],
    ['Setup', [['f:F216', 'Check Setup'], ['f:F171', 'Add-ins'], ['f:F28', 'Palette & Hotkeys']]],
  ],
  help: [
    ['Learn', [['f:F220', 'How-to Center', true], ['f:F221', 'Practice Lessons'], ['help:glossary', 'Glossary'], ['help:tour', 'Guided Tour']]],
    ['Support', [['f:F92', 'Help & Hotkeys'], ['f:F102', 'What’s New']]],
  ],
};

const LEGACY_BUTTON_BY_COMMAND: Readonly<Partial<Record<string, string>>> = {
  'sched:cpm': 'tb:schedule', 'sched:level': 'tb:level', 'view:crit': 'tb:critical',
  'f:F209': 'tb:baseline', 'f:F218': 'tb:progress', 'sched:lookahead': 'tb:lookahead',
  'edit:add': 'tb:add', 'f:F15': 'tb:link', 'f:F17': 'tb:resources', 'f:F85': 'tb:dcma',
  'rep:tab': 'tb:reports', 'file:recent-exports': 'tb:recent-exports',
  'rep:recent': 'tb:recent-exports',
};

export function menuToolbarButtonVisible(prefs: OptionECustomPrefs, menu: OptionEMenuId, id: string): boolean {
  return prefs.menuVisibility?.[`${menu}/${id}`] ?? !prefs.hiddenIds.includes(id);
}

export function setMenuToolbarButtonVisible(
  prefs: OptionECustomPrefs, menu: OptionEMenuId, id: string, visible: boolean,
): OptionECustomPrefs {
  return { ...prefs, menuVisibility: { ...prefs.menuVisibility, [`${menu}/${id}`]: visible } };
}

export function menuToolbarDefaults(
  ctx: OptionEModelCtx, menu: OptionEMenuGroup, defaults = defaultToolbarButtons(ctx),
): OptionEToolbarGroup[] {
  const items = new Map(menu.items.map((item) => [item.key, item]));
  const legacyButtons = new Map(defaults.map((button) => [button.id, button]));
  return MENU_TOOLBARS[menu.id].map(([label, shortcuts], idx) => ({
    id: `${menu.id}-${idx}`,
    label,
    buttons: shortcuts.flatMap(([key, shortLabel, primary]): OptionEToolbarButton[] => {
      const item = items.get(key);
      if (!item) return [];
      const legacy = legacyButtons.get(LEGACY_BUTTON_BY_COMMAND[key] || '');
      return [{
        id: legacy?.id || `tb:${key}`,
        groupId: legacy?.groupId || 'toolbar',
        label: item.act.do === 'title-bar' ? item.label : shortLabel,
        shortLabel,
        icon: item.icon || 'doc',
        tone: primary ? 'pri' : legacy?.tone === 'hi' ? 'hi' : 'std',
        fid: item.fid,
        hint: item.hint,
        title: [item.label, item.hint, item.disabled && item.reason].filter(Boolean).join(' · '),
        act: item.act,
        active: item.on ?? legacy?.active,
        disabled: item.disabled ?? legacy?.disabled,
        badgeCount: legacy?.badgeCount,
      }];
    }),
  }));
}

export function buildOptionEMenuToolbar(
  ctx: OptionEModelCtx,
  menu: OptionEMenuGroup,
  prefs: OptionECustomPrefs,
  defaults = menuToolbarDefaults(ctx, menu),
): OptionEToolbarGroup[] {
  const shared = buildOptionEToolbar(ctx, prefs).find((group) => group.id === 'toolbar');
  const visible = defaults.map((group) => ({
    ...group,
    buttons: group.buttons.filter((button) => menuToolbarButtonVisible(prefs, menu.id, button.id)),
  })).filter((group) => group.buttons.length > 0);
  return shared ? [...visible, shared] : visible;
}

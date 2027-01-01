// The ribbon (Option A): the commands of the active header group in labelled clusters. Pure data; Ribbon.jsx draws it and runs `act` through
// barActions.runAct (or `onClick` when the item brings its own). Every screen of the group is a button in the first cluster, so no tab can be dropped.
//   item = { key, label, icon, tip, hint?, act?, onClick?, testid?, on?, disabled?, reason?, special?: 'undo' | 'redo' | 'save' | 'dock' }
import { GROUPS, BAR_GROUPS, GO_KEYS, groupOf, canonGroup } from './headerNav.js';
import { canOpen, CATEGORIES } from '../registry.js';
import { lockOf } from './editions.js';
import { CALC, buildMenuBar, calcOff } from './menuBar.ts';
import { recentEntries } from './whatsNewLazy.ts';
import { getModernAiAgentsItems } from '../p6mode/actionsAiAgents.ts';
import { AREAS } from '../../analysis/context.ts';
import { trSoft } from '../../i18n/index.ts';

// 16x16 stroke paths (same look as the canvas icons)
export const ICONS = {
  undo: 'M5 3L2 6l3 3M2 6h8a3.500 3.500 0 010 7H7', copy: 'M6 6h8v8H6zM3 10H2V2h8v1', cut: 'M4 6a2 2 0 100-4 2 2 0 000 4zM4 14a2 2 0 100-4 2 2 0 000 4zM6 5l8 8M6 11l8-8', paste: 'M6 2h4v2H6zM4 3H3v11h10V3h-1', clearf: 'M2 3h12l-5 6v4l-2-1V9zM11 11l3 3M14 11l-3 3',
  cpm: 'M2 8h3l2-5 3 10 2-5h2', level: 'M2 4h6M2 8h10M2 12h8', peaks: 'M2 13l3-6 3 3 3-8 3 11', costs: 'M8 2v12M11 5H7a2 2 0 000 4h2a2 2 0 010 4H5',
  opt: 'M3 13l4-4 2 2 4-7M10 4h3v3', reset: 'M3 8a5 5 0 105-5H5M5 1L3 3l2 2', gantt: 'M2 4h6M5 8h7M3 12h5', tl: 'M2 8h12M5 5v6M10 4v8', sim: 'M5 3l8 5-8 5z',
  res: 'M8 3a2.5 2.5 0 100 5 2.5 2.5 0 000-5zM3 14c0-3 2-4 5-4s5 1 5 4', proj: 'M2 4h5l1 2h6v7H2z', dash: 'M2 2h5v5H2zM9 2h5v3H9zM9 7h5v7H9zM2 9h5v5H2z',
  data: 'M3 3h10v10H3zM3 7h10M7 3v10', drag: 'M3 12L12 3M8 3h4v4', valid: 'M3 8l3 3 7-7', cmp: 'M5 3v10M11 3v10M2 6h6M8 10h6', mc: 'M2 13c2 0 2-9 6-9s4 9 6 9',
  ag: 'M3 4h10v7H8l-3 3v-3H3z', mod: 'M8 2v3M8 11v3M2 8h3M11 8h3M4 4l2 2M10 10l2 2M12 4l-2 2M6 10l-2 2', how: 'M8 14V8M8 5v-1M3 8a5 5 0 1010 0 5 5 0 10-10 0',
  rep: 'M4 2h6l3 3v9H4zM6 8h5M6 11h5', lay: 'M2 3h12v10H2zM6 3v10', und: 'M5 3L2 6l3 3M2 6h7a4 4 0 010 8H6', rdo: 'M11 3l3 3-3 3M14 6H7a4 4 0 000 8h3',
  save: 'M3 2h8l2 2v10H3zM5 2v4h5V2M5 14v-4h6v4', dock: 'M2 3h12v10H2zM9 3v10', all: 'M2 2h5v5H2zM9 2h5v5H9zM2 9h5v5H2zM9 9h5v5H9z', fx: 'M3 3h10v10H3zM6 6h4M6 10h4',
  m_project: 'M2 4h5l1 2h6v7H2z', m_gantt: 'M2 4h6M5 8h7M3 12h5', m_action: 'M3 13l1-3 7-7 2 2-7 7z', m_filter: 'M2 3h12l-4 5v5l-2-1V8z', m_risk: 'M8 2l5 2v4c0 3-2 5-5 6-3-1-5-3-5-6V4z', m_calc: 'M3 2h10v12H3zM5 4h6M5 8h2M9 8h2M5 11h2M9 11h2',
  m_view: 'M1 8s3-5 7-5 7 5 7 5-3 5-7 5-7-5-7-5zM8 6a2 2 0 100 4 2 2 0 000-4', m_window: 'M2 3h12v10H2zM2 6h12', m_help: 'M6 6a2 2 0 114 0c0 1.5-2 1.5-2 3M8 12v.5',
};
const SCREEN_ICON = { projects: 'proj', dash: 'dash', data: 'data', gantt: 'predin', sim: 'sim', timecost: 'clock', assurance: 'shield', forensics: 'cmp', drag: 'drag', valid: 'valid', risk: 'mc', agent: 'ag', models: 'mod', how: 'how', reports: 'rep', planlab: 'flag', benchmark: 'bars', addins: 'layers', community: 'users', tutorials: 'how', teamchat: 'ag' };
// one glyph per sub-screen, none shared with the screens, features or global buttons of the same group
const SUB_ICON = { 'assurance:parity': 'eye', 'assurance:quality': 'tag', 'assurance:scorecard': 'bars', 'assurance:metrics': 'calc', 'assurance:ribbon': 'display', 'assurance:cleanse': 'route', 'assurance:benchmark': 'search',
  'forensics:compare': 'views', 'forensics:windows': 'max', 'forensics:halfstep': 'predin', 'forensics:tia': 'alert', 'forensics:trend': 'level', 'forensics:eot': 'clock',
  'risk:inputs': 'sliders', 'risk:register': 'note', 'risk:results': 'bars', 'risk:paths': 'tree', 'risk:exposure': 'info', 'risk:costrisk': 'dollar', 'risk:scenarios': 'views', 'risk:weather': 'bell', 'risk:benchmark': 'search',
  'timecost:crash': 'spark', 'timecost:candidates': 'search', 'timecost:network': 'tree', 'reports:reports': 'clip', 'reports:monthly': 'cal', 'reports:trace': 'route', 'reports:agent': 'spark',
  'projects:home': 'menu', 'projects:portfolio': 'layers', 'projects:setup': 'sliders', 'projects:limits': 'alert' };

// which extra commands each group carries: [cluster id, [item specs]]  (calc:x = calculation command, f:ID = feature window, gv:v = Gantt view, reset)
const EXTRA = {
  plan: [['project', ['f:F05', 'f:F182', 'm:project', 'm:action', 'm:filter']]],
  // the mock's Schedule toolbars: Edit (below), Calculate, Layout, Display; the Gantt Menus entry stays in the Menus dropdown
  schedule: [['calc', [...CALC.map(([c]: any) => 'calc:' + c), 'm:calc', 'reset', 'cmd:optimize']], ['layout', ['cols', 'gp:rows', 'cmd:sort', 'cmd:filter', 'gp:show', 'gp:time', 'gp:layouts']], ['display', ['gv:act', 'gv:tl', 'gv:res', 'gv:mat', 'f:F03', 'f:F59', 'sub:logic', 'gtopts']]],
  // the old Resources ribbon (gv:res, Level / Peaks / Costs) is already on Schedule (display, calc); the old Risk ribbon is Analyse's run toolbar (NAV-007)
  analyse: [['compare', ['f:F36', 'f:F62', 'f:F54']], ['run', ['f:F43', 'f:F66', 'f:F60', 'f:F63', 'f:F61', 'm:risk']]],
  assist: [['help', ['ai:agents', 'm:help', 'f:F174', 'f:F183']]],
  report: [['output', ['f:F47', 'f:F55', 'f:F72', 'f:F53', 'f:F46', 'f:F144']], ['layouts', ['f:U02', 'm:view', 'm:window']]],
  // everything for add-ins and plugins, one tab: get them, build your own (with AI or by hand), share them, ask the community, run them under company rules
  activity: [['inspect', ['pane:props', 'pane:why', 'pane:notes', 'pane:loading', 'pane:tags', 'pane:expect']], ['sel', ['cmd:link-selected', 'cmd:unlink-selected', 'cmd:delete-rows', 'fill-down']]],
  community: [['community', ['f:F176', 'f:F178', 'f:F177']]],
  addins: [['store', ['f:F171', 'f:F180']], ['build', ['f:F170', 'f:F179', 'f:F173']], ['community', ['f:F174', 'f:F176', 'f:F178']], ['admin', ['f:F172', 'f:F177']]],
};
// Every registry feature is one click from its group: the "Features" submenu lists the registry categories mapped here (all ten are covered, test:ws-w2).
export const CAT_GROUP = { exchange: 'plan', plan: 'schedule', resources: 'schedule', cost: 'schedule', control: 'analyse', risk: 'analyse', automation: 'assist', workspace: 'assist', help: 'learn', compare: 'report' };
// short ribbon labels (the full registry name stays the tooltip) for the long feature names
const SHORT = new Set(['F183', 'F03', 'F59', 'F05', 'F62', 'F54', 'F43', 'F66', 'F60', 'F63', 'F61', 'F47', 'U02', 'F170', 'F171', 'F172', 'F173', 'F174', 'F176', 'F177', 'F178', 'F179', 'F180']);
// The Fuse strip under the ribbon: buttons carry the tab names of Deltek Acumen Fuse (product names, not translated), each on the SchedMate screen that does that job: [Fuse tab, tab, sub?].
const FLOW = [['S1 // Projects', 'projects'], ['S2 // Diagnostics', 'assurance', 'fuse'], ['S2 // Logic', 'assurance', 'cleanse'], ['S2 // Benchmarking', 'assurance', 'benchmark'], ['S3 // Risk', 'risk', 'acumen'],
  ['S4 // Acceleration', 'timecost', 'crash'], ['S5 // Dashboard', 'dash'], ['Forensics', 'forensics', 'compare'], ['Metrics', 'assurance', 'metrics'], ['Fields', 'data']];
// registry command id -> [label key suffix, icon, shortcut]; the ribbon button runs the command through barActions 'cmd' (the same run / enabled as the palette)
const CAP_LOCKED = new Set(['insert-row', 'link-selected', 'unlink-selected']);
const CMD_ITEM = { 'insert-row': ['add', 'plus', 'Ins'], 'delete-rows': ['delete', 'trash', 'Del'], 'link-selected': ['link', 'link', 'Ctrl+L'], 'unlink-selected': ['unlink', 'unlink', 'Ctrl+Shift+L'],
  'select-all': ['selall', 'check', 'Ctrl+A'], 'open-storage': ['open', 'doc', 'Ctrl+O'], 'print-preview': ['print', 'print', 'Ctrl+P'], 'critical-path': ['crit', 'flag', ''], sort: ['sort', 'sort', 'Alt+O'], filter: ['filters', 'filter', 'Alt+F'], optimize: ['optimize', 'opt', ''] };
// the mock's Analyse toolbar: [glyph, action]
const AN = { crit: ['flag', { do: 'cmd', id: 'critical-path' }], drag: ['trend', { do: 'tab', tab: 'drag' }], sim: ['play', { do: 'sub', tab: 'risk', sub: 'results' }], risk: ['shield', { do: 'tab', tab: 'risk' }],
  dcma: ['check', { do: 'tab', tab: 'valid' }], float: ['clock', { do: 'tab', tab: 'dash' }] };
const PANEL_ITEM = { rows: ['tree', 'group'], show: ['display', 'bars'], time: ['trend', 'timescale'], layouts: ['eye', 'layouts'] };
const PANE_ICON = { props: 'sliders', why: 'route', notes: 'note', loading: 'bars', tags: 'tag', expect: 'check' };
export const FEATURE_ICON = { F183: 'tree', F182: 'data', F170: 'spark', F171: 'layers', F172: 'shield', F173: 'route', F174: 'users', F176: 'note', F177: 'flag', F178: 'trend', F179: 'calc', F180: 'share', U01: 'all', F05: 'restore', F03: 'cal', F59: 'layers', F36: 'exchange', F62: 'peaks', F54: 'flag', F43: 'alert', F66: 'play', F60: 'layers', F63: 'peaks', F61: 'route', F47: 'note', F55: 'org', F72: 'clock', F53: 'search', F46: 'dollar', U02: 'views' };

// The sub-screens of an analysis screen, one item each: the ribbon's Sub-screens cluster and the sub-tab row under the ribbon (Ribbon.jsx AreaSubs). null without sub-tabs.
export function areaSubs(ctx?: any, tabs?: any, t?: any) {
  const area = tabs[ctx.tab] ? AREAS[ctx.tab] : null;
  if (!area || area.subs.length < 2) return null;
  const cur = (ctx.sub || {})[ctx.tab] || area.subs[0].key;
  return area.subs.map((x?: any) => ({ key: 'sub:' + ctx.tab + ':' + x.key, label: t('shell.sub_' + ctx.tab + '_' + x.key), icon: (SUB_ICON as Record<string, any>)[ctx.tab + ':' + x.key] || (SCREEN_ICON as Record<string, any>)[ctx.tab] || 'fx', tip: tabs[ctx.tab].label + ' · ' + t('shell.sub_' + ctx.tab + '_' + x.key), act: { do: 'sub', tab: ctx.tab, sub: x.key }, on: x.key === cur }));
}

// The contextual tab: it shows after the groups only while activities are selected, and is not one of the GROUPS (no screen, no slot, no Alt+Shift number).
export const CONTEXT_GROUP = 'activity';
export const hasSelection = (st?: any) => (Array.isArray(st.selection) ? st.selection.length > 0 : st.selection != null && st.selection !== '');
// The group whose ribbon shows: the one picked on the tab row (valid while you stay on that screen), else the active screen's group. An old group id
// (a pick from before the merge, a tour, an add-in) reads as its new group; Guided review never changes it, so the header shows the true group (R2, NAV-004).
export const ribbonGroup = (app?: any) => {
  const st = app.state, r = st.ribbonGrp, cur = st.tab;
  const picked = r && r.tab === cur ? (r.g === CONTEXT_GROUP ? (hasSelection(st) ? r.g : null) : canonGroup(r.g)) : null;
  return picked || groupOf(cur) || 'plan';
};

// Guided review (sticky, the rb-guided toggle; state field fuseMode): on while the open screen is one the Fuse strip leads to; a screen outside it ends it.
export const fuseFlowTab = (tab?: any) => FLOW.some((f?: any) => f[1] === tab);
export const guidedActive = (st?: any) => !!st.fuseMode && fuseFlowTab(st.tab);
// Schedule > Generate (state field modelOn): the Model steps and views show on the Schedule screens.
export const generateActive = (st?: any) => !!st.modelOn && groupOf(st.tab) === 'schedule';

export function fuseStrip(ctx?: any, tabs?: any) {
  const { t } = ctx;
  return FLOW.map(([fuse, tab, sub]: any) => sub
    ? { key: 'sub:' + tab + ':' + sub, label: fuse, tip: fuse + ' · ' + t('shell.area_' + tab) + ' / ' + t('shell.sub_' + tab + '_' + sub), act: { do: 'sub', tab, sub }, on: ctx.tab === tab && ((ctx.sub || {})[tab] || AREAS[tab].subs[0].key) === sub }
    : { key: 'tab:' + tab, label: fuse, tip: fuse + (tabs[tab] ? ' · ' + tabs[tab].label : ''), act: { do: 'tab', tab }, on: ctx.tab === tab });
}

// Guided review (NAV-004): the four steps that stay in Analyse; Diagnose has three views. The other Fuse strip buttons work on Plan and Schedule screens,
// so they sit beside the steps as tools whose tooltip names the group they open in. Keys are the fuseStrip keys.
const ASSURE = [['diagnose', ['sub:assurance:fuse', 'sub:assurance:metrics', 'sub:assurance:benchmark']], ['logic', ['sub:assurance:cleanse']], ['risk', ['sub:risk:acumen']], ['compare', ['sub:forensics:compare']]];
const ASSURE_TOOLS = ['tab:projects', 'sub:timecost:crash', 'tab:dash', 'tab:data'];
export function assureFlow(strip?: any, t = (k?: any) => k) {
  const by = new Map(strip.map((it?: any) => [it.key, it]));
  const steps = ASSURE.map(([id, keys]: any, i?: any) => ({ id, n: i + 1, views: keys.map((k?: any) => by.get(k)), on: keys.some((k?: any) => (by as any).get(k).on) }));
  return { steps, tools: ASSURE_TOOLS.map((k?: any) => by.get(k)).map((it?: any) => ({ ...it, tip: it.tip + ' · ' + t('ws.hdr.g_' + groupOf(it.act.tab)) })) };
}

// Model (owner, 4 Nov; boards IS21-IS28 in docs/design/is-canvas): ALICE and Intelligent Scheduling as one workflow tab, built like Assure.
// view = [key, opens ('F185:<tab>' | 'F90:<row>' | 'F186' | 'F12:<tab>' | 'F187:<viewer|4d|link|colour>' | 'F194:<generate|regen|method|zones|sets|options>' | 'F195:<lob|lookahead|fields|export>' | 'F196' | 'F197:<task|level|library|scope|cost>'), stage ('built' or the stage that brings it), p6 icon]. A view not built yet shows its stage, never hidden.
export const MODEL = [
  ['scope', [['boq', 'F186', 'built', 'import'], ['scopesets', 'F194:sets', 'built', 'filter'], ['ifcscope', 'F186', 'built', 'stored-image'], ['matrix', 'F185:recipes', 'built', 'project-open'],
    ['rimport', 'F185:recipes', 'built', 'import'], ['rexport', 'F185:recipes', 'built', 'export'], ['library', 'F185:library', 'built', 'portfolios'],
    ['bimviewer', 'F187:viewer', 'built', 'stored-image']]], // BIM entries (IFC / BIM 3D board BM11, BIM-100): appended, nothing moves
  ['zones', [['zoneeditor', 'F194:zones', 'built', 'wbs'], ['placeholder', 'F185:zones', 'built', 'box-template'], ['ifcbase', 'F185:zones', 'built', 'baselines'], ['rezone', 'F185:zones', 'built', 'reorganize'], ['bimzones', 'F187:viewer', 'built', 'wbs']]],
  ['methods', [['method', 'F194:method', 'built', 'trace-logic'], ['recipes', 'F185:recipes', 'built', 'steps'], ['crewrange', 'F185:recipes', 'built', 'assign-resource'], ['rates', 'F185:recipes', 'built', 'timescale'],
    ['adjacency', 'F185:adjacency', 'built', 'network'], ['sequences', 'F185:adjacency', 'built', 'rel-lines'], ['continuity', 'F90:alice-continuity', 'built', 'integrity'], ['materials', 'F90:alice-materials', 'built', 'assignments']]],
  ['generate', [['template', 'F194:generate', 'built', 'project-new'], ['preview', 'F194:generate', 'built', 'print-preview'], ['ingantt', 'F194:generate', 'built', 'gantt'], ['strategy', 'F185:whatif', 'built', 'schedule']]],
  ['optimize', [['ranked', 'F90:alice-ranked', 'built', 'sc-settings'], ['crews', 'F90:alice-crews', 'built', 'assign-by-role'], ['fronts', 'F90:alice-adjacency', 'built', 'network'], ['levelrange', 'F197:level', 'built', 'level'], ['daily', 'F197:task', 'built', 'activities']]],
  ['compare', [['regen', 'F194:regen', 'built', 'refresh'], ['whatif', 'F185:whatif', 'built', 'global-change'], ['scenarios', 'F185:whatif', 'built', 'layout-open'], ['scatter', 'F185:whatif', 'built', 'chart-view'],
    ['cost', 'F90:alice-cost', 'built', 'report-run'], ['apply', 'F185:recipes', 'built', 'commit'], ['updscope', 'F197:scope', 'built', 'update-progress'], ['costver', 'F197:cost', 'built', 'baseline-assign']]],
  ['fourd', [['fourd', 'F12:ifc', 'built', 'progress-line'], ['periodmap', 'F196', 'built', 'timescaled'], ['lob', 'F195:lob', 'built', 'bars'], ['lookahead', 'F195:lookahead', 'built', 'zoom-fit'], ['udf', 'F195:fields', 'built', 'udf'], ['bi', 'F195:export', 'built', 'code-activity'],
    ['bim4d', 'F187:4d', 'built', 'progress-line'], ['bimlink', 'F187:link', 'built', 'link'], ['bimcolour', 'F187:colour', 'built', 'chart-view']]],
];
export const MODEL_TOOLS = [['options', 'F194:options', 'built', 'user-prefs'], ['islib', 'F197:library', 'built', 'portfolios'], ['skedy', 'F217', 'built', 'hints']];
// the menu toolbars: the same screens as the steps, kept both ways (owner, 4 Nov); 'p6' is the one entry only here
const MODEL_P6 = ['p6', 'F12:export', 'built', 'send-project'];
export const MODEL_BARS = [['import', ['boq', 'ifcscope', 'matrix']], ['ifc', ['placeholder', 'ifcbase', 'fourd']], ['methods', ['method', 'recipes', 'adjacency']],
  ['generate', ['template', 'strategy', 'preview']], ['optimize', ['ranked', 'crews', 'levelrange']], ['export', ['rexport', 'bi', 'p6']]];
const MODEL_BY = new Map([...MODEL.flatMap(([, v]: any) => v), ...MODEL_TOOLS, MODEL_P6].map((e?: any) => [e[0], e]));

export function ribbonModel(gid?: any, ctx?: any, tabs?: any) {
  const { t } = ctx, g = BAR_GROUPS.find((x?: any) => x.id === gid) || GROUPS.find((x?: any) => x.id === gid) || (gid === CONTEXT_GROUP ? { id: gid, tabs: [] } : GROUPS[0]);
  const feature = (id?: any) => {
    const f = ctx.features.get(id), name = ctx.nameOf(id);
    const base = { key: 'f:' + id, label: SHORT.has(id) ? t('ws.rb.s_' + id) : name, icon: (FEATURE_ICON as Record<string, any>)[id] || 'fx', tip: name, act: { do: 'open', id }, testid: 'rb-f-' + id };
    if (!f) return { ...base, disabled: true, reason: t('ws.shell.not_available') };
    const ok = canOpen(f, ctx.role);
    if (ok.edition) { const lk = lockOf(id, name); if (lk) return { ...base, locked: lk.tag, tip: lk.tip, reason: lk.tip }; } // E-01: stays focusable, Enter opens the locked screen
    return ok.ok ? base : { ...base, disabled: true, reason: ok.reason };
  };
  let bar: any = null;
  const menuRows = (id?: any) => (bar = bar || buildMenuBar(ctx)).find((x?: any) => x.id === id).items;
  const featureRows = () => {
    const out: any[] = [];
    for (const c of CATEGORIES.filter((x?: any) => (CAT_GROUP as Record<string, any>)[x.id] === gid)) {
      [...ctx.features.values()].filter((f?: any) => f.category === c.id).sort((a?: any, b?: any) => a.id.localeCompare(b.id)).forEach((f?: any, i?: any) => {
        const r = feature(f.id);
        out.push({ ...r, ...(f.hotkey ? { hint: f.hotkey } : {}), ...(i ? {} : { hd: c.name }) });
      });
    }
    return out;
  };
  const item0 = (spec?: any) => {
    if (spec === 'ai:agents') {
      const raw = t('ws.ai.menu_label');
      const label = raw && raw !== 'ws.ai.menu_label' ? raw : 'AI Agents';
      return { key: 'ai-agents', label, icon: 'ag', tip: label, rows: getModernAiAgentsItems(), testid: 'rb-ai-agents' };
    }
    if (spec === 'feat') return { key: 'feat', label: t('ws.rb.features'), icon: 'feat', tip: t('ws.rb.features_tip'), rows: featureRows(), testid: 'rb-feat' };
    if (spec.startsWith('m:')) {
      const id = spec.slice(2), label = id === 'calc' ? t('ws.rb.k_options') : t('ws.bar.g_' + id);
      return { key: spec, label, icon: 'm_' + id, tip: label, rows: menuRows(id), testid: 'rb-m-' + id };
    }
    if (spec.startsWith('f:')) return feature(spec.slice(2));
    if (spec.startsWith('pane:')) { const k = spec.slice(5), label = t('ws.insp.tab_' + k); return { key: spec, label, icon: (PANE_ICON as Record<string, any>)[k], tip: label, act: { do: 'pane', k }, testid: 'rb-pane-' + k }; } // a tab of the right dock
    if (spec.startsWith('calc:')) {
      const c = spec.slice(5), hint = (CALC.find((x?: any) => x[0] === c) || [])[1], label = t('ws.bar.c_' + c);
      return { key: spec, label, icon: c, tip: label + ' (' + hint + ')', hint, act: { do: 'calc', cmd: c }, testid: 'bar-tb-calc-' + c, ...calcOff(ctx) };
    }
    if (spec.startsWith('gv:')) {
      // UX-012: the view-group seats announced the same bare mode words as the chart-toolbar chips - the announced
      // name carries the seat qualifier while the visible label stays the plain one (short() drops the tail).
      const v = spec.slice(3), plain = v === 'mat' ? t('ws.gt.mode_mat') : t('ws.bar.gantt_' + (v === 'tl' ? 'tl' : v === 'res' ? 'res' : 'act'));
      const shown = v === 'tl' || v === 'mat' ? plain : t('ws.rb.gv_' + v);
      const qual = ' ' + t('ws.gt.q_rib');
      return { key: spec, label: shown + qual, icon: v === 'tl' ? 'tl' : v === 'res' ? 'res' : 'gantt', tip: plain + qual, act: { do: 'gantt-view', view: v }, testid: 'rb-gv-' + v };
    }
    if (spec.startsWith('an:')) { // the mock's Analyse toolbar: each button opens the screen that does the job (label, glyph, action)
      const k = spec.slice(3), [icon, act] = (AN as Record<string, any>)[k];
      return { key: spec, label: t('ws.rb.k_' + k), icon, tip: t('ws.rb.tip_' + k), act, testid: 'rb-an-' + k };
    }
    if (spec.startsWith('file:')) { // the mock's File toolbar: Versions and Baseline are the storage window (F05), Share the publish window (F65)
      const k = spec.slice(5), win = k === 'share' ? 'F65' : 'F05', f = feature(win);
      return k === 'export' ? { key: spec, label: t('ws.rb.k_export'), icon: 'dl', tip: t('ws.rb.tip_export'), act: { do: 'export' }, testid: 'rb-file-export' }
        : { ...f, key: spec, label: t('ws.rb.k_' + k), icon: k === 'versions' ? 'history' : k === 'baseline' ? 'flag' : 'share', tip: t('ws.rb.tip_' + k), testid: 'rb-file-' + k };
    }
    if (spec.startsWith('cmd:')) {
      const id = spec.slice(4), [k, icon, hint] = (CMD_ITEM as Record<string, any>)[id], label = t('ws.rb.k_' + k);
      const cap = ctx.capOff && CAP_LOCKED.has(id) ? { locked: true, reason: ctx.capOff } : null; // E-03: over the edition cap Add and Link stay focusable and say why
      return { key: spec, label, icon, tip: label + (hint ? ' (' + hint + ')' : ''), hint, act: { do: 'cmd', id }, testid: 'rb-cmd-' + id, ...cap };
    }
    if (spec.startsWith('gp:')) { // a Gantt settings panel tab (Group = rows, Bars = show, Timescale = time) or the panel as it is (Layouts)
      const k = spec.slice(3), [icon, name] = (PANEL_ITEM as Record<string, any>)[k];
      // UX-012: the panel-tab seats used to announce the same bare "Timescale" name as the chart-toolbar zoom controls -
      // the announced name carries the seat qualifier while the visible label stays the short one (short() drops the tail).
      const label = t('ws.rb.k_' + name) + (k === 'time' ? ' ' + t('ws.v3q.q_panel') : '');
      return { key: spec, label, icon, tip: label, act: k === 'rows' ? { do: 'group-dialog' } : { do: 'gantt-panel', tab: k === 'layouts' ? null : k }, testid: 'rb-gp-' + k };
    }
    if (spec === 'cols') return { key: spec, label: t('ws.rb.k_columns'), icon: 'views', tip: t('ws.rb.k_columns'), act: { do: 'gantt-columns' }, testid: 'rb-gp-cols' }; // the column chooser of the Gantt table
    if (spec === 'fill-down') return { key: spec, label: t('ws.rb.k_filldown'), icon: 'dl', tip: t('ws.rb.k_filldown'), act: { do: 'fill-down' }, testid: 'rb-fill-down', disabled: !ctx.fillCell, reason: t('ws.rb.fill_off') }; // the column command of the grid: needs a clicked cell
    if (spec === 'gtopts') return { key: spec, label: t('ws.rb.c_gtopts'), icon: 'sliders', tip: t('ws.rb.c_gtopts'), act: { do: 'gantt-opts' }, testid: 'rb-gtopts' }; // the Gantt's own options (links, rows, units, baseline, zoom, SVG): a popover GanttTab draws
    if (spec === 'sub:logic') return { key: spec, label: t('ws.rb.k_logic'), icon: 'route', tip: t('ws.rb.k_logic'), act: { do: 'sub', tab: 'assurance', sub: 'cleanse' }, testid: 'rb-sub-cleanse' };
    return { key: 'reset', label: t('ws.rb.back_cpm'), icon: 'reset', tip: t('ws.rb.back_cpm_tip'), act: { do: 'reset' }, testid: 'rb-reset' };
  };
  // the mock's button names are the tooltips (the label under the glyph stays the short one); the shortcut is the live one
  const NAME = { 'cmd:insert-row': 'add', 'cmd:link-selected': 'link', 'cmd:unlink-selected': 'unlink', 'calc:cpm': 'cpm', 'calc:level': 'level', 'm:calc': 'options', reset: 'back', 'gp:rows': 'group', 'gp:show': 'bars', 'sub:logic': 'logic', 'f:F03': 'calendar', 'f:F59': 'materials' };
  const item = (spec?: any) => { const r = item0(spec), n = (NAME as Record<string, any>)[spec]; return n ? { ...r, tip: t('ws.rb.n_' + n) + ((r as any).hint ? ' (' + (r as any).hint + ')' : '') } : r; };
  const featItem = { key: 'feat', label: t('ws.rb.features'), tip: t('ws.rb.features_tip'), rows: featureRows(), testid: 'rb-feat' };
  const screens = g.tabs.filter((k?: any) => tabs[k]).map((k?: any) => ({
    key: 'tab:' + k, label: tabs[k].label, icon: (SCREEN_ICON as Record<string, any>)[k] || 'fx', tip: tabs[k].label + ' · ' + trSoft('ws.hdr.h_' + k) + ((GO_KEYS as Record<string, any>)[k] ? ' (G ' + (GO_KEYS as Record<string, any>)[k] + ')' : ''),
    onClick: tabs[k].onClick, testid: k === 'projects' ? 'hdr-home' : 'hdr-item-' + k, on: ctx.tab === k,
  }));
  if (gid === 'model') { // a built view opens its window (F185 on its tab, F90 on its row); `flow` is the step strip Ribbon.jsx draws
    const view = ([k, opens, stage, icon]: any, tid?: any) => {
      const label = t('ws.model.v_' + k), base = { key: 'model:' + k, label, icon: 'p6:' + icon, tip: label, testid: tid + k };
      if (stage !== 'built') return { ...base, disabled: true, reason: t('ws.model.soon', { s: stage }), hint: stage };
      const [id, arg] = opens.split(':'), f = feature(id);
      const props = !arg ? undefined : id === 'F90' ? { row: arg } : { tab: arg }; // runAct adds the token at click time (act.fresh)
      return { ...f, ...base, tip: (f as any).disabled || (f as any).locked ? (f as any).reason : label + ' · ' + ctx.nameOf(id), act: { do: 'open', id, props, fresh: !!props } };
    };
    const bars = MODEL_BARS.map(([id, keys]: any) => ({ id, label: t('ws.model.tb_' + id), items: keys.map((k?: any) => view(MODEL_BY.get(k), 'rb-model-')) }));
    return Object.assign(bars, { featItem, flow: { steps: MODEL.map(([id, v]: any, i?: any) => ({ id, n: i + 1, views: v.map((e?: any) => view(e, 'model-v-')) })), tools: MODEL_TOOLS.map((e?: any) => view(e, 'model-v-')) } });
  }
  // the two toggles of the merge (NAV-004, NAV-005): Guided review in Analyse (hidden by the Layout menu switch, fusePref), Generate in Schedule
  const screenItems: any[] = screens;
  if (gid === 'analyse' && ctx.fuseOk !== false) screenItems.push({ key: 'guided', label: t('ws.rb.k_guided'), icon: 'p6:integrity', tip: t('ws.rb.tip_guided'), act: { do: 'guided', land: fuseFlowTab(ctx.tab) ? null : 'assurance' }, testid: 'rb-guided', on: !!ctx.guided, pressed: true });
  if (gid === 'schedule') screenItems.push({ key: 'generate', label: t('ws.model.s_generate'), icon: 'p6:project-new', tip: t('ws.model.tip'), act: { do: 'generate' }, testid: 'rb-generate', on: !!ctx.modelOn, pressed: true });
  const clusters: any[] = [{ id: 'screens', label: t('ws.rb.c_screens'), items: screenItems }];
  // the sub-screens of the open analysis screen (the pill strip of the screen, one level up)
  const subs = (g.tabs as any[]).includes(ctx.tab) ? areaSubs(ctx, tabs, t) : null;
  if (subs) clusters.push({ id: 'subs', label: t('ws.rb.c_subs'), items: subs.map((x?: any) => ({ ...x, testid: 'rb-sub-' + x.act.sub })) });
  for (const [id, specs] of (EXTRA as Record<string, any>)[gid] || []) clusters.push({ id, label: t('ws.rb.c_' + id), items: specs.filter((s?: any) => s !== 'gtopts' || ctx.tab === 'gantt').map(item) });
  if (gid === 'learn') { // the old New tab: the What's new window on a period, or one update played straight away (test ids kept)
    const now = ctx.now || Date.now(), open = (props?: any) => ({ do: 'open', id: 'F102', props });
    const since = [1, 3, 5, 7, null].map((days?: any) => ({ key: 'new:' + days, label: (days ? t(days === 1 ? 'ws.wn.d_1' : 'ws.wn.d_n', { n: days }) : t('ws.wn.d_all')) + ' (' + recentEntries(days, now).length + ')', icon: 'clock', tip: t('ws.wn.d_tip'), act: open({ days, view: 'tree' }), testid: 'rb-new-' + (days || 'all') }));
    const rows = recentEntries(null, now).slice(0, 6).map((x?: any) => ({ key: 'wn:' + x.id, label: x.title, tip: x.summary, act: open({ days: null, play: x.id }) }));
    clusters.push({ id: 'since', label: t('ws.wn.c_since'), items: since }, { id: 'newest', label: t('ws.wn.play'), items: [{ key: 'new:newest', label: t('ws.wn.c_newest'), icon: 'history', tip: t('ws.wn.c_newest'), rows, testid: 'rb-new-newest' }, { key: 'new:tree', label: t('ws.wn.wbs'), icon: 'views', tip: t('ws.wn.tree_note'), act: open({ days: null, view: 'tree' }), testid: 'rb-new-tree' }] });
  }
  // the same on every group: Undo / Redo / Save / Dock (the toolbar of the old menu-bar row)
  const base = [{ key: 'undo', special: 'undo' }, { key: 'redo', special: 'redo' }, { key: 'save', special: 'save' }, { key: 'dock', special: 'dock' }];
  // the mock's Edit toolbar is the same in every group (Fill down runs the column command of the grid's context menu on the clicked cell); Save stays in Menus > Project, Dock is the Panes button of the tool row
  const edit = { id: 'edit', label: t('ws.rb.c_edit'), items: [...['insert-row', 'delete-rows', 'link-selected', 'unlink-selected'].map((c?: any) => item('cmd:' + c)), ...base.slice(0, 2), item('fill-down'), item('cmd:select-all')] };
  if (gid === 'addins' || gid === 'community' || gid === 'teams' || gid === 'learn' || gid === CONTEXT_GROUP) return Object.assign(clusters.filter((c?: any) => c.items.length), { featItem }); // reading pages: no Edit toolbar (as the old New tab)
  if (gid === 'plan') clusters.push({ id: 'file', label: t('ws.rb.c_file'), items: [item('cmd:open-storage'), base[2], ...['versions', 'baseline', 'export'].map((k?: any) => item('file:' + k)), item('cmd:print-preview'), item('file:share')] });
  if (gid === 'schedule') clusters.splice(clusters.findIndex((c?: any) => c.id === 'subs') + 1 || 1, 0, edit); else clusters.push(edit);
  if (gid === 'analyse') clusters.push({ id: 'analyse', label: t('ws.rb.c_analyse'), items: ['crit', 'drag', 'sim', 'risk', 'dcma', 'float'].map((k?: any) => item('an:' + k)) });
  return Object.assign(clusters, { featItem }); // featItem: the Features submenu, drawn as the twelfth button of the Menus grid
}

// Icon toolbars (Primavera style): one bar per header group, plus Edit. `order` is the user's drag order; unknown ids are dropped and any group not listed goes at the end.
export function barOrder(order?: any, ids = [...BAR_GROUPS.map((g?: any) => g.id), 'edit']) {
  const keep: any[] = [];
  for (const id of Array.isArray(order) ? order : []) if (ids.includes(id) && !keep.includes(id)) keep.push(id);
  return [...keep, ...ids.filter((id?: any) => !keep.includes(id))];
}
// Move `id` to just before `target`, or just after it. Same id or an unknown id leaves the order as it is.
export function moveBar(order?: any, id?: any, target?: any, after?: any, ids?: any) {
  const list = barOrder(order, ids);
  if (!list.includes(id) || !list.includes(target) || id === target) return list;
  const rest = list.filter((x?: any) => x !== id);
  rest.splice(rest.indexOf(target) + (after ? 1 : 0), 0, id);
  return rest;
}
// Where a toolbar lands when the pointer is let go outside the ribbon row. Left and right are the screen edges; below the row is the bottom edge.
export function dropEdge(pt?: any, box?: any, vw?: any) {
  if (!pt || !box || !(vw > 0)) return null;
  const inside = pt.x >= box.left - 12 && pt.x <= box.right + 12 && pt.y >= box.top - 12 && pt.y <= box.bottom + 12;
  if (inside) return null;
  if (pt.x <= 64) return 'left';
  if (pt.x >= vw - 64) return 'right';
  if (pt.y > box.bottom + 20) return 'bottom';
  return null;
}

// A toolbar id is group.cluster ('schedule.calc'); Edit is one toolbar for every group.
export const tbId = (gid?: any, c?: any) => (c.id === 'edit' ? 'edit' : gid + '.' + c.id);
// Maintain (owner order 10 Oct, Primavera style): the top bar shows the same toolbars on every screen. null = the default: off in both modes, so the
// one toolbar row is the open group's (audit v2 decision #18); the user can still turn it on.
export const maintainOn = (rp?: any) => !!rp.maintain;
// The toolbars of the ribbon as { id, gid, c }. Maintain on: every group's clusters in the fixed group order (Edit once, the Schedule one with the row commands;
// the sub-screen cluster only for the open screen); off: the clusters of the open group, as before.
export function toolbarBars(gid?: any, ctx?: any, tabs?: any, maintain?: any) {
  if (!maintain || gid === CONTEXT_GROUP) return ribbonModel(gid, ctx, tabs).map((c?: any) => ({ id: tbId(gid, c), gid, c }));
  return BAR_GROUPS.flatMap((g?: any) => ribbonModel(g.id, ctx, tabs).filter((c?: any) => c.id !== 'edit' || g.id === 'schedule').map((c?: any) => ({ id: tbId(g.id, c), gid: g.id, c })));
}

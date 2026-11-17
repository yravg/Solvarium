// Workspace shell atlas: rail, menu bar, ribbon, left/right/bottom panels, docks, UX behaviours,
// navigation model, and every feature with reach paths — for copying Solvarium chrome into other apps.
// Built from the same pure modules the app uses. Live captures belong under docs/reference/solvarium-latest/.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GROUPS, BAR_GROUPS, MAIN_TABS, LAB_TABS, HOME, mappingTable, GROUP_ALIAS, GO_KEYS } from '../../app/src/workspace/logic/headerNav.js';
import { GROUP_IDS, CALC, buildMenuBar, toolbarModel, dockItems } from '../../app/src/workspace/logic/menuBar.js';
import {
  CAT_GROUP, CONTEXT_GROUP, MODEL, MODEL_TOOLS, MODEL_BARS,
  ribbonModel, fuseStrip, assureFlow,
} from '../../app/src/workspace/logic/ribbon.js';
import {
  NAV_TABS, INSP_PANES, INSP_TABS, BOTTOM_TABS, DEFAULTS, NAV_W, INSP_W, BOTTOM_MIN, PANE_W, INSP_KEYS,
  DENSITIES, NAV_MODES, SNAPS, SNAP_PX, PANE_FOLD,
} from '../../app/src/workspace/logic/panels.js';
import { NAV_KEY, SYSTEM_KEYS, RAIL_MAX, railItems, catKey } from '../../app/src/workspace/logic/rail.js';
import { ZONES, DOCK_DEFAULT, DOCK_MIN, MAIN_MIN, DOCK_FOLDED, MIN_W, MIN_H } from '../../app/src/workspace/logic/dock.js';
import { CATEGORIES } from '../../app/src/workspace/registry.js';
import { AREAS } from '../../app/src/analysis/context.js';
import { SEEDS, derive } from '../../app/src/workspace/logic/themes.js';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FEATURES_DIR = join(REPO, 'app', 'src', 'workspace', 'features');

/** Spec table mirrored from ribbon.js EXTRA (not exported). Keep in sync when EXTRA changes. */
const RIBBON_EXTRA = {
  plan: [['project', ['f:F05', 'f:F182', 'm:project', 'm:action', 'm:filter']]],
  schedule: [['calc', ['calc:cpm', 'calc:level', 'calc:peaks', 'calc:costs', 'm:calc', 'reset', 'cmd:optimize']], ['layout', ['cols', 'gp:rows', 'cmd:sort', 'cmd:filter', 'gp:show', 'gp:time', 'gp:layouts']], ['display', ['gv:act', 'gv:tl', 'gv:res', 'gv:mat', 'f:F03', 'f:F59', 'sub:logic', 'gtopts']]],
  analyse: [['compare', ['f:F36', 'f:F62', 'f:F54']], ['run', ['f:F43', 'f:F66', 'f:F60', 'f:F63', 'f:F61', 'm:risk']]],
  assist: [['help', ['m:help', 'f:F174', 'f:F183']]],
  report: [['output', ['f:F47', 'f:F55', 'f:F72', 'f:F53', 'f:F46', 'f:F144']], ['layouts', ['f:U02', 'm:view', 'm:window']]],
  activity: [['inspect', ['pane:props', 'pane:why', 'pane:notes', 'pane:loading', 'pane:tags', 'pane:expect']], ['sel', ['cmd:link-selected', 'cmd:unlink-selected', 'cmd:delete-rows', 'fill-down']]],
  community: [['community', ['f:F176', 'f:F178', 'f:F177']]],
  addins: [['store', ['f:F171', 'f:F180']], ['build', ['f:F170', 'f:F179', 'f:F173']], ['community', ['f:F174', 'f:F176', 'f:F178']], ['admin', ['f:F172', 'f:F177']]],
};

function slimItem(it) {
  if (!it || typeof it !== 'object') return it;
  const o = {
    key: it.key, label: it.label, tip: it.tip || null, hint: it.hint || null,
    act: it.act || null, testid: it.testid || null, icon: it.icon || null,
    disabled: !!it.disabled, locked: it.locked || null, reason: it.reason || null,
    on: !!it.on, sep: !!it.sep, badge: it.badge || null, note: it.note || null, hd: it.hd || null,
    special: it.special || null, pressed: !!it.pressed,
  };
  if (Array.isArray(it.rows)) o.rows = it.rows.map(slimItem);
  if (Array.isArray(it.sub)) o.sub = it.sub.map(slimItem);
  if (Array.isArray(it.menu)) o.menu = it.menu;
  return o;
}

function slimCluster(c) {
  if (Array.isArray(c)) {
    const [id, items] = c;
    return { id, items: (items || []).map(x => (typeof x === 'string' ? { spec: x } : slimItem(x))) };
  }
  return { id: c.id, label: c.label || null, items: (c.items || []).map(slimItem) };
}

function stubCtx() {
  return {
    t: (k) => k,
    features: new Map(),
    nameOf: (id) => id,
    role: 'admin',
    canUndo: true,
    canRedo: true,
    windows: [],
    panels: { nav: true, insp: true, bottom: true, status: true, max: false },
    tab: 'gantt',
    sub: {},
    focusKey: null,
    noProject: false,
    script: { n: 1, fav: null, pick: true },
    proj: { people: 1 },
    risk: { stored: 1 },
    bound: [],
    saveOff: null,
    capOff: null,
    fuseMode: false,
    modelOn: false,
    ribbonGrp: null,
    fuseOk: true,
    guided: false,
    fillCell: true,
  };
}

function tabsProxy() {
  const o = {};
  for (const k of [...MAIN_TABS, ...LAB_TABS]) o[k] = { label: k };
  return o;
}

function loadJson(rel) {
  const p = join(REPO, ...rel.split('/'));
  if (!existsSync(p)) return null;
  return JSON.parse(readFileSync(p, 'utf8'));
}

/** Hotkey + category from descriptor files (sync regex; Vite descriptors stay the source of truth). */
function descriptorMeta() {
  const out = new Map();
  if (!existsSync(FEATURES_DIR)) return out;
  for (const f of readdirSync(FEATURES_DIR).filter(n => /^[FU]\d{2,3}\.js$/.test(n))) {
    const text = readFileSync(join(FEATURES_DIR, f), 'utf8');
    const id = f.replace(/\.js$/, '');
    const category = (text.match(/category:\s*['"]([a-z]+)['"]/) || [])[1] || null;
    const hotkey = (text.match(/hotkey:\s*['"]([^'"]+)['"]/) || [])[1] || null;
    const name = (text.match(/name:\s*['"]([^'"]+)['"]/) || [])[1] || null;
    const dock = (text.match(/dock:\s*['"]([a-z]+)['"]/) || [])[1] || null;
    const sizeW = +(text.match(/size:\s*\{\s*w:\s*(\d+)/) || [])[1] || null;
    const sizeH = +(text.match(/size:\s*\{[^}]*h:\s*(\d+)/) || [])[1] || null;
    out.set(id, { category, hotkey, name, dock, size: sizeW && sizeH ? { w: sizeW, h: sizeH } : null });
  }
  return out;
}

function featureReach(id, surfaceControls) {
  const hits = [];
  for (const c of surfaceControls) {
    if (c.path.includes('window ' + id) || c.path.includes(id)) hits.push({ id: c.id, path: c.path, region: c.region });
    if (hits.length >= 6) break;
  }
  return hits;
}

function buildFeatures() {
  const featuresDoc = loadJson('docs/registry/features.json') || { records: [] };
  const surfaceDoc = loadJson('docs/registry/surface.json') || { controls: {} };
  const regionOf = (path) => {
    const p = String(path || '');
    if (/^File\b|^All toolbars\b|^tab hdr-group-|^right-click ribbon\b/.test(p)) return 'menu_ribbon';
    if (/^dock nav-tab-/.test(p)) return 'left_panel';
    if (/^dock insp-tab-/.test(p)) return 'right_panel';
    if (/^dock bp-tab-/.test(p)) return 'bottom_panel';
    if (/^screen /.test(p)) return 'screen';
    if (/^window /.test(p)) return 'window';
    if (/^right-click /.test(p)) return 'context_menu';
    if (/^switcher\b/.test(p)) return 'switcher';
    return 'other';
  };
  const controls = Object.entries(surfaceDoc.controls || {}).map(([id, path]) => ({
    id, path: String(path), region: regionOf(path),
  }));
  const meta = descriptorMeta();
  const byCategory = Object.fromEntries(CATEGORIES.map(c => [c.id, []]));
  const items = (featuresDoc.records || []).map(rec => {
    const id = rec.id || rec.windowId || '';
    const m = meta.get(id) || {};
    const category = m.category || rec.area || null;
    const ribbonGroup = category ? (CAT_GROUP[category] || null) : null;
    const how = [
      { via: 'open', act: { do: 'open', id } },
      ...(m.hotkey ? [{ via: 'hotkey', keys: m.hotkey }] : []),
      ...(category ? [{ via: 'rail', slot: catKey(category), note: 'Left rail category flyout → feature' }] : []),
      ...(ribbonGroup ? [{ via: 'ribbon', group: ribbonGroup, note: 'Features submenu (feat) on that header group' }] : []),
      { via: 'palette', note: 'Command palette / Project window U01' },
      { via: 'menu', note: 'Classic menu bar when the feature is listed under Project/Gantt/Action/…' },
    ];
    const row = {
      id,
      kind: rec.kind || null,
      title: rec.title || m.name || id,
      area: rec.area || null,
      category,
      ribbonGroup,
      status: rec.status || null,
      windowId: rec.windowId || null,
      hotkey: m.hotkey || null,
      dock: m.dock || null,
      size: m.size || null,
      tests: Array.isArray(rec.tests) ? rec.tests.filter(Boolean) : [],
      code: Array.isArray(rec.code) ? rec.code : [],
      how,
      reach: featureReach(id, controls),
    };
    if (category && byCategory[category]) byCategory[category].push(id);
    return row;
  });
  return {
    total: items.length,
    byKind: items.reduce((o, f) => { o[f.kind || 'unknown'] = (o[f.kind || 'unknown'] || 0) + 1; return o; }, {}),
    byStatus: items.reduce((o, f) => { o[f.status || 'unknown'] = (o[f.status || 'unknown'] || 0) + 1; return o; }, {}),
    byCategory: Object.fromEntries(Object.entries(byCategory).map(([k, ids]) => [k, { count: ids.length, ids }])),
    items,
  };
}

function buildUx() {
  return {
    layout: {
      order: ['rail', 'left-nav', 'main', 'right-insp', 'bottom', 'top-header'],
      cssLoadOrder: ['shell-left.css', 'shell-right.css', 'shell-bottom.css', 'shell-top.css', 'shell-common.css'],
      cssPaths: [
        'app/src/workspace/shell/shell-left.css',
        'app/src/workspace/shell/shell-right.css',
        'app/src/workspace/shell/shell-bottom.css',
        'app/src/workspace/shell/shell-top.css',
        'app/src/styles.css',
        'app/src/design/b1.css',
      ],
      note: 'LeftRail.jsx loads left→right→bottom→top→common so cascade matches the old shell.css.',
    },
    top: {
      id: 'header+ribbon',
      description: 'Top chrome: brand row, header groups, classic menus, ribbon/icon toolbars, KPI strip, search.',
      pieces: [
        { id: 'brand-row', heightPx: 46, class: 'gtop .gt-row', note: 'Logo, mode switch, right actions (changes/clone)' },
        { id: 'header-groups', class: 'hdr-groups', note: 'Plan / Schedule / Analyse / … — pick a group to show its ribbon and last screen' },
        { id: 'breadcrumb', class: 'hdr-crumb', note: 'Group · screen · sub-screen' },
        { id: 'search', class: 'hdr-search', note: 'Opens command palette' },
        { id: 'kpi', modes: ['open', 'line'], note: 'KPI tiles or one-line strip; F5 maximise collapses to line' },
        { id: 'ribbon', class: 'ribbon', note: 'Clusters for the active header group (screens + EXTRA + Edit)' },
        { id: 'menus', note: '11 classic menus (Project…Help) available from the Menus control / menu bar' },
      ],
      behaviours: [
        'Click a header group → ribbon switches; screen opens groupTarget (last used tab in that group if still valid).',
        'Alt+Shift+1..9 (0 = Learn) jumps to that group’s remembered screen.',
        'G then letter (GO_KEYS) jumps to a main screen (G Gantt, D Dash, …).',
        'Contextual Activity ribbon appears only while activities are selected (CONTEXT_GROUP=activity).',
        'Guided review (Analyse) and Generate (Schedule) are sticky toggles on those ribbons.',
        'Narrow widths: visibleGroups() hides trailing header groups into overflow.',
        'Density comfortable|compact on header; nav mode tabs|groups.',
      ],
      keyboard: {
        groupJump: 'Alt+Shift+1..9 / Alt+Shift+0',
        goKeys: { ...GO_KEYS },
        maximiseUi: 'F5',
        undo: 'Ctrl+Z', redo: 'Ctrl+Y',
      },
      defaults: { ...DEFAULTS.header },
      densities: [...DENSITIES],
      navModes: [...NAV_MODES],
    },
    left: {
      id: 'rail+nav',
      description: 'Left chrome: narrow icon rail + optional Navigator dock (WBS/OBS/views/recent).',
      rail: {
        widthPx: 25,
        class: 'ws-rail2',
        maxSlots: RAIL_MAX,
        systemKeys: [...SYSTEM_KEYS],
        behaviours: [
          'First slot is Navigator (nav): toggles left nav dock.',
          'Next slots are registry categories (cat:plan, …); click opens a flyout of features in that category.',
          'User pins (features) can be added; hide/reorder via Customize rail; max 16 slots.',
          'Alt+1..9 activates the nth hotkeyed slot (item.num).',
          'Badges (warn/error/overload/unsaved/alerts) overlay slots.',
          'Drag to reorder; context menu hide/show.',
        ],
        flyout: { class: 'ws-fly', widthPx: 330, maxHeight: 'min(470px, 70vh)' },
      },
      navigator: {
        class: 'ws-nav',
        tabs: [...NAV_TABS],
        widthRange: [...NAV_W],
        defaults: { ...DEFAULTS.nav },
        behaviours: [
          'Default closed (open:false); pinned:true so it stays when opened.',
          'folded:true draws as a strip; over state floats over the main area (left:25px).',
          'Tab remembered per main view via byView (patchView).',
          'View menu / Alt+1 toggles nav panel (act: { do:panel, sec:nav }).',
          'Resizable between NAV_W[210,440]; default w=240.',
        ],
        toggle: { menu: 'view', key: 'p:nav', hint: 'Alt+1', act: { do: 'panel', sec: 'nav' } },
      },
    },
    right: {
      id: 'inspector',
      description: 'Right inspector dock: Filters/Display + props/why/notes/agent/loading/tags/expect.',
      class: 'ws-insp (see shell-right.css)',
      panes: [...INSP_PANES],
      tabs: [...INSP_TABS],
      widthRange: [...INSP_W],
      paneFoldWidth: PANE_FOLD,
      paneWidths: { ...PANE_W },
      shortcuts: Object.fromEntries(Object.entries(INSP_KEYS).map(([k, v]) => ['Ctrl+Alt+' + k, v])),
      defaults: {
        open: DEFAULTS.insp.open, pinned: DEFAULTS.insp.pinned, tab: DEFAULTS.insp.tab, w: DEFAULTS.insp.w,
        panes: [...DEFAULTS.insp.panes], tabbed: DEFAULTS.insp.tabbed,
      },
      behaviours: [
        'Default closed; opens when a pane is requested (togglePane / ribbon pane: props).',
        'tabbed:true (default) = one column of tabs; tabbed:false = Power-BI-style side-by-side panes.',
        'showPane adds pane last and unfolds it; togglePane closes last pane → closes dock.',
        'fitPanes folds oldest open panes to PANE_FOLD strips until width fits.',
        'Ctrl+Alt+P/W/N/A/L opens props/why/notes/agent/loading.',
        'Per-view tab memory via byView (SP-UX-04-06).',
        'pinId can pin to a selection; agentDockOn detects agent pane visible.',
        'View menu / Alt+I toggles inspector.',
      ],
      toggle: { menu: 'view', key: 'p:insp', hint: 'Alt+I', act: { do: 'panel', sec: 'insp' } },
    },
    bottom: {
      id: 'activity-details',
      description: 'Bottom dock: activity details (pred/succ/assign/…) or classic project tabs; P6 Activity Details mode.',
      tabs: [...BOTTOM_TABS],
      minHeight: BOTTOM_MIN,
      snapsPercent: [...SNAPS],
      snapPx: SNAP_PX,
      defaults: { open: DEFAULTS.bottom.open, tab: DEFAULTS.bottom.tab, h: DEFAULTS.bottom.h },
      behaviours: [
        'Default closed; height snaps to 25/50/75% of host within SNAP_PX on drag.',
        'Ctrl+Shift+J cycles 25→50→75→maximise→25 (nextHeight).',
        'Ctrl+J toggles open (View menu).',
        'follow.row / follow.cursor keep the dock on the selected activity.',
        'panel p6|classic: Activity Details vs classic bottom tabs; remembered per project key (panelBy).',
        'hidden[] hides tabs; resetBottom restores height/tabs/follow.',
        'Per-view tab/height memory via byView.',
      ],
      toggle: { menu: 'view', key: 'p:bottom', hint: 'Ctrl+J', act: { do: 'panel', sec: 'bottom' } },
      maximiseUi: {
        keys: 'F5',
        note: 'toggleMaximise folds nav+insp+bottom+KPI to line and remembers prior open state',
      },
    },
    windows: {
      description: 'Feature windows float or dock into left/right/bottom/center/home zones.',
      zones: [...ZONES],
      defaults: { ...DOCK_DEFAULT },
      limits: { dockMin: DOCK_MIN, mainMin: MAIN_MIN, dockFolded: DOCK_FOLDED, floatMinW: MIN_W, floatMinH: MIN_H },
      behaviours: [
        'openWin creates a window from a feature descriptor; singleton features reuse the open key.',
        'Drag to dock hints; dockGroup / floatWin / joinGroup / cascade / tile.',
        'Toolbar Dock menu: left/right/bottom/center/float.',
      ],
    },
    copyStyle: {
      tokensFile: 'app/src/styles.css (:root)',
      designNote: 'app/src/design/DESIGN.md + b1.css — components bind to CSS variables only.',
      defaultTokens: derive(SEEDS.find(s => s.id === 'ide-light') || SEEDS[1]),
      themeSeeds: SEEDS.map(s => ({ id: s.id, name: s.name, kind: s.kind, accent: s.accent, bg: s.bg, fg: s.fg })),
      radii: { s: '4px', m: '6px', l: '8px', xl: '12px' },
      type: { sans: 'Inter / Segoe UI / system', controlH: 28, fieldH: 24, rowH: 28, tabH: 30 },
      motion: { fast: '.14s', base: '.2s', slow: '.32s', ease: 'cubic-bezier(.22,1,.36,1)' },
    },
  };
}

function buildNavigation(features) {
  return {
    screens: {
      homeTab: HOME,
      mainTabs: [...MAIN_TABS],
      labTabs: [...LAB_TABS],
      headerGroups: GROUPS.map(g => ({ id: g.id, tabs: [...g.tabs] })),
      tabToGroup: mappingTable().rows,
      goKeys: { ...GO_KEYS },
      analysisSubs: Object.fromEntries(
        Object.entries(AREAS || {}).map(([k, a]) => [k, (a.subs || []).map(s => s.key)]),
      ),
    },
    flows: [
      { name: 'Open a main screen', steps: ['Header group or G+letter or ribbon Screens cluster', 'act { do:tab, tab }', 'Optional sub: { do:sub, tab, sub }'] },
      { name: 'Open a feature window', steps: ['Rail category flyout OR ribbon Features OR palette OR menu', 'act { do:open, id }', 'WindowHost docks or floats per descriptor.dock/size'] },
      { name: 'Inspect selection', steps: ['Select activity on Gantt/grid', 'Activity context ribbon appears', 'Right pane props/why OR bottom pred/succ/assign', 'Ctrl+Alt+P opens props'] },
      { name: 'Toggle chrome', steps: ['View menu: nav / insp / bottom / status', 'F5 maximise UI', 'Rail nav slot toggles left navigator'] },
      { name: 'Calculate / level', steps: ['Schedule ribbon calc cluster OR Calc menu', 'act { do:calc, cmd:cpm|level|peaks|costs }', 'Shortcuts F9 / Ctrl+F9 / Ctrl+F8 / F8'] },
    ],
    actVocabulary: [
      { do: 'tab', args: 'tab', where: 'header / ribbon screens' },
      { do: 'sub', args: 'tab, sub', where: 'analysis sub-screens' },
      { do: 'open', args: 'id, props?', where: 'features' },
      { do: 'panel', args: 'sec: nav|insp|bottom', where: 'View menu / rail' },
      { do: 'pane', args: 'k', where: 'right inspector pane' },
      { do: 'calc', args: 'cmd', where: 'Calc menu / ribbon' },
      { do: 'cmd', args: 'id', where: 'ribbon commands' },
      { do: 'gantt-view', args: 'view', where: 'Schedule display' },
      { do: 'dock', args: 'zone, key', where: 'window dock menu' },
      { do: 'home', args: '', where: 'Projects home' },
      { do: 'guided', args: 'land?', where: 'Analyse Guided review' },
      { do: 'generate', args: '', where: 'Schedule Generate / Model' },
    ],
    featureCount: features.total,
    featureOpen: '{ do: "open", id: "Fnn" } — same act from rail, ribbon, menu, palette',
  };
}

function ribbonClustersFor(gid, ctx, tabs) {
  try {
    const model = ribbonModel(gid, ctx, tabs);
    if (gid === 'model' && model && model.flow) {
      return {
        id: gid,
        kind: 'model',
        bars: Array.from(model).map(b => ({ id: b.id, label: b.label, items: (b.items || []).map(slimItem) })),
        flow: {
          steps: (model.flow.steps || []).map(s => ({ id: s.id, n: s.n, views: (s.views || []).map(slimItem) })),
          tools: (model.flow.tools || []).map(slimItem),
        },
      };
    }
    const clusters = Array.from(model || []).map(slimCluster);
    return { id: gid, kind: 'ribbon', clusters, featItem: model?.featItem ? slimItem(model.featItem) : null };
  } catch (e) {
    return { id: gid, error: String(e && e.message || e) };
  }
}

let CACHE = null;

export function buildShellAtlas() {
  const ctx = stubCtx();
  const tabs = tabsProxy();
  const menus = buildMenuBar(ctx).map(g => ({
    id: g.id,
    label: g.label,
    items: (g.items || []).map(slimItem),
  }));
  const toolbar = toolbarModel(ctx).map(slimItem);
  const dockMenu = dockItems(ctx).map(slimItem);

  const ribbonGroupIds = [...BAR_GROUPS.map(g => g.id), CONTEXT_GROUP, 'learn'];
  const ribbonByGroup = Object.fromEntries(
    ribbonGroupIds.map(gid => [gid, ribbonClustersFor(gid, ctx, tabs)]),
  );

  const ribbonExtra = Object.fromEntries(
    Object.entries(RIBBON_EXTRA).map(([gid, clusters]) => [gid, {
      id: gid,
      screens: (GROUPS.find(g => g.id === gid) || BAR_GROUPS.find(g => g.id === gid) || { tabs: [] }).tabs.slice(),
      clusters: clusters.map(([cid, specs]) => ({ id: cid, specs: specs.slice() })),
    }]),
  );

  const strip = fuseStrip(ctx, tabs).map(slimItem);
  const assure = assureFlow(strip, ctx.t);
  const railDefault = railItems({ order: SYSTEM_KEYS, hidden: [], pins: [] });

  const areas = Object.fromEntries(
    Object.entries(AREAS || {}).map(([k, a]) => [k, {
      key: k,
      label: a.label || k,
      subs: (a.subs || []).map(s => ({ key: s.key, label: s.label || s.key })),
    }]),
  );

  const features = buildFeatures();
  const ux = buildUx();
  const navigation = buildNavigation(features);

  return {
    generated: new Date().toISOString().slice(0, 10),
    source: {
      note: 'Built from app/src/workspace/logic/{headerNav,menuBar,ribbon,panels,rail,dock,themes}.js, registry, features.json, surface.json, and feature descriptor hotkeys. Live screenshots belong in docs/reference/solvarium-latest/.',
      modules: [
        'app/src/workspace/logic/headerNav.js',
        'app/src/workspace/logic/menuBar.js',
        'app/src/workspace/logic/ribbon.js',
        'app/src/workspace/logic/panels.js',
        'app/src/workspace/logic/rail.js',
        'app/src/workspace/logic/dock.js',
        'app/src/workspace/logic/themes.js',
        'app/src/workspace/registry.js',
        'docs/registry/features.json',
        'docs/registry/surface.json',
      ],
      capturesDir: 'docs/reference/solvarium-latest/',
      playbook: 'docs/reference/solvarium-latest/COPY-PLAYBOOK.md',
      ribbonExtraNote: 'RIBBON_EXTRA in shellMap.mjs mirrors ribbon.js EXTRA (private). Diff against ribbon.js when EXTRA changes.',
    },
    chrome: {
      homeTab: HOME,
      headerGroups: GROUPS.map(g => ({ id: g.id, tabs: [...g.tabs] })),
      barGroups: BAR_GROUPS.map(g => ({ id: g.id, tabs: [...(g.tabs || [])] })),
      groupAlias: { ...GROUP_ALIAS },
      mainTabs: [...MAIN_TABS],
      labTabs: [...LAB_TABS],
      tabToGroup: mappingTable().rows,
      contextGroup: CONTEXT_GROUP,
      categoryToRibbonGroup: { ...CAT_GROUP },
      categories: CATEGORIES.map(c => ({ id: c.id, name: c.name, hint: c.hint })),
    },
    menuBar: {
      groupIds: [...GROUP_IDS],
      calcShortcuts: CALC.map(([cmd, hint]) => ({ cmd, hint })),
      groups: menus,
      toolbar,
      dockMenu,
    },
    ribbon: {
      extraByGroup: ribbonExtra,
      byGroup: ribbonByGroup,
      modelSteps: MODEL.map(([id, views]) => ({ id, views: views.map(([key, opens, stage, icon]) => ({ key, opens, stage, icon })) })),
      modelTools: MODEL_TOOLS.map(([key, opens, stage, icon]) => ({ key, opens, stage, icon })),
      modelBars: MODEL_BARS.map(([id, keys]) => ({ id, keys: keys.slice() })),
      fuseStrip: strip,
      assure: {
        steps: (assure.steps || []).map(s => ({
          id: s.id, n: s.n, on: !!s.on,
          views: (s.views || []).filter(Boolean).map(slimItem),
        })),
        tools: (assure.tools || []).filter(Boolean).map(slimItem),
      },
    },
    panels: {
      left: {
        id: 'nav',
        tabs: [...NAV_TABS],
        defaults: { ...DEFAULTS.nav },
        widthRange: [...NAV_W],
        description: 'Left navigator dock (U03): WBS / OBS / views / recent',
      },
      right: {
        id: 'insp',
        panes: [...INSP_PANES],
        tabs: [...INSP_TABS],
        shortcuts: { ...INSP_KEYS },
        paneWidths: { ...PANE_W },
        defaults: {
          open: DEFAULTS.insp.open, tab: DEFAULTS.insp.tab, w: DEFAULTS.insp.w,
          panes: [...DEFAULTS.insp.panes],
        },
        widthRange: [...INSP_W],
        description: 'Right inspector dock (U04): filters, display, props, why, notes, agent, loading, tags, expect',
      },
      bottom: {
        id: 'bottom',
        tabs: [...BOTTOM_TABS],
        defaults: { open: DEFAULTS.bottom.open, tab: DEFAULTS.bottom.tab, h: DEFAULTS.bottom.h },
        minHeight: BOTTOM_MIN,
        description: 'Bottom activity details dock (U05): pred/succ/assign/general/status and project tabs',
      },
      rail: {
        navKey: NAV_KEY,
        systemKeys: [...SYSTEM_KEYS],
        max: RAIL_MAX,
        defaultItems: railDefault.map(it => ({
          key: it.key, kind: it.kind, id: it.id, num: it.num, hotkey: it.hotkey,
        })),
        categoryKeys: CATEGORIES.map(c => catKey(c.id)),
        description: 'Left icon rail: Navigator + one slot per registry category + pins (Alt+1..9)',
      },
    },
    docks: {
      zones: [...ZONES],
      defaults: { ...DOCK_DEFAULT },
      limits: {
        dockMin: DOCK_MIN, mainMin: MAIN_MIN, dockFolded: DOCK_FOLDED,
        floatMinW: MIN_W, floatMinH: MIN_H,
      },
      description: 'WindowHost dock zones for feature windows (left/right/bottom/center/home)',
    },
    analysisAreas: areas,
    features,
    ux,
    navigation,
    howToCopy: [
      'Start with COPY-PLAYBOOK.md in docs/reference/solvarium-latest/.',
      'Copy ux.copyStyle.defaultTokens into :root CSS variables; load shell-*.css in left→right→bottom→top order.',
      'Read ux.left / ux.top / ux.right / ux.bottom for panel behaviours, sizes, toggles and keyboard.',
      'Read navigation.flows + actVocabulary for how screens and features open.',
      'Read features.items for every F/U/HT id with how[] (open/rail/ribbon/palette) and surface reach[].',
      'Read panels.* + menuBar.groups + ribbon.extraByGroup for structure.',
      'Put live screenshots under docs/reference/solvarium-latest/captures/ (from :33102).',
    ],
  };
}

export function shellAtlas() {
  return (CACHE ||= buildShellAtlas());
}

export function resetShellAtlas() {
  CACHE = null;
}

/** Compact summary for solv.catalog.regions / explorers. */
export function shellSummary(atlas = shellAtlas()) {
  return {
    headerGroups: atlas.chrome.headerGroups,
    mainTabs: atlas.chrome.mainTabs,
    labTabs: atlas.chrome.labTabs,
    menuGroups: atlas.menuBar.groupIds,
    menuItemCounts: Object.fromEntries(atlas.menuBar.groups.map(g => [g.id, g.items.length])),
    ribbonGroups: Object.keys(atlas.ribbon.extraByGroup),
    leftPanelTabs: atlas.panels.left.tabs,
    rightPanelPanes: atlas.panels.right.panes,
    bottomPanelTabs: atlas.panels.bottom.tabs,
    railSlots: atlas.panels.rail.defaultItems.map(i => i.key),
    dockZones: atlas.docks.zones,
    dockDefaults: atlas.docks.defaults,
    panelDefaults: {
      left: atlas.panels.left.defaults,
      right: { open: atlas.panels.right.defaults.open, tab: atlas.panels.right.defaults.tab, w: atlas.panels.right.defaults.w },
      bottom: atlas.panels.bottom.defaults,
    },
    features: atlas.features.total,
    featuresByCategory: Object.fromEntries(
      Object.entries(atlas.features.byCategory).map(([k, v]) => [k, v.count]),
    ),
    uxRegions: ['top', 'left', 'right', 'bottom', 'windows'],
    navigationFlows: atlas.navigation.flows.map(f => f.name),
    playbook: atlas.source.playbook,
    capturesDir: atlas.source.capturesDir,
  };
}

/** Slice helper for solv.catalog.shell. */
export function shellSection(section = 'summary', atlas = shellAtlas()) {
  if (section === 'full') return atlas;
  if (section === 'summary') return shellSummary(atlas);
  if (section === 'chrome') return atlas.chrome;
  if (section === 'menu') return atlas.menuBar;
  if (section === 'ribbon') return atlas.ribbon;
  if (section === 'panels') return atlas.panels;
  if (section === 'docks') return atlas.docks;
  if (section === 'ux') return atlas.ux;
  if (section === 'navigation') return atlas.navigation;
  if (section === 'features') return atlas.features;
  if (section === 'style') return atlas.ux.copyStyle;
  return shellSummary(atlas);
}

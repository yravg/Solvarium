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
import { ZONES, DOCK_DEFAULT, DOCK_MIN, MAIN_MIN, DOCK_FOLDED, MIN_W, MIN_H, HOME_MIN, HOME_MAX_SHARE } from '../../app/src/workspace/logic/dock.js';
import { CATEGORIES } from '../../app/src/workspace/registry.js';
import { AREAS } from '../../app/src/analysis/context.js';
import { SEEDS, derive } from '../../app/src/workspace/logic/themes.js';
import { LEFT_TEMPLATES, QUICK_TEMPLATES, SPIDER_STRIP } from '../../app/src/workspace/logic/favs.js';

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
      order: ['rail', 'favourites', 'left-panel', 'main', 'right-insp', 'bottom', 'top-header'],
      leftColumn: {
        note: 'Far-left is ONE icon column (rail + favourites under the Navigator slot). The wide left panel beside it is a single shared zone — never two side lists at once.',
        pieces: [
          { id: 'rail', class: 'ws-rail2', widthPx: 25, owns: ['nav toggle', 'category slots / All features', 'user pins', 'bottom-dock toggle'] },
          { id: 'favourites', class: 'ws-favs', testid: 'ws-favs', owns: ['star templates', 'favourite icons under Navigator'] },
          { id: 'left-panel', class: 'ws-nav | ws-dock-left | ws-favpane', owns: ['Navigator dock OR left-docked feature windows OR optional favourites names list'], mutex: true },
        ],
      },
      cssLoadOrder: ['shell-left.css', 'shell-right.css', 'shell-bottom.css', 'shell-top.css', 'shell-common.css'],
      cssPaths: [
        'app/src/workspace/shell/shell-left.css',
        'app/src/workspace/shell/shell-right.css',
        'app/src/workspace/shell/shell-bottom.css',
        'app/src/workspace/shell/shell-top.css',
        'app/src/workspace/shell/favs.css',
        'app/src/styles.css',
        'app/src/design/b1.css',
      ],
      note: 'LeftRail.jsx loads left→right→bottom→top→common so cascade matches the old shell.css. Favourites CSS is favs.css (injected by Favs.jsx).',
      sources: {
        rail: 'app/src/workspace/shell/LeftRail.jsx',
        favourites: 'app/src/workspace/shell/Favs.jsx + logic/favs.js',
        navigator: 'app/src/workspace/shell/NavPanel.jsx (U03)',
        inspector: 'app/src/workspace/shell/InspectorPanel.jsx (U04)',
        handoff: 'docs/handoff/left-panel.md',
        roadmap: 'docs/roadmap/left-panel.md',
      },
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
      id: 'rail+favs+nav',
      product: 'Solvarium',
      warningForClones: 'SOLVARIUM-ONLY left semantics. Clausarium agents: STOP — read plugins/solvarium/LEFT-NAV.md and ux.clausarium instead. Do not copy navigator.contentFixed or favourites→dock-left for Clausarium main-pane shortcuts.',
      description: 'Left chrome: one icon rail (Navigator + favourites strip + categories/pins) and ONE shared left panel (Navigator dock XOR left-docked feature windows XOR optional favourites names list).',
      rule: {
        summary: 'Favourites do not replace the Navigator control. Navigator content is fixed (WBS/OBS/views/recent). Clicking a favourite docks a feature into the left panel and temporarily closes Navigator; it is not a mode switch of Navigator itself.',
        doNot: [
          'Do not morph Navigator tabs/content based on which favourite is active.',
          'Do not open favourites as a second floating list or a second icon strip.',
          'Do not leave Navigator and a left-docked feature both open at once (Favs.runItem closes nav first).',
          'Do not treat category flyouts as the left panel — flyouts float beside the rail.',
        ],
      },
      rail: {
        widthPx: 25,
        class: 'ws-rail2',
        testid: 'ws-rail',
        maxSlots: RAIL_MAX,
        systemKeys: [...SYSTEM_KEYS],
        orderNote: 'Render order in LeftRail: Navigator slot, then FavIcons under it, then user pins, then All-features fold (categories), then bottom-dock toggle.',
        behaviours: [
          'First slot is Navigator (nav): toggles the left Navigator dock only (WBS/OBS/views/recent). It does not open favourites.',
          'Favourites icons render immediately under the Navigator slot (FavIcons), still inside the same rail column — not a second rail.',
          'Category slots (cat:plan, …) collapse behind All features (ws-rail-all) unless panels.rail.groups is true; click opens a flyout of features in that category.',
          'User pins (features) can be added; hide/reorder via Customize rail; max 16 slots.',
          'Alt+1..9 activates the nth hotkeyed slot by item.num (Navigator is usually Alt+1). Tip/aria may say "Navigator (Alt+0)" from the mock — the real digit shortcut is Alt+item.num.',
          'Badges (warn/error/overload/unsaved/alerts) overlay slots.',
          'Drag to reorder; context menu hide/show; bottom pin toggles the bottom dock (Ctrl+J).',
        ],
        flyout: { class: 'ws-fly', widthPx: 330, maxHeight: 'min(470px, 70vh)' },
      },
      favourites: {
        id: 'left-favs',
        class: 'ws-favs',
        testid: 'ws-favs',
        storageKey: 'schedmate.favs',
        sources: ['app/src/workspace/shell/Favs.jsx', 'app/src/workspace/logic/favs.js', 'docs/roadmap/left-panel.md'],
        defaults: {
          template: 'spider',
          names: false,
          spiderStrip: [...SPIDER_STRIP],
          spiderStripCount: SPIDER_STRIP.length,
        },
        templates: {
          leftCount: LEFT_TEMPLATES.length,
          leftIds: LEFT_TEMPLATES.map(t => t.id),
          quickCount: QUICK_TEMPLATES.length,
          quickIds: QUICK_TEMPLATES.map(t => t.id),
        },
        itemKinds: [
          { prefix: 'tab:', meaning: 'switch main screen', open: '{ do:"tab", tab }' },
          { prefix: 'lk:', meaning: 'project-tree launcher → feature window', open: 'wsOpen(id, props, "dock-left")' },
          { prefix: '(bare F/U id)', meaning: 'feature window', open: 'wsOpen(id, null, "dock-left")' },
        ],
        behaviours: [
          'Icons-only by default under Navigator (about 20 on spider template). Hover shows ws-favcard (name + click hint); reduced motion skips the slide.',
          'Click a win/lk favourite → app.wsOpen(id, props, "dock-left"). Feature appears in the left dock panel (testid ws-dock-left), NOT as a float and NOT inside Navigator.',
          'If Navigator is open when a favourite docks left, Navigator steps aside (panels.nav.open=false, navAside=true). Navigator content does not change — it is hidden so the main area keeps width.',
          'Second click on the same active favourite closes that left-docked window. If the left dock empties and navAside was set, Navigator reopens. Closing via the window X does NOT restore Navigator — the Navigator rail slot / View menu does.',
          'A second favourite docks left as another tab in the same left dock group (zone=left).',
          'Ctrl/Cmd+click opens the feature floating instead of dock-left.',
          'tab:* favourites only switch the main tab (setState tab); they do not open a left panel.',
          'Star button (ws-fav-tpl) opens the template picker (26 left templates + mine). Pick patches favs.left and shows a toast with Undo.',
          'Optional names list (ws-favpane): toggled from the picker; Customise enables edit (rename, reorder, remove, Reset, Save as new).',
          'Quick favourites live on the title row (separate from left strip); Quick templates are in the same storage key under quick/quickEdits.',
        ],
        testids: {
          strip: 'ws-favs',
          icon: 'ws-fav-<slug>',
          card: 'ws-fav-card',
          templates: 'ws-fav-tpl',
          picker: 'ws-fav-picker',
          namesPane: 'ws-fav-pane',
          leftDock: 'ws-dock-left',
        },
      },
      navigator: {
        class: 'ws-nav',
        testid: 'nav-panel',
        featureId: 'U03',
        tabs: [...NAV_TABS],
        widthRange: [...NAV_W],
        defaults: { ...DEFAULTS.nav },
        contentFixed: true,
        behaviours: [
          'Navigator is a FIXED panel: tabs are always wbs / obs / views / recent. It never shows favourite feature UIs.',
          'Default closed (open:false); pinned:true so once opened it stays until toggled or a favourite steps it aside.',
          'Rail slot active state = nav.open && !nav.folded. Favourites do not mark the Navigator slot active.',
          'folded:true draws as a strip; over state floats over the main area (left:25px).',
          'Tab remembered per main view via byView (patchView).',
          'Toggle: View menu, rail nav slot, or Alt+1 (rail digit for slot num 1). act: { do:panel, sec:nav }. Tip text may say Alt+0; use Alt+1.',
          'Resizable between NAV_W[210,440]; default w=240.',
          'When a favourite takes the left panel, Navigator closes temporarily; user can still reopen it from the rail (that dismisses or sits instead of the fav dock depending on layout host).',
        ],
        toggle: { menu: 'view', key: 'p:nav', hint: 'Alt+1', act: { do: 'panel', sec: 'nav' } },
      },
      leftDock: {
        zone: 'left',
        class: 'ws-dock left',
        testid: 'ws-dock-left',
        source: 'app/src/workspace/WindowHost.jsx (WinFrame + zone left)',
        openVia: 'wsOpen(featureId, props, "dock-left")',
        defaultWidth: DOCK_DEFAULT.left,
        widthRange: [DOCK_MIN, 640],
        resize: { class: 'ws-split', edge: 'right of dock', note: 'Pointer-drag updates dock.left via wsDockSize("left", px)' },
        chrome: {
          win: { class: 'ws-win', testid: 'ws-win-<activeKey>', attrs: ['data-mode=dock|max', 'data-zone=left', 'role=region'] },
          title: { class: 'ws-title', grip: true, drag: 'title drag → dock hints / float', dblclick: 'toggle maximise' },
          tabs: {
            when: 'group.keys.length > 1',
            class: 'ws-tabs',
            tabTestid: 'ws-tab-<key>',
            closeOnTab: '× / middle-click closes that window only',
            note: 'Several favourites (or opens) stack as tabs in ONE left dock group',
          },
          titleButtons: [
            { id: 'favstar', testid: 'ws-fav-star-<key>', note: 'toggle feature in favourites template' },
            { id: 'dock', testid: 'ws-dock-<key>', menu: 'left|right|bottom|center|home|float' },
            { id: 'float', testid: 'ws-float-<key>', note: 'undock to floating window' },
            { id: 'max', testid: 'ws-max-<key>', note: 'maximise / restore over workspace' },
            { id: 'close', testid: 'ws-close-<key>', note: 'close active window; empty group removes dock' },
          ],
        },
        behaviours: [
          'Owned by WindowHost dock zone=left. Solvarium favourites are the primary launcher into this zone.',
          'Mutex with Navigator: Favs.runItem closes nav before docking (Solvarium only).',
          'Multiple windows stack as tabs; active key highlights matching ws-fav (aria-pressed).',
          'Resize via .ws-split on the dock edge; default width DOCK_DEFAULT.left=320.',
          'Clausarium agents copying Solvarium feature tools (Resource loading, Material balance, …) MUST use this dock chrome — not the Navigator host.',
        ],
      },
      cloneProfiles: ['clausarium'],
    },
    // Clausarium left nav — HARD. Agents: read plugins/solvarium/LEFT-NAV.md first, then this block.
    // Do NOT use ux.left.navigator / ux.left.favourites click semantics for Clausarium.
    clausarium: {
      id: 'clausarium-left',
      product: 'Clausarium',
      agentDoc: 'plugins/solvarium/LEFT-NAV.md',
      readFirst: true,
      ignoreForThisProduct: [
        'ux.left.navigator (WBS/OBS/views/recent — Solvarium only)',
        'ux.left.favourites behaviours that call wsOpen(…, "dock-left") for main-pane shortcuts',
        'Solvarium NavBody.jsx tablist',
      ],
      eli5: 'Left rail always on. Wide panel is always a Navigator host (ws-nav). Its body is the tree/list for the current main pane (COP, Letters, …). Clicking a favourite opens that main pane in the center AND shows that pane\'s tree in the Navigator — it does not dock a tool window and hide the Navigator.',
      sources: [
        'plugins/solvarium/LEFT-NAV.md',
        'Clausarium app/src/shell/panels.jsx (NavPanel portal)',
        'Clausarium app/src/shell/Shell.jsx (Navigator / AssistNav defaults)',
        'Clausarium app/src/canvas/panels.jsx (SharedNav)',
        'favourite-nav helper: openFavouriteNav(main) → { tab, navOpen, navScope }',
      ],
      vsSolvarium: [
        { topic: 'Navigator body', solvarium: 'Fixed WBS / OBS / views / recent', clausarium: 'navCatalog(navScope) for COP / Letters / Assist / …' },
        { topic: 'Favourite click (main-pane fav)', solvarium: 'wsOpen(id, props, "dock-left"); nav steps aside', clausarium: 'setTab(main); navOpen=true; navScope=main (auto-appear)' },
        { topic: 'Wide left mutex', solvarium: 'ws-nav XOR ws-dock.left XOR ws-favpane', clausarium: 'Host stays ws-nav; dock-left is only for real feature tools, not fav navigation' },
        { topic: 'Body changes with fav?', solvarium: 'No — nav content fixed; only visibility', clausarium: 'Yes — body follows navScope (intentional)' },
      ],
      rule: {
        summary: 'Dedicated Navigator host (always ws-nav). Body is the navigation catalog for a main pane (COP tree, Letters tree, Assist presets, …) — not Solvarium WBS/OBS/views/recent. Favourites open their main pane and auto-show that pane\'s Navigator (favourite navigation). A Navigator catalog can also be used while another main pane is active (navScope may differ from activeTab when pinned / cross-opened).',
        doNot: [
          'Do not force Solvarium WBS/OBS/views/recent as Clausarium Navigator content.',
          'Do not port Solvarium NavBody.jsx tablist into Clausarium.',
          'Do not put favourite feature windows inside the Navigator body (that is Solvarium dock-left).',
          'Do not use Favs.runItem → dock-left + navAside for favourites that mean "go to main pane X".',
          'Do not leave favourites as dead icons: a fav that targets a main pane must open that pane and appear its Navigator.',
          'Do not treat "Navigator changed" as a bug when the active main pane (or navScope) changed — that is intentional scoping.',
          'Do not unmount ws-rail2 when the Navigator folds.',
        ],
      },
      traps: [
        {
          id: 'ported-wbs-navbody',
          symptom: 'ws-nav shows WBS / Sections / Views / Recent tabs',
          cause: 'Copied Solvarium NavBody.jsx',
          fix: 'Remove those tabs. Render navCatalog(navScope) only.',
        },
        {
          id: 'fav-dock-left',
          symptom: 'Fav click opens a tool window left and closes Navigator (navAside)',
          cause: 'Copied Solvarium Favs.runItem dock-left path',
          fix: 'Main-pane favs call openFavouriteNav / setTab+setNavOpen+setNavScope — never dock-left for those.',
        },
        {
          id: 'dead-favs',
          symptom: 'Fav icons do nothing',
          cause: 'No main-key map or handler only knows Solvarium F-ids',
          fix: 'Map each fav → main pane key; wire applyFavouriteNav.',
        },
        {
          id: 'stale-navscope',
          symptom: 'After fav, center switched but left tree is still the old pane',
          cause: 'navScope not updated',
          fix: 'On fav open set navScope = main (same as tab unless skipNav).',
        },
        {
          id: 'editor-in-nav',
          symptom: 'Full register/editor UI inside ws-nav',
          cause: 'Confused Navigator host with main pane',
          fix: 'Nav = catalog/tree only; editors in center (or ws-dock.left for tools).',
        },
      ],
      stateMachine: {
        fields: {
          activeTab: 'center main pane id (cop, letter, assist, …)',
          navOpen: 'boolean — ws-nav host visible',
          navScope: 'which catalog fills the host; default = activeTab; may differ when pinned/cross-pane',
        },
        events: [
          { event: 'rail.navToggle', effect: 'navOpen = !navOpen; body unchanged' },
          { event: 'favourite.mainPane(main)', effect: 'activeTab=main; navOpen=true; navScope=main (unless home → skipNav)' },
          { event: 'favourite.home', effect: 'activeTab=home; navOpen=false; navScope=null' },
          { event: 'nav.pin', effect: 'keep navScope across later activeTab changes until unpin or favourite.mainPane' },
          { event: 'screen.NavPanel mount', effect: 'fills host for that screen\'s catalog when navScope matches' },
        ],
      },
      favouriteNavApi: {
        pure: 'openFavouriteNav(main, { homeKey? }) → { ok, value:{ tab, navOpen, navScope, skipNav? } } | { ok:false }',
        apply: 'applyFavouriteNav(app, main) calls setTab + setNavOpen(true) + setNavScope',
        note: 'Ship this tiny helper in the clone; do not re-derive from Solvarium Favs.jsx',
      },
      navigator: {
        host: 'dedicated',
        class: 'ws-nav',
        testid: 'cv-nav | shell-nav | nav-panel',
        fill: 'screen claims via <NavPanel> portal; else shell default for that main pane / ribbon',
        contentScopedByMain: true,
        contentFixed: false,
        forbiddenBody: ['WBS', 'OBS', 'views', 'recent', 'Solvarium NavBody tablist'],
        catalogExamples: [
          { main: 'cop', nav: 'COP register / folders / stages tree' },
          { main: 'letter', nav: 'Letter register / chain / vault entries' },
          { main: 'assist', nav: 'Task presets or context notes' },
          { main: 'contract', nav: 'Contract vault tree' },
          { main: '(fallback)', nav: 'Screens list for the current ribbon tab (SharedNav)' },
        ],
        crossPane: {
          allowed: true,
          note: 'While working on main pane Y, the user may still open or keep the Navigator catalog for main pane X (pin / cross-open). navScope (which catalog is shown) is not required to equal activeTab.',
          pin: 'Navigator pin keeps the current catalog open across main-pane switches until unpinned or replaced by a favourite open.',
        },
        behaviours: [
          'Host chrome is always Navigator (ws-nav) — dedicated, never morphs into a feature editor.',
          'Body = navCatalog(navScope). Default navScope = activeTab (or ribbon group).',
          'Screens fill the host with <NavPanel>…</NavPanel> so state stays with the screen.',
          'Cross-pane: user can open another pane\'s Navigator without losing the active main (or pin the current nav across tab changes).',
          'FAIL if nav-body renders Solvarium WBS/OBS/views/recent tabs.',
        ],
      },
      favourites: {
        id: 'favourite-navigation',
        class: 'ws-favs',
        testid: 'ws-favs',
        meaning: 'Shortcuts to dedicated main panes (and their Navigator catalogs), not Solvarium dock-left feature windows.',
        onClick: [
          'Resolve favourite → main pane key (e.g. cop, letter, projects, assist).',
          'setTab(main) — open that dedicated main pane in the center.',
          'navOpen = true; navScope = main — favourite navigation auto-appears in the dedicated Navigator host.',
          'If the favourite is already the active main and nav is open, second click may fold nav (toggle) — do not swap nav body into a foreign feature UI.',
          'NEVER: P.patch(nav,{open:false}); wsOpen(…,"dock-left") for main-pane favourites.',
        ],
        autoAppear: {
          when: 'opening a favourite\'s own dedicated main pane',
          then: 'show that pane\'s Navigator catalog automatically',
        },
        behaviours: [
          'Favourite strip stays in the rail; it does not replace the Navigator host.',
          'Opening fav X always brings fav X\'s navigation with it (auto-appear).',
          'Working on main Y: clicking fav X switches main+nav together by default (hard open).',
          'Ctrl/Cmd+click may open the target main in a secondary surface if the desk supports it; still binds the same Navigator catalog.',
        ],
      },
      componentSplit: [
        { id: 'Rail', owns: 'nav toggle + ws-favs + pins', never: 'main pane body' },
        { id: 'NavigatorHost', owns: 'ws-nav chrome, open/fold/pin, navScope', never: 'feature editors' },
        { id: 'NavCatalog(main)', owns: 'tree/list for that main pane', fill: '<NavPanel> from the screen or SharedNav fallback' },
        { id: 'MainPane', owns: 'center screen for activeTab', note: 'activeTab and navScope are related but not identical when cross-pane nav is pinned' },
        { id: 'RightInsp', owns: 'selection/details for active main', independent: true },
        { id: 'LeftDock', owns: 'optional Solvarium-parity feature tool windows (ws-dock.left)', never: 'replace Navigator for favourite navigation' },
      ],
      acceptance: [
        'Open COP favourite → main shows COP Register AND left Navigator shows COP catalog (auto-appear).',
        'Switch to Letters favourite → main + Navigator both become Letters catalog (not COP UI stuck in nav).',
        'Pin or cross-open COP Navigator, then switch main to Letters (if product enables cross-pane) → COP catalog can remain until unpinned; host is still Navigator.',
        'Navigator button alone toggles the host; it never invents Solvarium WBS tabs.',
        'Favourite icons never fail silently: each fav that names a main pane opens that pane + its nav.',
        'No WBS/OBS/views/recent tablist inside Clausarium ws-nav-body.',
        'Left rail (ws-rail2) still visible when Navigator is folded.',
      ],
      // Everything below must match Solvarium 100% — only Navigator/favourite-navigation differ.
      parityWithSolvarium: {
        copy100: [
          'ux.alwaysVisible — left + right icon rails never unmount',
          'ux.windows + ux.left.leftDock — ws-dock.left tabbed feature windows (for tools — not fav navigation)',
          'ux.right.chrome — ws-insp icon rail, coloured p6i, insp-split resize/hide',
          'ux.home.workPane — ws-dock.hpane / ws-dock-home on Home',
          'ux.home.sessionRail — srail inside right host on Home',
          'ux.settings — full Settings page (Orca pattern: nav + Ctrl+F + Card/Row + updates)',
          'ux.bottom — bottom dock chrome',
          'Coloured icons (glyphs.jsx / p6Icons.js)',
        ],
        differOnly: [
          'Navigator body = main-pane catalog (not WBS/OBS/views/recent)',
          'Favourite strip opens main pane + auto-appears that Navigator (not Solvarium dock-left feature tools)',
          'Cross-pane navScope pin allowed',
          'Settings page bodies / ROWS = Clausarium product domains (shell stays Orca-pattern)',
        ],
        agentRule: 'LEFT NAV: read plugins/solvarium/LEFT-NAV.md then ux.clausarium only. Ignore ux.left.navigator content. Clone chrome from ux.alwaysVisible + ux.windows + ux.right + ux.home + ux.settings. Never leave Home without work pane + session/inspector rail.',
      },
    },
    right: {
      id: 'inspector',
      description: 'Right inspector dock (U04): a vertical icon rail of panes + optional open pane column(s). Independent of the left favourites/Navigator mutex.',
      class: 'ws-insp',
      testid: 'insp-panel',
      featureId: 'U04',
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
      rule: {
        summary: 'Right pane is selection/context chrome for the main screen — not a mirror of left favourites. Opening a left favourite must not swap right-pane identity.',
        doNot: [
          'Do not reuse left-favourite icons as the right inspector rail.',
          'Do not close the right inspector when Navigator steps aside for a favourite.',
          'Do not put WBS/OBS navigator trees on the right.',
        ],
      },
      chrome: {
        host: { class: 'ws-insp | ws-insp-closed', testid: 'insp-panel', aria: 'Inspector' },
        iconRail: {
          class: 'ws-insp-icons',
          aria: 'Inspector panes',
          widthPx: 25,
          alwaysVisible: true,
          note: 'Even when closed (ws-insp-closed), the icon rail stays — click a pane to open. Coloured p6i icons (not monochrome).',
          tabs: INSP_PANES.map(k => ({ k, testid: 'insp-tab-' + k })),
          extras: [
            { testid: 'insp-panes', role: 'panes menu' },
            { testid: 'insp-help', role: 'help' },
            { testid: 'srail-slot', role: 'Session rail on Home only' },
          ],
        },
        openColumn: {
          class: 'ws-insp-col',
          tabsMode: { class: 'ws-dtabs', tabTestid: 'insp-dtab-<k>', default: true },
          pane: { class: 'ws-insp-pane', testid: 'insp-pane-<k>', header: 'ws-pan-hd', body: 'ws-insp-body' },
          resize: {
            class: 'ws-insp-split',
            testid: 'insp-split',
            role: 'separator',
            orientation: 'vertical',
            note: 'Drag left edge to resize pane width (clamp INSP_W 240–520). Hide/close via pane × or icon toggle or panes menu Close all.',
          },
          foldStrip: { class: 'ws-insp-fstrip', testid: 'insp-fstrip-<k>', when: 'side-by-side mode + folded pane' },
        },
        panesMenu: {
          testid: 'insp-panes-menu',
          items: ['toggle each pane', 'side-by-side', 'fold all', 'close all', 'pin', 'detach → float U04'],
        },
      },
      icons: {
        standard: 'coloured P6-style (class ic p6i via glyphs.jsx → p6Icons.js)',
        map: { filters: 'filter', display: 'display', props: 'sliders', why: 'route', notes: 'note', agent: 'spark', loading: 'bars', tags: 'tag', expect: 'check' },
        rule: 'Never ship monochrome inspector / rail icons when Solvarium parity is required.',
      },
      behaviours: [
        'Default closed; closed chrome STILL shows ws-insp-icons. Clicking a pane opens the dock body.',
        'tabbed:true (default) = one column with ws-dtabs; tabbed:false = side-by-side panes with fold strips (PANE_FOLD=36).',
        'Resize: drag ws-insp-split (testid insp-split); width clamped to INSP_W[240,520]; remembered per pane in side mode / st.w in tabbed mode.',
        'Hide: click active icon again, pane × (insp-pane-close-<k>), or panes menu Close all (insp-close). Icon rail never disappears.',
        'showPane adds pane last; togglePane closes last pane → closes dock body (icons remain).',
        'fitPanes folds oldest open panes until width fits (≤40% of window beside 96px Gantt keep).',
        'Ctrl+Alt+P/W/N/A/L opens props/why/notes/agent/loading. Inside dock, Alt+1..9 toggles panes by index.',
        'Per-view tab memory via byView (SP-UX-04-06).',
        'pinId pins to a selection; View menu / Alt+I toggles open state.',
        'Panes menu (insp-panes): side-by-side, fold all, close all, pin, detach to floating U04.',
      ],
      paneRoles: {
        filters: 'Filter set for the active grid/Gantt',
        display: 'Display options for the active view',
        props: 'Activity / row properties for the selection (General, Dates, … cards)',
        why: 'Why this date / float / constraint explanation',
        notes: 'Notes on the selection',
        agent: 'Docked agent chat for the open project',
        loading: 'Resource / cost loading for the selection',
        tags: 'Codes / tags on the selection',
        expect: 'Expected finish / forecast fields',
      },
      toggle: { menu: 'view', key: 'p:insp', hint: 'Alt+I', act: { do: 'panel', sec: 'insp' } },
      clausariumParity: 'Copy inspector chrome 100% (icon rail, coloured icons, tabs/side mode, insp-split resize, hide/close). Pane body content may be Clausarium-domain (COP details etc.) but the shell behaviour matches Solvarium U04.',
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
      description: 'Feature windows (U02 WindowHost): float or dock into left/right/bottom/center/home. Live example: ws-dock.left with tabbed F14/F68.',
      source: 'app/src/workspace/WindowHost.jsx + logic/dock.js',
      zones: [...ZONES],
      defaults: { ...DOCK_DEFAULT },
      limits: { dockMin: DOCK_MIN, mainMin: MAIN_MIN, dockFolded: DOCK_FOLDED, floatMinW: MIN_W, floatMinH: MIN_H, homeMin: HOME_MIN, homeMaxShare: HOME_MAX_SHARE },
      testids: {
        left: 'ws-dock-left', right: 'ws-dock-right', bottom: 'ws-dock-bottom', home: 'ws-dock-home',
        win: 'ws-win-<key>', tab: 'ws-tab-<key>', float: 'ws-float-<key>', max: 'ws-max-<key>', close: 'ws-close-<key>',
        homeHide: 'ws-home-hide',
      },
      titleChrome: ['grip', 'tabs-or-name', 'FavStar', 'Dock menu', 'Float', 'Maximise', 'Close'],
      behaviours: [
        'openWin / wsOpen(id, props, zoneHint) creates a window from a feature descriptor; singleton features reuse the open key.',
        'Drag title: dock hints (left/right/bottom/center); drop docks or tabs into an existing group; Esc cancels.',
        'Dock menu on title: left/right/bottom/center/home/float.',
        'Float button undocks; Maximise toggles full workspace; Close removes active key (group dissolves when empty).',
        'Left dock is where Solvarium favourite feature tools land (Resource loading, Material balance, Project folders, …).',
        'Icons in window bodies and inspector use coloured P6-style glyphs (class ic p6i via glyphs.jsx / p6Icons.js) — not monochrome.',
      ],
      clausariumParity: 'Copy WindowHost left/right/bottom/home dock chrome 100%. Do NOT put these feature windows inside Navigator — Navigator is main-pane catalog only (ux.clausarium).',
    },
    // Always-visible chrome: the rails never disappear when panels fold — clones that hide them fail parity.
    alwaysVisible: {
      rule: 'Left icon rail (ws-rail2) and right inspector icon rail (ws-insp-icons) are ALWAYS on screen. Closing a panel folds its body; the rail stays. Clausarium must not remove these rails when nav/insp is "closed".',
      leftRail: { class: 'ws-rail ws-rail2', testid: 'ws-rail', widthPx: 25, note: 'Navigator toggle + favourites + pins; never unmount' },
      rightRail: { class: 'ws-insp-icons', widthPx: 25, note: 'Even ws-insp-closed still renders the icon strip' },
      doNot: [
        'Do not unmount left/right rails when panels fold.',
        'Do not leave empty gutters where Solvarium keeps coloured icon rails.',
      ],
    },
    home: {
      id: 'home-hub',
      description: 'Home tab layout: center chat/main + optional Work pane (zone=home) + Session rail inside the right inspector host.',
      sources: [
        'app/src/workspace/WindowHost.jsx (HomePaneDock)',
        'app/src/workspace/logic/homePane.js',
        'app/src/views/SessionRail.jsx',
        'docs/requirements/home-hub.prd.md',
      ],
      workPane: {
        class: 'ws-dock hpane',
        testid: 'ws-dock-home',
        zone: 'home',
        aria: 'Work pane',
        defaultWidth: DOCK_DEFAULT.home,
        widthRange: [HOME_MIN, '60% of host (HOME_MAX_SHARE)'],
        resize: { class: 'ws-split', note: 'Left edge of the work pane' },
        hide: { testid: 'ws-home-hide', keys: 'Ctrl+\\', note: 'Collapses work pane; rail/host remain' },
        chrome: 'Same WinFrame as other docks (title, FavStar, Dock/Float/Max/Close) with data-zone=home',
        example: 'Project folders F181 docked in the Home work pane',
        behaviours: [
          'Only rendered on Home (tab=home). Other screens do not show zone=home.',
          'Opens when a feature is docked to home or opened from Home with dock-home.',
          'Overlay mode (data-overlay=1) floats over the center when space is tight.',
          'Clausarium Home must get an equivalent work pane for tools (vault pickers, registers, …).',
        ],
      },
      sessionRail: {
        class: 'srl',
        testid: 'srail',
        host: 'Inside ws-insp on Home (insp-home / srail-slot) — right side stays occupied even when inspector panes are closed',
        sections: ['Environment (schedule switch)', 'Context (facts/tools bar)', 'Connections', 'History / sessions'],
        testids: {
          toggle: 'srail-toggle', switch: 'srail-switch', neu: 'srail-new',
          env: 'srail-env', compact: 'srail-compact',
        },
        behaviours: [
          'On Home, the right chrome shows Session rail by default (not empty).',
          'Inspector pane icons still sit in ws-insp-icons; picking a pane opens props/agent under or beside the session rail.',
          'Coloured folder / tool icons (p6i) in the rail rows.',
          'Clausarium Home must ship a Session (or Assist-history) rail in the same right host — not a blank gutter.',
        ],
      },
      clausariumParity: 'Home = always-visible left rail + work pane (hpane) + right session/inspector host. Do not strip side chrome on Home.',
    },
    // Full Settings page — structure after Orca (MIT, stablyai/orca @153d6d0); Solvarium code only (NOTICE-ai-capabilities.md).
    settings: {
      id: 'settings-page',
      pattern: 'Orca settings shell (read for pattern only; no Orca code copied)',
      notice: 'NOTICE-ai-capabilities.md',
      upstream: { name: 'Orca', repo: 'https://github.com/stablyai/orca', pin: '153d6d0', rule: 'Copy behaviour + IA, never paste Orca source' },
      sources: [
        'app/src/views/settings/SettingsTab.jsx',
        'app/src/views/settings/model.js',
        'app/src/views/settings/open.js',
        'app/src/views/settings/parts.jsx',
        'app/src/views/settings/settings.css',
        'app/src/views/settings/aiPages.jsx',
        'app/src/views/settings/providers.jsx',
        'app/src/views/settings/setupPages.jsx',
        'app/src/views/settings/UpdatesPage.jsx',
        'app/src/views/settings/UpdatePopup.jsx',
        'app/src/i18n/ws/settings.js',
        'docs/requirements/chat-shell.settings-rows.md',
      ],
      route: {
        hash: '#tab=settings',
        legacyAlias: '#tab=models → AI Provider Accounts (accounts) or handed-over AIC section',
        openApi: 'openSettings(app, page, detail?) → setState({ tab:"settings" }) + CustomEvent solv:settings-open',
        event: 'solv:settings-open',
        storageKeys: { page: 'airl.settings.page', aicSection: 'airl.aic.sec' },
        back: 'settings-back returns to last non-settings tab in navHistory (home if none)',
      },
      chrome: {
        host: { class: 's-win', testid: 'settings-page' },
        layout: 'left nav column + right main column (full page, not a dialog)',
        nav: {
          class: 's-nav',
          back: { testid: 'settings-back', class: 's-back' },
          search: {
            testid: 'settings-search',
            keys: 'Ctrl+F / Cmd+F focuses search while Settings is open',
            escape: 'clears query',
            index: 'ROWS in model.js (title + description + keywords + page title)',
            results: { testid: 'settings-results', highlight: 'data-srow + .s-hl scroll into view' },
            nomatch: 'settings-nomatch',
          },
          list: { testid: 'aic-nav', item: 'settings-nav-<pageId> (legacy Models ids kept for agents/accounts/orch/bench/solvers)' },
          badges: ['optional', 'new', 'beta'],
          updateDot: { testid: 'settings-update-dot', when: 'updateDecision().dot' },
        },
        main: {
          class: 's-main',
          testid: 'models-tab',
          scopeBar: { testid: 'settings-scope', default: 'Personal' },
          pageWrap: { testid: 'settings-p-<pageId>' },
          widePages: ['accounts', 'agents', 'orch'],
          ownHeadPages: ['lab', 'bench', 'solvers', 'ready'],
          accountsStayMounted: true,
        },
      },
      nav: {
        groups: [
          { id: 'caps', items: ['chat', 'agents', 'lab', 'accounts', 'orch'] },
          { id: 'quality', items: ['bench', 'solvers', 'ready'] },
          { id: 'setup', items: ['general', 'onboard', 'integ', 'team'] },
          { id: 'account', items: ['billing', 'updates'] },
        ],
        pageIds: ['chat', 'agents', 'lab', 'accounts', 'orch', 'bench', 'solvers', 'ready', 'general', 'onboard', 'integ', 'team', 'billing', 'updates'],
        startPage: 'startPage({ tab, aicSection, page }) — models→accounts; unknown→general',
      },
      parts: {
        source: 'app/src/views/settings/parts.jsx',
        css: 'app/src/views/settings/settings.css',
        primitives: [
          { id: 'Card', class: 's-card', note: 'section with title/desc + rows' },
          { id: 'Row', class: 's-r', attrs: 'data-srow for search highlight' },
          { id: 'Toggle', class: 's-tg', role: 'switch' },
          { id: 'Seg', class: 's-sg', role: 'radiogroup' },
          { id: 'Pill', class: 's-pl' },
          { id: 'Banner', class: 's-bn' },
          { id: 'PageHead', classes: 's-h + s-d' },
          { id: 'Ic', note: '16px stroke nav icons (ni), not shell p6i' },
        ],
      },
      entryPoints: [
        { from: 'Avatar SettingsMenu', testid: 'settings-open-page', opens: 'general' },
        { from: 'Avatar menu AI / agent rows', opens: 'agents / F173 / team hash' },
        { from: 'Update pop-up', opens: 'updates' },
        { from: 'Skill Lab / Quality cross-links', via: 'SETTINGS_OPEN detail' },
        { from: 'openSettings(app, page, detail)', where: 'any module' },
      ],
      updates: {
        model: 'updateDecision({ current, desktop, health, dismissed }) in model.js',
        desktop: 'sidecar GET /api/desktop/update → popup when newer (sticky while downloading/error/installing)',
        web: 'GET /health commit ≠ page commit → quiet Reload banner (D7), no popup',
        later: 'dismissKey stores version (desktop) or commit (web); sticky states ignore Later',
        navDot: 'settings-update-dot on Updates nav item when decision.dot',
      },
      orcaParity: {
        copy100: [
          'Full-page Settings (not only a header popover)',
          'Grouped left nav with OPTIONAL / NEW / BETA badges',
          'Ctrl+F search over every row; results group by page; pick scrolls + highlights data-srow',
          'Scope bar (Personal / …)',
          'Back to app',
          'Update card rules: popup vs web Reload banner vs nav dot (updateDecision)',
          'AI caps group: Agents PATH detect, provider accounts (key saved/not saved, never echo secret), Orchestration',
          'Card + Row primitives; one page at a time',
        ],
        solvariumOwn: [
          'Page set and ROWS are Solvarium product (scheduling, Spider, DCMA, credits, …)',
          'Accounts page stays mounted so typed keys survive nav/search',
          'Legacy #tab=models + Models-tab testids for agents/accounts/orch/bench/solvers',
          'i18n via app/src/i18n/ws/settings.js',
        ],
        agentRule: 'Clone Settings shell from ux.settings (Orca IA + behaviours). Domain pages/rows are product-specific; do not paste Orca source — follow NOTICE-ai-capabilities.md.',
      },
      acceptance: [
        '#tab=settings shows s-win / settings-page with left nav + main',
        'Ctrl+F focuses settings-search; typing filters nav; Escape clears',
        'Search hit click opens page and highlights [data-srow=…]',
        'settings-back leaves Settings to prior tab',
        'openSettings(app,"orch") lands on Orchestration with nav current',
        '#tab=models opens accounts (or LEGACY_SECTION handoff)',
        'Update available → nav dot; desktop newer → popup; web new commit → Reload banner',
        'Provider keys never re-displayed after save (saved / not saved only)',
      ],
      clausariumParity: 'Copy Settings shell 100% from ux.settings (route, nav groups shape, search, Card/Row, openSettings event, updateDecision). Replace page bodies/ROWS with Clausarium domains; keep Orca-pattern chrome.',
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
      {
        name: 'Open from left favourites',
        steps: [
          'Click ws-fav-* under Navigator (Favs.runItem)',
          'tab:* → setState({ tab }) only; no left panel',
          'win/lk → if nav.open then close nav (navAside); wsOpen(id, props, "dock-left")',
          'Second click on active fav closes dock; restores nav only when left dock empties and navAside was set',
          'Ctrl/Cmd+click → wsOpen float (no dock-left)',
        ],
      },
      { name: 'Toggle Navigator (left panel)', steps: ['Rail nav slot OR View menu OR Alt+1', 'act { do:panel, sec:nav }', 'Opens U03 WBS/OBS/views/recent — never favourite feature UI'] },
      { name: 'Inspect selection', steps: ['Select activity on Gantt/grid', 'Activity context ribbon appears', 'Right pane props/why OR bottom pred/succ/assign', 'Ctrl+Alt+P opens props'] },
      { name: 'Toggle chrome', steps: ['View menu: nav / insp / bottom / status', 'F5 maximise UI', 'Rail nav slot toggles left navigator; favourites stay in the rail'] },
      { name: 'Calculate / level', steps: ['Schedule ribbon calc cluster OR Calc menu', 'act { do:calc, cmd:cpm|level|peaks|costs }', 'Shortcuts F9 / Ctrl+F9 / Ctrl+F8 / F8'] },
      {
        name: 'Open Settings (Orca-pattern page)',
        steps: [
          'Avatar SettingsMenu → All settings… OR openSettings(app, page) OR #tab=settings',
          'CustomEvent solv:settings-open { page, …detail }',
          'Full page s-win: left grouped nav + Ctrl+F search + Card/Row body',
          'Back via settings-back → prior tab; updates via updateDecision (popup / Reload banner / nav dot)',
        ],
      },
    ],
    actVocabulary: [
      { do: 'tab', args: 'tab', where: 'header / ribbon screens / favourites tab:*' },
      { do: 'sub', args: 'tab, sub', where: 'analysis sub-screens' },
      { do: 'open', args: 'id, props?', where: 'features (rail/ribbon/palette); favourites use open+dock-left' },
      { do: 'panel', args: 'sec: nav|insp|bottom', where: 'View menu / rail' },
      { do: 'pane', args: 'k', where: 'right inspector pane' },
      { do: 'calc', args: 'cmd', where: 'Calc menu / ribbon' },
      { do: 'cmd', args: 'id', where: 'ribbon commands' },
      { do: 'gantt-view', args: 'view', where: 'Schedule display' },
      { do: 'dock', args: 'zone, key', where: 'window dock menu; favourites force zone=left' },
      { do: 'home', args: '', where: 'Projects home' },
      { do: 'guided', args: 'land?', where: 'Analyse Guided review' },
      { do: 'generate', args: '', where: 'Schedule Generate / Model' },
    ],
    clausariumNotes: [
      'Read ux.clausarium (not only ux.left): Clausarium Navigator is dedicated but main-pane-scoped — not Solvarium WBS/OBS.',
      'Favourite click = open that main pane + auto-appear its Navigator (favourite navigation). Do not use Solvarium dock-left for Clausarium favs.',
      'Cross-pane: a Navigator catalog for main X may stay usable while working on main Y (navScope pin / cross-open).',
      'If fav icons do nothing, wire setTab(main)+navOpen+navScope=main. If nav "changes with what opened", that is correct when main/navScope changed — wrong only if feature UI replaced the nav host.',
      'Right inspector stays selection chrome for the active main; independent of favourite navigation.',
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
        description: 'Left navigator dock (U03): fixed tabs WBS / OBS / views / recent. Mutual exclusion with left-docked favourites — see ux.left.',
        favourites: {
          testid: 'ws-favs',
          note: 'Favourite icons live under the Navigator rail slot; click docks features left (not into this nav dock).',
        },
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
        description: 'Right inspector dock (U04): filters, display, props, why, notes, agent, loading, tags, expect. Independent of left favourites — see ux.right.',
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
        description: 'Left icon rail: Navigator (+ favourites strip under it) + category/All features + pins (Alt+1..9). Favourites detail in ux.left.favourites.',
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
      'Agents: start with plugins/solvarium/PARITY-QUICKSTART.md. LEFT NAV (hard): plugins/solvarium/LEFT-NAV.md then ux.clausarium only — ignore ux.left.navigator.',
      'Then copy100 chrome: ux.alwaysVisible + ux.windows + ux.right + ux.home + ux.settings.',
      'Settings: read ux.settings (Orca-pattern full page). Clone shell + search + updates; swap page bodies for the product. NOTICE-ai-capabilities.md — no Orca source paste.',
      'Solvarium favs → dock-left. Clausarium main-pane favs → openFavouriteNav / setTab+navOpen+navScope. FAIL if Clausarium ships WBS NavBody or fav→dock-left+navAside.',
      'Read navigation.flows + actVocabulary + clausariumNotes (+ ux.clausarium.acceptance).',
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
    uxRegions: ['top', 'left', 'right', 'bottom', 'windows', 'home', 'settings', 'alwaysVisible', 'clausarium'],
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

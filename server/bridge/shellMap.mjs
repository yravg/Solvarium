// Workspace shell atlas: rail, menu bar, ribbon, left/right/bottom panels, docks, UX behaviours,
// navigation model, and every feature with reach paths — for copying Solvarium chrome into other apps.
// Built from the same pure modules the app uses. Live captures belong under docs/reference/solvarium-latest/.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GROUPS, BAR_GROUPS, MAIN_TABS, LAB_TABS, HOME, mappingTable, GROUP_ALIAS, GO_KEYS } from '../../app/src/workspace/logic/headerNav.js';
import { GROUP_IDS, CALC, buildMenuBar, toolbarModel, dockItems } from '../../app/src/workspace/logic/menuBar.ts';
import {
  CAT_GROUP, CONTEXT_GROUP, MODEL, MODEL_TOOLS, MODEL_BARS,
  ribbonModel, fuseStrip, assureFlow,
} from '../../app/src/workspace/logic/ribbon.ts';
import {
  NAV_TABS, INSP_PANES, INSP_TABS, BOTTOM_TABS, DEFAULTS, NAV_W, INSP_W, BOTTOM_MIN, PANE_W, INSP_KEYS,
  DENSITIES, NAV_MODES, SNAPS, SNAP_PX, PANE_FOLD,
} from '../../app/src/workspace/logic/panels.js';
import { NAV_KEY, SYSTEM_KEYS, RAIL_MAX, railItems, catKey } from '../../app/src/workspace/logic/rail.ts';
import { ZONES, DOCK_DEFAULT, DOCK_MIN, MAIN_MIN, DOCK_FOLDED, MIN_W, MIN_H, HOME_MIN, HOME_MAX_SHARE } from '../../app/src/workspace/logic/dock.js';
import { CATEGORIES } from '../../app/src/workspace/registry.js';
import { AREAS } from '../../app/src/analysis/context.ts';
import { SEEDS, derive } from '../../app/src/workspace/logic/themes.ts';
import { LEFT_TEMPLATES, QUICK_TEMPLATES, SPIDER_STRIP } from '../../app/src/workspace/logic/favs.ts';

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
  for (const f of readdirSync(FEATURES_DIR).filter(n => /^[FU]\d{2,3}\.[jt]s$/.test(n))) {
    const text = readFileSync(join(FEATURES_DIR, f), 'utf8');
    const id = f.replace(/\.[jt]s$/, '');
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
      warningForClones: 'Clausarium: Favourite (#3) copies ux.left.favourites 100% (dock-left, keep main). Navigation body content is NOT Solvarium WBS — use N<n> catalogs (LEFT-NAV.md / ux.clausarium.threeConcepts). Do not confuse Favourite with Navigation Favourite.',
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
    // Clausarium left pane — THREE concepts. Read plugins/solvarium/LEFT-NAV.md first.
    // Favourite (#3) = Solvarium 100% dock-left. Navigation Favourite (#2) is Clausarium-only. Do not merge them.
    clausarium: {
      id: 'clausarium-left',
      product: 'Clausarium',
      agentDoc: 'plugins/solvarium/LEFT-NAV.md',
      readFirst: true,
      mockup: 'http://…/mockups/favourites-options.html — Option B = Favourite (Solvarium); Option A is NOT Favourite',
      eli5: 'Three things: (1) Navigation N<n> follows main page C<n> when you change main via menu/ribbon. (2) Navigation Favourite opens another screen\'s Navigation from anywhere (Clausarium-only). (3) Favourite keeps the main page and opens a simplified screen as ws-dock.left — identical to Solvarium Favs.runItem.',
      coding: {
        mainPage: 'C<n> (e.g. C73)',
        navigation: 'N<n> for the same n (e.g. main C73 → Navigation body N73)',
        rule: 'Pair codes always. Changing main C updates Navigation to matching N unless a Navigation Favourite / pin holds another N.',
      },
      threeConcepts: {
        navigation: {
          id: 'navigation',
          code: 'N<n>',
          pairsWith: 'C<n>',
          host: 'ws-nav',
          followsMain: true,
          when: 'User changes main via menu bar, ribbon, main rail pin, Back/Forward, deep link',
          effect: 'activeMain=C<n>; navScope=N<n>; nav body = catalog for that screen (tree/list, not full editor)',
          solvarium: 'Same host role; Solvarium body is fixed WBS/OBS/views/recent — Clausarium body is the screen catalog instead',
        },
        navigationFavourite: {
          id: 'navigation-favourite',
          clausariumOnly: true,
          meaning: 'Shortcut to open Navigation N<m> (another screen\'s nav catalog) from any main page',
          host: 'still ws-nav (never ws-dock.left)',
          effect: 'navOpen=true; navScope=N<m>; main may stay C<n> (cross-pane) or follow product rule',
          notFavourite: 'Do not implement this as ★ Favourite dock-left',
          note: 'Solvarium has no Navigation Favourite — do not look for it in ux.left',
        },
        favourite: {
          id: 'favourite',
          copySolvarium: '100%',
          atlas: 'ux.left.favourites',
          source: 'app/src/workspace/shell/Favs.jsx runItem',
          meaning: 'Rail ★ strip: simplified version of a screen as a left dock window',
          keepMainPage: true,
          onClick: [
            'Main page stays (C<n> unchanged) — except rare tab:* items that only switch tab',
            'wsOpen(id, props, "dock-left") — blue dock window with title / C-number / FavStar / Float / Close',
            'If Navigation was open → steps aside (navAside) so dock gets the left width',
            'Second click on active fav closes that dock tab; empty dock may restore nav',
          ],
          mockupOption: 'B',
          doNot: [
            'Do not change main page on ★ Favourite click',
            'Do not treat Favourite as "jump to screen + swap Navigation" (that was a mistaken Option A)',
          ],
        },
      },
      sources: [
        'plugins/solvarium/LEFT-NAV.md',
        'yravgSolvarium app/src/workspace/shell/Favs.jsx (Favourite = dock-left)',
        'Clausarium screen numbers C<n> + Navigation N<n> pairing',
      ],
      vsSolvarium: [
        { topic: 'Favourite (★ strip)', solvarium: 'wsOpen dock-left; keep main; nav steps aside', clausarium: 'SAME — copy 100%' },
        { topic: 'Navigation body', solvarium: 'Fixed WBS/OBS/views/recent', clausarium: 'N<n> catalog for screen C<n>' },
        { topic: 'Navigation Favourite', solvarium: 'does not exist', clausarium: 'open N<m> from any main (ws-nav host)' },
        { topic: 'Wide left', solvarium: 'ws-nav XOR ws-dock.left XOR ws-favpane', clausarium: 'same mutex idea: Navigation host vs Favourite dock' },
      ],
      rule: {
        summary: 'Separate Navigation (follows C→N), Navigation Favourite (Clausarium-only N from anywhere), and Favourite (Solvarium dock-left, keep main). Never merge Favourite with Navigation Favourite.',
        doNot: [
          'Do not make ★ Favourite change the main page.',
          'Do not implement Favourite as setTab + auto-appear Navigation (wrong Option A).',
          'Do not put Favourite windows inside the Navigation host body.',
          'Do not require Solvarium WBS/OBS/views/recent as Clausarium Navigation body.',
          'Do not unmount ws-rail2 when Navigation folds.',
          'Do not invent a fourth left mode that morphs nav into dock content.',
        ],
      },
      traps: [
        {
          id: 'fav-as-main-jump',
          symptom: '★ Favourite click switches main page (Option A)',
          cause: 'Confused Favourite with Navigation / Navigation Favourite',
          fix: 'Favourite = dock-left, keep main (Option B / Solvarium runItem).',
        },
        {
          id: 'merged-nav-and-fav',
          symptom: 'One left panel that sometimes is tree and sometimes is docked screen with no clear rule',
          cause: 'Did not separate threeConcepts',
          fix: 'Navigation always ws-nav + N<code>; Favourite always ws-dock.left.',
        },
        {
          id: 'no-n-codes',
          symptom: 'Navigation body not tied to main screen number',
          cause: 'No C<n>/N<n> pairing',
          fix: 'Main C73 ⇒ Navigation N73; follow on every main change.',
        },
        {
          id: 'ported-wbs-navbody',
          symptom: 'ws-nav shows WBS / Sections / Views / Recent tabs',
          cause: 'Copied Solvarium NavBody content into Clausarium',
          fix: 'Use N<n> screen catalogs; keep host chrome if useful.',
        },
        {
          id: 'navfav-as-dock',
          symptom: 'Navigation Favourite opens a dock-left window',
          cause: 'Used Favourite path for Navigation Favourite',
          fix: 'Navigation Favourite fills ws-nav with N<m>; Favourite uses dock-left.',
        },
      ],
      stateMachine: {
        fields: {
          activeMain: 'C<n> — center main page',
          navOpen: 'boolean — Navigation host visible',
          navScope: 'N<n> catalog id; default N(activeMain); may be N<m> when Navigation Favourite / pin',
          leftDock: 'ws-dock.left keys from Favourite opens (Solvarium WindowHost)',
        },
        events: [
          { event: 'main.change(C<n>)', via: 'menu|ribbon|pin|history', effect: 'activeMain=C<n>; navScope=N<n> (unless nav pinned to other N)' },
          { event: 'rail.navToggle', effect: 'navOpen = !navOpen' },
          { event: 'navigationFavourite.open(N<m>)', effect: 'navOpen=true; navScope=N<m>; main unchanged unless product says follow' },
          { event: 'favourite.click(screen)', effect: 'keep activeMain; wsOpen(screen,"dock-left"); nav may step aside' },
          { event: 'favourite.clickActiveAgain', effect: 'close that dock tab; maybe restore nav' },
        ],
      },
      navigationFavouriteApi: {
        pure: 'openNavigationFavourite(Ncode) → { navOpen:true, navScope:Ncode }',
        note: 'Clausarium-only. Not Solvarium Favs.runItem. Not ★ Favourite.',
      },
      favouriteApi: {
        copyFrom: 'ux.left.favourites + Favs.runItem',
        effect: 'keepMain + dock-left + navAside',
        note: 'Identical to Solvarium. Mockup Option B.',
      },
      navigator: {
        host: 'dedicated',
        class: 'ws-nav',
        testid: 'cv-nav | shell-nav | nav-panel',
        codePattern: 'N<n>',
        contentScopedByMain: true,
        contentFixed: false,
        fill: 'N<n> catalog for active main C<n>; or N<m> from Navigation Favourite / pin',
        forbiddenAsFavourite: true,
        catalogExamples: [
          { main: 'C36 COP Register', nav: 'N36 COP tree' },
          { main: 'C1 Letters', nav: 'N1 Letters tree' },
          { main: 'C7 Contract Vault', nav: 'N7 Contract tree' },
        ],
        behaviours: [
          'Host always Navigation (ws-nav).',
          'Default: main C<n> ⇒ body N<n>.',
          'Navigation Favourite / pin may show N<m> while main is still C<n>.',
          'Never morph host into a Favourite dock window.',
        ],
      },
      favourites: {
        id: 'favourite-dock-left',
        class: 'ws-favs',
        testid: 'ws-favs',
        meaning: 'Solvarium Favourite: simplified screen in left dock; main page stays.',
        copySolvarium: true,
        onClick: [
          'Keep main page C<n>.',
          'wsOpen(id, props, "dock-left").',
          'If nav open → navAside (steps aside).',
          'Active fav again → close that dock tab.',
        ],
        autoAppear: null,
        behaviours: [
          '★ strip stays in the rail.',
          'Favourite ≠ Navigation Favourite.',
          'Ctrl/Cmd+click may float (Solvarium parity).',
        ],
      },
      componentSplit: [
        { id: 'Rail', owns: 'nav toggle + ★ Favourites + pins', never: 'main editor' },
        { id: 'Navigation', owns: 'ws-nav + N<code> body', never: 'Favourite dock windows' },
        { id: 'NavigationFavourite', owns: 'chooser/list to open N<m>', never: 'dock-left' },
        { id: 'Favourite', owns: 'ws-dock.left simplified screens', never: 'replace Navigation host' },
        { id: 'MainPane', owns: 'C<code> center screen' },
        { id: 'RightInsp', owns: 'selection chrome', independent: true },
      ],
      acceptance: [
        'Main C73 via menu → Navigation shows N73.',
        'Switch main C73→C1 → Navigation becomes N1.',
        '★ Favourite click → main still C73; ws-dock.left opens that screen; nav may step aside.',
        'Second click same Favourite closes that dock tab.',
        'Navigation Favourite (if present) opens N<m> in ws-nav — not as dock-left.',
        'Left rail visible when Navigation folded.',
      ],
      parityWithSolvarium: {
        copy100: [
          'Favourite ★ strip → dock-left keep main (ux.left.favourites / Favs.runItem)',
          'ux.alwaysVisible — left + right icon rails never unmount',
          'ux.windows + ux.left.leftDock — dock chrome',
          'ux.right.chrome — inspector',
          'ux.home.workPane + ux.home.sessionRail',
          'ux.settings — Orca-pattern Settings',
          'ux.bottom — bottom dock',
          'Coloured icons (p6i)',
        ],
        differOnly: [
          'Navigation body = N<n> screen catalog (not Solvarium WBS/OBS/views/recent)',
          'Navigation Favourite exists (Clausarium-only)',
          'Settings page bodies / ROWS = Clausarium domains',
        ],
        agentRule: 'Read LEFT-NAV.md + RIGHT-PANE.md. Favourite = Solvarium Option B (dock-left). Navigation = C→N. Screen Inspector = C→R. Navigation Favourite ≠ Favourite. Then copy100 chrome from alwaysVisible/windows/right/home/settings.',
      },
    },
    right: {
      id: 'inspector',
      agentDoc: 'plugins/solvarium/RIGHT-PANE.md',
      readFirst: true,
      description: 'Right inspector dock (U04): always-on icon rail + optional open column. Independent of left Navigation / Favourite. See RIGHT-PANE.md for Screen Inspector R<n>, Session rail, vs ws-dock.right.',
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
      eli5: 'Right side always shows a thin icon rail. Opening a pane (or Screen Inspector R<n>) fills the column; closing hides the column but never the rail. Home adds Session rail in the same host. Feature windows that dock right use ws-dock.right — a different surface.',
      coding: {
        mainPage: 'C<n>',
        screenInspector: 'R<n> for the same n (Clausarium screen-owned right panel)',
        rule: 'Main C73 ⇒ default Screen Inspector R73 when the screen declares insp. Icon-rail panes may override until the screen changes.',
      },
      threeConcepts: {
        inspectorChrome: {
          id: 'inspector-chrome',
          copySolvarium: '100%',
          surface: 'ws-insp + ws-insp-icons',
          meaning: 'Always-visible icon rail; open column with tabbed/side, insp-split, hide without unmounting rail',
        },
        screenInspector: {
          id: 'screen-inspector',
          code: 'R<n>',
          pairsWith: 'C<n>',
          clausarium: 'Screen registers sp.insp / insp-tab-screen; follows main like N follows C on the left',
          solvarium: 'No R-codes — fixed pane set; pane *content* follows selection',
          meaning: 'That main page\'s own right support panel (details/graph/links/…), not Navigation, not a second main editor',
        },
        inspectorPanes: {
          id: 'inspector-panes',
          solvariumIds: [...INSP_PANES],
          clausariumExampleIds: ['details', 'graph', 'links', 'tables', 'attention', 'clocks', 'project'],
          meaning: 'Icon-rail pane bodies. Copy chrome; pane ids/content may be product-domain',
        },
        sessionRail: {
          id: 'session-rail',
          atlas: 'ux.home.sessionRail',
          when: 'Home only',
          meaning: 'srail inside right host; icons remain; panes open under/beside session',
        },
        rightDock: {
          id: 'right-dock',
          surface: 'ws-dock.right',
          atlas: 'ux.windows',
          meaning: 'WindowHost feature windows docked right — NOT the Inspector host',
          notInspector: true,
        },
      },
      rule: {
        summary: 'Right pane is selection/context chrome for the main screen — not a mirror of left favourites or Navigation trees. Opening a left Favourite must not swap right-pane identity. Keep Inspector chrome separate from ws-dock.right.',
        doNot: [
          'Do not reuse left-favourite icons as the right inspector rail.',
          'Do not close the right inspector when Navigator steps aside for a favourite.',
          'Do not put WBS/OBS or N<code> Navigation trees on the right.',
          'Do not unmount ws-insp-icons when the open column closes.',
          'Do not implement Favourite or feature tools by replacing the Inspector host.',
          'Do not leave Home without Session rail in the right host.',
        ],
      },
      traps: [
        {
          id: 'empty-right-when-closed',
          symptom: 'No icons when inspector "closed"',
          cause: 'Unmounted ws-insp-icons',
          fix: 'Always render icon rail (ws-insp-closed still has icons).',
        },
        {
          id: 'nav-tree-on-right',
          symptom: 'COP/Letters Navigation tree on the right',
          cause: 'Confused N<code> with R<code>',
          fix: 'Trees left (N); Screen Inspector / panes right (R).',
        },
        {
          id: 'no-session-rail',
          symptom: 'Home right gutter blank',
          cause: 'Skipped ux.home.sessionRail',
          fix: 'Ship srail in insp-home on Home.',
        },
        {
          id: 'merged-dock-and-insp',
          symptom: 'Feature windows replace icon rail',
          cause: 'Treated ws-dock.right as Inspector',
          fix: 'Inspector = U04 chrome; dock-right = WindowHost zone.',
        },
        {
          id: 'no-r-follow',
          symptom: 'Right body stuck after main screen change',
          cause: 'No C→R pairing for Screen Inspector',
          fix: 'Main C<n> ⇒ default R<n> when screen declares insp.',
        },
      ],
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
            { testid: 'insp-tab-screen', role: 'Clausarium Screen Inspector R<n> toggle' },
          ],
        },
        openColumn: {
          class: 'ws-insp-col',
          tabsMode: { class: 'ws-dtabs', tabTestid: 'insp-dtab-<k>', default: true },
          pane: { class: 'ws-insp-pane', testid: 'insp-pane-<k>', header: 'ws-pan-hd', body: 'ws-insp-body' },
          screenPane: { testid: 'insp-pane-screen', note: 'Clausarium R<n> body when screen owns insp' },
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
        'Home: Session rail heads the right host (insp-home); pane pick may set homeOn so panes show under/beside session.',
        'Clausarium: Screen Inspector R<n> (insp-tab-screen) is default when the screen declares insp; icon panes override until screen change.',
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
      acceptance: [
        'ws-insp-icons visible with ws-insp-closed',
        'insp-split resizes; close body keeps icon rail',
        'Home shows srail in right host',
        'Left Favourite dock-left does not replace right icon rail',
        'Clausarium: main C<n> with screen insp → R<n> (insp-pane-screen) by default',
        'ws-dock.right is separate from Inspector',
      ],
      clausariumParity: 'Copy inspector chrome 100% (icon rail, coloured icons, tabs/side mode, insp-split, hide/close, Home session rail). Add Screen Inspector R<n> pairing with main C<n>. Pane body ids may be Clausarium-domain. Do not put Navigation trees on the right. Right dock windows stay on ws-dock.right.',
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
        'app/src/views/SessionRail.tsx',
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
        'app/src/i18n/ws/settings.json',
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
          'i18n via app/src/i18n/ws/settings.json',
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
      'THREE concepts — LEFT-NAV.md / ux.clausarium.threeConcepts: Navigation (C→N), Navigation Favourite (Clausarium-only), Favourite (Solvarium dock-left 100%).',
      'Favourite ★ = keep main + wsOpen(…,"dock-left") + navAside. Mockup Option B. NOT setTab + swap nav.',
      'Navigation follows main: open C73 ⇒ show N73. Menu/ribbon main change updates N.',
      'Navigation Favourite opens N<m> in ws-nav from any main — not a Favourite dock window. Solvarium has no Navigation Favourite.',
      'Right inspector stays selection chrome for the active main; independent of Favourite dock.',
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
      'Agents: PARITY-QUICKSTART.md + LEFT-NAV.md + RIGHT-PANE.md.',
      'Left: Navigation C→N, Navigation Favourite, Favourite=dock-left. Right: insp chrome, Screen Inspector R<n>, session rail, ws-dock.right≠insp.',
      'Then copy100: ux.alwaysVisible + ux.windows + ux.right + ux.home + ux.settings (Orca). NOTICE-ai-capabilities.md — no Orca paste.',
      'FAIL: ★ Favourite jumps main; NavFav as dock-left; empty right when closed; Navigation tree on the right; no Home srail.',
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

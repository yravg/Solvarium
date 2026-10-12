// docs-svg part: utility screens U01-U12 and the application shell (header, tabs, KPI strip, footer, Projects, Dashboard, Rail, help, theming, i18n).
// Every entry cites the source it was written from. Pictures use only the host CSS classes (box hot solid off warn dot ln acc ring scan, text m l b a w s mono).
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const an = (A, s) => (A ? s : '');
const R = (x, y, w, h, c = 'box', rx = 8, k = '') => `<rect class="${c}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"${k ? '>' + k + '</rect>' : '/>'}`;
const C = (x, y, r, c = 'box', k = '') => `<circle class="${c}" cx="${x}" cy="${y}" r="${r}"${k ? '>' + k + '</circle>' : '/>'}`;
const T = (x, y, t, c = '') => `<text x="${x}" y="${y}" class="${c}">${esc(t)}</text>`;
const L = (x1, y1, x2, y2, c = 'ln') => `<line class="${c}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
const AR = (x1, y, x2) => `<path class="ln" d="M${x1},${y} L${x2 - 6},${y}" marker-end="url(#ah)"/>`;
const S = (H, label, inner) => `<svg class="viz" viewBox="0 0 640 ${H}" role="img" aria-label="${esc(label)}"><defs><marker id="ah" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="var(--mute)"/></marker></defs>${inner}</svg>`;
// animate attr from a to b and back; the element itself carries the END value, so the static picture is the finished state
const mv = (A, attr, a, b, dur = '4s', begin = '0s') => an(A, `<animate attributeName="${attr}" values="${a};${b};${b};${a}" keyTimes="0;.4;.9;1" dur="${dur}" begin="${begin}" repeatCount="indefinite"/>`);
const pls = (A, vals = '.5;1;.5', dur = '2s') => an(A, `<animate attributeName="opacity" values="${vals}" dur="${dur}" repeatCount="indefinite"/>`);
const dm = (A, path, dur = '3s', begin = '0s') => an(A, `<circle class="dot" r="4"><animateMotion dur="${dur}" begin="${begin}" repeatCount="indefinite" path="${path}"/></circle>`);
const key = (x, y, t, w = 64, c = 'box') => R(x, y, w, 24, c, 6) + T(x + w / 2, y + 16, t, 'mono');

export const AREA = {
  id: 'ws-u-shell',
  title: 'Utility screens and application shell',
  blurb: 'The twelve utility screens U01-U12 (Project Window, windows and layouts, rail, inspector, bottom panel, quick access, drag and drop, side-by-side, presets, header, activity centre, discoverability) and the shell around every screen: header, ribbon, KPI strip, status bar, Projects, Dashboard, help, theming and language.',
};

export const FEATURES = [
  // ------------------------------------------------------------------ U01
  {
    id: 'ws-u-shell-u01-project-window', name: 'U01 Project Window', kind: 'screen',
    summary: 'One searchable list of every screen, in ten categories, opened with F2.',
    detail: 'The Project Window lists every screen of the catalog in the ten registry categories (Plan, Resources, Cost and materials, Risk and probability, Control and progress, Compare and report, Exchange, Automation, Workspace and settings, Help and tests). Open it with F2 or Ctrl+Alt+U (Ctrl+Shift+P opens the command palette), from the Projects tab button, or from the header. Typing in the search box ranks the entries and highlights the matched letters; Enter opens the first hit and Esc clears the box. A click opens the screen as a floating window, Shift+click as a tab in the current group, Ctrl+click docked on the right. A screen that is not built yet shows "Planned"; a screen the role may not open stays visible, greyed, with the reason in its tooltip. A filter row (All, Available, New, Gated, Planned) shows the counts and the footer totals them. Tested by test:ws-w1 (listing, search ranking, role gating) and test:ws-w1-ui.',
    source: 'app/src/workspace/windows/U01Window.jsx, app/src/workspace/logic/projectWindow.js, app/src/workspace/features/U01.js, app/src/workspace/catalog.js',
    pic: (A) => S(150, 'Search for layout lists three screens and Enter opens the first',
      R(16, 14, 236, 30, 'box') + T(30, 34, 'search: layout', 'l mono') +
      R(16, 52, 236, 26, 'hot', 8, pls(A)) + T(28, 69, 'U02  Windows and layouts', 'l') +
      R(16, 84, 236, 26, 'box') + T(28, 101, 'U10  Header layout', 'l') +
      R(16, 116, 236, 26, 'box') + T(28, 133, 'U09  Workspace presets', 'l') +
      AR(258, 65, 338) + dm(A, 'M258,65 L332,65', '2.4s') +
      R(344, 30, 280, 94, 'box') + T(484, 56, 'Enter opens the first hit', 'b') + T(484, 80, 'click = floating window', 'm') + T(484, 98, 'Shift = tab, Ctrl = dock right', 'm')),
  },
  {
    id: 'ws-u-shell-u01-health-role', name: 'U01 health strip and role preview', kind: 'ui',
    summary: 'Project code, version, data date, calculation stamp, saved state, warnings and role in one strip.',
    detail: 'The top strip of the Project Window answers "where am I" before you open anything: project code and name, the open version chip (or "no version" for an unsaved dataset), the data date or the project start, the calculation stamp (which engine and options produced the numbers on screen), a saved / unsaved dot with the number of unsaved edits, the count of warnings and errors from the Problems feed, and your role. Below the search box, Preview as lets you switch between Viewer, Planner and Admin to see which entries that role could open; a note says you are only previewing and your own role is unchanged. The preview changes the gating shown in the list, never your rights. Source of the numbers: wsShellInfo, unsavedEdits and problemsOf (the same feeds the status bar reads).',
    source: 'app/src/workspace/windows/U01Window.jsx, app/src/workspace/shell/problemsFeed.js, app/src/workspace/registry.js (ROLES)',
    pic: (A) => S(130, 'Health strip chips and a role preview switch',
      R(16, 14, 608, 34, 'box') + T(60, 36, 'SP-01', 'b') + R(100, 22, 70, 18, 'hot', 9) + T(135, 35, 'Update 3', 'm') + T(236, 36, 'Data date 14 Oct', 'm') +
      R(322, 22, 8, 18, 'solid', 4, pls(A, '1;.3;1', '1.6s')) + T(386, 36, 'unsaved - 2 edits', 'm') + T(486, 36, '3 warnings', 'm') + T(578, 36, 'Planner', 'b') +
      T(60, 78, 'Preview as', 'm') + R(110, 62, 70, 26, 'box') + T(145, 79, 'Viewer', 'm') + R(186, 62, 78, 26, 'hot') + T(225, 79, 'Planner', 'b') + R(270, 62, 66, 26, 'box') + T(303, 79, 'Admin', 'm') +
      T(480, 79, 'gating changes, your role does not', 'm') +
      R(110, 98, 226, 22, 'off', 6) + T(223, 113, 'Viewer preview: some entries greyed', 'm')),
  },
  {
    id: 'ws-u-shell-u01-favourites-pin', name: 'U01 favourites, recent and rail pins', kind: 'ui',
    summary: 'Star a screen, reopen the last eight, drag an entry onto the left rail to pin it.',
    detail: 'Each described entry has a star: starred screens appear as chips in the Favourites strip, and Space on a focused entry toggles the star. The Recent strip keeps the last eight screens you opened (RECENT_MAX = 8). Any entry can be dragged onto the left rail: the rail shows a drop slot and the screen is pinned there (up to 16 pins, user-ordered, stored per user in localStorage under airl.ws.pins.v1). Favourites and recent are remembered per window through the workspace prefs store; chips of screens that are not openable are disabled with their reason. Pins are the same list the rail, the quick pins and the workspace presets use.',
    source: 'app/src/workspace/windows/U01Window.jsx, app/src/workspace/logic/pins.js, app/src/workspace/logic/projectWindow.js (toggleFav, RECENT_MAX)',
    pic: (A) => S(140, 'An entry dragged from the Project Window onto the left rail becomes a pin',
      R(16, 14, 40, 112, 'box', 8) + T(36, 36, 'Rail', 'm') + R(24, 70, 24, 24, 'hot', 6, pls(A)) + T(36, 112, 'pinned', 'm') +
      R(110, 22, 220, 28, 'box') + T(122, 41, 'U05  Bottom panel', 'l') + C(312, 36, 7, 'solid') +
      R(110, 62, 220, 28, 'box') + T(122, 81, 'U11  Activity centre', 'l') + C(312, 76, 7, 'off') +
      T(220, 118, 'drag the row onto the rail', 'm') +
      R(380, 22, 244, 28, 'box') + T(502, 41, 'Favourites: star toggles', 'm') + R(380, 62, 244, 28, 'box') + T(502, 81, 'Recent: last 8 opened', 'm') +
      dm(A, 'M220,36 L120,80 L36,82', '3.4s')),
  },
  // ------------------------------------------------------------------ U02
  {
    id: 'ws-u-shell-u02-windows-layouts', name: 'U02 Windows and layouts', kind: 'screen',
    summary: 'List of open windows plus named layouts you can save, restore, delete and reset.',
    detail: 'U02 shows every open window with its id and where it sits (floating, docked left / right / bottom, maximised, minimised, "tab 2 of 3"), with Focus and Close buttons. Below it you name the current arrangement and Save it; the saved layouts are listed with date and window count, each with Restore and Delete. Layouts are stored per user and project. Reset to default returns to the standard arrangement, and the note says the layout is saved automatically as you work. The window manager itself (dock zones, groups, tabs, z-order) is the pure reducer in logic/dock.js, driven by node tests; the same actions are available from the View menu and the command palette. Tested by test:ws-w1 and test:ws-w1-ui.',
    source: 'app/src/workspace/windows/U02Window.jsx, app/src/workspace/logic/dock.js, app/src/workspace/logic/layouts.js, app/src/state/wsWindows.js',
    pic: (A) => S(150, 'Save the current arrangement as a named layout, then restore it',
      R(16, 14, 200, 120, 'box') + T(116, 34, 'Open windows', 'm') +
      R(28, 44, 176, 22, 'hot', 6, pls(A)) + T(40, 60, 'U05  docked bottom', 'l') + R(28, 72, 176, 22, 'box', 6) + T(40, 88, 'U03  floating', 'l') + R(28, 100, 176, 22, 'box', 6) + T(40, 116, 'U04  tab 2 of 3', 'l') +
      AR(224, 70, 300) + dm(A, 'M224,70 L296,70', '2.6s') +
      R(306, 14, 318, 120, 'box') + T(465, 34, 'Layouts (per user and project)', 'm') + R(318, 44, 294, 26, 'hot') + T(330, 62, 'Review  -  3 windows', 'l') + R(318, 78, 294, 26, 'box') + T(330, 96, 'Planning  -  2 windows', 'l') + T(465, 124, 'Save, Restore, Delete, Reset', 'm')),
  },
  {
    id: 'ws-u-shell-u02-window-keys', name: 'Window keyboard path', kind: 'ui',
    summary: 'Every window drag has a keyboard alternative: move, focus, maximise, switch views.',
    detail: 'U02 ends with the keyboard table that makes the docking system usable without a mouse: Alt+Shift+Arrows move the focused window or snap it to a dock zone, Ctrl+Alt+1..9 focus the n-th window, Alt+Shift+Enter maximises, Esc closes or cancels, F2 and Ctrl+Alt+U open the Project Window, Ctrl+Shift+P opens the command palette, F6 and Ctrl+F6 (or Shift+F6) cycle the main views, and a middle click on a tab closes it. A note says pop-out into a separate browser window is a later step. The table is static text in U02Window.jsx; the matching commands live in the command registry so they also appear in the shortcut overlay.',
    source: 'app/src/workspace/windows/U02Window.jsx, app/src/workspace/logic/commands.js, app/src/workspace/logic/keys.js',
    pic: (A) => S(130, 'Alt Shift Right arrow moves a floating window to the right dock zone',
      key(16, 20, 'Alt+Shift', 96) + key(120, 20, 'Right', 60) +
      R(16, 62, 360, 56, 'box') + R(256, 72, 110, 36, 'hot', 6, mv(A, 'x', 34, 256)) + T(311, 94, 'window', 'm') +
      R(246, 62, 130, 56, 'off', 6) + T(190, 56, 'right dock zone', 'm') +
      T(500, 40, 'Ctrl+Alt+1..9 focus', 'm') + T(500, 70, 'Alt+Shift+Enter maximise', 'm') + T(500, 100, 'F6 next main view', 'm')),
  },
  // ------------------------------------------------------------------ U03
  {
    id: 'ws-u-shell-u03-left-rail', name: 'U03 Left rail', kind: 'ui',
    summary: 'Icon rail with the Navigator, one slot per category flyout, pinned screens and badges.',
    detail: 'The left rail is a strip of icon slots: the Navigator, one slot per registry category (a click opens a flyout listing the screens of that category, one line each with its shortcut, description in the tooltip, and the Project Window at the end), and your pinned screens. Alt+1..9 jump to the n-th slot. Slots are reordered by dragging or with Alt+Shift+Up/Down, and a context menu offers Hide and Unpin. Badges show warnings, over-allocation and unsaved work. Dropping a Project Window entry on the rail pins it. The rail model is logic/rail.js and the pin store logic/pins.js; the rail is hidden in focus mode. Tested by test:ws-w2 (rail model) and test:ws-w1 (pins).',
    source: 'app/src/workspace/shell/LeftRail.jsx, app/src/workspace/shell/Flyout.jsx, app/src/workspace/logic/rail.js, app/src/workspace/logic/pins.js',
    pic: (A) => S(150, 'Click a rail slot to open the flyout of its category',
      R(16, 12, 44, 126, 'box', 8) + R(24, 22, 28, 22, 'box', 6) + R(24, 50, 28, 22, 'hot', 6, pls(A)) + R(24, 78, 28, 22, 'box', 6) + C(46, 52, 6, 'warn') + T(38, 126, 'Alt+1..9', 'm') +
      AR(64, 61, 108) + R(114, 18, 250, 112, 'box') + T(239, 38, 'Flyout: one category', 'm') + R(126, 48, 226, 24, 'hot') + T(138, 64, 'Windows and layouts', 'l') + R(126, 78, 226, 24, 'box') + T(138, 94, 'Left rail and navigator', 'l') +
      T(500, 62, 'badge: warnings, overload,', 'm') + T(500, 80, 'unsaved work', 'm') + T(500, 112, 'drag or Alt+Shift+Up/Down', 'm')),
  },
  {
    id: 'ws-u-shell-u03-navigator', name: 'U03 Navigator (WBS, OBS, Views, Recent)', kind: 'ui',
    summary: 'A tree of the structure with counts and critical dots; click selects, filters and jumps.',
    detail: 'The Navigator has four tabs: WBS and OBS (the structure trees with activity counts and a dot on branches that hold critical activities), Views (saved Gantt layouts) and Recent (screens and activities you visited). Selecting a node selects its activities in the main view and can filter the table to them (navFilters). The panel is docked on the left (Alt+1) and remembers its open state, tab and width per user in the panels store; U03 as a window is the same component (NavBody) floated or docked elsewhere. The tree model is logic/navTree.js and handles the level cut-off of the selector bar.',
    source: 'app/src/workspace/shell/NavBody.jsx, app/src/workspace/shell/NavPanel.jsx, app/src/workspace/windows/U03Window.jsx, app/src/workspace/logic/navTree.js, app/src/workspace/logic/navFilters.js',
    pic: (A) => S(150, 'Navigator tabs and a WBS tree with a selected branch',
      R(16, 12, 300, 28, 'box') + R(20, 15, 56, 22, 'hot', 6) + T(48, 31, 'WBS', 'b') + T(110, 31, 'OBS', 'm') + T(170, 31, 'Views', 'm') + T(250, 31, 'Recent', 'm') +
      R(16, 46, 300, 92, 'box') + T(34, 66, '1 Site works  (24)', 'l') + C(290, 62, 5, 'warn') + R(24, 74, 284, 24, 'hot', 6, pls(A)) + T(48, 90, '1.2 Foundations  (11)', 'l') + C(290, 86, 5, 'warn') + T(48, 114, '1.3 Services  (7)', 'l') + C(290, 110, 5, 'off') +
      AR(324, 86, 400) + dm(A, 'M324,86 L396,86', '2.4s') + R(406, 46, 218, 92, 'box') + T(515, 72, 'Gantt shows 11 rows', 'b') + T(515, 96, 'filtered to the branch', 'm') + T(515, 118, 'red dot = critical inside', 'm')),
  },
  // ------------------------------------------------------------------ U04
  {
    id: 'ws-u-shell-u04-inspector', name: 'U04 Context inspector', kind: 'ui',
    summary: 'Right panel that follows the selection: properties, Why?, notes, agent, loading, tags, expectations.',
    detail: 'The inspector is docked on the right (Alt+I) and follows what you select. Its tabs are Properties (with inline quick edits), Why? (the trace of what drives the selected activity\'s dates), Notes, Agent, Loading (resource loading), Tags and Expectations; Ctrl+Alt+P, W, N, A, L open the first five directly. A panel remembers its tab per main view (a different tab on Gantt than on Data). Quick edits go through the same commit path as the Data tab, so each is one undo step. U04 as a window is the same body torn off with its own tab strip. Tested by test:ws-w2 (panel store, inspector feed) and test:ws-whytrace for the Why? trace.',
    source: 'app/src/workspace/shell/InspectorBody.jsx, app/src/workspace/shell/InspectorPanel.jsx, app/src/workspace/windows/U04Window.jsx, app/src/workspace/logic/panels.js (INSP_TABS, INSP_KEYS), app/src/workspace/logic/whyTrace.js',
    pic: (A) => S(150, 'Selecting an activity fills the inspector with its properties',
      R(16, 14, 250, 122, 'box') + R(28, 26, 226, 22, 'box', 6) + R(28, 54, 226, 22, 'hot', 6, pls(A)) + T(40, 70, 'A14  Bulk excavation', 'l') + R(28, 82, 226, 22, 'box', 6) + T(141, 124, 'main view: Gantt', 'm') +
      AR(272, 75, 346) + dm(A, 'M272,75 L342,75', '2.4s') +
      R(352, 14, 272, 122, 'box') + T(380, 34, 'Props', 'b') + T(436, 34, 'Why?', 'm') + T(486, 34, 'Notes', 'm') + T(540, 34, 'Agent', 'm') + L(362, 42, 614, 42) + T(488, 66, 'Duration 12 d   Float 0', 'm') + T(488, 92, 'Quick edit: one undo step', 'm') + T(488, 118, 'Alt+I toggles the panel', 'm')),
  },
  // ------------------------------------------------------------------ U05
  {
    id: 'ws-u-shell-u05-bottom-panel', name: 'U05 Bottom panel', kind: 'ui',
    summary: 'Twelve tabs under the main view: activity details, problems, logbook, report, EVA, console, notes.',
    detail: 'The bottom dock (Ctrl+J) has twelve tabs: Predecessors, Successors, Assignments, General and Status follow the selected activity (the P6 "Activity Details" strip), while Problems, Log (undo and logbook), Calculation report, Resources, EVA, Console and Notes describe the whole project. The Problems tab lists warnings and errors and clicking one selects the activity; the Console runs the same commands as the command line; the report tab shows what the last calculation did. Like the inspector it remembers the tab per main view and the same body opens as window U05. The data comes from the shared feeds (problemsFeed, inspectorFeed, runs). Tested by test:ws-w2.',
    source: 'app/src/workspace/shell/BottomBody.jsx, app/src/workspace/shell/BottomPanel.jsx, app/src/workspace/windows/U05Window.jsx, app/src/workspace/logic/panels.js (BOTTOM_TABS)',
    pic: (A) => S(140, 'The bottom panel docks under the main view and switches tabs',
      R(16, 12, 608, 52, 'box') + T(320, 44, 'main view (Gantt)', 'm') +
      R(16, 72, 608, 60, 'box') + R(24, 78, 70, 22, 'box', 6) + R(98, 78, 78, 22, 'hot', 6, pls(A)) + R(180, 78, 70, 22, 'box', 6) + R(254, 78, 70, 22, 'box', 6) +
      T(59, 94, 'Pred', 'm') + T(137, 94, 'Problems', 'b') + T(215, 94, 'Log', 'm') + T(289, 94, 'Report', 'm') + T(520, 94, '+ 8 more tabs', 'm') + T(320, 122, 'Ctrl+J shows or hides it', 'm')),
  },
  // ------------------------------------------------------------------ U06
  {
    id: 'ws-u-shell-u06-mini-toolbar', name: 'U06 Mini toolbar over a selection', kind: 'ui',
    summary: 'Link, Unlink, Assign, Duration, Delay and Filter appear above the selected rows.',
    detail: 'When rows are selected in the Gantt, a floating toolbar sits above them and follows scrolling: Link, Unlink, Assign, Duration, Delay and Filter to selection. Every button runs the same command as the menu and the key (one commit path, one undo step). Assign previews the resource peak after the assignment before you commit; Duration and Delay take a number. The toolbar can be switched off in the Quick access window (U06), which holds the switches. Pure helpers: logic/selectionOps.js (sumDuration, assignPreview, addLink). Tested by test:ws-w3 and test:ws-w3-ui.',
    source: 'app/src/workspace/quick/MiniToolbar.jsx, app/src/workspace/logic/selectionOps.js, app/src/workspace/windows/U06Window.jsx',
    pic: (A) => S(130, 'Two rows selected and a mini toolbar above them',
      R(150, 14, 340, 30, 'hot', 15, pls(A, '.7;1;.7')) + T(188, 34, 'Link', 'm') + T(238, 34, 'Assign', 'm') + T(298, 34, 'Duration', 'm') + T(356, 34, 'Delay', 'm') + T(430, 34, 'Filter', 'm') +
      R(150, 54, 340, 26, 'hot', 6) + T(162, 71, 'A14  Bulk excavation', 'l') + R(150, 84, 340, 26, 'hot', 6) + T(162, 101, 'A15  Backfill', 'l') + R(150, 114, 340, 14, 'box', 6) +
      T(80, 90, '2 selected', 'm') + T(560, 90, 'one undo step each', 'm')),
  },
  {
    id: 'ws-u-shell-u06-context-menu', name: 'U06 Uniform context menus and "What is this?"', kind: 'ui',
    summary: 'Right-click or Shift+F10 gives the same grouped menu everywhere, ending with help.',
    detail: 'Context menus come from one component: grouped items with shortcut hints, greyed items that show the reason they cannot run, arrow-key navigation, Enter to run, Esc to close, and clamping so the menu stays inside the window. Shift+F10 opens the menu for the focused row. Screens add their own items with registerContextMenu(scope, items) (scope is a window id, a CSS selector, or any); every menu ends with the common group, which has "What is this?" (the F1 help card for the thing under the pointer) and, on a window, the window actions. The ribbon\'s Menus dropdown uses the same component with nested submenus. Source of the contract: logic/tips.js and logic/contextMenu.js.',
    source: 'app/src/workspace/quick/ContextMenu.jsx, app/src/workspace/logic/tips.js, app/src/workspace/logic/contextMenu.js, app/src/workspace/quick/menuApi.js',
    pic: (A) => S(150, 'A context menu with a greyed item and the What is this entry',
      R(60, 22, 220, 28, 'hot') + T(72, 41, 'A14  Bulk excavation', 'l') + C(250, 64, 5, 'dot') +
      R(250, 40, 220, 100, 'box') + T(262, 62, 'Link to...        Ctrl+L', 'l') + T(262, 84, 'Delete rows', 'l') + R(256, 92, 208, 18, 'off', 4) + T(262, 106, 'Paste (nothing copied)', 'l') + L(256, 114, 464, 114) +
      R(256, 118, 208, 20, 'hot', 4, pls(A)) + T(262, 132, 'What is this?        F1', 'l') + T(560, 90, 'Shift+F10', 'mono') + T(560, 110, 'same menu everywhere', 'm')),
  },
  {
    id: 'ws-u-shell-u06-goto-find', name: 'U06 Go to and Find', kind: 'cmd',
    summary: 'Ctrl+G jumps to an activity, F7 or Ctrl+F finds text, F3 steps to the next hit.',
    detail: 'Go to (Ctrl+G) opens a small box where you type an activity id or name and jump to it in the current view. Find (F7 or Ctrl+F) searches activity text and shows a hit count; F3 goes to the next hit. Both are commands in the registry, so they also appear in the command palette (Ctrl+K) and the shortcut overlay, and both are disabled with a reason when no project is open. The Quick access window offers buttons for both and lists their current key bindings, which come from the user keymap, so a rebinding shows there. Components: GoTo.jsx, FindBar.jsx.',
    source: 'app/src/workspace/quick/GoTo.jsx, app/src/workspace/quick/FindBar.jsx, app/src/workspace/logic/commands.js (goto, find, find-next)',
    pic: (A) => S(130, 'Ctrl G opens a box, typing an id jumps to the row',
      key(16, 18, 'Ctrl+G', 72) + AR(94, 30, 150) + R(156, 14, 190, 32, 'box') + T(170, 35, 'A14', 'l mono') + R(204, 20, 2, 20, 'solid', 1, an(A, '<animate attributeName="opacity" values="1;0;1" dur="1s" repeatCount="indefinite"/>')) +
      AR(352, 30, 420) + R(426, 14, 198, 32, 'hot', 8, pls(A)) + T(525, 35, 'row A14 selected', 'b') +
      key(16, 74, 'F7', 48) + T(160, 91, '7 hits', 'm') + key(210, 74, 'F3', 48) + T(330, 91, 'next hit', 'm') + L(16, 114, 624, 114)),
  },
  {
    id: 'ws-u-shell-u06-quick-strip', name: 'U06 Quick strip: history, breadcrumb, selection sum', kind: 'ui',
    summary: 'Back / forward, a Project > Version > WBS > Activity trail and a sum of the selected rows.',
    detail: 'A 40 px strip under the header holds Back and Forward (Alt+Left, Alt+Right; right-click lists the history), the breadcrumb Project > Version > WBS > Activity, the selection sum chip and the Gantt tool row. The version and scenario carets open one schedule menu; WBS and Activity carets list their siblings so you can hop sideways. The sum chip shows the count and total working duration of the selection and ends the trail so it never pushes the right-hand actions. The Quick access window (U06) shows the same history as a clickable list (newest first, twelve rows), the selection sum, and switches for the strip and the mini toolbar. The strip is hidden in focus mode.',
    source: 'app/src/workspace/quick/QuickStrip.jsx, app/src/workspace/quick/QuickAccess.jsx, app/src/workspace/windows/U06Window.jsx, app/src/workspace/logic/selectionOps.js (sumDuration)',
    pic: (A) => S(120, 'Back and forward arrows, a breadcrumb and a selection sum chip',
      R(16, 30, 40, 30, 'box', 8) + T(36, 50, '<', 'b') + R(62, 30, 40, 30, 'box', 8) + T(82, 50, '>', 'b') +
      R(114, 30, 366, 30, 'box', 15) + T(140, 50, 'SP-01', 'm') + T(198, 50, 'Update 3', 'm') + T(266, 50, 'Foundations', 'm') + R(330, 34, 140, 22, 'hot', 11, pls(A)) + T(400, 50, 'A14 Bulk exc.', 'b') +
      R(490, 30, 134, 30, 'solid', 15) + T(557, 50, '3 acts, 31 wd', 'w') + T(320, 96, 'Alt+Left / Alt+Right, right-click lists the history', 'm')),
  },
  // ------------------------------------------------------------------ U07
  {
    id: 'ws-u-shell-u07-file-drop', name: 'U07 Drop a schedule file', kind: 'io',
    summary: 'Drop an .xer, .xml, .json, .xlsx or .sm anywhere on the window; the format is named at once.',
    detail: 'Dragging a file over the app shows a full-window drop overlay. On drop the format is recognised from the name and the first bytes (the same sniffer the import uses, io/readSchedule.js detectFormat): .xer P6, .xml P6 or MS Project, .json Spider, .xlsx / .xlsm Excel, .sm PSPLIB. The format is named immediately ("name: P6 XER. Reading it for the preview") and the import preview opens. A viewer role gets a forbidden drop with the reason "a schedule file cannot be imported". The U07 window has a drop zone and a Choose a file button for the same path, and the keyboard alternative is the Import command (Ctrl+Shift+O). Tested by test:ws-w3 (detectFormat cases) and test:ws-w3-ui.',
    source: 'app/src/workspace/quick/DndLayer.jsx, app/src/workspace/logic/dnd.js (detectFormat), app/src/io/readSchedule.js, app/src/workspace/windows/U07Window.jsx',
    pic: (A) => S(130, 'A file dragged onto the window is named by its format and opens the import preview',
      R(16, 38, 120, 52, 'box') + T(76, 68, 'plan.xer', 'mono') + AR(142, 64, 240) + dm(A, 'M142,64 L236,64', '2.6s') +
      R(246, 16, 220, 98, 'hot', 10, pls(A, '.6;1;.6')) + T(356, 52, 'Drop a schedule file', 'b') + T(356, 76, 'P6 XER recognised', 'm') + T(356, 98, 'import preview opens', 'm') +
      R(486, 38, 138, 52, 'off', 8) + T(555, 60, 'Viewer role:', 'm') + T(555, 78, 'drop refused', 'm')),
  },
  {
    id: 'ws-u-shell-u07-resource-chip', name: 'U07 Resource chip onto an activity', kind: 'ui',
    summary: 'Drag a resource chip onto a row; the tooltip shows the new peak before you drop.',
    detail: 'The U07 window lists the project resources as chips with a units-per-day box and the resource capacity. Drag a chip onto an activity row of the Gantt: the row lights up and the tooltip reads "Crane +1 on A14: peak 2 to 3 of 3" (and "(over capacity)" in warning style when it exceeds the cap) before you let go. Dropping assigns the resource with those units; click or Enter on a chip assigns it to the selected rows instead (the keyboard path, also the Assign button of the mini toolbar). Refused with a reason: a phase row cannot take a resource, a milestone carries no crew, a viewer cannot drop. One drop is one undo step. Logic: logic/dnd.js, logic/selectionOps.js assignPreview.',
    source: 'app/src/workspace/windows/U07Window.jsx, app/src/workspace/quick/DndLayer.jsx, app/src/workspace/logic/dnd.js, app/src/workspace/logic/selectionOps.js (assignPreview)',
    pic: (A) => S(130, 'A resource chip dragged onto a row shows the new peak in a tooltip',
      R(16, 40, 110, 32, 'solid', 16, mv(A, 'x', 16, 16)) + T(71, 61, 'Crane x1', 'w') +
      R(220, 22, 220, 28, 'box') + T(232, 41, 'A13  Formwork', 'l') + R(220, 58, 220, 28, 'hot', 8, pls(A)) + T(232, 77, 'A14  Bulk excavation', 'l') + R(220, 94, 220, 28, 'box') + T(232, 113, 'A15  Backfill', 'l') +
      AR(132, 56, 214) + dm(A, 'M132,56 L212,72', '2.6s') + R(452, 52, 172, 40, 'off', 8) + T(538, 70, 'peak 2 to 3 of 3', 'm') + T(538, 85, 'before you drop', 'm')),
  },
  {
    id: 'ws-u-shell-u07-row-reorder', name: 'U07 Re-order and re-parent rows', kind: 'ui',
    summary: 'Drag Gantt rows; an insertion line shows where they land, a phase row takes them in.',
    detail: 'Rows of the Gantt table are draggable. While dragging, an insertion line shows "Insert before / after A15"; dropping on a phase row moves the rows into that phase ("Move into phase 1.2"). A row cannot be dropped on itself, and the drop target must be a row. The dragged rows also travel as the text "#A14", so dropping them into the Agent composer inserts a mention. Keyboard alternative: Ctrl+Shift+Up and Ctrl+Shift+Down move the selected rows. The whole drop is one commit, therefore one undo step, and Esc cancels. Switch: "Drag rows of the Gantt table" in U07.',
    source: 'app/src/workspace/quick/DndLayer.jsx, app/src/workspace/logic/dnd.js, app/src/workspace/logic/commands.js (row-up, row-down), app/src/workspace/logic/appOps.js (moveRowsBy)',
    pic: (A) => S(140, 'A dragged row lands at an insertion line between two rows',
      R(120, 14, 400, 26, 'box') + T(132, 32, 'A13  Formwork', 'l') + L(120, 50, 520, 50, 'acc') + R(120, 60, 400, 26, 'box') + T(132, 78, 'A15  Backfill', 'l') + R(120, 96, 400, 26, 'hot', 8, mv(A, 'y', 60, 96)) + T(132, 114, 'A14  Bulk excavation (moving)', 'l') +
      T(572, 40, 'Insert before A15', 'm') + T(572, 100, 'Ctrl+Shift+Up/Down', 'm')),
  },
  {
    id: 'ws-u-shell-u07-bar-edge', name: 'U07 Bar edge changes the duration', kind: 'ui',
    summary: 'Drag the strip at the right end of a bar; the tooltip shows the new duration and finish.',
    detail: 'Pointing at a Gantt bar reveals a thin strip at its right end. Dragging it changes the duration on the working-day grid and the tooltip shows "A14: 12 wd to 15 wd (finish +3 wd, now 41 wd)" while you drag. The edit reuses selectionOps.setDuration and the engine calendars, so it is identical to typing the duration, and it is one undo step. The keyboard alternative is the Duration button of the mini toolbar. Milestones and phases are not given an edge. Switch: "Bar edge and link handles on hover" in U07.',
    source: 'app/src/workspace/quick/DndLayer.jsx, app/src/workspace/logic/dnd.js, app/src/workspace/logic/selectionOps.js',
    pic: (A) => S(120, 'The right edge of a bar is dragged to lengthen it',
      L(40, 90, 600, 90) + R(60, 40, 230, 30, 'hot', 8, mv(A, 'width', 160, 230)) + R(284, 36, 8, 38, 'solid', 3, mv(A, 'x', 214, 284)) +
      T(175, 60, 'A14  12 wd', 'm') + R(300, 14, 220, 20, 'off', 6) + T(410, 29, '12 wd to 15 wd (finish +3)', 'm') + T(320, 112, 'one undo step', 'm')),
  },
  {
    id: 'ws-u-shell-u07-link-handle', name: 'U07 Link handle between two bars', kind: 'ui',
    summary: 'Drag the round handle to another bar to link; Shift makes SS, Alt FF, both SF.',
    detail: 'Hovering a bar shows a round link handle. Dragging it to another bar creates a link; the tooltip names the pair and the type ("A14 to A15 (FS); Shift SS, Alt FF, both SF"). The default type is finish-to-start, Shift gives start-to-start, Alt finish-to-finish, Shift and Alt together start-to-finish. A link that would close a loop is refused and the tooltip says why ("A15 to A14 refused: ..."). The keyboard alternative is Ctrl+L on two selected rows (command link-selected). The change is one commit and one undo step; the CPM is re-solved by the app as for any link edit.',
    source: 'app/src/workspace/quick/DndLayer.jsx, app/src/workspace/logic/dnd.js, app/src/workspace/logic/selectionOps.js (addLink), app/src/workspace/logic/commands.js (link-selected)',
    pic: (A) => S(130, 'A link handle dragged from one bar to another makes a finish to start link',
      R(30, 20, 200, 28, 'box') + T(130, 39, 'A14', 'm') + C(238, 34, 6, 'solid') + R(330, 76, 240, 28, 'box') + T(450, 95, 'A15', 'm') +
      `<path class="acc" d="M244,34 C300,34 290,90 324,90" marker-end="url(#ah)"/>` + dm(A, 'M244,34 C300,34 290,90 324,90', '2.6s') +
      T(130, 100, 'Shift SS, Alt FF', 'm') + T(130, 118, 'both SF; loops refused', 'm') + T(500, 36, 'FS by default', 'b')),
  },
  {
    id: 'ws-u-shell-u07-mention-drop', name: 'U07 Activity into the Agent as a mention', kind: 'ui',
    summary: 'Drag rows into the Agent composer to insert #mentions.',
    detail: 'Dragged Gantt rows carry their ids as text ("#A14"). Dropping them on the Agent composer inserts the mention pills (the composer serialises them as #Token or #"Multi word"), so the agent request is scoped to exactly those activities: "Insert the mention #A14 #A15". The same drag works from the U07 window explanation card. The agent itself is documented with the agent area; this entry is only the drag target. Switch: Drag rows of the Gantt table must be on.',
    source: 'app/src/workspace/quick/DndLayer.jsx, app/src/views/MentionInput.jsx, app/src/agent/mentions.js',
    pic: (A) => S(120, 'Two rows dragged into the Agent composer become mention pills',
      R(16, 22, 200, 28, 'hot', 8, pls(A)) + T(28, 41, 'A14  Bulk excavation', 'l') + R(16, 56, 200, 28, 'hot', 8) + T(28, 75, 'A15  Backfill', 'l') +
      AR(224, 62, 300) + dm(A, 'M224,62 L296,62', '2.4s') +
      R(306, 30, 318, 56, 'box') + T(322, 52, 'Make', 'l') + R(358, 38, 54, 24, 'solid', 12) + T(385, 54, '#A14', 'w') + R(418, 38, 54, 24, 'solid', 12) + T(445, 54, '#A15', 'w') + T(480, 52, '3 d longer', 'l') + T(465, 104, 'Agent composer', 'm')),
  },
  // ------------------------------------------------------------------ U08
  {
    id: 'ws-u-shell-u08-doc-tabs', name: 'U08 Document tabs', kind: 'ui',
    summary: 'Tabs above the workspace for every open project and version, with unsaved dots and a context menu.',
    detail: 'The open version is always a tab. Each tab shows the project, the version, its data date, the calculation profile (day grid, Spider or P6) and a dot when it has unsaved edits. Clicking another tab switches the live version; with unsaved edits you are first asked to Save version and switch, Discard and switch, or Cancel. A right-click (or the menu key) offers Open beside current, Duplicate as scenario, Pin as baseline, Close, Close others and Reveal in Projects. Tabs for deleted versions are pruned automatically. Dragging a tab onto the left or right half of the workspace opens it beside the current one in the side-by-side window. Tested by test:ws-w3 (docTabs model).',
    source: 'app/src/workspace/quick/DocTabs.jsx, app/src/workspace/logic/docTabs.js',
    pic: (A) => S(130, 'Version tabs with an unsaved dot and a switch prompt',
      R(16, 14, 150, 30, 'hot', 8) + T(80, 34, 'SP-01 Update 3', 'b') + C(150, 29, 4, 'warn', pls(A, '1;.3;1', '1.4s')) + R(172, 14, 150, 30, 'box', 8) + T(247, 34, 'SP-01 Update 2', 'm') + R(328, 14, 150, 30, 'box', 8) + T(403, 34, 'SP-02 Update 1', 'm') +
      R(60, 58, 330, 62, 'box') + T(225, 80, 'Unsaved changes in Update 3', 'b') + R(72, 90, 130, 22, 'solid', 6) + T(137, 105, 'Save and switch', 'w') + R(208, 90, 100, 22, 'box', 6) + T(258, 105, 'Discard', 'm') + R(314, 90, 68, 22, 'box', 6) + T(348, 105, 'Cancel', 'm') +
      T(520, 90, 'right-click: beside,', 'm') + T(520, 108, 'baseline, close others', 'm')),
  },
  {
    id: 'ws-u-shell-u08-side-by-side', name: 'U08 Side-by-side versions', kind: 'screen',
    summary: 'Two versions read-only on one time axis with difference markers, change count and finish delta.',
    detail: 'The window opens in the centre dock and replaces the main view ("Main view" brings it back). It shows two versions or projects read-only beside each other: a header strip per pane (project, version, data date, finish), difference markers on bars that moved (with the finish delta in days), a change count, and the finish delta in working days. Scrolling and selection are linked, each with its own switch (Link scroll, Link selection). Panes can be swapped. Activities missing from one side are marked "not in this version" or "removed in this version". The numbers are not a second calculation: they come from the forensic comparison tools (analysis/forensics/rev.js and diff.js through logic/sideBySide.js). Reach it from the tab menu, by dropping a tab on the workspace, or from the palette.',
    source: 'app/src/workspace/windows/U08Window.jsx, app/src/workspace/logic/sideBySide.js, app/src/analysis/forensics/diff.js',
    pic: (A) => S(150, 'Two versions on one axis; a bar that moved is marked with the delta',
      R(16, 14, 296, 122, 'box') + T(164, 32, 'Update 2   finish 04 Dec', 'm') + R(30, 46, 150, 18, 'box', 4) + R(30, 74, 220, 18, 'box', 4) + R(30, 102, 180, 18, 'box', 4) +
      R(328, 14, 296, 122, 'box') + T(476, 32, 'Update 3   finish 11 Dec', 'm') + R(342, 46, 150, 18, 'box', 4) + R(342, 74, 220, 18, 'hot', 4, mv(A, 'width', 220, 262)) + R(342, 102, 180, 18, 'box', 4) +
      T(560, 88, '+7 d', 'b') + T(476, 128, '1 change, finish +5 wd', 'm')),
  },
  {
    id: 'ws-u-shell-u08-bring', name: 'U08 Differences and Bring to this version', kind: 'engine',
    summary: 'See the causes behind a finish shift and copy activities or resources across, with Undo.',
    detail: 'Under the two panes a Differences table (head "Differences (finish +5 wd)") lists the matched activities whose dates moved, with start and finish shifts in working days on the current calendar, a critical flag and the Cause (activities whose duration changed); activities that only the reference version has are listed as only-in-reference. Bring to this version copies selected activities, or a resource, from the other version into the open one. It builds a plan that goes through the one commit path (api.commit), so it is never a silent write into the open project, shows "(Undo available)" and is one undo step. Missing resources the brought activities need are detected first (missingResources). Tested by test:ws-u08-bring (sideDiff, bringActivities, bringResource, missingResources).',
    source: 'app/src/workspace/logic/versionBring.js, app/src/workspace/windows/U08Window.jsx, app/scripts/test-ws-u08-bring.mjs',
    pic: (A) => S(130, 'A row in the differences table is brought across and can be undone',
      R(16, 16, 380, 98, 'box') + T(206, 34, 'Differences (finish +5 wd)', 'm') + R(28, 42, 356, 24, 'hot', 6, pls(A)) + T(40, 59, 'A22  Pour slab   +5 wd   cause: duration', 'l') + R(28, 72, 356, 24, 'box', 6) + T(40, 89, 'A31  Curing   +0 wd', 'l') +
      AR(402, 54, 466) + dm(A, 'M402,54 L460,54', '2.2s') + R(472, 28, 152, 50, 'solid', 10) + T(548, 50, 'Bring to this', 'w') + T(548, 66, 'version', 'w') + T(548, 100, 'one undo step', 'm')),
  },
  // ------------------------------------------------------------------ U09
  {
    id: 'ws-u-shell-u09-role-presets', name: 'U09 Workspace presets by role', kind: 'screen',
    summary: 'One click arranges rail, docked windows and default view for Planner, Scheduler, Cost, Risk, Manager or Viewer.',
    detail: 'Six built-in presets are cards with a layout thumbnail: Planner (opens on the Gantt, rail pins F01 F15 F03 F21 F36, activity properties docked right, a bottom window), Scheduler (Gantt in resource mode, resource and levelling screens), Cost controller (Time-Cost view), Risk analyst (Risk view), Manager (opens on the Dashboard, no docked windows) and Viewer (read-only, locked layout). Preview lists what would change (rail items, docked windows, default view, locked or free) and the screens not built in this version, which are skipped and named. Apply is one undo step and never closes a window: windows the preset does not use are minimised to the tray. The Defaults by role table says which preset each role starts with; a viewer gets Viewer and cannot unlock the layout. Tested by test:ws-w3 (presets model).',
    source: 'app/src/workspace/windows/U09Window.jsx, app/src/workspace/logic/presets.js (PRESETS, ROLE_PRESET), app/src/workspace/shell/LayoutPresets.jsx',
    pic: (A) => S(140, 'Six preset cards; applying one changes the layout thumbnail',
      [0, 1, 2].map((i) => R(16 + i * 130, 14, 118, 52, i === 0 ? 'hot' : 'box', 8, i === 0 ? pls(A) : '') + T(75 + i * 130, 44, ['Planner', 'Scheduler', 'Cost'][i], i === 0 ? 'b' : 'm')).join('') +
      [0, 1, 2].map((i) => R(16 + i * 130, 72, 118, 28, 'box', 8) + T(75 + i * 130, 91, ['Risk', 'Manager', 'Viewer'][i], 'm')).join('') +
      R(420, 14, 204, 86, 'box') + T(522, 36, 'Preview', 'm') + T(522, 58, 'rail pins, docked windows', 'm') + T(522, 76, 'default view', 'm') + T(320, 126, 'one undo step, no window is closed', 'm')),
  },
  {
    id: 'ws-u-shell-u09-custom-presets', name: 'U09 My presets and layout lock', kind: 'ui',
    summary: 'Customize a built-in preset, save the current arrangement as your own, lock the layout.',
    detail: 'Customize copies a built-in preset into My presets ("Copied into My presets as ..."); Save current as preset snapshots the open windows, their layout, the pins and the view under a name you type. User presets are per user and can be deleted; Reset preset returns to the role default and "Use my role default" re-applies it. Lock the layout stops windows from being dragged or docked (presets can carry the lock; the Viewer preset does). A viewer cannot change the lock. Presets are plain data in the same layout format as U02 layouts (logic/layouts.js), so a preset saved here can also be seen as a saved layout there.',
    source: 'app/src/workspace/windows/U09Window.jsx, app/src/workspace/logic/presets.js, app/src/workspace/logic/presetOps.js, app/src/workspace/logic/layouts.js',
    pic: (A) => S(130, 'Save the current arrangement as My preset and lock the layout',
      R(16, 22, 230, 36, 'box') + T(131, 45, 'Name for this workspace', 'm') + R(256, 22, 150, 36, 'solid', 8) + T(331, 45, 'Save as preset', 'w') +
      R(16, 72, 390, 40, 'hot', 8, pls(A)) + T(211, 96, 'My presets: Review layout (from Planner)', 'b') +
      R(430, 22, 194, 36, 'box') + T(527, 45, 'Lock the layout', 'm') + R(442, 66, 170, 46, 'off', 8) + T(527, 94, 'locked: no dragging', 'm')),
  },
  {
    id: 'ws-u-shell-u09-focus-mode', name: 'U09 Focus mode', kind: 'cmd',
    summary: 'Ctrl+Alt+F or F11 hides the chrome; Esc brings it back.',
    detail: 'Focus mode removes everything around the main view: the quick strip and the panels are hidden so the Gantt (or any view) gets the full window. Enter it with F11 or Ctrl+Alt+F, or the Focus mode button of U09; Esc leaves it. It is the command focus-mode in the registry, so it is also in the palette and the shortcut overlay. Focus mode only changes what is shown: no window is closed and no data changes. Entry point for presentations. Tested by test:ws-w3-ui.',
    source: 'app/src/workspace/windows/U09Window.jsx, app/src/workspace/logic/commands.js (focus-mode), app/src/workspace/logic/quick.js',
    pic: (A) => S(130, 'Focus mode shrinks the header and panels so the Gantt fills the window',
      R(16, 14, 280, 102, 'box') + R(22, 20, 268, 14, 'box', 4) + R(22, 40, 50, 70, 'box', 4) + R(78, 40, 212, 70, 'hot', 4) + T(184, 80, 'main view', 'm') +
      AR(304, 66, 350) + key(310, 24, 'F11', 42) + R(356, 14, 268, 102, 'box') + R(362, 20, 256, 90, 'hot', 4, mv(A, 'opacity', 0.4, 1)) + T(490, 70, 'main view fills the window', 'b') + T(490, 128, 'Esc leaves', 'm')),
  },
  // ------------------------------------------------------------------ U10
  {
    id: 'ws-u-shell-u10-grouped-nav', name: 'U10 Grouped navigation', kind: 'ui',
    summary: 'Seven ribbon groups hold every screen; a breadcrumb and a More menu keep narrow windows usable.',
    detail: 'The header offers two navigation modes. Grouped (default) has seven groups: Plan (Projects, Dashboard, Data), Schedule (Gantt, Simulate), Resources (Time-Cost), Analyse (Assurance, Forensics, Drag Lab, Validation), Risk, Assist (Agent, Models, How it works) and Report. Every tab belongs to exactly one group, enforced by mappingTable (its missing list must stay empty). Projects is the home and has no group. Alt+Shift+1..7 opens a group (the last used screen of that group), and "G" then a letter opens a screen (G D Dashboard, G G Gantt, G T Data, G A Agent, G R Risk and so on). Below 1280 px wide fewer groups show and the rest fold into More (four groups at 1100 px). The breadcrumb reads Home > group > screen. Tested by test:ws-w2.',
    source: 'app/src/workspace/logic/headerNav.js, app/src/workspace/shell/Ribbon.jsx (GroupTabs), app/src/workspace/shell/HeaderNav.jsx, app/src/views/Header.jsx',
    pic: (A) => S(140, 'Seven group tabs; at a narrow width the last ones fold into More',
      ['Plan', 'Schedule', 'Resources', 'Analyse', 'Risk', 'Assist', 'Report'].map((g, i) => R(16 + i * 86, 16, 80, 30, i === 1 ? 'hot' : 'box', 8, i === 1 ? pls(A) : '') + T(56 + i * 86, 36, g, i === 1 ? 'b' : 'm')).join('') +
      T(100, 70, 'Home > Schedule > Gantt', 'm') + L(16, 82, 624, 82) +
      R(16, 94, 80, 30, 'box', 8) + T(56, 114, 'Plan', 'm') + R(100, 94, 80, 30, 'box', 8) + T(140, 114, 'Schedule', 'm') + R(184, 94, 70, 30, 'off', 8) + T(219, 114, 'More', 'm') + T(450, 114, 'narrow: 4 groups + More', 'm') + T(450, 70, 'Alt+Shift+1..7', 'mono')),
  },
  {
    id: 'ws-u-shell-u10-layout-options', name: 'U10 Layout options and ribbon presets', kind: 'ui',
    summary: 'Full, Compact and Classic presets plus navigation, density and KPI strip switches.',
    detail: 'The Layout button of the header (opening U10 does the same) opens a popover. Presets set several things at once: Full (grouped navigation, comfortable density, KPI tiles open, ribbon expanded, Fuse strip on), Compact (grouped, tight density, KPI as one line, ribbon collapsed to its tab row, peek on hover or focus) and Classic (flat tab row plus the Fuse tab strip). Below the presets: Maintain (the ribbon shows the toolbars of every group, as Primavera P6), Navigation (Tabs or Groups), Density (comfortable or compact), KPI strip (open or one line), units, the Toolbars checklist, and the "where did every tab go" table from mappingTable. Choices are stored per user in the panels store (airl.ws.panels.v1). Tested by test:ws-w2.',
    source: 'app/src/workspace/shell/HeaderNav.jsx (LayoutMenu), app/src/workspace/logic/ribbonPresets.js, app/src/workspace/logic/ribbonPref.js, app/src/workspace/logic/panels.js, app/src/workspace/features/U10.js',
    pic: (A) => S(140, 'Three layout presets change navigation, density and the KPI strip together',
      R(16, 18, 130, 40, 'hot', 8, pls(A)) + T(81, 43, 'Full', 'b') + R(152, 18, 130, 40, 'box', 8) + T(217, 43, 'Compact', 'm') + R(288, 18, 130, 40, 'box', 8) + T(353, 43, 'Classic', 'm') +
      T(81, 82, 'groups, open KPIs', 'm') + T(217, 82, 'tight, one-line KPIs', 'm') + T(353, 82, 'flat tabs, Fuse', 'm') +
      R(448, 18, 176, 100, 'box') + T(536, 42, 'Navigation', 'm') + T(536, 64, 'Density', 'm') + T(536, 86, 'KPI strip', 'm') + T(536, 108, 'Toolbars', 'm') + T(200, 120, 'stored per user', 'm')),
  },
  {
    id: 'ws-u-shell-u10-kpi-strip', name: 'KPI strip and KPI chips', kind: 'ui',
    summary: 'DUR, COST, OVERLOAD, delta CPM and FINISH, open as tiles or collapsed to one line.',
    detail: 'The KPI readouts come from one list (v.kpis) and appear in three forms. In grouped navigation they are five chips in the dark header row with short labels DUR, COST, OVERLOAD, Δ CPM and FINISH (the full label is the tooltip and accessible name). A crash scenario\'s finish is a sixth value; it moves into the FINISH tooltip. In flat navigation they are tiles; the chevron collapses them to one line (label and value each) and any tile expands them again, remembered per user. A chip whose value has a suggested action (for example "Level now" or "Optimize") carries the next-step cue and runs the action. With the Spider profile a second line shows the P6/Spider comparison value and flags a difference. Tested by test:shell (next-step picker) and test:ws-w2.',
    source: 'app/src/views/KpiStrip.jsx, app/src/workspace/shell/Ribbon.jsx (KpiChips, KSHORT), app/src/util/shell.js (pickNextAction), app/src/views/Header.jsx (kpiFive)',
    pic: (A) => S(130, 'Five KPI chips with the overload chip in warning colour and a next step cue',
      [['DUR', '227 d'], ['COST', '$1.2M'], ['OVERLOAD', '6'], ['Δ CPM', '+12 d'], ['FINISH', '11 Dec']].map((k, i) => R(16 + i * 122, 20, 114, 44, i === 2 ? 'warn' : i === 3 ? 'hot' : 'box', 10, i === 3 ? pls(A) : '') + T(73 + i * 122, 38, k[0], i === 2 ? 'w' : 'm') + T(73 + i * 122, 56, k[1], i === 2 ? 'w' : 'b')).join('') +
      T(320, 92, 'next step cue on the chip with an action', 'm') + R(220, 100, 200, 22, 'box', 11) + T(320, 116, 'one line: DUR 227 d  COST ...', 'm')),
  },
  // ------------------------------------------------------------------ U11
  {
    id: 'ws-u-shell-u11-activity-centre', name: 'U11 Activity centre', kind: 'screen',
    summary: 'The bell in the status bar: running jobs with Cancel, finished jobs with Undo, notifications, save state.',
    detail: 'The bell in the status bar carries a badge and opens a popover (a lazy chunk loaded on first open). It has a save-state strip (saved, or unsaved with the edit count, autosave every 30 s with the next one due, last backup and last export), Running jobs with a progress bar and a Cancel button (Monte Carlo, the Spider RSC drag run, optimise searches; progress shows only after 300 ms, and Cancel keeps what was done), Finished jobs (the 12 most recent) with Undo for undoable ones (level, accepted proposal, data edit), Notifications with deep links (Open report, Accept, Reject), a Do not disturb switch, and Clear all. Opening the U11 entry does the same as clicking the bell. Model: logic/activity.js (DONE_MAX 12, TOASTS_MAX 30, AUTOSAVE_S 30). Tested by test:ws-w2.',
    source: 'app/src/workspace/shell/ActivityCentre.jsx, app/src/workspace/shell/ActivityList.jsx, app/src/workspace/shell/jobStore.js, app/src/workspace/shell/toastStore.js, app/src/workspace/logic/activity.js',
    pic: (A) => S(150, 'The bell opens a popover with a running job, a finished job and notifications',
      C(40, 40, 16, 'hot', pls(A)) + T(40, 45, 'bell', 'm') + C(54, 28, 6, 'warn') + AR(62, 68, 120) +
      R(124, 12, 500, 128, 'box') + T(220, 32, 'Saved - autosave every 30 s', 'm') +
      R(140, 44, 468, 26, 'box', 6) + R(140, 44, 300, 26, 'solid', 6, mv(A, 'width', 80, 300)) + T(300, 62, 'Monte Carlo 64%', 'w') + R(548, 46, 54, 22, 'box', 6) + T(575, 61, 'Cancel', 'm') +
      R(140, 78, 468, 24, 'box', 6) + T(160, 95, 'Level done 11:04', 'l') + T(560, 95, 'Undo', 'b') + R(140, 108, 468, 24, 'box', 6) + T(160, 125, 'Do not disturb   Clear all', 'l')),
  },
  {
    id: 'ws-u-shell-u11-toasts', name: 'Toasts with Undo and Replay', kind: 'ui',
    summary: 'A short message under the header after an action, with Undo or Replay when they apply.',
    detail: 'Actions such as Level, Optimize or Accept raise a toast stack under the header (ToastStack). A toast can carry an Undo button (when an undo step exists), a Replay button for a levelled run (levelReplay animates the placement) and a close button. Messages are also recorded by the toast recorder into the Activity centre notifications, so a toast you missed is not lost; Do not disturb stops the toasts from showing while keeping the record. Plain informational toasts (noteToast) have no actions. State: toastStore.js; text and callbacks come from App.jsx chrome.toast.',
    source: 'app/src/workspace/shell/ActivityCentre.jsx (ToastStack), app/src/workspace/shell/toastStore.js, app/src/App.jsx (chrome.toast)',
    pic: (A) => S(120, 'A toast after levelling offers Undo and Replay',
      R(120, 22, 400, 44, 'hot', 22, mv(A, 'y', -10, 22)) + T(250, 49, 'Leveled: finish 227 d', 'b') + R(352, 32, 70, 24, 'box', 12) + T(387, 48, 'Undo', 'm') + R(428, 32, 80, 24, 'box', 12) + T(468, 48, 'Replay', 'm') +
      T(320, 94, 'also kept in the Activity centre', 'm')),
  },
  // ------------------------------------------------------------------ U12
  {
    id: 'ws-u-shell-u12-shortcut-overlay', name: 'U12 Shortcut overlay', kind: 'cmd',
    summary: 'Press ? to see every bound shortcut in four searchable columns.',
    detail: 'Pressing ? (a plain key, ignored while typing in a field) opens an overlay with the shortcuts in four columns by area: Navigate, Edit, Calculate and Windows. It is generated from the command registry and the user keymap, never typed by hand, so a rebound key shows correctly. A search box filters rows by label or key and shows the match count; Esc closes it; "Open the full sheet" opens the keyboard sheet screen (F28). The overlay is one of the always-on parts of U12 (quick/ShortcutOverlay.jsx) and also one of the first-steps checklist items ("looked at the shortcuts"). Tested by test:ws-w3 (overlayColumns).',
    source: 'app/src/workspace/quick/ShortcutOverlay.jsx, app/src/workspace/logic/commands.js (overlayColumns, shortcut-overlay), app/src/workspace/logic/keys.js',
    pic: (A) => S(140, 'The question mark key opens four columns of shortcuts with a search box',
      key(16, 16, '?', 36) + AR(58, 28, 100) + R(106, 10, 518, 124, 'box') + R(118, 18, 180, 22, 'hot', 6, pls(A)) + T(208, 34, 'search shortcuts', 'm') + T(560, 34, '48 shown', 'm') +
      ['Navigate', 'Edit', 'Calculate', 'Windows'].map((a, i) => T(172 + i * 124, 62, a, 'b') + L(122 + i * 124, 70, 220 + i * 124, 70) + L(122 + i * 124, 88, 200 + i * 124, 88)).join('')),
  },
  {
    id: 'ws-u-shell-u12-tooltips', name: 'U12 Tooltips that show the shortcut', kind: 'ui',
    summary: 'Hover or focus a control for 0.5 s: its name, one line of help and its key.',
    detail: 'After TIP_DELAY (500 ms) of hover, or on keyboard focus, any control shows a tooltip with its name, a help line and its shortcut, for example "Level (Ctrl+F9)". The text comes from, in order: data-tip / data-tip-keys on the element, its title or aria-label, a window frame (feature name, catalog description, hotkey), a Gantt row (id, name, duration), the command registry (the key of Level, Undo and so on), or its visible text. withShortcut is idempotent: a title that already names the key is left alone. Header buttons whose text names a command are mapped to it through tooltipIndex and the alias table. Can be switched off with "shortcuts in tooltips" in the U12 settings tab. Tested by test:ws-w3.',
    source: 'app/src/workspace/quick/TipLayer.jsx, app/src/workspace/logic/tips.js (TIP_DELAY), app/src/workspace/logic/discover.js (withShortcut, tooltipIndex, TOOLTIP_ALIASES)',
    pic: (A) => S(120, 'A tooltip after half a second on the Level button shows the shortcut',
      R(60, 56, 130, 38, 'hot', 8, pls(A)) + T(125, 80, 'Level now', 'b') + R(214, 20, 250, 54, 'box') + T(339, 42, 'Level (Ctrl+F9)', 'b') + T(339, 62, 'Resolve resource conflicts', 'm') + AR(196, 75, 212) +
      T(540, 50, 'hover 0.5 s', 'm') + T(540, 72, 'or keyboard focus', 'm')),
  },
  {
    id: 'ws-u-shell-u12-f1-help', name: 'U12 F1 context help card', kind: 'cmd',
    summary: 'F1 on any control opens a small card with the matching Help-centre section.',
    detail: 'F1 (command help) opens a card about the control the pointer or focus is on: its name, the Help-centre section that mentions it (found by scoring the words of the label against every guide section; falls back to the guide of the current view), a link to the feature screen when the control belongs to one, and a button to the full Help centre. "What is this?" at the end of every context menu opens the same card. The card takes focus and closes with Esc. Matching is helpTarget in logic/discover.js, over the parsed guides (help/guides.js, in the current language). The card never blocks the work: it is a small popover, not a modal.',
    source: 'app/src/workspace/quick/HelpCard.jsx, app/src/workspace/logic/discover.js (helpTarget), app/src/help/guides.js, app/src/workspace/quick/whatIs.js',
    pic: (A) => S(130, 'F1 on a control opens a card that links to the matching guide section',
      R(30, 46, 150, 38, 'hot', 8, pls(A)) + T(105, 70, 'Search settings', 'b') + key(30, 94, 'F1', 40) + AR(190, 66, 262) + dm(A, 'M190,66 L256,66', '2.4s') +
      R(268, 12, 356, 108, 'box') + T(446, 34, 'Search settings', 'b') + T(446, 56, 'Guide: AIRL search, section Search', 'm') + R(284, 70, 150, 26, 'solid', 8) + T(359, 87, 'Open feature screen', 'w') + R(442, 70, 166, 26, 'box', 8) + T(525, 87, 'Help centre', 'm')),
  },
  {
    id: 'ws-u-shell-u12-empty-tips', name: 'U12 Empty states and tips that never block', kind: 'ui',
    summary: 'Screens with nothing yet offer the next step; one tip at a time sits in the strip.',
    detail: 'Empty states: for resources, baseline and risks the app probes the open project (probeEmpty) and, when nothing is there, shows a title, a sentence and the actions that create it, instead of an empty table. Tips: the sequence is palette, shortcut overlay, Go to, multi-selection, context menu, workspace preset and focus mode; each tip names the shortcut read from the registry. One tip shows at a time as a chip in the strip, dismissing it is remembered (nextTip skips dismissed ones), and the U12 settings tab counts "n of 7 seen", can show the next one or reset them. Tips never open a dialog. Both can be switched off in the U12 settings tab.',
    source: 'app/src/workspace/logic/discover.js (TIPS, nextTip, probeEmpty, EMPTY_KINDS), app/src/workspace/quick/useDiscover.js, app/src/workspace/windows/U12Window.jsx',
    pic: (A) => S(130, 'An empty resources table offers the next step and a tip chip sits in the strip',
      R(16, 14, 330, 100, 'box') + T(181, 40, 'No resources yet', 'b') + T(181, 62, 'Add one to see loading and peaks', 'm') + R(96, 76, 170, 26, 'solid', 8) + T(181, 93, 'Add a resource', 'w') +
      R(372, 28, 252, 34, 'hot', 17, pls(A)) + T(498, 50, 'Tip: Ctrl+K opens the palette', 'b') + R(372, 74, 252, 28, 'off', 14) + T(498, 93, 'dismissed: 2 of 7 seen', 'm')),
  },
  {
    id: 'ws-u-shell-u12-new-checklist', name: 'U12 What is new and first-steps checklist', kind: 'ui',
    summary: 'The latest releases from the changelog, and a role-aware checklist with a Do it button per step.',
    detail: 'What is new lists the six newest changelog entries (version, date, first section title) with an Open button that goes to the release notes in the Help centre. The first-steps checklist depends on role: a planner gets import, level, optimize, palette, preset and hotkeys; an admin import, level, palette, preset, hotkeys and save a version; a viewer palette, hotkeys and preset. Steps tick when the action is done (flags stored under airl.ws.U12.flags, plus the onboarding record) and each open step has a "Do it" button that runs the command or opens the palette, overlay or U09. A progress line reads "2 of 6". The whole checklist can be hidden with a switch. Logic: checklistState, tickFlag in logic/discover.js.',
    source: 'app/src/workspace/windows/U12Window.jsx, app/src/workspace/logic/discover.js (CHECKLIST, checklistState, tickFlag), app/src/help/releases.js',
    pic: (A) => S(150, 'Checklist with two steps done and Do it buttons on the rest',
      R(16, 14, 380, 124, 'box') + T(110, 34, 'First steps: 2 of 6', 'b') +
      ['Import a schedule', 'Level', 'Optimize', 'Open the palette'].map((s, i) => T(40, 58 + i * 24, (i < 2 ? 'done  ' : 'open  ') + s, 'l') + (i >= 2 ? R(310, 44 + i * 24, 72, 20, 'solid', 6, i === 2 ? pls(A, '.6;1;.6') : '') + T(346, 59 + i * 24, 'Do it', 'w') : '')).join('') +
      R(416, 14, 208, 124, 'box') + T(520, 34, 'What is new', 'b') + T(520, 62, 'newest 6 releases', 'm') + T(520, 84, 'version, date, title', 'm') + R(450, 100, 140, 26, 'box', 8) + T(520, 117, 'Open notes', 'm')),
  },
  {
    id: 'ws-u-shell-u12-switches', name: 'U12 Discoverability switches', kind: 'ui',
    summary: 'Everything in U12 can be turned off: tips, shortcuts in tooltips, reduced hints, the checklist.',
    detail: 'The settings tab of U12 holds the switches that make the help layer optional: show tips, show shortcuts in tooltips, reduce hints, show the first-steps checklist. They are stored with the workspace prefs of U12 and apply at once (the window bumps the workspace revision so the overlay and tip layer re-read them). The point of the ticket is that help never gets in the way of an expert; nothing here changes the schedule. Tested by test:ws-w3-ui.',
    source: 'app/src/workspace/windows/U12Window.jsx, app/src/workspace/quick/useDiscover.js, app/src/workspace/logic/quick.js',
    pic: (A) => S(120, 'Four on and off switches for the help layer',
      ['Show tips', 'Shortcuts in tooltips', 'Reduce hints', 'First-steps checklist'].map((l, i) => R(16 + (i % 2) * 308, 14 + Math.floor(i / 2) * 48, 300, 38, 'box', 8) + T(32 + (i % 2) * 308, 38 + Math.floor(i / 2) * 48, l, 'l') + R(262 + (i % 2) * 308, 22 + Math.floor(i / 2) * 48, 40, 22, i === 2 ? 'off' : 'solid', 11, i === 0 ? pls(A, '.6;1;.6') : '')).join('')),
  },
  // ------------------------------------------------------------------ SHELL
  {
    id: 'ws-u-shell-project-switcher', name: 'Project switcher pill', kind: 'ui',
    summary: 'The pill in the header names the open project and version and opens the switcher.',
    detail: 'The header carries a pill (data-testid switcher) with the open project and version. Clicking it opens the switcher box with the datasets and projects you can switch to (v.switchLabel, v.onSwitchToggle); Projects in the header opens the Projects home. The pill is the same control in the grouped ribbon (where the label is shortened to a project code) and in the flat header. Switching a project that has unsaved edits goes through the unsaved prompt of the document tabs. The pill is the answer to which schedule am I looking at, and the status bar repeats it at the bottom of the window.',
    source: 'app/src/views/Header.jsx, app/src/state/projects.js, app/src/workspace/shell/Ribbon.jsx',
    pic: (A) => S(120, 'The header pill opens a list of projects and versions',
      R(16, 18, 190, 34, 'hot', 17, pls(A)) + T(111, 40, 'SP-01 Update 3  v', 'b') + AR(112, 54, 76) +
      R(16, 80, 260, 34, 'box', 8) + T(146, 102, 'SP-01 Update 3', 'l') + R(290, 80, 260, 34, 'box', 8) + T(420, 102, 'Construction demo', 'l') + T(530, 40, 'one pill, same in both headers', 'm')),
  },
  {
    id: 'ws-u-shell-level-optimize', name: 'Level and Optimize buttons with the next-step cue', kind: 'ui',
    summary: 'Two header buttons run AIRL levelling and the memetic search; the one to press next is highlighted.',
    detail: 'In the header, Level (Level now or Level, shortcut Ctrl+F9) runs the AIRL serial placement and Optimize runs the memetic ordering search; each has a caret menu (the level menu offers Level now and "back to CPM"; with the Spider profile the caret opens the Spider RSC menu instead). A viewer sees them disabled with a reason. The next-step cue (pickNextAction in util/shell.js) looks at the project and marks one button as the suggested next step ("next"), for example Level when conflicts exist and the plan is not levelled, or Optimize after a levelled run; the tooltip says so. The engine behind them is documented with the engine area.',
    source: 'app/src/views/Header.jsx, app/src/util/shell.js (pickNextAction), app/src/workspace/shell/Ribbon.jsx',
    pic: (A) => S(120, 'Level is highlighted as the suggested next step; Optimize follows',
      R(30, 34, 190, 44, 'hot', 10, pls(A)) + T(125, 62, 'Level now  ▾', 'b') + R(240, 34, 190, 44, 'box', 10) + T(335, 62, 'Optimize  ▾', 'm') +
      AR(222, 56, 238) + T(125, 100, 'next step cue', 'm') + R(450, 22, 174, 70, 'box') + T(537, 46, 'Level now  Ctrl+F9', 'l') + T(537, 74, 'Back to CPM', 'l')),
  },
  {
    id: 'ws-u-shell-search-settings', name: 'Search settings popover', kind: 'ui',
    summary: 'The gear in the header opens the search and calculation settings of the open version.',
    detail: 'The gear button (search-settings, onTwToggle) opens a popover with the settings that drive the engine for this version: the optimiser search budget and seed, and the calculation profile (SchedMate day grid, Spider minute CPM or P6 options) that decides which numbers every screen shows. Changing the profile is a carried per-version record, re-stamped on every export. Esc, a click outside or opening Export closes it. The same profile choice also lives in the header chip and the version properties.',
    source: 'app/src/views/Header.jsx, app/src/state/settings.js (onTwToggle), app/src/state/spider.js, app/src/projects/spiderCalc.js',
    pic: (A) => S(130, 'The gear opens a popover for the search budget and the calculation profile',
      C(46, 50, 20, 'hot', pls(A)) + T(46, 56, 'gear', 'm') + AR(70, 56, 120) + R(126, 14, 350, 104, 'box') + T(300, 36, 'Search settings', 'b') +
      R(142, 48, 150, 28, 'box', 8) + T(217, 67, 'budget, seed', 'l') + R(300, 48, 160, 28, 'solid', 8) + T(380, 67, 'profile: Spider', 'w') + T(300, 104, 'stamped on every export', 'm') + T(550, 66, 'Esc closes', 'm')),
  },
  {
    id: 'ws-u-shell-export-menu', name: 'Export menu', kind: 'io',
    summary: 'The header Export button lists the file formats for the schedule on screen.',
    detail: 'Export opens a menu headed "Export schedule" with the formats the app writes (CSV, XER and the others listed in the menu), using the schedule on screen: the AIRL levelled plan or the CPM, with day 0 equal to the start date of the KPI strip. A note in the menu says so. The button is disabled for a viewer with the reason "exports are released by an editor". Opening it closes the other header popovers. Export P6 has its own dialog (ExportP6Dialog). The file formats themselves belong to the I/O area; this entry is the menu.',
    source: 'app/src/views/Header.jsx, app/src/views/ExportP6Dialog.jsx, app/src/state/io.js, app/src/workspace/logic/viewerMode.js',
    pic: (A) => S(130, 'The Export button lists formats for the schedule on screen',
      R(16, 40, 110, 40, 'hot', 10, pls(A)) + T(71, 66, 'Export', 'b') + AR(130, 60, 186) +
      R(190, 12, 270, 108, 'box') + T(325, 32, 'Export schedule', 'b') + T(325, 56, 'CSV   XER   Excel ...', 'l') + T(325, 78, 'Uses the schedule on screen', 'm') + T(325, 100, 'AIRL leveled or CPM', 'm') +
      R(486, 40, 138, 40, 'off', 8) + T(555, 64, 'Viewer: disabled', 'm')),
  },
  {
    id: 'ws-u-shell-more-menu', name: 'More menu', kind: 'ui',
    summary: 'The three dots hold the actions that have no room in the header.',
    detail: 'The More button (more-toggle) at the end of the header opens a menu with the remaining header actions, so the ribbon stays one row at any width. It is a real button with aria-expanded and an accessible name, and it closes with Esc or a click outside. In the grouped header, groups that do not fit below 1280 px fold into a similar More tab. Which entries it lists depends on the open screen, the role and the data (v.moreItems built in App.jsx).',
    source: 'app/src/views/Header.jsx, app/src/App.jsx (moreItems, onMoreToggle)',
    pic: (A) => S(120, 'Three dots open the overflow menu',
      R(30, 30, 56, 40, 'hot', 10, pls(A)) + T(58, 56, '...', 'b') + AR(90, 50, 150) + R(154, 14, 250, 92, 'box') + T(279, 38, 'Remaining actions', 'b') + T(279, 62, 'depend on screen', 'l') + T(279, 84, 'and role', 'l') + T(520, 60, 'Esc closes', 'm')),
  },
  {
    id: 'ws-u-shell-model-readout', name: 'Model readout', kind: 'ui',
    summary: 'A header chip shows the chat model in use, one green dot per connected provider.',
    detail: 'The model readout (data-testid model-readout) shows the provider and model the Agent chat will use. Clicking it opens a small panel with a provider select, a model select and an Open setup button that goes to the Models tab. Only connected providers can be chosen (a provider counts as connected after Save and test succeeded, key set when needed). The header shows one green dot per connected provider. Provider setup itself is in the agent area; this is only the readout and quick switch. Checked by scripts/test-models-ui.mjs.',
    source: 'app/src/views/Header.jsx (model readout), app/src/views/ModelSetupTab.jsx, app/src/agent/models.js, app/scripts/test-models-ui.mjs',
    pic: (A) => S(120, 'The model chip opens a provider and model picker',
      R(16, 40, 170, 36, 'hot', 18, pls(A)) + C(36, 58, 5, 'dot') + T(112, 63, 'claude  sonnet', 'l') + AR(190, 58, 240) +
      R(244, 12, 270, 96, 'box') + R(258, 24, 242, 26, 'box', 6) + T(379, 42, 'Provider', 'l') + R(258, 56, 242, 26, 'box', 6) + T(379, 74, 'Model', 'l') + T(379, 100, 'Open setup', 'b')),
  },
  {
    id: 'ws-u-shell-ribbon-tabs', name: 'Ribbon and flat tab bar', kind: 'ui',
    summary: 'Two header looks: the grouped ribbon with its toolbars and the classic flat tab row with the Lab menu.',
    detail: 'Header.jsx renders two layouts from the same state. The grouped ribbon (default) has a dark first row (brand, project pill, search, KPI chips, Level, Optimize, Export, More, Help, avatar) and a second row of group tabs; the ribbon body under it shows the toolbars of the chosen group and can be collapsed to the tab row and peeked on hover or focus. The classic header shows the flat tab row (every screen as one tab) with a Lab menu for the research screens. The Settings avatar menu holds language, sheet choice, account, Team and Help. Which layout shows is the U10 navigation choice; the screens are the same either way.',
    source: 'app/src/views/Header.jsx, app/src/workspace/shell/Ribbon.jsx, app/src/workspace/shell/HeaderNav.jsx, app/src/workspace/logic/ribbonPref.js',
    pic: (A) => S(150, 'Grouped ribbon above, flat tab row below',
      R(16, 12, 608, 28, 'solid', 6) + T(320, 31, 'brand  pill  search  KPI chips  Level  Optimize  Export  More', 'w') +
      R(16, 46, 100, 24, 'hot', 6, pls(A)) + T(66, 62, 'Schedule', 'b') + R(120, 46, 100, 24, 'box', 6) + T(170, 62, 'Analyse', 'm') + R(16, 74, 608, 24, 'box', 4) + T(320, 91, 'toolbar of the group', 'm') +
      L(16, 108, 624, 108) + T(110, 134, 'Classic: Gantt  Data  Simulate  Agent ...  Lab', 'm')),
  },
  {
    id: 'ws-u-shell-status-bar', name: 'Status bar', kind: 'ui',
    summary: 'One line at the bottom: project, data date, selection, unsaved flag, engine state, calculation stamp, version.',
    detail: 'The status bar (StatusBar in ShellChrome.jsx) shows the project code, version and name, the data date (or the start date), the number of selected rows, the active filter and link filter, an unsaved flag that re-runs the CPM when clicked, the engine state text, a button with the number of open windows (opens U02), and on the right the detected problem class, the calculation indicator, the activity bell and the app version with the commit stamp. It can be hidden from the View menu. Then only the version line stays.',
    source: 'app/src/workspace/ShellChrome.jsx, app/src/workspace/shell/CalcIndicator.jsx, app/src/workspace/shell/ActivityCentre.jsx',
    pic: (A) => S(120, 'The status bar carries project, data date, selection, flag, engine and version',
      R(16, 40, 608, 34, 'box') + T(70, 62, 'SP-01 [U3]', 'b') + T(160, 62, 'data 15 Jul', 'l') + T(232, 62, '3 selected', 'l') + R(290, 46, 74, 22, 'warn', 11, pls(A)) + T(327, 62, 'unsaved', 'w') + T(430, 62, 'engine ready', 'l') + T(560, 62, 'v1.0 abc123', 'mono') +
      T(320, 98, 'click unsaved to re-run the CPM', 'm')),
  },
  {
    id: 'ws-u-shell-footer-controls', name: 'Footer simulation controls', kind: 'ui',
    summary: 'On the Simulate tab: play, step, speed, phase text, progress bar, skip and restart tour.',
    detail: 'Footer.jsx renders the simulation strip under the Simulate tab only (simVisible is true when the tab is sim). It has Play/Pause, Step, speed chips, the phase text, a progress bar, Skip to the next phase and a Restart tour button. These drive the animated placement of the AIRL walk-through (SimulateTab); they do not change the schedule. Other tabs have the status bar instead.',
    source: 'app/src/views/Footer.jsx, app/src/views/SimulateTab.jsx, app/src/App.jsx',
    pic: (A) => S(120, 'Play, step, speed, phase and a progress bar',
      R(16, 40, 592, 40, 'box', 8) + R(26, 46, 80, 28, 'solid', 8) + T(66, 65, 'Play', 'w') + R(112, 46, 60, 28, 'box', 8) + T(142, 65, 'Step', 'm') + T(206, 65, '1x  2x  4x', 'l') + T(300, 65, 'Phase: place', 'l') +
      R(380, 56, 140, 8, 'box', 4) + R(380, 56, 140, 8, 'hot', 4, mv(A, 'width', 20, 120)) + T(560, 65, 'Skip', 'm') + T(320, 100, 'Simulate tab only', 'm')),
  },
  {
    id: 'ws-u-shell-projects-home', name: 'Projects home and version picker', kind: 'screen',
    summary: 'Shelves of projects, a navigator of project by version, and a version picker with Save version.',
    detail: 'The Projects tab is the home. It has shelves (my projects, demos, the Project folders shelf), a navigator whose rows are project by version (double-click opens; Save version copies the selected version forward 7 days; catalog rows open as a copy), a New project dialog, a tour prompt and a typed-code delete. While a saved project is open, a version picker sits in the top bar (select, Properties, Save version): Save version snapshots the current schedule as a new version and never overwrites. The data date can be any date; changing it does not clone data. Storage is the local-first store (airl.projects.v1*) or the remote store when signed in.',
    source: 'app/src/projects/ProjectsTab.jsx, app/src/projects/store.js, app/src/projects/remoteStorage.js',
    pic: (A) => S(140, 'A project row opens a version; Save version adds the next one',
      R(16, 14, 300, 112, 'box') + T(166, 34, 'SP-01', 'b') + R(28, 44, 276, 24, 'box', 6) + T(40, 61, 'Update 2   data 08 Jul', 'l') + R(28, 74, 276, 24, 'hot', 6, pls(A)) + T(40, 91, 'Update 3   data 15 Jul', 'l') +
      AR(322, 86, 370) + R(376, 62, 248, 40, 'solid', 10) + T(500, 87, 'Save version: +7 d', 'w') + T(500, 120, 'never overwrites', 'm')),
  },
  {
    id: 'ws-u-shell-folder-shelf', name: 'Project folders shelf', kind: 'io',
    summary: 'Lists the schedule files in your own folders by format and opens them in place.',
    detail: 'The shelf reads app/library.local.json (a gitignored list of folders, default the P6 folder) and, through the dev or preview server routes /api/library and /api/library/file, lists every file under them grouped P6 (.xer), Excel, Spider (.json, .sprj), PSPLIB (.sm and PSPLIB .xer) and Other. A file opens in place; the Spider source is kept on the version. Static builds have no /api, so the shelf hides. Client schedules stay in their folders and are never copied into the repo. Tested by scripts/test-spider-library-ui.mjs.',
    source: 'app/library.mjs, app/src/projects/libraryCats.js, app/src/projects/ProjectsTab.jsx, app/scripts/test-spider-library-ui.mjs',
    pic: (A) => S(130, 'Files in a local folder are grouped by format and open in place',
      R(16, 28, 150, 70, 'box') + T(91, 52, 'library.local', 'mono') + T(91, 74, '.json folders', 'mono') + AR(170, 62, 226) +
      ['P6 .xer', 'Excel', 'Spider .json', 'PSPLIB .sm'].map((g, i) => R(230 + (i % 2) * 200, 20 + Math.floor(i / 2) * 50, 190, 40, i === 2 ? 'hot' : 'box', 8, i === 2 ? pls(A) : '') + T(325 + (i % 2) * 200, 45 + Math.floor(i / 2) * 50, g, 'l')).join('') + T(320, 126, 'static build: shelf hidden', 'm')),
  },
  {
    id: 'ws-u-shell-dashboard', name: 'Dashboard overview', kind: 'screen',
    summary: 'KPI cards, health checks, critical path, milestones or phases, float histogram and updates feed.',
    detail: 'The Dashboard tab (dash) is a dumb renderer of v.dash built by App.dashVals: KPI cards, health checks (the DCMA suite with a Markdown report), the critical path (a click goes to the Gantt), milestones or WBS phases, the float distribution (floatHistogram), resource utilisation, scenarios and the updates feed. With the Spider profile the numbers come from spiderAnalysis(project). The code currently renders four KPI cards although the architecture note says six; this entry follows the code. It reads, never recomputes, the schedule.',
    source: 'app/src/views/DashboardTab.jsx, app/src/state/dashboard.js, app/src/agent/dcma.js',
    pic: (A) => S(150, 'Cards, health checks, critical path and a float histogram on one page',
      [0, 1, 2, 3].map((i) => R(16 + i * 154, 14, 146, 40, 'box', 8) + T(89 + i * 154, 39, ['Finish', 'Cost', 'Overload', 'Health'][i], 'm')).join('') +
      R(16, 64, 300, 76, 'hot', 8, pls(A)) + T(166, 86, 'Critical path', 'b') + L(30, 104, 300, 104) + L(30, 122, 240, 122) +
      R(324, 64, 300, 76, 'box', 8) + T(474, 86, 'Float histogram', 'b') + R(350, 112, 20, 20, 'box', 2) + R(380, 100, 20, 32, 'box', 2) + R(410, 94, 20, 38, 'box', 2)),
  },
  {
    id: 'ws-u-shell-collapsible-rail', name: 'Collapsible side rails', kind: 'ui',
    summary: 'Every side panel folds to a 28 px strip with a vertical label; the state is remembered.',
    detail: 'Rail.jsx wraps each left and right rail of Simulate, Agent, How, Drag Lab, Data and the Gantt agent sidebar as Rail id side label width. A chevron on its inner edge folds it to a 28 px strip showing a vertical label, and the state is stored under airl.rail.<id> in localStorage (wrapped in try/catch, so a blocked store only loses the memory). Parent grids use auto columns, so the rail sets its own width. This is separate from the workspace left rail (U03) and the dock panels.',
    source: 'app/src/views/Rail.jsx',
    pic: (A) => S(120, 'A rail folds to a thin strip with a vertical label',
      R(16, 16, 150, 90, 'box') + T(91, 40, 'Rail content', 'l') + R(176, 16, 28, 90, 'hot', 6, pls(A)) + T(190, 64, '<', 'b') + AR(212, 60, 280) + R(300, 16, 28, 90, 'box', 6) + T(314, 64, '>', 'b') + R(340, 16, 284, 90, 'box') + T(482, 64, 'main view takes the width', 'l')),
  },
  {
    id: 'ws-u-shell-help-centre', name: 'Help centre and HelpDot', kind: 'screen',
    summary: 'Guides, release notes, legal pages and a support form, with a ? button on controls.',
    detail: 'The Help tab (HelpTab) holds the guides (parsed from help/guides in the current language, with sections found by search), the release notes (ReleaseNotes, from help/releases.js), the legal pages (LegalView: terms, privacy and the others in help/legal) and the support form (SupportForm): severity with its response target, opt-in diagnostics shown in full before sending, a reference number after sending and an email fallback when offline. A HelpDot is a small ? button next to a control that opens the Help centre at guide#section. openHelp is the one entry point used by the avatar menu, F1 and the dots.',
    source: 'app/src/help/HelpTab.jsx, app/src/help/HelpDot.jsx, app/src/help/open.js, app/src/help/SupportForm.jsx, app/src/help/ReleaseNotes.jsx, app/src/help/LegalView.jsx',
    pic: (A) => S(130, 'A question mark dot opens the matching guide section in the Help centre',
      R(16, 40, 150, 40, 'box', 8) + T(80, 65, 'Search settings', 'l') + C(186, 60, 11, 'hot', pls(A)) + T(186, 65, '?', 'b') + AR(200, 60, 270) +
      R(274, 12, 350, 106, 'box') + ['Guides', 'Releases', 'Legal', 'Support'].map((t, i) => R(286 + i * 84, 22, 78, 24, i === 0 ? 'solid' : 'box', 6) + T(325 + i * 84, 39, t, i === 0 ? 'w' : 'm')).join('') + T(449, 78, 'guide, section Search', 'l') + L(290, 92, 610, 92)),
  },
  {
    id: 'ws-u-shell-theme-language', name: 'Theme and language', kind: 'ui',
    summary: 'Light, dark or system theme with contrast rules, and a UI in 12 languages.',
    detail: 'Themes (F56, logic/a11y.js): light, dark or system. The dark theme is a root CSS filter (invert and hue-rotate 180 degrees) with the dark chrome counter-filtered, and the same module audits contrast (text 4.5:1, graphics 3:1, per theme) and suggests the nearest passing colour. Language (F40, i18n/index.js): twelve locales, each named in its own language; en is the source table, id is complete and the others fall back to English per key; the saved choice wins, then the browser languages, then English. The language picker is in the Settings avatar menu (LangSettings, LangPick). Tested by test:a11y-i18n.',
    source: 'app/src/workspace/logic/a11y.js, app/src/i18n/index.js, app/src/views/LangPick.jsx, app/src/views/Header.jsx, app/scripts/test-a11y-i18n.mjs',
    pic: (A) => S(120, 'Light and dark theme side by side and a language list',
      R(16, 18, 150, 80, 'box') + T(91, 62, 'Light', 'b') + R(176, 18, 150, 80, 'solid', 8, pls(A, '.7;1;.7')) + T(251, 62, 'Dark', 'w') + R(336, 18, 150, 80, 'box') + T(411, 62, 'System', 'm') +
      R(500, 18, 124, 80, 'box') + T(562, 42, 'English', 'l') + T(562, 62, 'Bahasa', 'l') + T(562, 82, '12 languages', 'm')),
  },
  {
    id: 'ws-u-shell-viewer-banner', name: 'Viewer mode banner', kind: 'ui',
    summary: 'A viewer role is read-only: a banner says so and every editing control is disabled with a reason.',
    detail: 'ViewerBanner shows under the header when the role is viewer (isViewOnly): "viewing only", with the name when View as was used, and a Back button (leaveViewer) that restores the earlier role. The hook useViewOnly lets header controls disable themselves, and viewOnlyTitle gives the reason as the tooltip (for example "exports are released by an editor"). The expired trial uses the same path with its own text. The role is checked in the UI here; real enforcement for server data is in the server area.',
    source: 'app/src/workspace/shell/ViewerBanner.jsx, app/src/workspace/logic/viewerMode.js, app/src/projects/role.js',
    pic: (A) => S(120, 'A banner says viewing only; the Level button is greyed with a reason',
      R(16, 14, 608, 34, 'warn', 12, pls(A, '.7;1;.7')) + T(250, 36, 'Viewing only. Edits are released by an editor.', 'w') + R(520, 20, 96, 22, 'box', 8) + T(568, 36, 'Back', 'm') +
      R(60, 66, 150, 38, 'off', 10) + T(135, 90, 'Level now', 'm') + R(230, 66, 150, 38, 'off', 10) + T(305, 90, 'Export', 'm') + T(500, 90, 'tooltip gives the reason', 'm')),
  },
  {
    id: 'ws-u-shell-undo-menu', name: 'Undo menu', kind: 'ui',
    summary: 'The Undo caret lists the last 20 steps of the open version; pick one to go back or forward to it.',
    detail: 'UndoMenu is the toolbar Undo button with a caret. The caret lists the last 20 steps of the open version, newest first, each with its time (hh:mm). Clicking a row undoes back through it, or, for a step that was undone, redoes up to it. Open Undo table opens the full list and logbook (F31). The timeline is state/history.js; every commit path (drag, Accept, Bring, Level) lands as one step, which is why those features can promise a single undo.',
    source: 'app/src/views/UndoMenu.jsx, app/src/state/history.js, app/src/workspace/logic/undoHistory.js',
    pic: (A) => S(130, 'Undo caret lists steps; a click undoes back to that step',
      R(16, 40, 100, 36, 'hot', 10, pls(A)) + T(66, 63, 'Undo  ▾', 'b') + AR(120, 58, 170) +
      R(174, 10, 300, 112, 'box') + R(184, 18, 280, 24, 'box', 6) + T(196, 35, '11:06  Accept proposal', 'l') + R(184, 46, 280, 24, 'hot', 6) + T(196, 63, '11:04  Level', 'l') + R(184, 74, 280, 24, 'box', 6) + T(196, 91, '10:58  Duration A14', 'l') + T(324, 114, 'Open Undo table', 'b')),
  },
  {
    id: 'ws-u-shell-unsaved-guard', name: 'Unsaved changes guard', kind: 'life',
    summary: 'Leaving a version with edits asks to save, discard or cancel; the status bar flags them.',
    detail: 'Edits to the open version set the dirty flag shown in the status bar (data-dirty). Switching the document tab or opening another version asks: Save version and switch, Discard and switch, or Cancel; Esc cancels. Autosave runs every 30 s (AUTOSAVE_S in logic/activity.js) and the Activity centre shows the time of the next one and the last backup. Nothing is thrown away without the choice being made, and accepted agent proposals or brought activities are undo steps. The browser store may be blocked; saves then report the error instead of failing silently.',
    source: 'app/src/workspace/quick/DocTabs.jsx, app/src/workspace/ShellChrome.jsx, app/src/workspace/logic/activity.js, app/src/state/history.js',
    pic: (A) => S(120, 'Edit sets the flag; switching asks three choices',
      R(16, 40, 130, 40, 'warn', 12, pls(A, '1;.5;1')) + T(81, 65, 'unsaved', 'w') + AR(150, 60, 206) +
      R(210, 18, 414, 86, 'box') + T(417, 40, 'Unsaved changes. Switch version?', 'b') + R(226, 56, 150, 30, 'solid', 8) + T(301, 76, 'Save and switch', 'w') + R(384, 56, 110, 30, 'box', 8) + T(439, 76, 'Discard', 'm') + R(502, 56, 106, 30, 'box', 8) + T(555, 76, 'Cancel', 'm')),
  },
];

// docs-svg part: Workspace screens F26-F50. Pictures use only host classes (box hot solid off warn dot ln acc ring scan glyph; text m l b a w s mono).
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const R = (x, y, w, h, c = 'box', rx = 8) => `<rect class="${c}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`;
const T = (x, y, t, c = '') => `<text x="${x}" y="${y}" class="${c}">${esc(t)}</text>`;
const L = (x1, y1, x2, y2, c = 'ln') => `<line class="${c}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
const AR = (x1, y, x2) => `<path class="ln" d="M${x1},${y} L${x2 - 6},${y}" marker-end="url(#ah)"/>`;
const SVG = (h, inner, label) => `<svg class="viz" viewBox="0 0 640 ${h}" role="img" aria-label="${esc(label)}"><defs><marker id="ah" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="var(--mute)"/></marker></defs>${inner}</svg>`;
const an = (A, s) => A ? s : '';
const fade = (A, dur = '4s', vals = '0;1;1;0', kt = '0;.2;.8;1') => an(A, `<animate attributeName="opacity" values="${vals}" keyTimes="${kt}" dur="${dur}" repeatCount="indefinite"/>`);
const pulse = (A, dur = '1.8s') => an(A, `<animate attributeName="opacity" values="1;.45;1" dur="${dur}" repeatCount="indefinite"/>`);
const dot = (A, path, dur = '3s', begin = '0s') => an(A, `<circle class="dot" r="4"><animateMotion dur="${dur}" begin="${begin}" repeatCount="indefinite" path="${path}"/></circle>`);
// a small table: rows of cell strings, row index `hi` highlighted
const tbl = (x, y, w, rows, hi = -1, rh = 20) => rows.map((r, i) => R(x, y + i * rh, w, rh - 2, i === hi ? 'hot' : 'box', 4) + r.map((c, j) => T(x + 10 + j * (w / r.length), y + 14 + i * rh, c, 'l' + (j ? ' m' : ''))).join('')).join('');
// a tab row: names, active index
const tabs = (x, y, names, on, w = 100) => names.map((n, i) => R(x + i * (w + 6), y, w, 24, i === on ? 'hot' : 'box', 12) + T(x + i * (w + 6) + w / 2, y + 16, n, i === on ? 'b' : 'm')).join('');

export const AREA = { id: 'ws-f26-f50', title: 'Workspace screens F26-F50', blurb: 'Bulk edit, glossary, command palette, console, undo, cost model, gap register, performance input, command registry, comparison, plans, documentation hub, motion, settings, levelling benchmark, tutorials, risk targets, levelling results, interchange fidelity, earned value, reports, fragnets, user fields and language. Each screen is a Workspace window with a pure logic module and a test suite named in its entry.' };
export const FEATURES = [

  // ---------------------------------------------------------------- F26 Bulk editing
  {
    id: 'ws-f26-search-replace', name: 'F26 Search and replace', kind: 'screen',
    summary: 'Find text in a column, the table or the whole project and replace it in one undo step.',
    detail: 'Tab "Search & replace" of the Bulk editing window (hotkey Ctrl+H, F3 finds the next match). You type the Find and Replace-with text and pick a scope: Column (one text field), Table (the rows the Gantt table currently shows, so a filter narrows it) or Project. Options are Match case and a match rule: anywhere in the cell, whole cell or whole word. Only editable text fields change: name, short name, notes, the activity code and text user fields that are not formula fields. IDs, durations and logic are protected, so a replace can never store what the property dialog would refuse. The table lists every match with its before and after text; Replace changes the current match, Replace all changes every one with a single api.commit, which is one undo step in the Undo list (F31). In the viewer role search still works and the editing buttons are disabled. Logic: workspace/logic/bulkEdit.js searchMatches and replaceMatches. Tests: npm run test:ws-c01.',
    source: 'app/src/workspace/windows/F26Window.jsx, app/src/workspace/logic/bulkEdit.js, app/src/i18n/ws/c01.js, app/scripts/test-ws-c01.mjs',
    pic: (A) => SVG(150,
      R(14, 14, 190, 100, 'box') + T(109, 34, 'Find / Replace with', 'm') + R(26, 44, 166, 22, 'box', 5) + T(34, 60, 'Zone', 'l mono') + R(26, 74, 166, 22, 'box', 5) + T(34, 90, 'Area', 'l mono') + AR(208, 64, 244)
      + tbl(248, 18, 378, [['ID', 'Before', 'After'], ['A4', 'Zone A slab', 'Area A slab'], ['A5', 'Zone B slab', 'Area B slab'], ['A9', 'Zone C wall', 'Area C wall']], 1)
      + `<g>${R(248, 104, 378, 24, 'solid', 12)}${T(437, 120, 'Replace all (3) = one undo step', 'w')}${pulse(A)}</g>` + dot(A, 'M204,64 L248,64', '3s'),
      'Search Zone, replace with Area, three matches listed with before and after'),
  },
  {
    id: 'ws-f26-group-properties', name: 'F26 Group properties (mixed values)', kind: 'screen',
    summary: 'Edit one property on many selected rows at once; unequal values show as mixed.',
    detail: 'Tab "Group properties". Select rows in the table or the Gantt, or type them as "A4..A9, A12" (ranges follow project order, unknown ids are listed). For the selection the window shows 12 properties: duration, calendar, priority, ASAP/ALAP, type (Duration, Productivity, Milestone, Hammock), volume unit, WBS/phase, colour, short name, notes, Start [NET] and Finish [NLT]. When the rows disagree a field shows the placeholder "mixed" and stays untouched; only fields you edit are written. A preview table lists each row with before and after, and Apply to N rows runs one commit. The rules are the property dialog\'s (activityProps.applyProps), so an invalid value blocks Apply and lists the error. Logic: bulkEdit.js groupValues and applyGroup. Tests: npm run test:ws-c01.',
    source: 'app/src/workspace/windows/F26Window.jsx, app/src/workspace/logic/bulkEdit.js, app/src/workspace/logic/activityProps.js',
    pic: (A) => SVG(150,
      R(14, 14, 250, 118, 'box') + T(139, 32, '3 rows: A4 A5 A6', 'm')
      + T(30, 56, 'Duration', 'l') + R(110, 42, 140, 20, 'box', 5) + T(118, 57, 'mixed', 'l m')
      + T(30, 84, 'Calendar', 'l') + R(110, 70, 140, 20, 'box', 5) + T(118, 85, '5d', 'l mono')
      + T(30, 112, 'Priority', 'l') + R(110, 98, 140, 20, 'hot', 5) + T(118, 113, '800', 'l mono') + `<rect class="ring" x="110" y="98" width="140" height="20" rx="5">${an(A, '<animate attributeName="opacity" values="0;1;0" dur="2s" repeatCount="indefinite"/>')}</rect>`
      + AR(270, 76, 322) + tbl(326, 30, 300, [['ID', 'Before', 'After'], ['A4', '400', '800'], ['A5', '500', '800'], ['A6', '400', '800']], -1) + T(476, 128, 'only the edited field is written', 'm'),
      'Group properties: mixed fields stay, the edited priority applies to all selected rows'),
  },
  {
    id: 'ws-f26-fill-series', name: 'F26 Fill, propagate, distribute, series', kind: 'screen',
    summary: 'Fill a value, copy the first row down, split a total, or continue a series.',
    detail: 'Tab "Fill & series" works on a chosen column of the selected rows. Fill selection (Ctrl+D) writes one value to every row. Propagate downward copies the first selected row\'s value to the others. Distribute value (Alt+D) splits a total in equal shares; whole-number fields use largest remainders so the parts add up exactly (a total of 10 over 3 rows gives 4, 3, 3). Fill series continues the first rows: numbers keep their step, text with a trailing number counts on (Zone 1 becomes Zone 2), anything else repeats; the Repeat mode forces repetition. Each button is one commit and so one undo step; protected cells are skipped by the same editing rules as the table. Logic: bulkEdit.js fill, propagateDown, distribute, series, dragFill. Tests: npm run test:ws-c01.',
    source: 'app/src/workspace/windows/F26Window.jsx, app/src/workspace/logic/bulkEdit.js',
    pic: (A) => SVG(140,
      R(14, 14, 150, 112, 'box') + T(89, 32, 'Distribute 10', 'm') + [['A1', '4'], ['A2', '3'], ['A3', '3']].map((r, i) => R(24, 42 + i * 26, 130, 22, 'box', 5) + T(34, 58 + i * 26, r[0], 'l mono') + `<g>${T(144, 58 + i * 26, r[1], 'b')}${fade(A, '4s', '0;1;1;0', '0;' + (0.1 + i * .1) + ';.85;1')}</g>`).join('')
      + AR(176, 70, 224) + R(228, 14, 190, 112, 'box') + T(323, 32, 'Series from Zone 1', 'm') + ['Zone 1', 'Zone 2', 'Zone 3'].map((z, i) => R(238, 42 + i * 26, 170, 22, i ? 'hot' : 'box', 5) + T(248, 58 + i * 26, z, 'l mono')).join('')
      + R(436, 30, 190, 80, 'box') + T(531, 52, 'Ctrl+D fill', 'b') + T(531, 74, 'Alt+D distribute', 'b') + T(531, 96, 'Propagate = copy first', 'm'),
      'Distribute 10 over three rows gives 4, 3, 3; a series continues Zone 1 to Zone 3'),
  },
  {
    id: 'ws-f26-clipboard', name: 'F26 Clipboard: copy, cut, paste rows and Excel text', kind: 'screen',
    summary: 'Copy or cut rows with the links between them; paste rows or tab-separated Excel text.',
    detail: 'Tab "Clipboard". Copy rows (Ctrl+C) stores the activities and the links between them in the workspace bus and puts a tab-separated text (id, name, duration, predecessors) on the system clipboard so Excel can take it. Cut rows (Ctrl+X) does the same and removes the rows, bridging successor links like Delete. Paste after the selection (Ctrl+V) creates the rows with new ids of the project pattern; links between copied rows are kept, links to rows outside the copy are not. Paste at the same level (Ctrl+D) puts them in the anchor\'s phase. The lower box accepts text copied from Excel: you name the columns left to right (for example name, dur) and Paste into cells writes them from the first selected row down; protected cells are skipped and counted. A clipboard table previews what is held. Logic: bulkEdit.js copyRows, cutRows, pasteRows, pasteText, rowsToTsv. Tests: npm run test:ws-c01.',
    source: 'app/src/workspace/windows/F26Window.jsx, app/src/workspace/logic/bulkEdit.js',
    pic: (A) => SVG(150,
      R(14, 20, 170, 100, 'box') + T(99, 38, 'Copy A4 A5', 'm') + R(28, 48, 60, 24, 'hot', 5) + T(58, 64, 'A4', 'mono') + R(110, 48, 60, 24, 'box', 5) + T(140, 64, 'A5', 'mono') + `<path class="acc" d="M88,60 L110,60" marker-end="url(#ah)"/>` + T(99, 100, 'link A4 > A5 kept', 'm')
      + AR(192, 70, 244) + R(248, 20, 190, 100, 'box') + T(343, 38, 'Paste after A9', 'm') + R(262, 48, 60, 24, 'solid', 5) + T(292, 64, 'A10', 'w') + R(364, 48, 60, 24, 'solid', 5) + T(394, 64, 'A11', 'w') + L(322, 60, 364, 60, 'acc') + T(343, 100, 'new ids, same link', 'm')
      + R(456, 20, 170, 100, 'box') + T(541, 38, 'Excel text', 'm') + T(470, 62, 'Zone A  8', 'l mono') + T(470, 80, 'Zone B  7', 'l mono') + T(541, 106, 'into name, dur', 'm') + dot(A, 'M192,70 L248,70', '3s'),
      'Rows copied with their link and pasted after A9 with new ids; Excel text pasted into cells'),
  },
  {
    id: 'ws-f26-rows-phases', name: 'F26 New row, delete rows, new phase', kind: 'screen',
    summary: 'Insert a default row, delete rows with the links bridged, or start a new phase.',
    detail: 'Tab "Rows & phases". New row (Ins) adds an activity of 5 working days (the project default), ASAP, with the next id, after the anchor row and in its phase. Delete rows (Del) removes the selection and links every successor to the removed activity\'s predecessors (the same rule as the agent\'s remove), also dropping its user-field values; a bridge box shows "Del A5: was A4 -> A5 -> A6; now A4 -> A6" before you commit. New phase (Alt+Ins at the same level, Ctrl+Alt+Ins one level below) creates a WBS path; on the day grid a phase is only a path, so the phase starts with one new activity. Every action is one commit and one undo step. Logic: bulkEdit.js insertRow, deleteRows, newPhase. Tests: npm run test:ws-c01.',
    source: 'app/src/workspace/windows/F26Window.jsx, app/src/workspace/logic/bulkEdit.js, app/src/workspace/logic/phaseOps.js',
    pic: (A) => SVG(140,
      R(14, 22, 60, 30, 'box') + T(44, 42, 'A4', 'mono') + R(110, 22, 60, 30, 'warn') + T(140, 42, 'A5', 'w') + R(206, 22, 60, 30, 'box') + T(236, 42, 'A6', 'mono')
      + AR(74, 37, 110) + AR(170, 37, 206) + `<path class="acc" d="M44,22 Q140,-6 236,22" fill="none" marker-end="url(#ah)">${an(A, '<animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.3;.9;1" dur="4s" repeatCount="indefinite"/>')}</path>` + T(140, 78, 'Del A5: A4 -> A6 stays linked', 'm')
      + R(320, 14, 306, 100, 'box') + T(473, 34, 'Ins new row, 5 wd', 'b') + T(473, 56, 'Alt+Ins new phase, same level', 'b') + T(473, 78, 'Ctrl+Alt+Ins phase one level below', 'b') + T(473, 100, 'each is one undo step', 'm'),
      'Deleting A5 bridges A4 to A6; shortcuts for new row and new phase'),
  },
  // ---------------------------------------------------------------- F27 Glossary
  {
    id: 'ws-f27-glossary', name: 'F27 Glossary and term mapping', kind: 'screen',
    summary: 'One table that maps a Spider, P6 or MS Project term to the Solvarium name and field.',
    detail: 'Opens from the Project Window (no hotkey). It lists about 30 terms a planner knows from Spider with the Primavera P6 word, the MS Project word, the Solvarium UI label, the payload field and an evidence tag (documented, inferred, measured, from the Spider PRD) plus a status: Built, Partial or Not available (with the story that would build it). Search and the status filter narrow the table; Export Markdown downloads the rows shown. Reserve (Spider) maps to Total float, and Free float and FLEX are selectable kinds. A language switch shows the notes in English or Indonesian while locked terms (Data Date, TF, WBS, LOE) stay English. Logic: workspace/logic/glossary.js (pure data) and i18n/glossary.js. Tests: npm run test:ws-c10.',
    source: 'app/src/workspace/windows/F27Window.jsx, app/src/workspace/logic/glossary.js, app/src/i18n/glossary.js, app/scripts/test-ws-c10.mjs',
    pic: (A) => SVG(150,
      tbl(14, 14, 400, [['Spider', 'P6', 'Solvarium', 'Status'], ['Reserve', 'Float', 'Total float', 'Built'], ['Hammock', 'LOE', 'LOE', 'Partial'], ['Team', '-', '-', 'N/A']], 1, 24)
      + R(430, 14, 196, 94, 'box') + T(528, 34, 'Search terms', 'm') + R(442, 42, 172, 22, 'box', 5) + T(450, 58, 'reserve', 'l mono') + `<rect class="solid" x="${A ? 450 : 500}" y="46" width="2" height="14">${an(A, '<animate attributeName="opacity" values="1;0;1" dur="1s" repeatCount="indefinite"/>')}</rect>` + T(528, 90, 'Export Markdown', 'b'),
      'Glossary row Reserve maps to Total float with status Built'),
  },
  {
    id: 'ws-f27-constraints-warnings', name: 'F27 Constraint rules and import-warning lookup', kind: 'screen',
    summary: 'Explains Start [NET], Finish [NLT], data date and target finish with live examples, and finds the term in an import warning.',
    detail: 'Two panels of the Glossary. "Constraints, data date, target finish" states the rules: Start [NET] is SNET (start on or after), Finish [NLT] is a soft FNLT that makes total float negative without moving the schedule, the data date keeps not-started work after it and freezes actuals, and Target finish maps to deadlineWd (CPLI reads it). "In this project" then shows the real values of the open project (for example A7 Start [NET] day 12 gives SNET, or the margin between target and plan end). A P6 constraint code table lists nine codes with the Solvarium type. "Import warnings" accepts a pasted warning such as "DPH=Hammock skipped" and answers with the term, what P6 says and what Solvarium says, with Show in the table. "One name per concept" lists naming decisions (kind LOE everywhere, "phase" only in Gantt phase rows). Logic: logic/glossary.js. Tests: npm run test:ws-c10.',
    source: 'app/src/workspace/windows/F27Window.jsx, app/src/workspace/logic/glossary.js',
    pic: (A) => SVG(150,
      R(14, 16, 300, 56, 'box') + T(164, 36, 'Paste a warning', 'm') + T(26, 58, 'DPH=Hammock skipped - 2 activities', 'l mono')
      + AR(322, 44, 372) + R(376, 16, 250, 56, 'hot') + T(501, 38, 'Hammock', 'b') + T(501, 58, 'P6: LOE   Solvarium: LOE', 'm')
      + R(14, 88, 612, 46, 'box') + T(26, 108, 'A7 Start [NET] day 12 = SNET', 'l') + T(26, 126, 'Finish [NLT] makes float negative, finish stays', 'l m') + dot(A, 'M314,44 L376,44', '3s'),
      'A pasted import warning resolves to the glossary term Hammock'),
  },
  // ---------------------------------------------------------------- F28 Palette and hotkeys
  {
    id: 'ws-f28-palette', name: 'F28 Command palette (Ctrl+K)', kind: 'cmd',
    summary: 'One search box over every command, screen, view and saved project.',
    detail: 'Ctrl+K opens the palette overlay (workspace/quick/Palette.jsx). It searches the command registry: built-ins, every feature screen, the View menu, the main views and saved projects. Each row shows the command, its menu path and its shortcut; Enter runs it, Esc closes. A command that cannot run (role, read-only project, not available) stays visible but greyed with the reason. An empty query shows recent screens and suggestions (go to, find, calculate, level, save version, hotkeys, focus mode, undo). A prefix character switches mode (searchPalette and paletteMode in logic/commands.js) and matches use the typed words, aliases and keywords of the descriptors. The window F28 itself is the hotkey sheet, not the palette. Logic: logic/commands.js buildCommands, searchPalette. Tests: npm run test:ws-w3.',
    source: 'app/src/workspace/quick/Palette.jsx, app/src/workspace/logic/commands.js, app/src/workspace/features/F28.js, app/scripts/test-ws-w3.mjs',
    pic: (A) => SVG(150,
      R(14, 12, 420, 28, 'box', 14) + T(30, 31, 'Ctrl+K', 'l mono') + T(100, 31, 'level', 'l mono') + `<rect class="solid" x="${A ? 138 : 142}" y="20" width="2" height="12">${an(A, '<animate attributeName="opacity" values="1;0;1" dur="1s" repeatCount="indefinite"/>')}</rect>`
      + R(14, 46, 420, 26, 'hot', 6) + T(26, 63, 'Level resources', 'l b') + T(422, 63, 'key', 'mono')
      + R(14, 76, 420, 26, 'box', 6) + T(26, 93, 'Levelling results (F44)', 'l') + T(422, 93, 'key', 'mono')
      + R(14, 106, 420, 26, 'box', 6) + T(26, 123, 'Save version', 'l m') + T(422, 123, 'Ctrl+S', 'mono')
      + R(456, 46, 170, 56, 'box') + T(541, 68, 'Enter runs', 'b') + T(541, 88, 'Esc closes', 'm'),
      'Palette search for level shows matching commands with shortcuts'),
  },
  {
    id: 'ws-f28-hotkey-sheet', name: 'F28 Spider hotkey sheet', kind: 'screen',
    summary: 'The 52 Spider 17.6 hotkeys with what this app does with each, generated from the registry.',
    detail: 'Tab "Hotkeys" of the F28 window. The rows follow the order of the Spider 17.6 help (SPIDER_ROWS in logic/commands.js) and show the Spider key, the action, the status and the key used here. Status is Built (same key works), Alt key (the feature exists on a different key, for example F3 and Shift+F3 for find next and previous) or Not available. A filter (All, Built, Alt key, Not available) and a count of shown rows sit above. The list is generated from the command registry, so it cannot drift from what is bound. A platform switch (Windows/Linux or macOS) changes how keys are written: on macOS Ctrl maps to Cmd only where Spider has no use for Cmd, and Alt to Option. Logic: logic/commands.js sheetRows and logic/keys.js. Tests: npm run test:ws-w3.',
    source: 'app/src/workspace/windows/F28Window.jsx, app/src/workspace/logic/commands.js, app/src/i18n/ws/kb.js',
    pic: (A) => SVG(150,
      tbl(14, 14, 400, [['Spider key', 'Action', 'Status'], ['Ctrl+S', 'Save version', 'built'], ['F3', 'Find next', 'alt key'], ['F4', 'Import text', 'not available']], 2, 24)
      + tabs(430, 14, ['All', 'Built'], 0, 90) + tabs(430, 44, ['Alt key', 'N/A'], -1, 90) + T(528, 100, '52 rows, live status', 'm') + `<rect class="ring" x="14" y="62" width="400" height="22" rx="4">${an(A, '<animate attributeName="opacity" values="0;1;0" dur="2.4s" repeatCount="indefinite"/>')}</rect>`,
      'Hotkey sheet rows with status built, alt key and not available'),
  },
  {
    id: 'ws-f28-remap', name: 'F28 Keyboard settings: remap, conflicts, export', kind: 'screen',
    summary: 'Remap any command key, with conflict warnings, reset to Spider defaults, JSON export and import.',
    detail: 'Tab "Keyboard settings" (Settings > Keyboard). Each command row shows the Spider default, your key and a parity flag (same as Spider, differs, no Spider key). Press Change, then the new key; the combo is stored per user in the browser (logic/keys.js getKeymap, exportable). Before it is accepted the key is checked: an unusable combination is refused; a key owned by the window manager (for example the shell\'s window keys) cannot be reassigned; a key reserved by the browser cannot be taken by a page; a key already bound to another command offers Replace, which moves that command back to its default. Reset restores one command, Reset to Spider defaults all of them, and Export/Import JSON moves a keymap between machines (a file that is not a Solvarium keymap is rejected). The Platforms tab compares what the browser does with a Spider key against what this app does. Tests: npm run test:ws-w3.',
    source: 'app/src/workspace/windows/F28Window.jsx, app/src/workspace/logic/keys.js, app/src/i18n/ws/kb.js',
    pic: (A) => SVG(150,
      R(14, 16, 190, 40, 'box') + T(26, 40, 'Level resources', 'l') + R(214, 16, 100, 40, 'hot') + T(264, 40, 'Press key', 'b') + `<rect class="ring" x="214" y="16" width="100" height="40" rx="8">${an(A, '<animate attributeName="opacity" values="0;1;0" dur="1.6s" repeatCount="indefinite"/>')}</rect>`
      + AR(318, 36, 360) + R(364, 16, 262, 56, 'warn') + T(495, 38, 'Ctrl+W is the browser\'s', 'w') + T(495, 58, 'cannot be reassigned', 'w')
      + R(14, 80, 612, 52, 'box') + T(26, 102, 'Key already bound to another command', 'l') + R(430, 90, 80, 30, 'solid') + T(470, 110, 'Replace', 'w') + R(520, 90, 96, 30, 'box') + T(568, 110, 'Cancel'),
      'Remapping a key shows a browser-reserved warning and a Replace or Cancel conflict choice'),
  },
  {
    id: 'ws-f28-registry-api', name: 'F28 Registry coverage, data structure and API page', kind: 'engine',
    summary: 'How many registry commands have a handler, why the rest are not available, plus the tables and endpoints.',
    detail: 'Text only, no picture. Tab "Registry and API". It reports three counts: commands in the registry, built-in commands with a handler, and commands marked not available, each with its reason. Below, "Data structure and API description" lists the project tables with their fields and types and the HTTP endpoints this build serves (logic/dataDoc.js TABLES and ENDPOINTS). A test checks every field against a real project and every endpoint against the server sources, so the page is documentation that is verified. A Platforms tab lists per-platform key conflicts (what the browser does, what this app does, status). Tests: npm run test:ws-w3.',
    source: 'app/src/workspace/windows/F28Window.jsx, app/src/workspace/logic/dataDoc.js, app/src/workspace/logic/commands.js',
    pic: null,
  },
  // ---------------------------------------------------------------- F29 About
  {
    id: 'ws-f29-about-stamp', name: 'F29 About: version stamp and release notes', kind: 'screen',
    summary: 'App version, commit, data format and open version read from the build, plus the changelog.',
    detail: 'Tab "About". The version and data-format stamp is read from the build, never typed: app version (also in the footer), commit (same stamp as the Header and the server), data format (the number in the store key of every saved project, airl.projects.v1) and the open version with its data date or "no saved version is open". Copy build info puts the lines on the clipboard for a support request. Release notes are parsed from CHANGELOG.md (parseChangelog in help/releases.js) with an Unreleased section. The window is readable in the viewer role. Logic: workspace/logic/about.js. Tests: npm run test:ws-c10.',
    source: 'app/src/workspace/windows/F29Window.jsx, app/src/workspace/logic/about.js, app/src/help/releases.js',
    pic: (A) => SVG(140,
      R(14, 14, 300, 108, 'box') + T(164, 34, 'Version and data-format stamp', 'm') + T(30, 60, 'App version', 'l') + T(300, 60, 'x.y.z', 'mono') + T(30, 80, 'Commit', 'l') + T(300, 80, 'a1b2c3d', 'mono') + T(30, 100, 'Data format', 'l') + T(300, 100, 'v1', 'mono')
      + AR(322, 68, 366) + R(370, 14, 256, 108, 'hot') + T(498, 34, 'Release notes', 'b') + L(386, 50, 610, 50) + L(386, 68, 570, 68) + L(386, 86, 590, 86) + T(498, 112, 'from CHANGELOG.md', 'm')
      + `<rect class="solid" x="14" y="14" width="3" height="108" rx="1.5">${pulse(A)}</rect>`,
      'About shows version, commit, data format and changelog'),
  },
  {
    id: 'ws-f29-size-meter', name: 'F29 Single-file size meter', kind: 'screen',
    summary: 'Measures the single-file build against its 3.0 MB budget and the 4 MiB ceiling.',
    detail: 'Section "Single-file size meter" of the About tab. The budget is 3,000,000 bytes (the same figure scripts/test-singlefile-size.mjs enforces) and the ceiling 4 MiB (docs/RELEASE.md). The size is the last one recorded in the changelog, or measured from a built file you pick with "Measure a built file". It shows kilobytes, percent of the budget and headroom or the bytes over, with a state: within budget, over budget, over the 4 MiB ceiling, or unknown. The rebuild command is shown: npm run build, then node scripts/build-singlefile.mjs out.html. Logic: about.js sizeMeter. Tests: npm run test:ws-c10 and npm run test:singlefile-size.',
    source: 'app/src/workspace/windows/F29Window.jsx, app/src/workspace/logic/about.js, app/scripts/test-singlefile-size.mjs',
    pic: (A) => SVG(130,
      T(320, 26, 'Budget 3.0 MB', 'm') + R(40, 38, 560, 24, 'box', 12) + `<rect class="solid" x="40" y="38" width="${A ? 30 : 410}" height="24" rx="12">${an(A, '<animate attributeName="width" values="30;410" dur="3s" repeatCount="indefinite"/>')}</rect>`
      + L(540, 32, 540, 68, 'acc') + T(540, 86, '4 MiB ceiling', 'm') + T(250, 56, 'example 2.3 MB', 'w') + T(320, 112, 'headroom shown in bytes; over budget turns the state red', 'm'),
      'Single-file size bar filling toward the 3 MB budget with the 4 MiB ceiling marked'),
  },
  {
    id: 'ws-f29-offline-platforms', name: 'F29 Offline status, delivery forms and platforms', kind: 'screen',
    summary: 'What works with the network cut, the offline ZIP rule, delivery forms and supported platforms.',
    detail: 'Tabs "Offline & files" and "Platforms". Delivery forms: Local store (browser airl.projects.v1, no server, no plan limit), Organisation server (optional sign-in and records under server/ and deploy/, plan limits apply) and Desktop shell (decision: none planned; the single-file page and the ZIP cover offline use). The offline ZIP of the open version and the XML export share one file-name rule, code, version, data date; Download offline ZIP builds it. The Offline status table shows online or network cut and for each feature when offline: planning, analysis and reports run in the page; organisation sign-in falls back to the local store; record sync is not built (honestly marked open); AI model calls fall back to the rule-based agent or a local Ollama; server PDF falls back to browser print-to-PDF. Platforms lists Windows, macOS and Linux 64-bit with how each runs (start.bat, stop.bat or the browser app) and whether CI tests it (ubuntu-latest). Tests: npm run test:ws-c10.',
    source: 'app/src/workspace/windows/F29Window.jsx, app/src/workspace/logic/about.js, .github/workflows/test.yml',
    pic: (A) => SVG(150,
      R(14, 16, 150, 44, 'box') + T(89, 43, 'Planning, reports') + R(14, 70, 150, 44, 'box') + T(89, 97, 'Server PDF')
      + AR(170, 38, 226) + AR(170, 92, 226) + R(230, 16, 170, 44, 'solid') + T(315, 43, 'works', 'w') + R(230, 70, 170, 44, 'hot') + T(315, 97, 'falls back: print', 'b')
      + `<g>${L(420, 20, 440, 112, 'acc')}${R(446, 40, 180, 44, 'warn')}${T(536, 67, 'network cut', 'w')}${an(A, '<animate attributeName="opacity" values="1;.4;1" dur="2.4s" repeatCount="indefinite"/>')}</g>`,
      'With the network cut planning still works and server PDF falls back to browser print'),
  },
  {
    id: 'ws-f29-privacy', name: 'F29 Privacy: telemetry off, crash reports opt-in', kind: 'screen',
    summary: 'Telemetry is off and cannot be switched on; a crash report is only prepared locally if you opt in.',
    detail: 'Tab "Privacy". Usage telemetry shows OFF with the statement that nothing about your use leaves the machine and no analytics library is loaded; a scan of package.json and index.html reports how many analytics libraries or hosts it found (0 expected). Crash reports are opt-in and off by default: when on, an uncaught error is kept in this window as a report you can copy. The report holds app version, commit, platform, error and function names, and never activity names, dates, costs, resources or file names. This build has no reporting endpoint, so nothing is ever sent; you copy the text into a support request. A report preview with a sample error is shown. Tests: npm run test:ws-c10 includes the analytics scan.',
    source: 'app/src/workspace/windows/F29Window.jsx, app/src/workspace/logic/about.js',
    pic: (A) => SVG(130,
      R(14, 16, 190, 90, 'box') + T(109, 38, 'Usage telemetry', 'm') + R(64, 50, 90, 34, 'off', 17) + T(109, 72, 'OFF', 'b')
      + R(224, 16, 230, 90, 'box') + T(339, 38, 'Crash report (opt-in)', 'm') + R(254, 50, 170, 24, 'hot', 5) + T(264, 66, 'v, commit, platform, error', 'l mono') + T(339, 94, 'no names, dates, costs', 'm')
      + R(474, 16, 152, 90, 'box') + T(550, 56, 'Nothing is sent', 'b') + T(550, 78, 'copy it yourself', 'm') + `<path class="ln" d="M474,61 L454,61">${an(A, '<animate attributeName="opacity" values="1;.3;1" dur="3s" repeatCount="indefinite"/>')}</path>`,
      'Telemetry off, crash report holds only technical fields and is never sent'),
  },

  // ---------------------------------------------------------------- F30 Headless CLI and automation API
  {
    id: 'ws-f30-console', name: 'F30 Run console and exit codes', kind: 'screen',
    summary: 'Runs product-cli run script.pscript on stand-in files with a streamed log and exit code 0, 1 or 2.',
    detail: 'Tab "Console" of the Headless CLI window (Alt+J). You type or pick an example command: nightly quiet run, full log, dry run with a JSON report, monthly control, a House A script, the same script as a viewer, or a missing file. The line has the form product-cli run <script> [--macros f] [--quiet] [--dry-run] [--skip-unsupported] [--json file] [--root dir] [--user name] [--role viewer|planner|admin] [--profile auto|day|spider]; the program name schedmate-cli is accepted too. The same parser and runner (logic/cmdCli.js) sits behind scripts/schedmate-cli.mjs, so what a nightly job prints is what the window shows. The log streams line by line with Stop available; the exit code is 0 clean, 1 finished with warnings, 2 a command aborted or was refused or the call was wrong. A badge says whether a second session gives the identical project and log (headless parity). Files written with --json are listed. Tests: npm run test:ws-c11.',
    source: 'app/src/workspace/windows/F30Window.jsx, app/src/workspace/logic/cmdCli.js, app/src/workspace/logic/cmdSession.js, app/scripts/schedmate-cli.mjs',
    pic: (A) => SVG(160,
      R(14, 12, 612, 28, 'box', 14) + T(28, 31, '$ product-cli run nightly.pscript --quiet', 'l mono')
      + R(14, 48, 440, 100, 'box') + ['load Riverside', 'PROJCALCSCHED ok', 'warn: 2 links skipped'].map((t, i) => `<g>${T(28, 70 + i * 22, t, 'l mono' + (i === 2 ? '' : ' m'))}${an(A, `<animate attributeName="opacity" values="0;0;1;1" keyTimes="0;${(i + 1) / 5};${(i + 1.6) / 5};1" dur="5s" repeatCount="indefinite"/>`)}</g>`).join('')
      + [['0', 'clean', 'off'], ['1', 'warnings', 'warn'], ['2', 'aborted', 'box']].map((e, i) => R(472, 48 + i * 34, 154, 30, i === 1 ? 'hot' : 'box', 8) + T(486, 68 + i * 34, 'Exit ' + e[0], 'l b') + T(560, 68 + i * 34, e[1], 'l m')).join(''),
      'Console log streaming with exit code 1 for warnings'),
  },
  {
    id: 'ws-f30-json-golden', name: 'F30 JSON reports and golden replay', kind: 'screen',
    summary: 'One JSON report per calculation command, and the House A scripts replayed against recorded results.',
    detail: 'Tabs "JSON reports" and "Golden replay". Each calculation command in a script yields a JSON report (the Copy JSON button copies it); PROJCALCSCHEDRES adds the best-order makespan and whether that order replays through AIRL. The four sample scripts are House A 1, House A 2, the optimisation script and the monthly control script. Golden replay runs each script on the stand-in project and compares with the recorded result (match or differs); the real client files are checked only when their folder is set through AIRL_P6_DIR and keys in fixtures.local.json and otherwise show "skipped: not on this machine". Real files never enter the repository. Logic: logic/cmdDemo.js goldenReplay, cmdSession.js reportJson. Tests: npm run test:ws-c11.',
    source: 'app/src/workspace/windows/F30Window.jsx, app/src/workspace/logic/cmdDemo.js, app/src/workspace/logic/cmdSession.js',
    pic: (A) => SVG(150,
      R(14, 14, 200, 120, 'box') + T(114, 34, 'JSON report', 'm') + T(28, 58, '{ "command":', 'l mono') + T(40, 78, '"PROJCALCSCHED",', 'l mono') + T(40, 98, '"makespan": 227 }', 'l mono') + T(114, 124, 'copy as JSON', 'm')
      + AR(222, 74, 268) + tbl(272, 22, 354, [['Script', 'Recorded', 'Stand-in', 'Real'], ['CF 1', '227 wd', 'match', 'skipped'], ['CF 2', '231 wd', 'match', 'skipped']], -1, 26)
      + `<rect class="ring" x="272" y="48" width="354" height="24" rx="4">${an(A, '<animate attributeName="opacity" values="0;1;0" dur="2.4s" repeatCount="indefinite"/>')}</rect>` + T(449, 118, 'real files only with AIRL_P6_DIR', 'm'),
      'JSON report from a script and golden replay table: recorded versus stand-in result'),
  },
  {
    id: 'ws-f30-hosted-api', name: 'F30 Hosted API rules, codes and personal tokens', kind: 'engine',
    summary: 'The server\'s script-run rules (200, 400-404, 413), a rules model you can try, and personal API tokens.',
    detail: 'Tab "Hosted API". The hosted run takes a script and files and answers: 200 with the report (exit 0, 1 or 2), 400 not a script run, 401 no session or token, 402 the project is archived or beyond the plan limit and the script writes, 403 the role (lowered by the token scope) may not run the command, 404 not a member or the object is not in the organisation (never 403, so a stranger cannot tell it exists), 413 script or file too large (limits: script 1,000,000 characters, 200 files, 2,000,000 bytes per file). "Try the rules" is a model of those rules for organisation, role, token and project state that shows "Runs as <role>" and the verdict; the live route is tested against the real server. "Your personal API token" (needs a hosted sign-in) lists, creates and revokes tokens: a token is minted by a member, never exceeds that member\'s role, opens only script and workflow runs and read-only /api/v1 routes, is shown once and stored as a hash, and revoking stops it at once. Logic: logic/hostedApi.js, logic/tokenApi.js. Tests: npm run test:ws-c11 and test-ws-c11-server.mjs.',
    source: 'app/src/workspace/windows/F30Window.jsx, app/src/workspace/logic/hostedApi.js, app/src/workspace/logic/tokenApi.js, app/scripts/test-ws-c11-server.mjs',
    pic: (A) => SVG(150,
      R(14, 14, 120, 50, 'box') + T(74, 36, 'Token') + T(74, 53, 'role viewer', 'm') + R(14, 78, 120, 50, 'box') + T(74, 100, 'Project') + T(74, 117, 'archived', 'm')
      + AR(140, 39, 214) + AR(140, 103, 214) + `<path class="hot" d="M250,71 L290,40 L330,71 L290,102 z">${an(A, '<animate attributeName="opacity" values="1;.5;1" dur="2s" repeatCount="indefinite"/>')}</path>` + T(290, 75, 'rules', 'b')
      + [['403', 'role may not write', 14], ['402', 'archived: read-only', 52], ['404', 'object not in org', 90]].map(r => R(380, r[2], 246, 34, 'box') + T(412, r[2] + 22, r[0], 'b') + T(530, r[2] + 22, r[1], 'm')).join('') + dot(A, 'M330,71 L380,31', '3s') + dot(A, 'M330,71 L380,69', '3s', '1s'),
      'Hosted run rules: role and project state decide 403, 402 or 404'),
  },
  {
    id: 'ws-f30-openapi-bindings', name: 'F30 OpenAPI browser and JS / Python bindings', kind: 'io',
    summary: 'Every route as OpenAPI with search and tags, plus copy-ready JavaScript and Python samples.',
    detail: 'Tabs "OpenAPI" and "JS and Python". The OpenAPI tab lists all routes of the hosted API (the same list the server serves at GET /api/openapi.json) with a search, a tag filter and a count "n of m routes"; columns are method, path, summary, auth and codes. Download openapi.json saves the document and Copy JSON copies it. The bindings tab shows a JavaScript and a Python sample (jsSample, pythonSample) with Copy sample, and "Try the calls on the open project" runs run() and command() from scriptApi.js in a sandbox copy, so the open project is not changed. Tests: npm run test:ws-c11.',
    source: 'app/src/workspace/windows/F30Window.jsx, app/src/workspace/logic/hostedApi.js, app/src/workspace/logic/scriptApi.js',
    pic: (A) => SVG(150,
      tbl(14, 14, 330, [['Method', 'Path', 'Auth'], ['POST', '/api/scripts/run', 'token'], ['GET', '/api/v1/projects', 'token'], ['GET', '/api/openapi.json', 'none']], 1, 26)
      + R(362, 14, 264, 104, 'box') + T(494, 34, 'JavaScript / Python', 'm') + T(376, 60, 'run(script, files)', 'l mono') + T(376, 80, 'command("PROJCALC")', 'l mono') + T(494, 106, 'sandbox copy, project unchanged', 'm')
      + `<rect class="ring" x="14" y="40" width="330" height="24" rx="4">${an(A, '<animate attributeName="opacity" values="0;1;0" dur="2.4s" repeatCount="indefinite"/>')}</rect>`,
      'OpenAPI route table and JS and Python call samples'),
  },
  {
    id: 'ws-f30-regression', name: 'F30 Regression harness', kind: 'engine',
    summary: 'Six checks that keep the headless path and the screen identical, also run in CI.',
    detail: 'Tab "Regression". Run all executes six named checks: R1 House A script 1 replays to the golden dates, R2 script 2 (Standard levelling) replays to the golden dates, R3 the nightly Riverside run exits 1 with two warnings, R4 the command line and the window give the same JSON report, R5 a viewer is refused a writing command (403) and a hidden object is 404, R6 the hosted run answers 402 on an archived project. Each row shows the expected exit code, the suite (test:ws-c11) and pass or fail. The same checks run in CI as npm run test:ws-c11. Logic: hostedApi.js REGRESSION.',
    source: 'app/src/workspace/windows/F30Window.jsx, app/src/workspace/logic/hostedApi.js, app/scripts/test-ws-c11.mjs',
    pic: (A) => SVG(160,
      ['R1 CF script 1 golden', 'R2 CF script 2 golden', 'R3 nightly exit 1', 'R4 CLI = window report', 'R5 viewer 403 / 404', 'R6 archived 402'].map((t, i) => R(14 + (i % 2) * 310, 14 + Math.floor(i / 2) * 36, 300, 30, 'box') + T(28 + (i % 2) * 310, 34 + Math.floor(i / 2) * 36, t, 'l') + `<circle class="solid" cx="${296 + (i % 2) * 310}" cy="${29 + Math.floor(i / 2) * 36}" r="7">${an(A, `<animate attributeName="opacity" values="0.2;1;1" keyTimes="0;${(i + 1) / 7};1" dur="5s" repeatCount="indefinite"/>`)}</circle>`).join('')
      + T(320, 146, 'Run all: 6 / 6 pass', 'b'),
      'Six regression checks lighting up as they pass'),
  },
  // ---------------------------------------------------------------- F31 Undo list and logbook
  {
    id: 'ws-f31-undo-table', name: 'F31 Undo table and Revert here', kind: 'screen',
    summary: 'Every labelled step of the open version; click a row and revert to the state before it.',
    detail: 'Tab "Undo table" of the Undo list and logbook window. It lists, newest first, every step of the open version (edit, calculation, agent Accept, import, alert, data change) with kind and time; a filter narrows by kind (All, Edits, Calc, Agent, Import, Alert, Data). Selecting a row shows "Revert to the state before step N - label. Steps N to M move to Redo" and the button Revert here applies it, with Clear selection beside it. A "What this step restores" check compares the state before the step with now: display, finish, overloaded days and logic hash, marked same or differs. The list belongs to the open version: opening another version clears it (and Redo) and the window says so, showing how many unsaved edits are not in a saved version yet, so you Save version first. Redo walks forward. Every F26 bulk operation and every api.commit is one step. State: state/history.js. Tests: npm run test:ws-c08.',
    source: 'app/src/workspace/windows/F31Window.jsx, app/src/state/history.js, app/src/workspace/logic/undoHistory.js, app/scripts/test-ws-c08.mjs',
    pic: (A) => SVG(160,
      tbl(14, 12, 380, [['#', 'Step', 'Kind'], ['4', 'Replace (3)', 'Edits'], ['3', 'Calculate', 'Calc'], ['2', 'Accept proposal', 'Agent'], ['1', 'Import XER', 'Import']], 2, 24)
      + `<rect class="ring" x="14" y="62" width="380" height="22" rx="4">${an(A, '<animate attributeName="opacity" values="0;1;0" dur="2.4s" repeatCount="indefinite"/>')}</rect>`
      + R(412, 12, 214, 96, 'box') + T(519, 34, 'Revert to before step 3', 'm') + T(519, 52, 'steps 3-4 move to Redo', 'm') + R(446, 66, 146, 30, 'solid', 15) + T(519, 86, 'Revert here', 'w')
      + T(320, 144, 'opening another version clears the list', 'm'),
      'Undo table with step 3 selected and the Revert here button'),
  },
  {
    id: 'ws-f31-logbook', name: 'F31 Logbook from the audit trail', kind: 'screen',
    summary: 'Who changed which object and field, from what to what, from the append-only audit trail.',
    detail: 'Tab "Logbook". It reads the append-only audit trail of the project and shows the last N rows with user, time, object, field, before and after. N is "Logbook depth", set in this window (the table keeps N entries; the audit log keeps everything), and a link opens the whole audit log read-only. Empty state: "No logged edits for this project yet". The logbook is read-only: undoing happens in the Undo table, while the logbook is the evidence of who did what. Rows come from app.histLogbook(depth) in state/history.js; the full log opens in the AuditLogView. Tests: npm run test:ws-c08.',
    source: 'app/src/workspace/windows/F31Window.jsx, app/src/state/history.js, app/src/views/AuditLogView.jsx, server/audit.mjs',
    pic: (A) => SVG(140,
      tbl(14, 14, 612, [['User', 'Object', 'Field', 'Before', 'After'], ['ana', 'A5', 'duration', '5', '8'], ['ben', 'A9', 'name', 'Zone', 'Area'], ['ana', 'A12', 'calendar', '5d', '6d']], 2, 26)
      + `<rect class="ring" x="14" y="66" width="612" height="24" rx="4">${an(A, '<animate attributeName="opacity" values="0;1;0" dur="2.6s" repeatCount="indefinite"/>')}</rect>` + T(320, 128, 'Logbook depth N rows; full audit log is read-only', 'm'),
      'Logbook rows: user, object, field, before and after'),
  },

  // ---------------------------------------------------------------- F32 Cost
  {
    id: 'ws-f32-components', name: 'F32 Cost components', kind: 'screen',
    summary: 'Define cost components: unit cost or income, formula, discount, capitalisation, use in scheduling and risk.',
    detail: 'Tab "Components" of the Cost window. A component has a code, name, basis (fixed, per hour, per volume, per working day, amount or formula), unit cost (negative means income), quantity, an optional formula, a discount %, a capitalisation flag (cost is capitalised, not expensed), flags for use in scheduling (cost-constrained scheduling) and use in risk (the cost-risk run), a funding flag (money in, shown on the Funding screen) and a currency. The number of components is unlimited. User fields (numbers a formula reads as UserField:name) are edited here too, and a formula component takes an expression such as Cost:.. * UserField:.. with a "Tried this session" table of formulas typed and their result (accepted or rejected). The model is kept on the project as project.ext.F32 and priced on the schedule the other screens show. A switch on top flips between This project and a read-only House A example estimate. Logic: logic/costModel.js, costFormula.js. Tests: npm run test:ws-c06.',
    source: 'app/src/workspace/windows/F32Window.jsx, app/src/workspace/logic/costModel.js, app/src/workspace/logic/costFormula.js, app/src/i18n/ws/c06.strings.js, app/scripts/test-ws-c06.mjs',
    pic: (A) => SVG(150,
      tbl(14, 14, 612, [['Code', 'Component', 'Basis', 'Unit cost', 'Cap', 'Sched'], ['LAB', 'Labour', 'per hour', '18.00', '-', 'yes'], ['CON', 'Concrete', 'per volume', '95.00', 'yes', 'yes'], ['GRT', 'Grant', 'amount', '-40000', '-', '-']], 2, 26)
      + `<rect class="ring" x="14" y="66" width="612" height="24" rx="4">${an(A, '<animate attributeName="opacity" values="0;1;0" dur="2.6s" repeatCount="indefinite"/>')}</rect>` + T(320, 126, 'negative unit cost = income; flags: capitalised, scheduling, risk, funding', 'm'),
      'Cost component table with basis, unit cost and flags'),
  },
  {
    id: 'ws-f32-entries', name: 'F32 Cost entries and the cost formula', kind: 'screen',
    summary: 'Attach fixed, per-hour or per-volume amounts to activities, resources, materials and phases.',
    detail: 'Tab "Entries". An entry links a component to an object: the whole project, an activity, a resource, an assignment, a material or a phase. Each entry has Fix, Hour and Per volume values, each with Plan and Fact columns, and the object shows its total. The line TOTAL = FIX + HOUR x hours + PER VOLUME x volume - DISCOUNT is printed in the window; a blank hour or volume rate takes the component rate in force on each day (see Periods). The activity volume can be edited from the same tab, and entries tied to materials point you to F59. "Migrate fixed costs from Time-Cost setup" adds the old fixed amounts as FX entries, with a migration check and the message "n fixed amounts added" or "Nothing to migrate". Entries on activities are spread over the days the activity runs. Tests: npm run test:ws-c06.',
    source: 'app/src/workspace/windows/F32Window.jsx, app/src/workspace/logic/costModel.js, app/src/workspace/logic/materials.js',
    pic: (A) => SVG(150,
      R(14, 14, 190, 120, 'box') + T(109, 34, 'Activity A12', 'm') + T(28, 60, 'FIX', 'l') + T(190, 60, '2,000', 'mono') + T(28, 82, 'HOUR x 120 h', 'l') + T(190, 82, '2,160', 'mono') + T(28, 104, 'VOLUME x 40', 'l') + T(190, 104, '3,800', 'mono') + T(28, 126, 'DISCOUNT', 'l') + T(190, 126, '-8 %', 'mono')
      + AR(212, 74, 264) + R(268, 40, 150, 70, 'hot') + T(343, 66, 'TOTAL', 'b') + T(343, 90, 'sum - discount', 'm') + `<rect class="ring" x="268" y="40" width="150" height="70" rx="8">${an(A, '<animate attributeName="opacity" values="0;1;0" dur="2.4s" repeatCount="indefinite"/>')}</rect>`
      + R(440, 40, 186, 70, 'box') + T(533, 66, 'blank rate takes', 'm') + T(533, 88, 'the rate in force', 'm'),
      'Cost entry fix, hour and volume parts add to a total less discount'),
  },
  {
    id: 'ws-f32-periods', name: 'F32 Component periods', kind: 'screen',
    summary: 'Change a component rate over time by a new rate or a percent change.',
    detail: 'Tab "Periods". A row gives a start date and either a rate (a new unit cost) or a percent change on the previous one; a rate row sets the cost, a % row changes it (7.00 then +3 % = 7.21). Before the first row the base unit cost applies, and each day of an activity is priced at the rate in force on that day. The tab shows the in-force rate and how many days are priced at it. Add and edit periods per component. This is the mechanism behind price escalation without duplicating entries. Tests: npm run test:ws-c06.',
    source: 'app/src/workspace/windows/F32Window.jsx, app/src/workspace/logic/costModel.js',
    pic: (A) => SVG(140,
      L(40, 100, 600, 100) + R(40, 70, 160, 30, 'box', 4) + T(120, 90, '7.00 base') + R(200, 56, 160, 44, 'hot', 4) + T(280, 82, '+3 % = 7.21') + R(360, 40, 240, 60, 'box', 4) + T(480, 74, '7.50 new rate')
      + T(200, 120, 'start', 'm') + T(360, 120, 'start', 'm') + `<circle class="solid" cx="40" cy="100" r="6">${an(A, '<animate attributeName="cx" values="40;600" dur="5s" repeatCount="indefinite"/>')}</circle>` + T(320, 24, 'each day is priced at the rate in force', 'm'),
      'Rate steps up on period dates: base 7.00, plus 3 percent, then a new rate'),
  },
  {
    id: 'ws-f32-calculation', name: 'F32 Calculation, profile and cost centres', kind: 'engine',
    summary: 'Actual before the data date, planned after it; by component, centre and phase, reconciled to the cent.',
    detail: 'Tabs "Calculation" and "Time-phased profile". The calculation prices the schedule on screen: actual cost before the data date and planned cost after it, shown by component, by cost centre (from the Cost centres screen F58, "No cost centres yet" otherwise) and by phase (WBS; time-related cost stays at project level). A badge reads "Totals agree to the cent" or "Totals do not agree" so the three views are proven equal. The profile is a time-phased bar chart in buckets with a cumulative line, coloured actual before the data date and planned after. Logic: logic/costModel.js, costCentres.js. Tests: npm run test:ws-c06.',
    source: 'app/src/workspace/windows/F32Window.jsx, app/src/workspace/logic/costModel.js, app/src/workspace/logic/costCentres.js',
    pic: (A) => SVG(160,
      [30, 44, 58, 50, 64, 40, 34].map((h, i) => R(40 + i * 54, 110 - h, 40, h, i < 3 ? 'solid' : 'box', 3)).join('') + L(40, 110, 420, 110)
      + `<path class="acc" d="M60,100 L114,84 L168,60 L222,50 L276,34 L330,28 L384,22" fill="none">${an(A, '<animate attributeName="opacity" values="0;1;1" keyTimes="0;.4;1" dur="4s" repeatCount="indefinite"/>')}</path>` + L(168, 14, 168, 114, 'acc') + T(168, 128, 'data date', 'm') + T(110, 128, 'actual', 'm') + T(300, 128, 'planned', 'm')
      + R(450, 20, 176, 90, 'box') + T(538, 44, 'By component', 'm') + T(538, 62, 'By centre', 'm') + T(538, 80, 'By phase', 'm') + R(466, 88, 144, 18, 'hot', 9) + T(538, 101, 'agree to the cent', 'b'),
      'Time-phased cost profile, actual before the data date and planned after, with reconciled totals'),
  },
  {
    id: 'ws-f32-options', name: 'F32 Cost calculation options (F8)', kind: 'screen',
    summary: 'Primary options of the cost calculation, saved with the version.',
    detail: 'Tab "Options (F8)", the cost calculation options of Spider\'s F8. Options saved with the version: Material assignment cost (price material assignments), Phase supply/consumption (supply at phase start or finish), Archive (write to the archive after a calculation), Material schedule (use it), Data-distribution template (even spread over the project, all at the start, or all at the finish) and Resource centre. The template spreads an estimate (an amount or formula component) over time, while entries on activities are always spread over the days the activity runs. Each option can show "Not used" or "needs" another screen (materials F59, centres F58). Tests: npm run test:ws-c06.',
    source: 'app/src/workspace/windows/F32Window.jsx, app/src/workspace/logic/costModel.js',
    pic: (A) => SVG(140,
      R(14, 14, 300, 112, 'box') + ['Price material assignments', 'Write to archive after calculation', 'Use material schedule'].map((t, i) => `<rect class="${i === 1 ? 'solid' : 'box'}" x="28" y="${30 + i * 32}" width="18" height="18" rx="4"/>` + T(56, 44 + i * 32, t, 'l')).join('')
      + R(340, 14, 286, 112, 'box') + T(483, 34, 'Data-distribution template', 'm') + [['Even', 40], ['Start', 40], ['Finish', 40]].map((o, i) => R(356 + i * 88, 50, 80, 28, i === 0 ? 'hot' : 'box', 14) + T(396 + i * 88, 69, o[0], i === 0 ? 'b' : 'm')).join('') + [10, 50, 94].map((x, i) => `<rect class="solid" x="${356 + x * 2.5}" y="${112 - 12}" width="14" height="12" rx="2"/>`).join(''),
      'Cost options checklist and distribution template choice'),
  },
  // ---------------------------------------------------------------- F33 Discrepancy and gap register
  {
    id: 'ws-f33-gap-register', name: 'F33 Gap register G-01 to G-20', kind: 'screen',
    summary: 'The 20 gaps of the Spider PRD with our status, owner and closing story.',
    detail: 'Main table of the Discrepancies and gap register. Columns: gap (Spider PRD section 21), impact and plan (both from the PRD) and our own status (Built, Partial, Missing, Not applicable), owner, closing story and review date, which any role above viewer can edit (saved with the project through api.setExt); a viewer can read the register but not change it. Export Markdown downloads it. The register is structured data in logic/gaps.js (GAPS) so a test can check that every row carries an owner and a story. Tests: npm run test:ws-c10.',
    source: 'app/src/workspace/windows/F33Window.jsx, app/src/workspace/logic/gaps.js, docs/prds, app/scripts/test-ws-c10.mjs',
    pic: (A) => SVG(150,
      tbl(14, 14, 612, [['Gap', 'Impact', 'Solvarium', 'Owner', 'Story'], ['G-05', 'high', 'Partial', 'planner', 'SP-xx'], ['G-18', 'medium', 'Built', 'admin', 'SP-xx'], ['G-20', 'low', 'Missing', 'planner', 'SP-xx']], 2, 26)
      + `<rect class="ring" x="14" y="66" width="612" height="24" rx="4">${an(A, '<animate attributeName="opacity" values="0;1;0" dur="2.4s" repeatCount="indefinite"/>')}</rect>` + T(320, 128, 'status, owner, story and review date are ours; gap and plan come from the PRD', 'm'),
      'Gap register rows with status, owner and closing story'),
  },
  {
    id: 'ws-f33-discrepancies', name: 'F33 Book versus Spider discrepancies', kind: 'screen',
    summary: 'Where the book value and the Spider engine value differ, and which one the test asserts.',
    detail: 'Section "Discrepancies: book versus Spider engine". The first eight rows are PRD 20.3, the last two were found while computing and are open points. Each row has item, book value, Spider value, the value asserted by the test, the basis and a note; a filter shows All, Asserted, Informational or Excluded. The rule is printed: tests assert the Spider engine value, and the book value is recorded as informational and never turned into an assertion. Rows that can be recomputed are marked "checked here" or "does not recompute". Click a row and "Copy as test comment" copies that one discrepancy (with none picked, every row shown is copied) in the form a test file can carry. Tests: npm run test:ws-c10.',
    source: 'app/src/workspace/windows/F33Window.jsx, app/src/workspace/logic/gaps.js',
    pic: (A) => SVG(150,
      tbl(14, 14, 420, [['Item', 'Book', 'Spider', 'Asserted'], ['Total float', '12', '11', 'Spider'], ['Free float', '4', '4', 'both'], ['Duration', '30', '29', 'Spider']], 1, 26)
      + AR(440, 66, 486) + R(490, 36, 136, 56, 'hot') + T(558, 60, 'Copy as test', 'b') + T(558, 78, 'comment', 'b') + T(320, 128, 'book value stays informational, never asserted', 'm') + dot(A, 'M440,66 L490,66', '3s'),
      'Discrepancy rows book versus Spider with the test asserting the Spider value'),
  },
  {
    id: 'ws-f33-evidence-parity-log', name: 'F33 Evidence runs, engine parity and release-review log', kind: 'screen',
    summary: 'G-18 evidence runs with tolerances, what the resource-scheduling parity settled and left open, and a dated review log.',
    detail: 'Three sections. Evidence-run list (G-18): semantics that exist only as documentation get a targeted run before v1, each with tag, fixture and tolerance; a mismatch beyond the stated tolerance fails the test, and Solvarium tests are labelled Solvarium semantics, not Spider parity. Engine parity lists what the notes in HANDOFF.md on Spider resource-constrained scheduling settled and what is open. The Release-review log is a dated list (title and what was decided, Add entry) kept with the project data and reviewed at each release. Tests: npm run test:ws-c10.',
    source: 'app/src/workspace/windows/F33Window.jsx, app/src/workspace/logic/gaps.js, HANDOFF.md',
    pic: (A) => SVG(150,
      R(14, 14, 200, 120, 'box') + T(114, 34, 'Evidence runs', 'm') + ['semantics', 'fixture', 'tolerance'].map((t, i) => T(28, 58 + i * 22, t, 'l')).join('')
      + R(226, 14, 200, 120, 'box') + T(326, 34, 'Parity', 'm') + R(240, 46, 172, 34, 'solid', 6) + T(326, 68, 'settled', 'w') + R(240, 88, 172, 34, 'warn', 6) + T(326, 110, 'open', 'w')
      + R(438, 14, 188, 120, 'box') + T(532, 34, 'Release log', 'm') + ['2026-09 decided X', '2026-10 decided Y'].map((t, i) => R(450, 46 + i * 36, 164, 28, 'hot', 5) + T(462, 64 + i * 36, t, 'l mono')).join('') + `<rect class="ring" x="450" y="46" width="164" height="28" rx="5">${an(A, '<animate attributeName="opacity" values="0;1;0" dur="2.6s" repeatCount="indefinite"/>')}</rect>`,
      'Evidence runs, parity status and release-review log'),
  },
  // ---------------------------------------------------------------- F34 Performance Input
  {
    id: 'ws-f34-input-grid', name: 'F34 Performance Input grid', kind: 'screen',
    summary: 'Enter progress for a period: volume done, actual dates, remaining time, material cost.',
    detail: 'Tab "Performance input". Choose the Period end (the new data date) and the Volume field: Volume [Done from Start] (cumulative) or Volume [Done in Period]. Activities enter the grid with Add to Performance Input (selected rows) or Add activity, and "Only activities in Performance Input" filters the view. Columns: level, code, name, type, start, finish, volume plan, before, done and remaining, Physical %, duration hours before, spent and remaining, quantity actual, resource-hours done, workload actual, material cost before, consumed and fixed, actual start, actual finish and a Result column with flags. Progress rules: Duration activities take progress from volume done and the actual finish (Dur. h spent and Workload actual are ignored and flagged by name); Productivity activities take the remaining duration from volume remaining. On a Spider profile the window says the Spider minute CPM has no actuals, so numbers follow the day grid, with a button to show the day-grid schedule. Logic: logic/perfInput.js. Tests: npm run test:ws-c08.',
    source: 'app/src/workspace/windows/F34Window.jsx, app/src/workspace/logic/perfInput.js, app/scripts/test-ws-c08.mjs',
    pic: (A) => SVG(150,
      tbl(14, 14, 612, [['Code', 'Name', 'Plan', 'Done', 'Phys %', 'Act. finish'], ['A4', 'Slab Zone A', '120', '120', '100', '12 Jun'], ['A5', 'Slab Zone B', '120', '60', '50', ''], ['A6', 'Walls', '80', '0', '0', '']], 2, 26)
      + `<rect class="solid" x="${A ? 330 : 330}" y="62" width="${A ? 10 : 20}" height="22" rx="4">${an(A, '<animate attributeName="width" values="4;60;60" keyTimes="0;.5;1" dur="3s" repeatCount="indefinite"/>')}</rect>`
      + T(320, 126, 'Volume [Done from Start] or [Done in Period]', 'm'),
      'Performance input rows: volume done becomes physical percent'),
  },
  {
    id: 'ws-f34-apply', name: 'F34 Apply a period and dry run', kind: 'life',
    summary: 'Apply transfers progress, archives the period, moves the data date and saves the next version.',
    detail: 'The Apply dialog. Apply transfers the progress to the schedule, appends the period to the performance archive, moves the data date to the period end, reschedules and saves the next version; the version it started from is never changed. Options: Reschedule (F9, always done because every change re-solves), Level as well (Ctrl+F9, levels the new version once open) and Recalculate cost and EVA (F8), which reports BCWS, BCWP, ACWP, SPI and CPI at the new data date. Dry run lists rows read, activities that change, and the finish before and after, and writes no version, archive entry or project change. The result panel offers Compare with the base (F36), Variance and Trend. If the open schedule is not a stored project, Apply changes it in place as one undo step. The period must end after it starts. Logic: logic/perfApply.js. Tests: npm run test:ws-c08.',
    source: 'app/src/workspace/windows/F34Window.jsx, app/src/workspace/logic/perfApply.js, app/scripts/test-ws-c08.mjs',
    pic: (A) => SVG(150,
      R(14, 40, 120, 60, 'box') + T(74, 66, 'Update 3') + T(74, 84, 'unchanged', 'm') + AR(140, 70, 188) + R(192, 40, 130, 60, 'hot') + T(257, 66, 'Apply period', 'b') + T(257, 84, 'data date moves', 'm')
      + AR(328, 70, 376) + R(380, 40, 120, 60, 'solid') + T(440, 66, 'Update 4', 'w') + T(440, 84, 'new version', 'w') + R(520, 24, 106, 32, 'box') + T(573, 44, 'Archive +1', 'm') + R(520, 84, 106, 32, 'box') + T(573, 104, 'EVA at DD', 'm')
      + dot(A, 'M134,70 L192,70 M322,70 L380,70', '4s') + T(320, 140, 'Dry run writes nothing', 'm'),
      'Apply creates the next version and archive entry; the base version stays unchanged'),
  },
  {
    id: 'ws-f34-archive-materials', name: 'F34 Performance archive and actual material costs', kind: 'screen',
    summary: 'Read-only archive of every applied period, and the actual material cost entry tab.',
    detail: 'Tab "Performance archive": a list of periods (version from to version, with data date) and, for the picked period, its fact rows with volume from start, volume in period and actual cost; clicking a row shows its assignments (pro rata to units). The archive is read-only and every applied period stays with the version it created ("No period has been applied yet" until then). Tab "Actual material costs" holds material costs entered for the period and shows "No material costs entered yet" when empty; these feed the Mat. cost columns of the input grid. Tests: npm run test:ws-c08.',
    source: 'app/src/workspace/windows/F34Window.jsx, app/src/workspace/logic/perfInput.js, app/src/workspace/logic/perfApply.js',
    pic: (A) => SVG(150,
      tbl(14, 14, 250, [['Period', 'Versions'], ['Jun 1-7', 'U2 to U3'], ['Jun 8-14', 'U3 to U4']], 1, 26)
      + AR(272, 52, 316) + tbl(320, 14, 306, [['Activity', 'Vol start', 'Vol period', 'Cost'], ['A5', '60', '20', '1,800'], ['A6', '10', '10', '900']], -1, 26)
      + `<rect class="ring" x="14" y="40" width="250" height="24" rx="4">${an(A, '<animate attributeName="opacity" values="0;1;0" dur="2.4s" repeatCount="indefinite"/>')}</rect>` + T(320, 126, 'every applied period stays with the version it created', 'm'),
      'Archive periods listed with fact rows for the selected period'),
  },

  // ---------------------------------------------------------------- F35 Command registry, policy, bridge
  {
    id: 'ws-f35-registry', name: 'F35 Command registry table', kind: 'screen',
    summary: 'All script commands with family, status (implemented, stub, unsupported), role and effect.',
    detail: 'Opens with Alt+K. The registry lists 364 script commands plus Solvarium extensions (SM_ commands). Filters: status (Implemented runs from a script, Stub does part of the job, Unsupported is refused with the screen to use), group, search by name or description, and "The N priority commands". The table columns are command, family, status, role and effect; click a row for the Command detail drawer with signature, family, group, needed role, effect, whether it is audited, arguments (each with type, meaning and example) and the screen with the same job, plus Add to script and Copy signature. KPIs show commands listed, priority commands and how many run from a script. A families reference shows group sizes and filters the table on click; Export registry JSON downloads all rows (the coverage report equals schedmate commands --coverage). Logic: logic/cmdRegistry.js, cmdCoverage.js. Tests: npm run test:ws-c11.',
    source: 'app/src/workspace/windows/F35Window.jsx, app/src/workspace/logic/cmdRegistry.js, app/src/workspace/logic/cmdCoverage.js, app/scripts/test-ws-c11.mjs',
    pic: (A) => SVG(160,
      tbl(14, 14, 430, [['Command', 'Family', 'Status', 'Role'], ['PROJCALCSCHED', 'PROJ', 'implemented', 'planner'], ['PROJCALCSCHEDRES', 'PROJ', 'implemented', 'planner'], ['ACTDELETE', 'ACT', 'stub', 'planner'], ['IMPORTIFC', 'IO', 'unsupported', 'planner']], 1, 26)
      + R(460, 14, 166, 124, 'box') + T(543, 34, 'Detail drawer', 'm') + T(472, 58, 'signature', 'l mono') + T(472, 78, 'role, effect', 'l') + T(472, 98, 'audited', 'l') + R(472, 108, 142, 22, 'hot', 11) + T(543, 124, 'Add to script', 'b')
      + `<rect class="ring" x="14" y="40" width="430" height="24" rx="4">${an(A, '<animate attributeName="opacity" values="0;1;0" dur="2.4s" repeatCount="indefinite"/>')}</rect>`,
      'Registry table with a selected command and its detail drawer'),
  },
  {
    id: 'ws-f35-policy', name: 'F35 Policy matrix: role, project state, hidden objects', kind: 'engine',
    summary: 'What each role may run in an active, read-only or archived project.',
    detail: 'Section "Policy". You choose a role (Viewer, Planner, Admin), a project state (Active, Read-only, Archived) and a list of hidden activity ids. The rule shown: reads always pass; a write needs the planner role (403 for a viewer); a read-only or archived project refuses a write (402); a node the role cannot see does not exist (404, never 403). The matrix gives the verdict of the selected command for every role and state, and a sentence "<command> is allowed for this role and project state" or the refusal. Section "Policy in a script run" shows three real runs: an unsupported command stops the run with exit 2 and names the command, group and line; --skip-unsupported logs it and goes on; a tolerant key warns. Logic: logic/cmdRegistry.js and the shared policy used by the server (scripts.mjs). Tests: npm run test:ws-c11.',
    source: 'app/src/workspace/windows/F35Window.jsx, app/src/workspace/logic/cmdRegistry.js, app/src/workspace/logic/hostedApi.js',
    pic: (A) => SVG(160,
      T(210, 24, 'Active', 'm') + T(330, 24, 'Read-only', 'm') + T(450, 24, 'Archived', 'm')
      + [['Viewer', 'ok read', '403', '402'], ['Planner', 'ok', '402', '402'], ['Admin', 'ok', '402', '402']].map((r, i) => T(30, 56 + i * 32, r[0], 'l b') + [1, 2, 3].map(j => R(150 + (j - 1) * 120, 38 + i * 32, 110, 26, (i === 0 && j === 1) || (i > 0 && j === 1) ? 'solid' : 'warn', 6) + T(205 + (j - 1) * 120, 56 + i * 32, i === 0 && j === 1 ? 'write: 403' : r[j] === 'ok' || r[j] === 'ok read' ? 'write ok' : 'write: 402', 'w')).join('')).join('')
      + `<rect class="ring" x="150" y="70" width="110" height="26" rx="6">${an(A, '<animate attributeName="opacity" values="0;1;0" dur="2.4s" repeatCount="indefinite"/>')}</rect>` + T(320, 148, 'hidden object: 404, never 403', 'm'),
      'Policy matrix: write verdicts by role and project state'),
  },
  {
    id: 'ws-f35-agent-bridge', name: 'F35 Agent and audit bridge', kind: 'agent',
    summary: 'An agent proposal becomes a script of SM_ commands; run it and the result equals Accept, with audit rows.',
    detail: 'Section "Agent and audit bridge". You describe a change in words (or use the open Agent chat proposal) and Propose turns it into script lines; edits with no script command are counted and written as comments. The script box is editable and Ctrl+Enter runs it. You can tick --dry-run (Preview run, nothing written) or Run and apply as the chosen role and project state. The result shows the exit code, a log line per statement, a chip "applied to the project" (undone with Ctrl+Z in one step) or "dry run, nothing written", and "equals Accept" or "differs from Accept" by comparing the script result with what the agent\'s Accept would do. Each edit writes one audit row (user, command, digest of the arguments, script line); a dry run only counts the rows it would write. Rows are kept with the project ("Audit rows kept on the project"). A refused command shows its code (403, 402, 404). Logic: logic/chatWire.js, argDigest.js, cmdSession.js. Tests: npm run test:ws-c11.',
    source: 'app/src/workspace/windows/F35Window.jsx, app/src/workspace/logic/chatWire.js, app/src/workspace/logic/argDigest.js, app/src/workspace/logic/cmdSession.js',
    pic: (A) => SVG(150,
      R(14, 40, 150, 60, 'box') + T(89, 66, '"delay A5 by 3"') + T(89, 84, 'agent proposal', 'm') + AR(170, 70, 214) + R(218, 30, 190, 80, 'hot') + T(313, 52, 'SM_ script', 'b') + T(313, 72, 'SM_SETLAG A5 3', 'mono') + T(313, 92, 'Ctrl+Enter', 'm')
      + AR(414, 70, 458) + R(462, 20, 164, 40, 'solid') + T(544, 45, 'equals Accept', 'w') + R(462, 80, 164, 40, 'box') + T(544, 105, '1 audit row')
      + dot(A, 'M164,70 L218,70 M408,70 L462,70', '4s'),
      'Agent proposal becomes a script, runs, equals Accept and writes an audit row'),
  },
  // ---------------------------------------------------------------- F36 Comparison
  {
    id: 'ws-f36-compare-setup', name: 'F36 Compare with baseline, other project or previous version', kind: 'screen',
    summary: 'Compare the open schedule with a baseline, another project or the previous version, either direction.',
    detail: 'The Comparison window. Setup chooses the kind: With baseline (any version can be designated baseline in Storage and versions), With other project (pick the project and version) or With previous version. Swap direction reads the changes from the current schedule to the compared one instead. Comparison fields chooses which fields count; an identical result says "No differences with these field settings". When the comparison cannot start the window says why and where to fix it: no baseline designated, baseline missing from this storage, the on-screen schedule is not a stored project, or this is the first version. If the schedules cannot be compared a message names the error. The Spider minute CPM finish difference is stated in hours when the Spider profile is on. Logic: logic/compare.js. Tests: npm run test:ws-c08.',
    source: 'app/src/workspace/windows/F36Window.jsx, app/src/workspace/logic/compare.js, app/scripts/test-ws-c08.mjs',
    pic: (A) => SVG(140,
      tabs(14, 14, ['Baseline', 'Other project', 'Previous'], 0, 130) + R(14, 56, 200, 62, 'box') + T(114, 80, 'Current (Update 4)') + T(114, 100, 'finish wd 188', 'm')
      + `<path class="ln" d="M220,70 L420,70" marker-end="url(#ah)"/><path class="ln" d="M420,104 L220,104" marker-end="url(#ah)"/>` + T(320, 62, 'changes read this way', 'm') + T(320, 120, 'Swap direction', 'm')
      + R(426, 56, 200, 62, 'hot') + T(526, 80, 'Baseline (Update 1)') + T(526, 100, 'finish wd 176', 'm') + dot(A, 'M220,70 L420,70', '3s'),
      'Comparison setup: current schedule against baseline with a direction swap'),
  },
  {
    id: 'ws-f36-diff-results', name: 'F36 Differences, comparison Gantt and kept results', kind: 'screen',
    summary: 'Added, deleted and changed activities by field, a Gantt of moved bars, and kept results.',
    detail: 'After a run the window shows Finish from and to with the Finish shift, and counts "n added, m deleted, k changed" over the matched activities. A list filters All, Added, Deleted or Changed with item, field, category, shown and compared values and a note. The Comparison Gantt shows only moved or one-sided activities (legend: current, compared, only in the compared project). Keep this result stores the result so it can be read later; each kind is stored and deleted on its own, and Re-create variance trends rebuilds the trends from kept results. "Create activities and resources that only the compared project has" is off by default: it lists the missing ids and Create adds them flagged, not started, keeping only the links to activities that exist here, as one undo step. A second table compares the optimised (levelled, AIRL) plan against the CPM baseline: finish, duration in working and calendar days, and delta. Tests: npm run test:ws-c08.',
    source: 'app/src/workspace/windows/F36Window.jsx, app/src/workspace/logic/compare.js, app/src/i18n/ws/c08.js',
    pic: (A) => SVG(160,
      T(100, 24, '3 added, 1 deleted, 4 changed', 'm') + tbl(14, 32, 300, [['Item', 'Field', 'Cur', 'Cmp'], ['A5', 'dur', '8', '5'], ['A9', 'added', '-', ''], ['A12', 'cal', '6d', '5d']], 1, 24)
      + R(334, 14, 292, 130, 'box') + T(480, 32, 'Comparison Gantt', 'm')
      + R(350, 44, 120, 12, 'solid', 3) + R(390, 62, 100, 12, 'solid', 3) + R(350, 82, 80, 12, 'box', 3) + R(350, 100, 130, 12, 'solid', 3)
      + `<rect class="hot" x="${A ? 350 : 430}" y="82" width="80" height="12" rx="3">${an(A, '<animate attributeName="x" values="350;430;350" dur="4s" repeatCount="indefinite"/>')}</rect>` + T(480, 130, 'current / compared / only there', 'm'),
      'Differences list and comparison Gantt with a moved bar'),
  },
  // ---------------------------------------------------------------- F37 Plans, limits & editions
  {
    id: 'ws-f37-plans', name: 'F37 Plan catalogue and tier table', kind: 'screen',
    summary: 'Free, Pro, Team and Academic side by side: price, active projects, archives, state.',
    detail: 'Tab "Plans". "This account" says whether limits are enforced by the store and the server or not enforced because this local build has no limits, and offers Copy plan summary. The catalogue marks each plan CURRENT, DRAFT PRICE, NOT BUYABLE, CAN BE BOUGHT or REFERENCE NOT BUILT. Free: a fixed number of active projects, archives a week, every feature on, no expiry; a project beyond the limit opens read-only. Pro: unlimited active projects and archives, billed monthly with a placeholder price (decision D4); cancelling keeps Pro until renewal, then Free. Team: shared organisation plan, cannot be bought. Academic: a reference tier with an activity cap, shown and enforced nowhere (not built). The tier table compares limits side by side. Read-only window, no hotkey. Tests: npm run test:ws-c10.',
    source: 'app/src/workspace/windows/F37Window.jsx, app/src/workspace/logic/plansView.js, app/scripts/test-ws-c10.mjs',
    pic: (A) => SVG(150,
      [['Free', 'CURRENT', 'solid'], ['Pro', 'DRAFT PRICE', 'hot'], ['Team', 'NOT BUYABLE', 'off'], ['Academic', 'REFERENCE', 'off']].map((p, i) => R(14 + i * 154, 16, 146, 118, p[2] === 'solid' ? 'hot' : 'box') + T(87 + i * 154, 42, p[0], 'b') + R(28 + i * 154, 56, 118, 22, p[2], 11) + T(87 + i * 154, 71, p[1], p[2] === 'solid' ? 'w' : 'm') + T(87 + i * 154, 100, ['limited active', 'unlimited', 'organisation', 'activity cap'][i], 'm') + T(87 + i * 154, 120, ['no expiry', 'monthly', 'not buyable', 'not built'][i], 'm')).join('')
      + `<rect class="ring" x="14" y="16" width="146" height="118" rx="8">${an(A, '<animate attributeName="opacity" values="0;1;0" dur="2.6s" repeatCount="indefinite"/>')}</rect>`,
      'Four plan cards: Free current, Pro draft price, Team not buyable, Academic reference'),
  },
  {
    id: 'ws-f37-downgrade-caps', name: 'F37 Downgrade preview and activity-cap what-if', kind: 'screen',
    summary: 'See which projects stay active, go read-only or are deleted (never) on a downgrade; test an activity cap on a large project.',
    detail: 'Tab "Downgrade & caps". The cap statement says "n of m active projects" with the unit (projects) and how many are blocked. Projects on this plan lists each project with code, activities and state: active k of n, read-only (limit), beyond the limit (not enforced in this build), archived, or archived with its slot held until the Monday reset. The downgrade preview (Pro or Team to Free) takes a number of active projects and sorts them into Stay active, Read-only (beyond the limit) and Deleted ("never, by any downgrade"): a read-only project can still be opened, filtered, reported and printed. The owner decision record states that Free counts active projects, not activities (no activity cap on Free) and shows the cap question 40 or 200 as pending. A "FinMat-size project" what-if enters an activity count and a cap and says opens editable or read-only and which activity is the first blocked; it is a what-if only because no activity cap is built. Tests: npm run test:ws-c10.',
    source: 'app/src/workspace/windows/F37Window.jsx, app/src/workspace/logic/plansView.js, app/src/workspace/logic/limitUse.js',
    pic: (A) => SVG(150,
      T(100, 24, 'Downgrade to Free: 5 active', 'm') + [['Stay active', '3', 'solid'], ['Read-only', '2', 'warn'], ['Deleted', '0', 'off']].map((k, i) => R(14 + i * 112, 34, 104, 56, k[2]) + T(66 + i * 112, 56, k[0], 'w') + T(66 + i * 112, 78, k[1], 'w')).join('')
      + R(360, 14, 266, 120, 'box') + T(493, 34, 'What-if: cap 200', 'm') + R(374, 46, 238, 16, 'box', 8) + `<rect class="hot" x="374" y="46" width="${A ? 120 : 238}" height="16" rx="8">${an(A, '<animate attributeName="width" values="40;238;40" dur="5s" repeatCount="indefinite"/>')}</rect>` + T(493, 86, 'opens read-only: first blocked is 201', 'm') + T(493, 112, 'no cap is built today', 'm')
      + T(180, 116, 'nothing is ever deleted', 'm'),
      'Downgrade preview: three stay active, two become read-only, none deleted; cap what-if'),
  },
  {
    id: 'ws-f37-refusals-viewer', name: 'F37 Refusal codes, import dry run, viewer and editions', kind: 'screen',
    summary: 'The entitlement refusal codes, a dry-run import check, the viewer mode and the Spider edition matrix.',
    detail: 'Tabs "Refusals" and "Viewer & editions". The refusal table lists the server answers entitlement_<code> with HTTP status and meaning: limit (no free slot for a new project), project_archived, not_found, already_archived, not_archived, no_slot (un-archiving needs a free slot), unknown_action and project_read_only (saving is refused). "Import check (dry run)" asks the same rule the store and the server ask for a project code and answers Allowed or Refused with code and HTTP status, changing nothing. An audit trail lists refusal rows newest first (when, user, action, project, message). Free viewer mode lists what a viewer can do (open, filter, reports, print) and cannot (edit, save); the viewer role is built, the sign-in-free viewer and the progress-entry exception are not. The Edition flag matrix compares Spider Pro, Plus, Desktop and Lite capabilities as reference only. Tests: npm run test:ws-c10.',
    source: 'app/src/workspace/windows/F37Window.jsx, app/src/workspace/logic/plansView.js, app/src/projects/store.js',
    pic: (A) => SVG(150,
      R(14, 16, 280, 116, 'box') + T(154, 36, 'Import check (dry run)', 'm') + R(28, 46, 140, 24, 'box', 5) + T(36, 62, 'RIV-02', 'l mono') + R(178, 46, 100, 24, 'solid', 12) + T(228, 62, 'Check', 'w') + R(28, 82, 250, 38, 'warn') + T(153, 106, 'Refused (limit, HTTP 402)', 'w')
      + R(318, 16, 308, 116, 'box') + T(472, 36, 'Viewer', 'm') + [['Open', 'solid'], ['Filter', 'solid'], ['Reports', 'solid'], ['Print', 'solid'], ['Edit', 'off'], ['Save', 'off']].map((v, i) => R(332 + (i % 3) * 98, 48 + Math.floor(i / 3) * 40, 88, 30, v[1], 15) + T(376 + (i % 3) * 98, 68 + Math.floor(i / 3) * 40, v[0], v[1] === 'solid' ? 'w' : 'm')).join('')
      + `<rect class="ring" x="28" y="82" width="250" height="38" rx="8">${an(A, '<animate attributeName="opacity" values="0;1;0" dur="2.6s" repeatCount="indefinite"/>')}</rect>`,
      'Import dry run refused by the plan limit and the viewer permissions'),
  },

  // ---------------------------------------------------------------- F38 Documentation hub
  {
    id: 'ws-f38-evidence-sources', name: 'F38 Evidence tags and source register', kind: 'screen',
    summary: 'One page of six evidence tags plus the register of every source, with a tag audit of the format pages.',
    detail: 'The Documentation hub opens with search over all docs and cards for Evidence tags, Source register, Project schema, Requirement coverage, Formulas and Scope map. Evidence tags: six tags state how strong a statement is (verified in the live UI, verified numbers reproduced by a run, documented but not re-tested vendor text, secondary book limited by OCR, unverified inferred, and our own decision). An untagged statement is read as a requirement, and the tag audit lists format pages whose sections lack a tag. Source register: each source with its location; sources held outside the repository (the eleven of Appendix E and client fixtures) are marked, and no client file name is listed. Print / PDF opens the hub as a print page; Copy link and Markdown export a page. Logic: logic/docsHub.js. Tests: npm run test:ws-c10.',
    source: 'app/src/workspace/windows/F38Window.jsx, app/src/workspace/logic/docsHub.js, app/scripts/test-ws-c10.mjs',
    pic: (A) => SVG(150,
      [['[APP]', 'solid'], ['[RUN]', 'solid'], ['[DOC]', 'box'], ['[BOOK]', 'box'], ['[INF]', 'warn'], ['[OURS]', 'hot']].map((g, i) => R(14 + (i % 3) * 92, 18 + Math.floor(i / 3) * 44, 84, 34, g[1], 17) + T(56 + (i % 3) * 92, 40 + Math.floor(i / 3) * 44, g[0], g[1] === 'solid' ? 'w' : 'm')).join('')
      + AR(296, 70, 340) + R(344, 14, 282, 124, 'box') + T(485, 34, 'Source register', 'm') + tbl(356, 44, 258, [['Source', 'Location'], ['PRD', 'repo'], ['Appendix E', 'outside']], 2, 24)
      + dot(A, 'M296,70 L340,70', '2.4s'),
      'Six evidence tags feed a source register with repo and outside locations'),
  },
  {
    id: 'ws-f38-schema-coverage', name: 'F38 Project schema, requirement coverage, formulas and scope map', kind: 'screen',
    summary: 'The documented project schema checked on the open project, requirement coverage, worked formulas and the scope map.',
    detail: 'Project schema lists entities with field, type, unit, default and the Spider field it maps to (or "unmapped"), and checks that every schema field is found on the open project; "Missing only" filters the gaps. Every saved version carries the schema number and it is checked on load: an older version migrates, one saved by a newer build is refused. Requirement coverage shows each requirement with title, help page and test, and states covered, gap, missing or planned; the rule is that the help test must fail when a feature lacks help. Formulas has cross-linked pages (CPM forward and backward, levelling AIRL, costs, earned value), each with a worked example computed on the open project (duration, early dates, total float, resource cost), or says that no suitable activity exists. Scope map shows Spider MVP, v1, v2 mapped to Solvarium S1 to S4 and the Must, Should, Could priorities with counts and built status. Logic: logic/docsHub.js, acceptance.js. Tests: npm run test:ws-c10.',
    source: 'app/src/workspace/windows/F38Window.jsx, app/src/workspace/logic/docsHub.js, app/src/workspace/logic/acceptance.js',
    pic: (A) => SVG(150,
      R(14, 16, 190, 118, 'box') + T(109, 34, 'Project schema', 'm') + tbl(24, 44, 170, [['Field', 'Spider'], ['foo', 'unmapped']], 1, 22)
      + R(222, 16, 190, 118, 'box') + T(317, 34, 'Coverage', 'm') + R(236, 50, 162, 18, 'box', 9) + `<rect class="solid" x="236" y="50" width="${A ? 150 : 162}" height="18" rx="9">${an(A, '<animate attributeName="width" values="20;150;150" keyTimes="0;.7;1" dur="3s" repeatCount="indefinite"/>')}</rect>` + T(317, 92, 'a of b with help page', 'l') + T(317, 116, 'gap: no help, test fails', 'm')
      + T(528, 34, 'Scope map', 'm') + [['MVP', 'S1'], ['v1', 'S2']].map((p, i) => R(444, 46 + i * 28, 60, 22, 'solid', 11) + T(474, 62 + i * 28, p[0], 'w') + AR(508, 57 + i * 28, 548) + R(552, 46 + i * 28, 60, 22, 'hot', 11) + T(582, 62 + i * 28, p[1], 'b')).join(''),
      'Schema check, requirement coverage bar and a scope map from Spider phases to Solvarium phases'),
  },
  // ---------------------------------------------------------------- F39 Motion & feedback
  {
    id: 'ws-f39-reduced-motion', name: 'F39 Reduced-motion switch and phase keys', kind: 'screen',
    summary: 'Follow the system, reduce or allow full motion; try the collapse and expand keys with a short row slide.',
    detail: 'The Motion and feedback window holds one switch with three modes: follow the system, reduce motion, or full motion; it states whether reduced motion is effectively on and what the system setting is. The Gantt behaviours it governs: collapse and expand keys for the selected phase (expand, collapse, expand the next level, invert the state, expand to level N, level N for selected phases only) slide rows over 120 ms and switch the slide off above a row limit shown in the window. Select a phase by clicking its row, or select an activity: the keys act on its phase, while whole-project levels (Alt+N) need no selection. Each key has a Try button that runs it on the open Gantt, and Open the Gantt jumps there. Under reduced motion all slides and flashes are replaced by static cues (the CHANGE column and the bar outline stay). Logic: logic/motion.js. Tests: npm run test:ws-c03.',
    source: 'app/src/workspace/windows/F39Window.jsx, app/src/workspace/logic/motion.js, app/scripts/test-ws-c03.mjs',
    pic: (A) => SVG(150,
      tabs(14, 14, ['System', 'Reduce', 'Full'], 1, 80) + T(110, 64, 'Reduced motion: on', 'm')
      + R(14, 78, 250, 58, 'box') + R(24, 86, 230, 14, 'solid', 3) + R(34, 106, 200, 12, 'box', 3) + `<rect class="hot" x="44" y="122" width="170" height="10" rx="3">${an(A, '<animate attributeName="x" values="44;64;44" dur="2s" repeatCount="indefinite"/>')}</rect>`
      + AR(270, 107, 320) + R(324, 40, 302, 96, 'hot') + T(475, 62, 'Collapse / expand keys', 'b') + T(475, 84, 'rows slide 120 ms', 'l') + T(475, 104, 'off above the row limit', 'l') + T(475, 124, 'reduced: no slide, no flash', 'm'),
      'Reduced-motion mode switch and the row slide the keys use'),
  },
  {
    id: 'ws-f39-change-highlight', name: 'F39 Change highlight after a calculation', kind: 'ui',
    summary: 'Cells flash and bars leave a ghost where the last calculation moved dates; replay the last change.',
    detail: 'After a calculation the Gantt marks what moved: cells flash for a short time and bars leave a ghost at the old position, both lengths shown in the window. Changes are measured against the previous run, with the same numbers as the calculation toast ("Last calculation changed N activities"). Replay the last change plays the highlight again so you can see it, and a message says when no calculation has changed the schedule yet in this session. Under reduced motion the flash is replaced by the CHANGE column and the bar outline, which stay. Logic: logic/motion.js (the diff of two runs). Tests: npm run test:ws-c03.',
    source: 'app/src/workspace/windows/F39Window.jsx, app/src/workspace/logic/motion.js',
    pic: (A) => SVG(140,
      T(60, 22, 'previous run', 'm') + R(14, 30, 120, 16, 'box', 4) + R(34, 52, 120, 16, 'box', 4) + R(54, 74, 120, 16, 'box', 4)
      + AR(190, 60, 240) + T(215, 48, 'recalc', 'm')
      + T(430, 22, 'new run: 2 changed', 'm') + R(256, 30, 120, 16, 'solid', 4) + `<rect class="hot" x="${A ? 296 : 316}" y="52" width="120" height="16" rx="4">${an(A, '<animate attributeName="x" values="276;316;316" keyTimes="0;.3;1" dur="3.5s" repeatCount="indefinite"/>')}</rect><rect class="off" x="276" y="52" width="120" height="16" rx="4"/>` + R(336, 74, 120, 16, 'solid', 4)
      + T(500, 62, 'ghost = old place', 'l') + R(256, 104, 370, 26, 'box') + T(441, 122, 'Last calculation changed 2 activities', 'l'),
      'Previous run, recalculation, and the new run with a ghost bar at the old position'),
  },
  {
    id: 'ws-f39-toasts', name: 'F39 Toasts and progress', kind: 'ui',
    summary: 'Success, slow-run progress and error toasts; a quick run shows no progress toast.',
    detail: 'The window shows the calculation toast rules and lets you try each: a success toast that hides after a few seconds, a slow run that shows a progress toast after a short delay (about 300 ms), a quick run that finishes before the delay and shows no progress toast at all (the window states this), and an error toast. Errors and prompts stay until dismissed; Undo and close stay on every toast. The same rules apply to every calculation in the app, so a long levelling shows "Levelling" with progress while a fast CPM stays silent. Logic: logic/motion.js. Tests: npm run test:ws-c03.',
    source: 'app/src/workspace/windows/F39Window.jsx, app/src/workspace/logic/motion.js',
    pic: (A) => SVG(130,
      T(60, 26, 'run time', 'm') + L(14, 40, 330, 40, 'ln') + R(14, 34, 40, 12, 'solid', 3) + R(120, 34, 150, 12, 'warn', 3) + T(34, 62, 'quick', 'm') + T(195, 62, 'slow', 'm') + L(104, 30, 104, 50, 'ln')
      + T(104, 24, '300 ms', 'm')
      + R(360, 14, 266, 30, 'box') + T(493, 34, 'quick: no toast', 'm') + R(360, 52, 266, 30, 'hot') + T(493, 72, 'slow: progress, then success', 'b') + R(360, 90, 266, 30, 'warn') + T(493, 110, 'error: stays, Undo, close', 'w')
      + `<rect class="solid" x="14" y="90" width="${A ? 100 : 200}" height="10" rx="5">${an(A, '<animate attributeName="width" values="10;200;10" dur="4s" repeatCount="indefinite"/>')}</rect>`,
      'Run time split into quick and slow with the three toast outcomes'),
  },
  {
    id: 'ws-f39-zoom-playback', name: 'F39 Zoom and playback with scrub', kind: 'ui',
    summary: 'Zoom 0.2 to 200 px per day with Ctrl+wheel; play the data-date line and scrub to any date.',
    detail: 'Zoom: Ctrl+wheel over the chart zooms continuously around the date under the pointer within 0.2 to 200 px per day; the slider and the chips (Day, Week, Month, Quarter, Whole project) follow. Playback: Play moves the data-date line at a chosen number of days per second and Pause stops it; the same playback bar sits above the Gantt, and the Time-location chart and 2D zones read it too. The scrub slider sets the playback date directly. Under reduced motion auto-play is off but the scrub slider still works, and the window says so. Logic: logic/motion.js. Tests: npm run test:ws-c03.',
    source: 'app/src/workspace/windows/F39Window.jsx, app/src/workspace/logic/motion.js',
    pic: (A) => SVG(150,
      R(14, 14, 612, 70, 'box') + [0, 1, 2, 3, 4, 5].map(i => L(60 + i * 100, 20, 60 + i * 100, 78, 'ln')).join('') + R(80, 34, 180, 12, 'solid', 3) + R(240, 54, 220, 12, 'solid', 3)
      + `<line class="hot" x1="300" y1="14" x2="300" y2="84" stroke-width="3">${an(A, '<animate attributeName="x1" values="80;520;80" dur="5s" repeatCount="indefinite"/><animate attributeName="x2" values="80;520;80" dur="5s" repeatCount="indefinite"/>')}</line>`
      + T(300, 100, 'data-date line moves', 'm') + R(14, 112, 612, 24, 'box', 12) + R(14, 112, 300, 24, 'hot', 12) + T(320, 129, 'scrub', 'b'),
      'Gantt timeline with a moving data-date line and a scrub slider'),
  },
  // ---------------------------------------------------------------- F40 Workplace settings and colours
  {
    id: 'ws-f40-options', name: 'F40 Workplace options', kind: 'screen',
    summary: 'Per-user options: decimals, backup count, overload highlight, calculation report, font, page format, tabular digits.',
    detail: 'The Options tab lists each option with its value, default and a "changed" mark with Reset per option and Reset all options. Decimal digits (0 to 4) drive the float cells of the Gantt table, with a live preview of how total float 1.23456 d and -12.3456 h display. Backup count (1 to 50) is how many scenario backups are kept per project version (it was fixed at 10). Highlight overloads is the default for a new Gantt layout: tint overloaded rows and days; a saved layout keeps its own choice. Show calculation report is stored for the user, but no calculation-report screen exists yet, so nothing opens after a run (the window says so). Font applies to the whole app: System, Serif, Monospace or Humanist sans. Page format is the default of a new layout for SVG export (none, A3, A1). Tabular digits is the one feature flag the app has; script macros is also listed. Logic: logic/wsSettings.js. Tests: npm run test:ws-c12.',
    source: 'app/src/workspace/windows/F40Window.jsx, app/src/workspace/logic/wsSettings.js, app/scripts/test-ws-c12.mjs',
    pic: (A) => SVG(160,
      tbl(14, 14, 380, [['Option', 'Value', 'Default'], ['Decimal digits', '4', '2'], ['Backup count', '10', '10'], ['Highlight overloads', 'On', 'On']], 1, 28)
      + AR(400, 70, 446) + R(450, 14, 176, 60, 'hot') + T(538, 38, 'Preview', 'm') + T(538, 62, 'float 1.2346 d', 'b')
      + R(14, 118, 380, 28, 'box') + T(204, 137, 'changed marks the row; Reset restores it', 'l')
      + `<rect class="ring" x="14" y="42" width="380" height="26" rx="4">${an(A, '<animate attributeName="opacity" values="0;1;0" dur="2.4s" repeatCount="indefinite"/>')}</rect>`,
      'Options table where a changed value updates a live decimal preview'),
  },
  {
    id: 'ws-f40-colours-density', name: 'F40 Colour set, density and storages', kind: 'screen',
    summary: 'Spider classic colours per user or per project, EVA legend, a live Gantt thumbnail, 20 or 24 px rows, and the storages.',
    detail: 'Colours edits the bar and line colours (non-critical bar, critical bar, resources, phase bar, project bar, data-date line, root row), with a scope switch "Me (all projects)" or "This project only", a source mark per colour (default, mine, this project) and a count of project overrides. Order of precedence: default, then your colours, then this project. The Spider classic preset and Default colours buttons reset the set, a dashed data-date line is optional, and a live Gantt thumbnail draws the first activities of the open project with the count on the critical path (or says a loop prevents drawing). The EVA and trend legend shows which series colours are drawn (BCWS, BCWP, Duration) or only stored (ACWP, Expense). Density sets the Gantt row height: automatic by size, 20 px or 24 px, applied at once. Storages lists Working, Baseline and Portfolio with Open Projects. Tests: npm run test:ws-c12.',
    source: 'app/src/workspace/windows/F40Window.jsx, app/src/workspace/logic/appearance.js, app/src/workspace/logic/wsSettings.js',
    pic: (A) => SVG(150,
      R(14, 14, 190, 120, 'box') + T(109, 32, 'Colour set', 'm') + [['Non-critical', 'solid'], ['Critical', 'warn'], ['Phase bar', 'hot'], ['Data date', 'ring']].map((c, i) => R(26, 42 + i * 22, 28, 16, c[1], 3) + T(64, 54 + i * 22, c[0], 'l')).join('')
      + AR(212, 74, 252) + R(256, 14, 370, 120, 'box') + T(441, 32, 'Live Gantt thumbnail', 'm')
      + R(272, 46, 150, 14, 'solid', 3) + R(312, 66, 130, 14, 'warn', 3) + R(352, 86, 150, 14, 'warn', 3) + R(392, 106, 100, 14, 'solid', 3)
      + `<line class="hot" x1="480" y1="40" x2="480" y2="126" stroke-width="2" stroke-dasharray="4 3">${an(A, '<animate attributeName="opacity" values="1;.4;1" dur="2s" repeatCount="indefinite"/>')}</line>` + T(560, 80, '20 / 24 px', 'm'),
      'Colour set editor feeding a live Gantt thumbnail with critical bars and a dashed data-date line'),
  },
  // ---------------------------------------------------------------- F41 Levelling benchmark
  {
    id: 'ws-f41-benchmark-goal', name: 'F41 Levelling versus Spider benchmark and goal G2', kind: 'engine',
    summary: 'Our levelling scored against stored Spider results with tolerances: PASS, WITHIN, FAIL or SKIP per row.',
    detail: 'Levelling vs Spider compares our levelling with Spider results that are stored, never claiming an exact match where Spider\'s own search is unknown. Rows come from synthetic Spider RSC exports shipped in the app (hand-computed levelled dates, no client data), the open project when its Spider source was exported after levelling, House A s1, s2 and s3 (SKIP until you load your own file, read in this browser and never stored) and the PSPLIB engine invariants. The comparison table gives set, method, Spider and our date, days and cost, the delta against Spider, the tolerance and PASS, WITHIN, FAIL or SKIP. Goal G2 (levelling no worse than Spider) is met when at least 90 percent of evaluated rows are within tolerance and none is more than 5 percent longer than Spider; the worst row is named. Copy as Markdown and CSV export the table. Logic: logic/levelBench.js. Tests: npm run test:ws-c04, test:bench-spider.',
    source: 'app/src/workspace/windows/F41Window.jsx, app/src/workspace/logic/levelBench.js, app/scripts/test-ws-c04.mjs',
    pic: (A) => SVG(160,
      tbl(14, 14, 400, [['Set', 'Spider', 'Ours', 'Result'], ['s1 CPM', '38 d', '38 d', 'PASS'], ['s2 level', '52 d', '53 d', 'WITHIN'], ['s3 optim', '49 d', '55 d', 'FAIL'], ['House A', '-', '-', 'SKIP']], 2, 26)
      + AR(420, 70, 462) + R(466, 14, 160, 130, 'hot') + T(546, 38, 'Goal G2', 'b') + T(546, 62, '>= 90 % within', 'l') + T(546, 82, 'none > 5 % longer', 'l') + R(480, 100, 132, 30, 'solid', 15) + T(546, 120, 'goal met', 'w')
      + `<rect class="ring" x="14" y="66" width="400" height="26" rx="4">${an(A, '<animate attributeName="opacity" values="0;1;0" dur="2.6s" repeatCount="indefinite"/>')}</rect>`,
      'Benchmark rows compared with Spider with pass, within, fail, skip and a goal verdict'),
  },
  {
    id: 'ws-f41-benchmark-psplib', name: 'F41 PSPLIB reference, run controls and Gantt overlay', kind: 'engine',
    summary: 'j301_1 and j12051_2 engine invariants, effort/seed/stop-at-bound controls, replay of the best order, overlay on the Gantt.',
    detail: 'Run controls (effort, seed, stop at bound) drive the seeded ordering search of the two search rows, j301_1 and the warm-started j12051_2, and Run selected row recomputes one row, reporting the best makespan, evaluations used and whether it stopped at the bound. Replay best order sends the best order through plain airl() and reports the makespan and whether the audit passed, the engine invariant that any optimizer result must replay identically. The PSPLIB reference states that the stored order for j12051_2 replays to exactly 227 d and the warm-started search never goes above it (226 d reached), and a tick shows "at most 227 d: never worse than the stored order"; it says when the j12051_2 file or stored order is not available. Gantt overlay opens the levelled plan as solid bars with the CPM baseline as dashed ghost bars. Tests: npm run test:ws-c04, test:bench-psplib, test:engine.',
    source: 'app/src/workspace/windows/F41Window.jsx, app/src/workspace/logic/levelBench.js, app/public/best-order-227.json',
    pic: (A) => SVG(150,
      R(14, 20, 150, 50, 'box') + T(89, 42, 'seed, effort,', 'l') + T(89, 60, 'stop at bound', 'l') + AR(170, 45, 214) + R(218, 20, 150, 50, 'hot') + T(293, 42, 'search', 'b') + T(293, 60, 'best 226 d', 'l') + AR(374, 45, 418) + R(422, 20, 204, 50, 'solid') + T(524, 42, 'replay via airl()', 'w') + T(524, 60, 'audit passed', 'w')
      + R(14, 86, 612, 50, 'box') + R(30, 96, 260, 12, 'solid', 3) + R(60, 114, 260, 12, 'solid', 3) + `<rect class="off" x="30" y="96" width="200" height="12" rx="3" stroke-dasharray="4 3"/>` + `<rect class="off" x="40" y="114" width="200" height="12" rx="3" stroke-dasharray="4 3"/>` + T(480, 116, 'levelled vs CPM ghost', 'm')
      + dot(A, 'M170,45 L214,45 M374,45 L418,45', '3s'),
      'Search controls, best order replay through airl and a levelled-versus-CPM overlay'),
  },
  // ---------------------------------------------------------------- F42 Guided tutorials
  {
    id: 'ws-f42-first-project', name: 'F42 First-project tutorial with asserted values', kind: 'skill',
    summary: 'Eight stages from creating the Riverside project to checking the result, with live asserted values.',
    detail: 'The First project tab walks eight stages, each with a short description and an Open button that goes to the screen where it is done: create the project, add activities and links, assign resources, calculate the schedule, level the resources, read the cost, test the risk, check the result. Back, Next (marks the stage done), Skip and Replay drive it, and "Step n of m" shows progress; skipping is allowed at any step. The tutorial uses the Riverside demo. A KPI strip shows the project values (duration with calendar days, finish with start, total cost split into time and idle, items and critical count), and an Asserted values table (activities, start, finish, duration, total cost, damages) compares expected with the live engine result on the open project; if you edited the demo a row turns red. Logic: logic/tutorials.js. Tests: npm run test:ws-c10.',
    source: 'app/src/workspace/windows/F42Window.jsx, app/src/workspace/logic/tutorials.js, app/scripts/test-ws-c10.mjs',
    pic: (A) => SVG(150,
      ['Create', 'Activities', 'Resources', 'CPM', 'Level', 'Cost', 'Risk', 'Result'].map((s, i) => R(14 + i * 77, 20, 70, 30, i < 3 ? 'solid' : i === 3 ? 'hot' : 'box', 15) + T(49 + i * 77, 40, s, i < 3 ? 'w' : 'm')).join('')
      + tbl(14, 70, 400, [['Value', 'Expected', 'Now'], ['Duration', '188 wd', '188 wd'], ['Total cost', 'ok', 'ok']], -1, 24) + R(430, 70, 196, 70, 'box') + T(528, 96, 'edited demo?', 'l') + T(528, 118, 'row turns red', 'w'),
      'Eight tutorial stages with the current one highlighted and an expected versus now table'),
  },
  {
    id: 'ws-f42-gallery-walk', name: 'F42 Workflow gallery, House A walk and FinMat import', kind: 'skill',
    summary: 'A walkthrough per PRD workflow section, a House A s1 check, and a FinMat file check.',
    detail: 'The Workflow gallery has one walkthrough for each section of the Spider PRD workflows (House A s1 schedule and cost, levelling scenarios s2 and s3, control with updates and EVA, risk with SDPM branches, U1 to U7 and U11 to U12 user workflows including the stakeholder matrix and corrective actions, the FinMat import, nightly batch recalculation and publishing, and migration through the TSV tables); each step is a button that opens its screen. House A walk checks the synthetic s1 set against the PRD values at minute precision and says "The synthetic set no longer reproduces the PRD values" if it drifts. FinMat import checks a Spider JSON of your own against the 54 activities, 9 resources and 137 assignments the PRD gives; the file stays in your browser. Tests: npm run test:ws-c10.',
    source: 'app/src/workspace/windows/F42Window.jsx, app/src/workspace/logic/tutorials.js',
    pic: (A) => SVG(150,
      R(14, 16, 200, 118, 'box') + T(114, 34, 'Workflow gallery', 'm') + ['House A s1', 'Levelling s2/s3', 'FinMat import'].map((w, i) => R(26, 44 + i * 28, 176, 22, i === 2 ? 'hot' : 'box', 11) + T(114, 60 + i * 28, w, 'l')).join('')
      + AR(220, 75, 264) + R(268, 16, 170, 118, 'box') + T(353, 34, 'Your Spider JSON', 'm') + R(284, 50, 138, 44, 'box', 4) + T(353, 76, 'stays in browser', 'l') + T(353, 118, 'dropped on the zone', 'm')
      + AR(444, 75, 488) + R(492, 16, 134, 118, 'solid') + T(559, 44, '54 activities', 'w') + T(559, 68, '9 resources', 'w') + T(559, 92, '137 assignments', 'w') + dot(A, 'M220,75 L264,75 M444,75 L488,75', '3s'),
      'Gallery entry, a dropped Spider file and the FinMat counts check'),
  },
  {
    id: 'ws-f42-personas', name: 'F42 Persona entry points', kind: 'ui',
    summary: 'Six kinds of user each open their default tab; Viewer also makes the app read-only.',
    detail: 'The Personas tab offers six entry points for kinds of user (planner and viewer among them). Choosing one opens the default tab for that kind and remembers the choice; the Viewer persona also makes the app read-only. The screen has no hotkey of its own, because the keys the walkthroughs name (F9, F8, Ctrl+F8) belong to other features. Its minimum role is viewer, so a viewer can open it. Logic: logic/tutorials.js. Tests: npm run test:ws-c10.',
    source: 'app/src/workspace/windows/F42Window.jsx, app/src/workspace/logic/tutorials.js, app/src/workspace/features/F42.js',
    pic: (A) => SVG(140,
      ['Planner', 'Viewer', 'Others'].map((p, i) => R(14, 14 + i * 40, 130, 34, i === 1 ? 'hot' : 'box', 17) + T(79, 36 + i * 40, p, i === 1 ? 'b' : 'l')).join('')
      + AR(150, 71, 210) + R(214, 30, 190, 82, 'box') + T(309, 54, 'Opens default tab', 'l') + T(309, 76, 'choice remembered', 'm') + T(309, 98, 'Viewer: read-only', 'b')
      + AR(410, 71, 466) + R(470, 40, 156, 62, 'solid') + T(548, 76, 'read-only app', 'w') + dot(A, 'M150,71 L210,71 M410,71 L466,71', '3s'),
      'Persona choice opens a default tab and the viewer persona makes the app read-only'),
  },

  // ---------------------------------------------------------------- F43 SolvaRisk: Analyze risks
  {
    id: 'ws-f43-targets', name: 'F43 Targets from a required probability', kind: 'engine',
    summary: 'Finish and total cost targets at a required probability, with buffers against the plan value.',
    detail: 'Analyze risks, tab Targets. For the project, a WBS phase or the activities, the table gives Finish plan, Finish [Target], Finish buffer, Cost plan, Total Cost [Target] and Cost buffer. A target is the value the three-point curve reaches at the required probability; a buffer is the target minus the plan value (most likely by default, optimistic as an option). Parameters can each carry their own required probability and a parameter without one uses the default above; new chosen parameters start at 75 percent. Fix targets freezes the targets at the baseline so later data dates are scored against them (buffer consumption and success-probability trends). If the three versions have no three-point values the window says to fill the three scenarios first. Logic: logic/riskTargets.js, riskParams.js. Tests: npm run test:ws-c09.',
    source: 'app/src/workspace/windows/F43Window.jsx, app/src/workspace/logic/riskTargets.js, app/src/workspace/logic/riskParams.js, app/scripts/test-ws-c09.mjs',
    pic: (A) => SVG(150,
      R(14, 14, 250, 122, 'box') + T(139, 32, 'Three-point finish (wd)', 'm') + [['O', 12, 'solid'], ['ML', 19, 'box'], ['P', 35, 'warn']].map((v, i) => R(30, 44 + i * 26, 14 + v[1] * 5, 18, v[2], 4) + T(24, 58 + i * 26, v[0], 'l')).join('')
      + AR(270, 75, 314) + R(318, 14, 160, 122, 'hot') + T(398, 36, 'Required', 'l') + T(398, 56, 'probability 70 %', 'b') + R(334, 74, 128, 14, 'box', 7) + `<rect class="solid" x="334" y="74" width="${A ? 90 : 90}" height="14" rx="7">${an(A, '<animate attributeName="width" values="30;90;30" dur="4s" repeatCount="indefinite"/>')}</rect>` + T(398, 112, 'Finish [Target]', 'l') + T(398, 130, 'buffer = target - ML', 'm')
      + AR(484, 75, 528) + R(532, 50, 94, 52, 'solid') + T(579, 72, 'Fix targets', 'w') + T(579, 90, 'at baseline', 'w'),
      'Three-point values and a required probability produce a fixed target with a buffer'),
  },
  {
    id: 'ws-f43-value-curve', name: 'F43 Value to probability and curve model', kind: 'engine',
    summary: 'Turn a finish or cost value into a probability, and compare the curve model with the published A20 points.',
    detail: 'Value to % takes a finish value or a total cost value and returns its probability, and states the probability of the plan itself for finish and cost. Curve model compares reference project A20 (durations 12, 19 and 35 working days, required probability 70 percent) with Spider\'s published points: the default "spider" model is a calibration, a triangle on the optimistic and pessimistic values scaled about the optimistic one with one constant fitted to the 70 percent target of 23.046 d. It gives 69.7 percent at 23.0 d and 81.3 percent at 25.0 d against 71.6 and 80 published; the window states that no non-decreasing curve reproduces all three published points because they are not consistent. Hard checks are shown as pass, FAIL or tracked difference from the book. Export targets writes rows that carry the model, seed, iterations and fingerprint they came from. Logic: logic/riskCurves.js. Tests: npm run test:ws-c09.',
    source: 'app/src/workspace/windows/F43Window.jsx, app/src/workspace/logic/riskCurves.js, app/src/workspace/logic/riskTargets.js',
    pic: (A) => SVG(160,
      L(40, 130, 330, 130, 'ln') + L(40, 130, 40, 20, 'ln') + `<path class="acc" d="M40,130 C120,128 150,100 200,60 C240,30 290,24 330,22" fill="none"/>`
      + `<line class="hot" x1="40" y1="${A ? 56 : 56}" x2="330" y2="56" stroke-dasharray="4 3"/>` + T(360, 60, '70 % -> 23.046 d', 'l') + T(36, 148, '12', 'm') + T(190, 148, '19', 'm') + T(330, 148, '35', 'm')
      + `<circle class="dot" cx="200" cy="60" r="5">${an(A, '<animate attributeName="r" values="4;7;4" dur="1.8s" repeatCount="indefinite"/>')}</circle>`
      + R(360, 74, 266, 70, 'box') + T(493, 96, 'book 71.6 % at 23.0 d', 'l') + T(493, 116, 'here 69.7 %: tracked', 'm') + T(493, 134, 'published points disagree', 'm'),
      'Probability curve with a 70 percent line and the book versus calibrated values'),
  },
  {
    id: 'ws-f43-parameters', name: 'F43 Parameter picker and calculation report', kind: 'ui',
    summary: 'Choose parameters from seven groups; only durations, dates and total cost are calculated.',
    detail: 'The parameter picker lists Show Groups: General, Cost components, Cost centers, Materials, Material centers, Material sets and User fields, and a Chosen list with a required probability each. The three versions differ in durations and activities only, so Duration (own and cumulative), Start, Finish and Total Cost have three-point values from the CPM of each version. A cost component, centre, material, set or user field is listed from the project\'s own data but marked "not calculated in this build" and never given an invented number. Switches: show the calculation report after the run (with warnings), and show this window before risk analysis, so the Run button of the Monte Carlo window opens it first. Logic: logic/riskParams.js. Tests: npm run test:ws-c09.',
    source: 'app/src/workspace/windows/F43Window.jsx, app/src/workspace/logic/riskParams.js',
    pic: (A) => SVG(150,
      R(14, 14, 190, 122, 'box') + T(109, 32, 'Show Groups', 'm') + ['General', 'Cost components', 'User fields'].map((g, i) => R(26, 40 + i * 22, 166, 18, i === 0 ? 'hot' : 'box', 9) + T(109, 53 + i * 22, g, 'l')).join('')
      + AR(210, 75, 254) + R(258, 14, 190, 122, 'box') + T(353, 32, 'Chosen', 'm') + R(270, 44, 166, 22, 'solid', 11) + T(353, 59, 'Finish  75 %', 'w') + R(270, 72, 166, 22, 'solid', 11) + T(353, 87, 'Total Cost  75 %', 'w') + R(270, 100, 166, 22, 'off', 11) + T(353, 115, 'Material: not calculated', 'm')
      + AR(454, 75, 498) + R(502, 40, 124, 70, 'hot') + T(564, 66, 'calculation', 'b') + T(564, 86, 'report + warnings', 'l') + dot(A, 'M210,75 L254,75 M454,75 L498,75', '3s'),
      'Parameter groups to a chosen list, only duration and cost items calculated'),
  },
  // ---------------------------------------------------------------- F44 Levelling results
  {
    id: 'ws-f44-results-kpi', name: 'F44 Levelling result overview', kind: 'screen',
    summary: 'Finish, duration, idle cost, cost, overloads and runtime of the levelled plan against the CPM baseline.',
    detail: 'Levelling results shows what you see after levelling an AIRL plan (day grid) or a Spider RSC plan, read from the engines\' own results. If no levelled plan is on screen it says to level first (Ctrl+F9). KPIs: finish with the delta "CPM n -> levelled m (d)", duration, idle cost / liquidated damages, cost against CPM cost, overloads in resource-days and runtime. Level again re-runs it, Post-run report opens the report, Seed and solve parameters show what drove the run, and the Peak table compares peaks before and after. Layer switches draw the resource links dashed (red on the critical path), the resource critical path and a CPM ghost on the Gantt. Engine invariants chips show j301_1 optimum 43, best order replays, unlimited resources equal CPM, and j12051_2 stored order. From 2,000 activities the two checks that level the plan again run off the page. Logic: logic/levelResults.js. Tests: npm run test:ws-c04.',
    source: 'app/src/workspace/windows/F44Window.jsx, app/src/workspace/logic/levelResults.js, app/scripts/test-ws-c04.mjs',
    pic: (A) => SVG(150,
      R(14, 14, 130, 52, 'box') + T(79, 36, 'CPM finish', 'm') + T(79, 56, 'n wd', 'b') + AR(150, 40, 194) + R(198, 14, 130, 52, 'hot') + T(263, 36, 'Levelled', 'm') + T(263, 56, 'm wd (+d)', 'b')
      + [['Cost', 'solid'], ['Overloads', 'solid'], ['Runtime', 'box']].map((k, i) => R(344 + i * 96, 14, 88, 52, k[1]) + T(388 + i * 96, 44, k[0], k[1] === 'solid' ? 'w' : 'm')).join('')
      + R(14, 84, 612, 52, 'box') + R(30, 94, 250, 12, 'solid', 3) + R(120, 112, 250, 12, 'solid', 3) + R(30, 94, 120, 12, 'off', 3) + T(500, 104, 'peaks before / after', 'm') + T(500, 124, 'CPM ghost dashed', 'm')
      + `<rect class="ring" x="198" y="14" width="130" height="52" rx="8">${an(A, '<animate attributeName="opacity" values="0;1;0" dur="2.4s" repeatCount="indefinite"/>')}</rect>`,
      'CPM finish versus levelled finish with cost and overload tiles above a peak comparison'),
  },
  {
    id: 'ws-f44-resource-links', name: 'F44 Resource dependencies and delay reasons', kind: 'engine',
    summary: 'Blocker to delayed-activity links from levelling: disable, add as FS logic links, or store as Spider resource links.',
    detail: 'Resource dependencies lists predecessor, successor, resource, gap and status (generated, stored or disabled), and the reason for each delay such as "R1 at capacity, held by B". Disable and Enable switch single links. Add as logic links (FS) writes the dependencies into the schedule as finish-to-start logic flagged rl, so the CPM then reproduces the levelled order; this is one undo step and the links export with every format. Store as resource links (f_ResourLink) writes them in Spider\'s form: flagged Yes and not used in scheduling, so the CPM ignores them and the next levelling reads them for its priority values, saved with the version. Download CSV exports the table. For an AIRL plan the links come from the blocker to the delayed activity, for a Spider RSC plan from the run\'s generated links. Logic: logic/levelResults.js withResourceLinks, withoutResourceLinks. Tests: npm run test:ws-c04.',
    source: 'app/src/workspace/windows/F44Window.jsx, app/src/workspace/logic/levelResults.js, app/src/workspace/logic/calcCommands.js',
    pic: (A) => SVG(150,
      R(30, 30, 90, 26, 'solid') + T(75, 48, 'B', 'w') + R(30, 90, 90, 26, 'box') + T(75, 108, 'D (delayed)', 'l') + `<path class="warn" d="M75,56 L75,88" marker-end="url(#ah)" stroke-width="2" fill="none"/>` + T(150, 78, 'R1 at capacity', 'm')
      + AR(220, 73, 270) + R(274, 14, 170, 56, 'hot') + T(359, 36, 'Add as logic links', 'b') + T(359, 56, 'FS, one undo step', 'l') + R(274, 80, 170, 56, 'box') + T(359, 102, 'Store f_ResourLink', 'b') + T(359, 122, 'CPM ignores it', 'l')
      + AR(450, 42, 500) + R(504, 24, 122, 40, 'solid') + T(565, 49, 'CPM = levelled', 'w') + AR(450, 108, 500) + R(504, 90, 122, 40, 'box') + T(565, 115, 'next levelling', 'l') + dot(A, 'M75,56 L75,88', '2s'),
      'A blocker delays an activity and the link is added as logic or stored for the next levelling'),
  },
  {
    id: 'ws-f44-rc-float', name: 'F44 Resource-constrained float and critical path', kind: 'engine',
    summary: 'Per-activity RC float, the Resource Critical Path and assignment floats.',
    detail: 'Resource-constrained float is the total float of the logic network plus the resource dependencies; the table shows the levelled start and finish, CPM total float and RC float, and flags rcCritical activities. The Resource Critical Path lists the activities with RC float 0 in start order, with a chip checking that the unlimited-resource copy has the same RCP as the CPM critical path (or "differs"). Assignment floats give, per activity and resource, how far the assignment can slip before the next use of that resource or its RC float runs out, never more than the RC float. A determinism chip says "Identical on re-run": the same dataset, seed and budget give an identical schedule and the order replays through plain airl(). Logic: logic/levelResults.js. Tests: npm run test:ws-c04.',
    source: 'app/src/workspace/windows/F44Window.jsx, app/src/workspace/logic/levelResults.js',
    pic: (A) => SVG(150,
      tbl(14, 14, 390, [['Activity', 'TF', 'RC float'], ['A', 'n', '0'], ['B', '0', '0'], ['C', 'n', 'm']], 1, 28)
      + R(420, 14, 206, 54, 'hot') + T(523, 36, 'RCP: A, B (RC float 0)', 'b') + T(523, 56, 'unlimited copy = CPM', 'l')
      + R(420, 78, 206, 54, 'solid') + T(523, 100, 'Identical on re-run', 'w') + T(523, 120, 'replays via airl()', 'w')
      + `<rect class="ring" x="14" y="42" width="390" height="26" rx="4">${an(A, '<animate attributeName="opacity" values="0;1;0" dur="2.4s" repeatCount="indefinite"/>')}</rect>`,
      'Table with total float and RC float, the resource critical path and a determinism check'),
  },
  // ---------------------------------------------------------------- F45 Interchange fidelity
  {
    id: 'ws-f45-matrix', name: 'F45 Format by entity fidelity matrix', kind: 'io',
    summary: 'Seven formats by eight entities, each import and export marked Scheduled, Carried or Lost.',
    detail: 'The matrix covers Spider JSON, Spider tables (TSV), Primavera XER, P6 XML, MS Project XML, Excel Gantt and CSV against activities, links, calendars, resources, assignments, costs, volumes and hammocks. Each cell has two states, import and export: S means read and used in the schedule, C means carried (kept and written back, not used by the day-grid calculation) and L means lost; a note says what a chip leaves out. The cells are claims about code in this repository, and every one that can be counted is re-measured on a project by the live round trips, so a claim and its measurement sit next to each other. State counts summarise how many cells are S, C and L. Logic: logic/fidelity.js. Tests: npm run test:ws-c07.',
    source: 'app/src/workspace/windows/F45Window.jsx, app/src/workspace/logic/fidelity.js, app/scripts/test-ws-c07.mjs',
    pic: (A) => SVG(160,
      T(70, 24, 'Activities', 'm') + T(160, 24, 'Links', 'm') + T(250, 24, 'Calendars', 'm')
      + [['Spider JSON', ['S', 'S', 'S']], ['XER', ['S', 'S', 'C']], ['CSV', ['S', 'C', 'L']]].map((r, i) => T(10, 56 + i * 32, r[0], 'l') + r[1].map((s, j) => R(40 + j * 90 + 20, 38 + i * 32, 60, 26, s === 'S' ? 'solid' : s === 'C' ? 'hot' : 'off', 6) + T(90 + j * 90, 56 + i * 32, s, s === 'S' ? 'w' : 'b')).join('')).join('')
      + R(430, 38, 196, 90, 'box') + T(528, 60, 'S read and used', 'l') + T(528, 82, 'C carried, written back', 'l') + T(528, 104, 'L lost', 'l')
      ,
      'Matrix of formats and entities with S, C and L cells'),
  },
  {
    id: 'ws-f45-roundtrip', name: 'F45 Live round trips and Spider-only attributes', kind: 'io',
    summary: 'Round-trip the open project or the Riverside demo through each format and count what survives.',
    detail: 'Two buttons run the round trips, on the open project or on the Riverside demo; the result lists per format what came back, with the activity count. If a run fails the error is shown. Spider-only attributes shows the Spider fields that are carried with their counts but not used by the day-grid schedule, and CI tiles list the suites behind each claim (a test checks that every suite name is a script in package.json). Logic: logic/fidelity.js roundTrips, spiderOnly, CI_SUITES. Tests: npm run test:ws-c07.',
    source: 'app/src/workspace/windows/F45Window.jsx, app/src/workspace/logic/fidelity.js',
    pic: (A) => SVG(140,
      R(14, 40, 120, 54, 'box') + T(74, 62, 'Open project', 'l') + T(74, 80, 'or Riverside', 'm') + AR(140, 67, 180) + R(184, 24, 120, 40, 'hot') + T(244, 49, 'export format', 'b') + AR(310, 44, 350) + R(354, 24, 120, 40, 'hot') + T(414, 49, 'import back', 'b')
      + AR(480, 44, 520) + R(524, 24, 102, 40, 'solid') + T(575, 49, 'counts kept', 'w') + R(354, 80, 272, 40, 'box') + T(490, 105, 'Spider-only attributes: carried', 'l')
      + dot(A, 'M140,67 L180,67 M310,44 L350,44 M480,44 L520,44', '3.5s'),
      'Round trip through export and import with counts compared, and Spider-only attributes carried'),
  },
  {
    id: 'ws-f45-native-sprj', name: 'F45 .sprj message, IFC card and native-reader decision', kind: 'io',
    summary: 'Drop a .sprj or IFC file for guidance, and record the decision on a native reader.',
    detail: 'A drop zone accepts a native Spider file and replies with guidance for formats the app does not read (.sprj, IFC): the message names the file and says what to export instead. The gated IFC card describes the 4D route as not built. The decision record keeps the owner\'s Q3 decision on a native reader on the project, either "rely" (TSV and JSON, the recorded default) or "pursue" (a read-only importer, size L), with the date and who set it, saved through api.setExt as one undo step. Logic: logic/fidelity.js nativeFileMessage, decisionOf, withDecision. Tests: npm run test:ws-c07.',
    source: 'app/src/workspace/windows/F45Window.jsx, app/src/workspace/logic/fidelity.js',
    pic: (A) => SVG(140,
      R(14, 20, 170, 100, 'box') + `<rect class="ring" x="22" y="28" width="154" height="84" rx="6" stroke-dasharray="5 4"/>` + T(99, 66, 'drop .sprj / IFC', 'l') + T(99, 88, 'here', 'm')
      + AR(190, 70, 240) + R(244, 20, 200, 48, 'warn') + T(344, 50, 'not read: export TSV or JSON', 'w') + R(244, 76, 200, 44, 'box') + T(344, 103, 'IFC 4D: not built', 'm')
      + R(462, 20, 164, 100, 'hot') + T(544, 46, 'Decision', 'b') + R(476, 58, 136, 22, 'solid', 11) + T(544, 73, 'rely (default)', 'w') + R(476, 86, 136, 22, 'box', 11) + T(544, 101, 'pursue (size L)', 'l')
      + dot(A, 'M190,70 L240,70', '2.4s'),
      'Dropping a native Spider file gives guidance, and the native-reader decision rely or pursue'),
  },
  // ---------------------------------------------------------------- F46 Earned value
  {
    id: 'ws-f46-indicators', name: 'F46 EVA indicators and parameters', kind: 'engine',
    summary: 'BAC, BCWS, BCWP, ACWP, SV, CV, SPI, CPI, PF and EAC for the project, a phase or an activity.',
    detail: 'The Indicators tab shows the table at project, phase and activity level. The baseline is the version designated as baseline in Storage and versions (F05); with none it says "none designated: the current plan", and activities not in the baseline are counted and left out. EVA on chooses the basis: total cost, a cost component (resource), hours, volumes, materials, a cost centre or a cost component of the cost model, with a Component and a Scope (centre or whole project). It refuses with a stated reason when there is nothing to measure: baseline cannot be solved, cost not set up, materials without planned cost, no planned volume. Performance Factor defaults to 1 / CPI; a typed value scales the remaining work in EAC = ACWP + (BAC - BCWP) x PF, and it needs actual cost from Performance Input. Calculate EVA / ES and Reset EVA parameters buttons recompute or clear. Logic: logic/eva.js, costCentres.js, materials.js. Tests: npm run test:ws-c08.',
    source: 'app/src/workspace/windows/F46Window.jsx, app/src/workspace/logic/eva.js, app/scripts/test-ws-c08.mjs',
    pic: (A) => SVG(160,
      T(70, 20, 'EVA on: Total cost', 'm') + tbl(14, 28, 400, [['Level', 'BCWS', 'BCWP', 'ACWP', 'SPI', 'CPI'], ['Project', 'x', 'x', 'x', 'x', 'x'], ['Phase 1', 'x', 'x', 'x', 'x', 'x'], ['Phase 2', 'x', 'x', 'x', 'x', 'x']], 3, 26)
      + R(430, 28, 196, 104, 'hot') + T(528, 52, 'PF = 1 / CPI', 'b') + T(528, 74, 'EAC = ACWP +', 'l') + T(528, 92, '(BAC - BCWP) x PF', 'l') + T(528, 118, 'typed PF overrides', 'm')
      + `<rect class="ring" x="14" y="80" width="400" height="24" rx="4">${an(A, '<animate attributeName="opacity" values="0;1;0" dur="2.4s" repeatCount="indefinite"/>')}</rect>`,
      'EVA indicator table by level and the Performance Factor formula for EAC'),
  },
  {
    id: 'ws-f46-pane-trend', name: 'F46 EVA pane and control trend over versions', kind: 'ui',
    summary: 'ACWP, BCWP and BCWS drawn over time with the data date, and forecast finish and cost per version.',
    detail: 'EVA pane draws the three series over time with the data date marked; if cost is not set up it says there is no pane to draw. Control trend lists each stored version of the project with its data date, forecast finish and forecast cost so you can see the forecast move at each update; for a project that is not stored it asks you to open a stored project. Both read the baseline designated in Storage and versions. Logic: logic/eva.js, logic/versions.js. Tests: npm run test:ws-c08.',
    source: 'app/src/workspace/windows/F46Window.jsx, app/src/workspace/logic/eva.js, app/src/workspace/logic/versions.js',
    pic: (A) => SVG(160,
      L(30, 130, 330, 130, 'ln') + L(30, 130, 30, 20, 'ln') + `<path class="acc" d="M30,130 C120,120 200,80 320,30" fill="none"/>` + `<path class="ln" d="M30,130 C120,125 200,100 320,60" fill="none" stroke-dasharray="4 3"/>` + `<path class="hot" d="M30,130 C120,126 190,110 250,92" fill="none" stroke-width="2.5"/>`
      + `<line class="warn" x1="250" y1="20" x2="250" y2="130" stroke-width="2">${an(A, '<animate attributeName="opacity" values="1;.4;1" dur="2s" repeatCount="indefinite"/>')}</line>` + T(250, 152, 'data date', 'm')
      + T(100, 44, 'BCWS', 'l') + T(100, 62, 'ACWP', 'l') + T(100, 80, 'BCWP', 'l')
      + tbl(350, 20, 276, [['Version', 'Finish', 'Cost'], ['Update 1', 'date', 'cost'], ['Update 2', 'date', 'cost'], ['Update 3', 'date', 'cost']], 3, 26),
      'Three EVA curves with a data date marker and a table of forecasts per version'),
  },
  {
    id: 'ws-f46-reports-help', name: 'F46 EVA report templates and formula help', kind: 'io',
    summary: 'Six EVA report templates with CSV export, and a formula help table marking Spider-defined indicators.',
    detail: 'Reports offers templates: EVA summary (project), EVA by phase, EVA by activity, Control trend over versions, EVA by cost centre and EVA by cost component, with an output format and Export CSV; the CSV holds exactly the figures on screen for the chosen parameter and scope. Formula help lists each indicator with its formula and definition source: the indicators Spider documents (BAC, BCWS, BCWP, ACWP, SV, CV, SPI, CPI, PF, EAC) are marked Spider, and others such as CV percent, SV percent, VAC and TCPI are marked "Standard, to confirm". Logic: logic/eva.js, logic/reportFormats.js. Tests: npm run test:ws-c08.',
    source: 'app/src/workspace/windows/F46Window.jsx, app/src/workspace/logic/eva.js, app/src/workspace/logic/reportFormats.js',
    pic: (A) => SVG(150,
      R(14, 14, 200, 122, 'box') + T(114, 32, 'Report template', 'm') + ['EVA summary', 'By phase', 'By activity'].map((t, i) => R(26, 40 + i * 22, 176, 18, i === 0 ? 'hot' : 'box', 9) + T(114, 53 + i * 22, t, 'l')).join('')
      + AR(220, 75, 264) + R(268, 40, 120, 70, 'solid') + T(328, 70, 'Export CSV', 'w') + T(328, 90, 'as on screen', 'w')
      + R(410, 14, 216, 122, 'box') + T(518, 32, 'Formula help', 'm') + tbl(420, 40, 196, [['Indicator', 'Source'], ['SPI', 'Spider'], ['CPI', 'Spider'], ['TCPI', 'to confirm']], 3, 24)
      + dot(A, 'M220,75 L264,75', '2s'),
      'EVA report templates exported as CSV beside a formula help table with sources'),
  },

  // ---------------------------------------------------------------- F47 SolvaReport
  {
    id: 'ws-f47-report-designer', name: 'F47 Report designer and period grid', kind: 'screen',
    summary: 'Pick object, fields, grouping, totals and a period grid; export the table as XLSX or CSV.',
    detail: 'The Report tab is a template builder: the object (activities or resources), the fields (ID, Name, WBS, Duration, Start, Finish, Resources), grouping with group totals, a Total and Grand total row, a Budget column, a Cumulative option, and the period grid with a unit and a start and end date. Cost and hours come from the resource assignments spread evenly over the working days of each activity on the plan on screen. It refuses with a stated reason: the end date before the start date, an unknown period unit, or more than 400 periods (shorten the range or use a longer period); a note says how much of the value falls outside the range and is not in the columns. XLSX and CSV export the table as shown, and the template can be saved. Logic: logic/reportGrid.js. Tests: npm run test:ws-c10.',
    source: 'app/src/workspace/windows/F47Window.jsx, app/src/workspace/logic/reportGrid.js, app/scripts/test-ws-c10.mjs',
    pic: (A) => SVG(160,
      R(14, 14, 170, 130, 'box') + T(99, 32, 'Template builder', 'm') + ['Object, fields', 'Group by WBS', 'Period: week'].map((s, i) => R(26, 40 + i * 24, 146, 20, i === 3 ? 'hot' : 'box', 10) + T(99, 54 + i * 24, s, 'l')).join('')
      + AR(190, 79, 234) + tbl(238, 14, 250, [['Item', 'W1', 'W2', 'W3'], ['Phase 1', 'a', 'b', 'c'], ['Grand', 'a', 'b', 'c']], 1, 28)
      + AR(494, 60, 536) + R(540, 30, 86, 30, 'solid') + T(583, 50, 'XLSX', 'w') + R(540, 70, 86, 30, 'solid') + T(583, 90, 'CSV', 'w') + dot(A, 'M190,79 L234,79', '2.2s'),
      'Template builder produces a period grid table exported as XLSX or CSV'),
  },
  {
    id: 'ws-f47-pivot-stats', name: 'F47 2D pivot, schedule statistics and overload report', kind: 'screen',
    summary: 'Field by period pivot, activity and float statistics, DCMA tile and the resource overload windows.',
    detail: '2D report aggregates a field over a structure level (resource, structure level or activity) with one cell per period, a grand total and the row-by-column size, exported to XLSX or CSV. Statistics and overload reads the plan on screen: activity count with working and milestone split, project duration with working days of work, longest, average and shortest duration, critical activities (float 0) and the DCMA health result (pass, warn, fail counts). The float distribution has bands Negative, Zero, 1 to 5, 6 to 10, 11 to 20 and over 20 working days. The Resource overload report gives overloaded resource-days and the windows with resource, from, to, days, peak, capacity, shortfall and activities in them, or says no resource is over its capacity. Logic: logic/reportStats.js. Tests: npm run test:ws-c10.',
    source: 'app/src/workspace/windows/F47Window.jsx, app/src/workspace/logic/reportGrid.js, app/src/workspace/logic/reportStats.js',
    pic: (A) => SVG(150,
      [['Neg', 14, 'warn'], ['0', 40, 'hot'], ['1-5', 62, 'solid'], ['6-10', 50, 'solid'], ['11-20', 34, 'solid'], ['>20', 20, 'box']].map((b, i) => R(24 + i * 50, 120 - b[1] * 1.6, 38, b[1] * 1.6, b[2], 3) + T(43 + i * 50, 138, b[0], 'm')).join('') + T(160, 18, 'Float distribution (wd)', 'm')
      + R(340, 14, 286, 122, 'box') + T(483, 32, 'Overload windows', 'm') + tbl(352, 40, 262, [['Resource', 'From', 'Peak', 'Cap'], ['Crew A', 'd', '4', '3'], ['Crane', 'd', '2', '1']], 1, 28)
      + `<rect class="ring" x="352" y="68" width="262" height="26" rx="4">${an(A, '<animate attributeName="opacity" values="0;1;0" dur="2.4s" repeatCount="indefinite"/>')}</rect>`,
      'Float distribution bars and a resource overload window table'),
  },
  {
    id: 'ws-f47-print-setup', name: 'F47 Print preview and page setup', kind: 'screen',
    summary: 'A4, A3, A1 or Letter, margins, fit to N pages, header and footer tokens, repeated header row, SVG of one or all pages.',
    detail: 'Page setup chooses paper (A4, A3, A1, Letter), orientation, margins (top, right and others, in mm), Actual size or Fit to N pages wide, a Legend on the last page, and repeating the header row and time scale on every page. Header and footer each have left, centre and right text with tokens {project} {date} {datadate} {page} {pages}; a band prints only when it has text. The preview shows the page with Previous and Next and states the geometry: sheet width and height in px at 96 dpi and the number of pages; it draws the same SVG the export writes. Print sends the pages to the browser print dialog, SVG of this page or SVG of all pages downloads them. The preview is the day-grid plan on screen: Gantt layouts, filters and zoom are not applied to it yet, and the window says so. Ctrl+P is named by the stories and used by nothing else. Logic: logic/printSetup.js, printModel.js. Tests: npm run test:ws-c10.',
    source: 'app/src/workspace/windows/F47Window.jsx, app/src/workspace/logic/printSetup.js, app/src/workspace/logic/printModel.js',
    pic: (A) => SVG(160,
      R(14, 14, 190, 130, 'box') + T(109, 32, 'Page setup', 'm') + ['Paper A4 / A3 / A1', 'Margins mm', 'Fit to 2 pages wide'].map((s, i) => R(26, 40 + i * 24, 166, 20, i === 2 ? 'hot' : 'box', 10) + T(109, 54 + i * 24, s, 'l')).join('')
      + AR(210, 79, 254) + R(258, 14, 100, 130, 'box') + R(268, 28, 80, 84, 'off', 3) + R(272, 34, 60, 8, 'solid', 2) + R(272, 48, 70, 8, 'solid', 2) + T(308, 134, 'page 1 / 2', 'm')
      + `<rect class="hot" x="366" y="28" width="100" height="84" rx="4" opacity="${A ? 1 : 0.5}">${an(A, '<animate attributeName="opacity" values=".35;1;.35" dur="3s" repeatCount="indefinite"/>')}</rect>` + T(416, 74, 'page 2', 'b')
      + R(486, 28, 140, 30, 'solid') + T(556, 48, 'Print', 'w') + R(486, 68, 140, 30, 'box') + T(556, 88, 'SVG of all pages', 'l'),
      'Page setup, a two-page preview and Print or SVG output'),
  },
  {
    id: 'ws-f47-templates-variance', name: 'F47 Stored templates and the variance and EVA run', kind: 'io',
    summary: 'Report, variance, EVA and print templates stored with the project; run variance against another version.',
    detail: 'Templates are stored with the project (project.ext.F47) for this project or for a named recipient; the Templates view lists them by kind (Report, Variance, EVA, Print) with name, scope, state (default, current, built-in) and actions. A built-in template cannot be changed, only duplicated; a recipient template needs a recipient name; a viewer can read and export but not save. Variance and EVA runs compare this version with another saved version (working days of the day-grid CPM; cost is duration times unit cost) or take its baseline for earned value, giving item, revision and now durations, variance, revision cost and cost now, or per month planned value, earned value, actual cost, BAC, SV, CV, SPI and CPI. XLSX and CSV download the table; if the run cannot start it says why. A Commands tab lists the report script commands. Logic: logic/reportTemplates.js, reportVariance.js. Tests: npm run test:ws-c10.',
    source: 'app/src/workspace/windows/F47Window.jsx, app/src/workspace/logic/reportTemplates.js, app/src/workspace/logic/reportVariance.js',
    pic: (A) => SVG(150,
      tbl(14, 14, 290, [['Name', 'Scope', 'State'], ['Weekly', 'project', 'default'], ['Client A', 'recipient', 'current'], ['Standard', 'built-in', 'locked']], 2, 28)
      + R(324, 14, 302, 122, 'box') + T(475, 32, 'Variance run', 'm') + R(338, 42, 130, 22, 'box', 11) + T(403, 57, 'this version', 'l') + AR(472, 53, 500) + R(504, 42, 110, 22, 'hot', 11) + T(559, 57, 'other version', 'b')
      + tbl(338, 76, 276, [['Item', 'Rev', 'Now', 'Var'], ['A5', 'd', 'd', '+3']], -1, 24) + dot(A, 'M472,53 L500,53', '2s'),
      'Stored templates and a variance run between two versions'),
  },
  // ---------------------------------------------------------------- F48 Fragnets & reference books
  {
    id: 'ws-f48-copy-phase', name: 'F48 Copy a phase as a fragnet', kind: 'screen',
    summary: 'Turn a WBS phase into a named, versioned fragnet in the library; external links are dropped and counted.',
    detail: 'Tab Fragnets, "Copy a phase as a fragnet": pick the phase (WBS) and a name, then Copy phase (n items). The fragnet library lists each fragnet with version, item count and the phase it was taken from; links to activities outside the phase are dropped and the count is shown ("n external links dropped"). Remove deletes a fragnet. Export library and Import library move the whole library as JSON; importing validates the file and refuses one that is not a library, has no items, has bad or duplicate ids, or a name missing. Each item keeps code, duration, volume and a Scales tick that is saved in the library item. Logic: logic/fragnets.js, phaseOps.js. Tests: npm run test:ws-c12.',
    source: 'app/src/workspace/windows/F48Window.jsx, app/src/workspace/logic/fragnets.js, app/src/workspace/logic/phaseOps.js, app/scripts/test-ws-c12.mjs',
    pic: (A) => SVG(150,
      R(14, 16, 190, 118, 'box') + T(109, 34, 'Phase 3 Structure', 'm') + R(28, 46, 70, 18, 'solid', 4) + R(60, 70, 70, 18, 'solid', 4) + R(92, 94, 70, 18, 'solid', 4) + R(150, 46, 40, 18, 'off', 4) + T(170, 78, 'external', 'm')
      + AR(212, 75, 256) + R(260, 40, 160, 70, 'hot') + T(340, 64, 'Fragnet v1', 'b') + T(340, 84, '3 items', 'l') + T(340, 102, '1 external dropped', 'm')
      + AR(426, 75, 470) + R(474, 30, 152, 90, 'box') + T(550, 52, 'Library', 'm') + R(486, 62, 128, 20, 'solid', 10) + T(550, 76, 'Structure v1', 'w') + R(486, 88, 128, 20, 'box', 10) + T(550, 102, 'Roof v2', 'l')
      + dot(A, 'M212,75 L256,75 M426,75 L470,75', '3s'),
      'A phase becomes a versioned fragnet in the library, external links dropped'),
  },
  {
    id: 'ws-f48-insert', name: 'F48 Insert a fragnet with multiplier and code rules', kind: 'screen',
    summary: 'Insert with CMULT, CPREF, CPOST, CFROM/CREPL, a WBS name and validated tie-ins, as one undo step.',
    detail: 'Insert takes a fragnet from the library and shows "Ready to insert" or "n problems" before anything changes. Multiplier (CMULT) repeats the fragnet; Code prefix (CPREF) and suffix (CPOST) and Replace/With (CFROM/CREPL) rewrite the activity codes; Phase name in WBS names the inserted phase. Tie-ins: "Starts follow" lists host activities as predecessors and "Ends precede" host activities as successors, with link type and lag. Validation refuses an empty fragnet, a bad or duplicate id, a code clash with the schedule, an unknown tie-in activity, a bad tie-in type or lag, and a cycle; the schedule refusing the insert is reported. Insert n items is one undo step and the commit is named "Insert fragnet name xmult"; the result says how many activities were inserted. Logic: logic/fragnets.js. Tests: npm run test:ws-c12.',
    source: 'app/src/workspace/windows/F48Window.jsx, app/src/workspace/logic/fragnets.js',
    pic: (A) => SVG(160,
      R(14, 14, 200, 130, 'box') + T(114, 32, 'Insert Structure v1', 'm') + ['Multiplier x3', 'Prefix  F1-', 'Starts follow: A12'].map((s, i) => R(26, 40 + i * 24, 176, 20, 'box', 10) + T(114, 54 + i * 24, s, 'l')).join('')
      + AR(222, 79, 266) + R(270, 40, 130, 78, 'hot') + T(335, 64, 'Ready to insert', 'b') + T(335, 86, '9 items', 'l') + T(335, 106, 'one undo step', 'm')
      + AR(406, 79, 450) + R(454, 24, 172, 110, 'box') + [0, 1, 2].map(i => R(468, 38 + i * 30, 70 + i * 20, 18, 'solid', 4) + T(588, 51 + i * 30, 'F' + (i + 1) + '-xx', 'mono')).join('') + dot(A, 'M222,79 L266,79 M406,79 L450,79', '3s'),
      'Insert settings validate, then a multiplied fragnet appears in the schedule'),
  },
  {
    id: 'ws-f48-books-norms', name: 'F48 Reference books and norm application', kind: 'io',
    summary: 'Typed reference books (JSON or XLSX) and a productivity book applied to assignments with a diff you accept or reject.',
    detail: 'Reference books are typed: Productivity, Consumption, Unit cost, Crew, Calendar or Phase, each with organisation, rows (key, value, unit, note) and the projects attached to it; you can create standard books, add a book and rows, attach or detach the open project, and save a new version. Import JSON / XLSX and Export JSON / XLSX validate the rows (not a book, row key missing or duplicate, bad value, XLSX header wrong); a book that passes the gate says it can be applied. Norm application picks a productivity book, optionally recalculates durations from volume, and previews a Changes table with activity, resource, productivity, hours, duration, cost and consumption. Rows it cannot apply are listed as Not matched with a reason: crew or skill row, no type key, no norm for the key, norm in another volume unit, or the assignment refused the value; duration is kept when volume, productivity or hours are missing or invalid. Accept applies as one commit, Reject changes nothing. Logic: logic/normBooks.js. Tests: npm run test:ws-c12.',
    source: 'app/src/workspace/windows/F48Window.jsx, app/src/workspace/logic/normBooks.js, app/scripts/test-ws-c12.mjs',
    pic: (A) => SVG(160,
      R(14, 14, 170, 130, 'box') + T(99, 32, 'Productivity book', 'm') + tbl(24, 40, 150, [['Key', 'Value'], ['concrete', '1.2 h/m3'], ['rebar', '0.8 h/kg']], -1, 26) + T(99, 130, 'JSON or XLSX', 'm')
      + AR(190, 79, 234) + tbl(238, 14, 260, [['Activity', 'Prod', 'Dur'], ['A5', '1.0 > 1.2', '8 > 10'], ['A9', 'no norm', 'kept']], 1, 28)
      + R(238, 104, 126, 30, 'solid') + T(301, 124, 'Accept', 'w') + R(372, 104, 126, 30, 'box') + T(435, 124, 'Reject', 'l')
      + R(514, 14, 112, 60, 'warn') + T(570, 40, 'Not matched', 'w') + T(570, 60, 'reason shown', 'w') + dot(A, 'M190,79 L234,79', '2s'),
      'A productivity book is previewed as a diff, then accepted or rejected, with unmatched rows explained'),
  },
  // ---------------------------------------------------------------- F49 User fields and formulas
  {
    id: 'ws-f49-fields', name: 'F49 User field definitions', kind: 'screen',
    summary: 'Unlimited fields of type text, number, date, enumerated or signal, saved on the project with every version.',
    detail: 'Opens with Alt+R. The User fields tab lists code, name, type and formula, with New field, Duplicate and Delete (each one undo step; the count reads "n fields, unlimited"). A definition has type (text, number, date, enumerated, signal), enum values, signal values (value, label, colour), By formula, Sum to phase (roll-up of the field to phases), Monte Carlo flag, Use in risk, Change values in tables, and a Role (switch state or cost component). Save field validates the definition ("valid, no cycle") and stores it in project.ext.F49 through api.setExt, so it is saved with every version. The Standard fields tab renames standard fields (Duration, Start, Finish, Total float, Free float, Volume, Priority, Name, Calendar) with alternative names and labels enumerated standard values such as State. Logic: logic/userFields.js. Tests: npm run test:ws-c01.',
    source: 'app/src/workspace/windows/F49Window.jsx, app/src/workspace/logic/userFields.js, app/scripts/test-ws-c01.mjs',
    pic: (A) => SVG(160,
      tbl(14, 14, 330, [['Code', 'Name', 'Type'], ['COD_US030', 'Interest', 'enum'], ['COD_US050', 'Score', 'number'], ['COD_SIG01', 'Signal', 'signal']], 2, 28)
      + R(360, 14, 266, 132, 'hot') + T(493, 34, 'Field definition', 'b') + ['By formula', 'Sum to phase', 'Use in risk', 'Change in tables'].map((c, i) => R(376, 44 + i * 22, 16, 16, i < 2 ? 'solid' : 'box', 3) + T(470, 57 + i * 22, c, 'l')).join('')
      + R(14, 126, 330, 20, 'box', 10) + T(179, 140, 'saved on the project with every version', 'm') + `<rect class="ring" x="14" y="68" width="330" height="26" rx="4">${an(A, '<animate attributeName="opacity" values="0;1;0" dur="2.4s" repeatCount="indefinite"/>')}</rect>`,
      'User field list with a definition panel of formula, roll-up and risk flags'),
  },
  {
    id: 'ws-f49-formula-editor', name: 'F49 Formula editor with a safe expression language', kind: 'engine',
    summary: 'Field picker, functions and aggregates, a live result for the first 40 activities, error position and cycle path.',
    detail: 'The expression language is parsed and evaluated without eval (logic/formula.js). The editor has a field picker (click inserts at the cursor), function groups (Arithmetic, Comparison, Logical, Date, Text) and aggregates Sum, Min, Max, Avg and Count over the activities of the row\'s phase, where a phase name extends it to that phase. As you type it shows "valid, no cycle", "reads" the fields it depends on, a live result for the first 40 activities, and, on an error, "Error at position p" with the message; a cycle between fields shows its path. Use as the formula of a field writes it into the definition. The TAM worked example runs on a synthetic users table: Interest x Authority = Score, a nested if gives Class, and Class drives a signal field. Logic: logic/formula.js, userFields.js. Tests: npm run test:ws-c01.',
    source: 'app/src/workspace/windows/F49Window.jsx, app/src/workspace/logic/formula.js, app/src/workspace/logic/userFields.js',
    pic: (A) => SVG(150,
      R(14, 14, 130, 122, 'box') + T(79, 32, 'Field picker', 'm') + ['Interest', 'Authority', 'Score'].map((f, i) => R(26, 40 + i * 28, 106, 22, 'box', 11) + T(79, 55 + i * 28, f, 'l')).join('')
      + AR(150, 75, 190) + R(194, 14, 250, 54, 'hot') + T(319, 36, 'Interest x Authority', 'mono') + T(319, 56, 'valid, no cycle', 'm')
      + R(194, 78, 250, 58, 'box') + T(319, 98, 'if(Score >= 900, 3, ...)', 'mono') + T(319, 120, 'Error at position 14', 'w')
      + AR(450, 41, 490) + tbl(494, 14, 132, [['Act', 'Result'], ['A1', '300'], ['A2', '900']], -1, 28) + dot(A, 'M150,75 L190,75 M450,41 L490,41', '3s'),
      'Field picker feeding a formula with validity feedback and a live result table'),
  },
  {
    id: 'ws-f49-fill-change', name: 'F49 Batch fill and change values in tables', kind: 'screen',
    summary: 'Fill a field for the current filter by formula with a Before/After preview; change values in tables.',
    detail: 'User fields by formula applies a formula to every row of the current filter (or all activities when no filter is on) and shows a Before and After preview before Fill n rows writes the values as one undo step. Change values in tables edits a field\'s values in bulk with the same preview then apply, for fields whose "Change values in tables" option is on. Signal fields show the coloured label of the value. Roll-up of a field to phases uses its Sum to phase setting. Logic: logic/userFields.js fillPreview, fillApply, changePreview, changeApply. Tests: npm run test:ws-c01.',
    source: 'app/src/workspace/windows/F49Window.jsx, app/src/workspace/logic/userFields.js',
    pic: (A) => SVG(140,
      R(14, 14, 130, 112, 'box') + T(79, 32, 'Current filter', 'm') + T(79, 56, 'WBS 2.x', 'l') + T(79, 78, '24 rows', 'b') + AR(150, 70, 190, 70)
      + tbl(194, 14, 280, [['Activity', 'Before', 'After'], ['A5', '', '300'], ['A6', '10', '900'], ['A7', '', '30']], 2, 26)
      + R(490, 30, 136, 40, 'solid') + T(558, 55, 'Fill 24 rows', 'w') + R(490, 80, 136, 30, 'off') + T(558, 100, 'one undo step', 'm') + dot(A, 'M150,70 L190,70', '2s'),
      'Filtered rows previewed before and after a batch fill'),
  },
  // ---------------------------------------------------------------- F50 Language, locale and date order
  {
    id: 'ws-f50-language', name: 'F50 Language picker and hot keys', kind: 'ui',
    summary: 'Pick a language; see reviewed or machine-draft status and key coverage; assign a hot key per language.',
    detail: 'The Language table lists each language by its own name with Review status (reviewed or machine draft), Key coverage ("done / total keys") and a Hot key. Use switches the language at once and marks it "in use". A hot key switches the language instantly anywhere in the app; it needs Ctrl, Alt or Meta so typing is never taken, keys are per user and off unless set, Clear removes one and Clear all keys removes all, and a "Spider analogue" column is shown. A key is refused when it is not usable, reserved by the browser or editor, or the same as another language\'s key. Display only: files and engine results never change with the language. Logic: logic/locale.js. Tests: npm run test:ws-c12, test:locale-parity.',
    source: 'app/src/workspace/windows/F50Window.jsx, app/src/workspace/logic/locale.js, app/scripts/test-ws-c12.mjs',
    pic: (A) => SVG(150,
      tbl(14, 14, 420, [['Language', 'Status', 'Keys', 'Hot key'], ['English', 'reviewed', 'all', 'press keys'], ['Bahasa', 'machine draft', 'n / m', 'Ctrl+...'], ['Portugues', 'machine draft', 'n / m', '']], 1, 30)
      + R(450, 14, 176, 60, 'hot') + T(538, 40, 'Use', 'b') + T(538, 60, 'switches at once', 'l') + R(450, 84, 176, 50, 'warn') + T(538, 106, 'needs Ctrl / Alt / Meta', 'w') + T(538, 124, 'typing is never taken', 'w')
      + `<rect class="ring" x="14" y="74" width="420" height="28" rx="4">${an(A, '<animate attributeName="opacity" values="0;1;0" dur="2.4s" repeatCount="indefinite"/>')}</rect>`,
      'Language table with status and hot key, and the rule that keys need a modifier'),
  },
  {
    id: 'ws-f50-date-order', name: 'F50 Per-project date order and Brazilian formats', kind: 'ui',
    summary: 'Day-Month-Year, Month-Day-Year or Year-Month-Day saved with the project; PT-BR money and decimal formats.',
    detail: 'Project date order is Follow the language, Day-Month-Year, Month-Day-Year or Year-Month-Day. It is saved with this project (one commit), so everyone who opens it reads the same dates whatever their language or computer, and it sets the dates in tables and cards. The Brazilian Portuguese section previews an amount, money and a date and a decimal duration in the PT-BR formats; formats only, no exchange rate is applied, and the note says the Portuguese texts of the screens are a machine draft, not reviewed. A Riverside demo side by side shows start dates of the first activities, project finish and a cost sample under this project\'s order and the reference one, the cost being the same number written two ways. A summary line gives OS locale, UI language and date order. Reset to defaults restores the settings. Logic: logic/locale.js. Tests: npm run test:ws-c12.',
    source: 'app/src/workspace/windows/F50Window.jsx, app/src/workspace/logic/locale.js, app/scripts/test-ws-c12.mjs',
    pic: (A) => SVG(150,
      ['DMY', 'MDY', 'YMD'].map((o, i) => R(14 + i * 100, 16, 92, 28, i === 0 ? 'hot' : 'box', 14) + T(60 + i * 100, 35, o, i === 0 ? 'b' : 'l')).join('') + T(150, 66, 'saved with this project', 'm')
      + AR(320, 30, 364) + R(368, 16, 258, 28, 'solid') + T(497, 35, '15/07/2024', 'w')
      + R(14, 84, 300, 52, 'box') + T(164, 104, 'PT-BR  R$ 1.234,56', 'mono') + T(164, 124, 'formats only, no exchange rate', 'm')
      + R(330, 84, 296, 52, 'box') + T(478, 104, 'same cost, two spellings', 'l') + T(478, 124, '1,234.56  |  1.234,56', 'mono')
      + dot(A, 'M320,30 L364,30', '2s'),
      'Date order choice applied to a date, and Brazilian number and money formats'),
  },
  {
    id: 'ws-f50-parity', name: 'F50 Locale independence and parity gates', kind: 'io',
    summary: 'Exports stay byte-identical in every language; a gate table shows locale parity and key coverage.',
    detail: 'Exports and parity states that XER, Spider, Excel and CSV files are byte-identical in every language and date order, with the check "npm run test:locale-parity". It reports "Reviewed languages hold all n keys" or names the language and how many keys it lacks. A gate table lists each gate with the command that runs it and its state here: Locale parity (reviewed languages carry every key), Analysis strings, and Portuguese (BR) keys, each pass or "missing keys", and whether it is checked in CI. Logic: logic/locale.js. Tests: npm run test:locale-parity, npm run test:ws-c12.',
    source: 'app/src/workspace/windows/F50Window.jsx, app/src/workspace/logic/locale.js',
    pic: (A) => SVG(150,
      ['English', 'Bahasa', 'Portugues'].map((l, i) => R(14, 14 + i * 40, 110, 32, 'box', 16) + T(69, 35 + i * 40, l, 'l') + AR(128, 30 + i * 40, 188)).join('')
      + R(192, 40, 130, 54, 'hot') + T(257, 64, 'XER / CSV / Excel', 'b') + T(257, 84, 'byte-identical', 'l')
      + AR(328, 67, 372) + tbl(376, 14, 250, [['Gate', 'State'], ['Locale parity', 'pass'], ['Portuguese keys', 'missing']], 2, 28) + dot(A, 'M328,67 L372,67', '2s'),
      'Three languages produce identical export files and a gate table of parity checks'),
  },
];

# Next windows: mock specs (U11, F108, U02, F05, F45)

Boards are under `S/canvas/project/`, Before crops under `S/before2/`, src `BEFORE:<Board>`. Generator: `S/tools/nw-boards.py`; render and overflow check: `S/tools/nw-render.mjs`. All five default to After. Board-only controls: Before and After, and a state switch. Neither sits over a real button (checked by script). Each board uses 11 and 12 px only; F05 Backups adds 16 px for its figures.

Size note: a window's content is its feature size less the 36 px title bar, clamped to the viewport. The boards use the measured size at 1600 x 900. All 5 Jev verdicts are confirmed: redesign.

Sample data: U11 Busy, F108 rows and the U02 layout name are samples because the demo has none. Both F108 formulas were parsed by `FT.preview` on the live demo (30 rows each). F05 rows come from a throwaway browser session: Save as RIV, two + Add schedule, one tag. Its data dates are the session's own.

## U11 Activity centre
- Id: popover `act-centre`, not a window. Board: `U11.dc.html`, 430 x 440 (Before shot height; the popover hugs its content, `max-height: calc(100vh - 120px)` stays).
- Scores (0 to 5):
  - Hierarchy 2: the save strip wraps to 3 rows and outweighs the feed.
  - Density 2: section padding gives 1 note a 58 px block.
  - Library 2: mono uppercase section heads, pill bars.
  - Ribbon duplication 5: none.
  - States 4: empty text per section, no loading needed.
  - Type 1: 6 sizes.
- Verdict: redesign, light in scope.
- Change: one surface with rules. Save strip is 2 lines beside Save now. Section heads are 11 px with the count beside them. Item rows are single line. The proposal takes a second line for Accept, Reject, Open, Dismiss.
- Text bug to fix on the way: "Autosave every 30 s while edits are unsaved · Autosave every 30 s" says it twice. Show `autosave_next` alone; `autosave_every` stays as the `title`, as now.
- States on the board: Idle (matches Before), Busy (2 jobs, Undo, Open report, proposal). Spec only: stopping, errors (`.n.error`), Save now disabled with `save_why`, indeterminate bar.
- Sources: `app/src/workspace/shell/ActivityList.jsx`, `shell-common.css` (`.ws-act` block). `ActivityCentre.jsx` (bell, toasts) unchanged.
- Library: `.btn`, `.tag`, `Meter` for job bars (keep `role="progressbar"`, `act-bar-*`), `.cap` only if the heads need it.
- Must stay: `act-dnd act-clear act-close act-save act-save-unsaved act-save-auto act-save-backup act-save-now act-running-empty act-job-* act-cancel-* act-bar-* act-done act-undo act-report act-notes-empty act-note-* act-proposal-accept act-proposal-reject act-open-* act-msg act-foot act-notify-settings`. Up to 6 done items, 4 log lines, and Last export when set.
- Global: 1024 fits (430 wide); at 640 tall max height is 520. Long strings: every line ellipsis with `title`; the proposal wraps. Keyboard: as now, plus Esc should close (it does not reach the popover from the status bar, not checked). No project: Save now disabled with its reason.
- Risks: `Meter` has no text inside the bar, so the percent moves beside it; any test reading the bar's inner span must change.

## F108 Formulas
- Tab: window F108, `size 900 x 600`. Board: `F108.dc.html`, 900 x 564.
- Scores:
  - Hierarchy 2: the formula table sits between a boxed list and a 110 px button column.
  - Density 2: Execute is 300 px from Edit, and the table loses 130 px.
  - Library 2: 3 nested cards, native selects, `S.*` inline styles.
  - Ribbon duplication 5.
  - States 3: empty text, no error placement beyond a banner.
  - Type 2: 6 sizes; window title repeated as a heading.
- Verdict: redesign.
- Change: buttons move to one bar above, in the same order (New, Edit, Delete; group name, Put into group; Execute group, Execute and Close, Execute; Close). Group list and table are one surface. Bottom strip shows the formula text. The properties form replaces that strip when editing, as now, on a 6-column grid. Heading dropped (the title bar says Formulas); the sentence joins the syntax note.
- States on the board: Formulas (with the `f108-msg` result), Empty (the demo today), Editing.
- Sources: `windows/F108Window.jsx`; drop use of `S.card`, keep `c05ui` Check and Btn or move to `.btn`.
- Library: `Table` (`dense`), `SideNav` or a plain list for groups, `Input`, `Field`, `Select` for Insert field and Insert function, `EmptyState`.
- Must stay: `f108-root f108-msg f108-groups f108-g-* f108-gname f108-put f108-table f108-row-* f108-edit f108-new f108-del f108-exec f108-exec-close f108-exec-group f108-close f108-text f108-props f108-d-{name,code,group,formula,sched,cost,perf,all,notes,url,textColor,bgColor} f108-ins-field f108-ins-fn f108-save f108-cancel`. Double-click executes. Row colours (`bgColor`, `textColor`) still apply except on the selected row.
- Global: at 1024 x 640 the content is 900 x 362: checked, nothing cut. Editing there needs the window to scroll (the board root scrolls). Long formula: ellipsis in the row with `title`, full text in the strip. Keyboard: rows need `tabindex` and Enter to execute; today they are mouse only, a real gap. No project: an app always has a project, not reachable.
- Risks: Insert field and Insert function insert on change, so `Select` must keep its value at empty after each pick. The note "The field must be a user field" is stricter than the code: `Name = upper(Name)` passes `FT.preview`. Text kept, flagged for the owner.

## U02 Windows and layouts
- Tab: window U02, `size 560 x 560`. Board: `U02.dc.html`, 560 x 515.
- Scores:
  - Hierarchy 3: three sections, none dominant, fair for a utility window.
  - Density 3: the key column is 40 % of the width and wraps 2 descriptions.
  - Library 3: a bordered note card, mono uppercase heads.
  - Ribbon duplication 4: Layouts on the ribbon opens this; the header chip has its own menu.
  - States 4: both lists have empty text.
  - Type 3: 4 sizes.
- Verdict: redesign (scope is small).
- Change: one surface with rules, section heads with counts, Reset as a plain row, key column 124 px so no description wraps.
- States on the board: Saved, None saved.
- Sources: `windows/U02Window.jsx`, `windows/w1win.css` (`.wsw`, check who else uses it before changing it).
- Library: `.btn`, `.tag`, `Input`, `Table` for keys.
- Must stay: `wm wm-win-* wm-focus-* wm-close-* wm-name wm-save wm-layout-* wm-restore-* wm-delete-* wm-reset`. `autoFocus` on the name when `props.save`; Enter saves; Save current disabled until a name is typed.
- Global: long layout names: ellipsis. Keyboard: all real buttons. No project: unaffected.
- Finding, not fixed: at 1024 x 640 this window does not clamp. Content is 515 high from y 214, so it ends at 729, 89 px past the screen; F05, F108 and F45 clamp to 362. Cause is probably in the window host, not this file. `ws.wm.none_open` cannot show while the window lists itself when floating.

## F05 Storage, Save as and versions
- Tab: window F05, `size 960 x 680`, opens 658 at 900 tall. Board: `F05.dc.html`, 960 x 622. Tabs: Versions, Open from storage, Save as, Backups and recovery. Default tab stays `active ? versions : open`.
- Scores:
  - Hierarchy 1: on Versions the table is the main thing and it gets the leftovers. A 3-row project shows one 45 px row, and with the "Cloned as Update 3" banner up, the table shrinks to its header and no rows are visible (the Before crop shows this).
  - Density 1: 13 columns in 930 px clip Version to "1 (open)" and wrap Update feed to 4 lines.
  - Library 1: boxes in boxes, 5 native selects.
  - Ribbon duplication 4: Save version is repeated on purpose, needed in context.
  - States 4: every banner exists; they stack, though.
  - Type 1: 7 sizes.
- Verdict: redesign.
- Change: heading dropped (title bar). Table gets the space with a 132 px minimum; 9 columns stay. Editors, Outdated, Bookmarks and Update feed move to Version properties for the selected row, with a warn tag for Outdated also shown in State. Add schedule, Upload, Saved tags and Checks share one bar. Baseline and Version properties sit in a fixed 222 px pane. Lifecycle is a footer. One banner row for all 7 prompts. Save as: form left, cost fields right. Backups: `KpiBand`, table, note. Body scrolls below the table minimum, checked at 960 x 362.
- States on the board: Stored, Prompts (guard banner and missing baseline relink), No project (Save as call to action, empty tables, code NEW).
- Sources: `windows/F05Window.jsx`, the `c4` and `c8` rules it uses (`c08kit.jsx`). `logic/versions.js` and `logic/schedulePage.js` unchanged.
- Library: `Tabs`, `Table`, `Select` (replaces `f05-bl-slot f05-bl-code f05-bl-ver f05-storage-sel f05-bakstore f05-sa-storage f05-sa-ustorage`), `Input`, `Field`, `KpiBand`, `KpiTile`, `StatusPill`, `.tag`, `EmptyState`, `Section`.
- Must stay: every `f05-*` id in the file, including `f05-recovery f05-recover f05-discard f05-error f05-ok f05-rename f05-rename-ok f05-delete f05-delete-ok f05-guard f05-guard-save f05-guard-discard f05-relink f05-rl-* f05-upload f05-file f05-newer f05-books f05-reports f05-list f05-nobak f05-nothing f05-bak-auto f05-restore-auto`. Storage options Reference books and My reports swap the table columns, as now. Show in folder stays disabled with `ws.ver.no_path`.
- Global: long version label: ellipsis, `title` on the cell. Keyboard: rows are click to select today; add `tabindex` and Enter. Native date input stays on Data date.
- Risks:
  - `f05-editors-N f05-outdated-N f05-bm-N` and the feed cell leave the row for the selected row's pane. Tests that read them for an unselected row must select it first. If the owner wants them always visible, the choice is horizontal scroll with a sticky Version column.
  - Finding, not fixed: the row's Set as baseline on the open version is live, while its caret menu says "The open schedule cannot be its own baseline".

## F45 Interchange fidelity
- Tab: window F45, `size 980 x 720`, opens 658 at 900 tall. Board: `F45.dc.html`, 980 x 622.
- Scores:
  - Hierarchy 2: 7 cards in one scroll; the first screen shows only 2.5 of them, and Round trips results start below the fold.
  - Density 2: 8 columns of pill pairs with wide gaps.
  - Library 2: cards in the body, a tile row for suites.
  - Ribbon duplication 5.
  - States 3: no run, error, not from Spider, all with text.
  - Type 2: 6 sizes.
- Verdict: redesign.
- Change: three tabs. Formats holds the matrix and round trips, both on the first screen, which is the question the window answers. Spider files holds attributes, native drop zone and the Q3 decision. Evidence and gates holds the suites and the IFC gate. Heading dropped; `f45_sub` goes in the window tooltip or is dropped with the owner's say. New tab labels need i18n keys in every language.
- Hover notes become reachable by keyboard: each cell is a button; the selected cell's note shows in the line under the matrix. Same note, not a new feature. The `title` stays.
- States on the board: Measured (real run on the demo: 5 pass, Excel Gantt lossy, CPM 129), Not run. Spec only: `f45-rt-error`, native card, newer warning, decision editing (Rely on TSV and JSON, Pursue a native reader, Cancel), attributes with counts, carry dropped.
- Sources: `windows/F45Window.jsx`, `c07kit.jsx` classes. `logic/fidelity.js` unchanged.
- Library: `Tabs`, `Table` (`dense`), `Section`, `StatusPill`, `.tag`, `EmptyState`. Cell chips are a page class on tokens, not in the library.
- Must stay: `f45 f45-matrix f45-row-* f45-cell-* f45-rt f45-rt-open f45-rt-demo f45-rt-title f45-rt-error f45-rt-* f45-attrs f45-attrs-none f45-attr f45-ci f45-ci-* f45-native f45-native-drop f45-native-other f45-native-card f45-native-ver f45-native-text f45-native-newer f45-open-f13 f45-open-f16 f45-decision f45-decision-edit f45-dec-rely f45-dec-pursue f45-dec-edit f45-pursue-note f45-ifc`.
- Global: at 1024 x 640 the content is 980 x 362 and the tab body scrolls, checked. Long format names: ellipsis with `title`.
- Risks: tests that reach `f45-attrs`, `f45-native*`, `f45-ci*`, `f45-ifc` must click the tab first, or the panels stay mounted and hidden. Prefer mounted panels so `test:surface` and `test:ws-c07` keep passing. The IFC reason says the budget is 1.8 MB; the repo rule says 4.0 MB. Text comes from `FD.IFC`, flagged, not changed.

## Not checked
Real keyboard flow on the boards (they are static); Indonesian string lengths; the organisation storage state of F05 (needs a sign-in); `Esc` on U11.

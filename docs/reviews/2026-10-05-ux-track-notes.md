# Strict review 2026-10-05 — UX track (T-02-07) notes

Branch `wt/rv-ux`. Screens: `docs/reviews/shots/ux/ux-<id>-before|after.png` (1440x900 unless the name says 1280 / 1024).
UI smoke: `UI_URL=http://localhost:<port> node app/scripts/test-review-ux.mjs` (add `SHOTS=<dir>/` to save screenshots).

## What changed

| ID | Fix |
|---|---|
| UX-01 | Gantt controls merged into one toolbar row (view tabs, Filters/Sort, Critical path, timescale select, Playback strip, the rest scrolls sideways); the compact selector bar is one row; caption + legend moved to the footer; Playback is closed by default (opens while playing); the Acumen Fuse strip is opt-in (header Layout menu). A docked bottom window keeps 560 px for the main view (`dock.js bottomDockHeight`, `MAIN_MIN`) and folds to its title bar when there is no room. First Gantt row 604 → 441 px; after ribbon Level with F10 docked: 0 → 15 rows at 1440x900. |
| UX-05 | Comparison banner: "Compare CPM with the levelled plan" (one click, levels first if needed) next to "Open Storage and versions". Legend "CPM baseline" → "CPM (unlevelled) dates". |
| UX-06 | Monte Carlo: Run disabled with 0 uncertain activities and no events; empty state with "Apply template −10 % / +25 % to all" and "Use 3 scenarios"; the header names the sampled plan (CPM / levelled / events only). |
| UX-07 | Validation opens on the schedule health table (DCMA 14-point + the active set), scored on entry; engine self-tests and the method note fold under "Diagnostics". Palette: DCMA / 14 point / schedule quality reach it. |
| UX-08 | `#tab=dashboard` (and other spoken names) resolve to the screen; an unknown tab opens the Gantt with a toast (`viewUrl.js resolveTab`). |
| UX-09 | KPI chips: short labels (Dur, Cost, Overload, Δ CPM, Finish), full label in title + aria-label, never squeezed; low-priority chips drop at <1366 / <1100 px. Below 1600 px Search is an icon and "Ask agent to accelerate" moves into the Optimize ▾ menu. |
| UX-10 | Get started card: a status-bar pill outside Projects (opens on click, never over the grid); the import step reads done while a schedule is open. |
| UX-11 | Projects: "Open now" card (name, activities, start, saved / not saved, Open Gantt, Save to My projects); demo count includes the catalog; "Show the demos ↓". |
| UX-13 | Switching screen minimises the floats that were open to the tray; palette command "Close all windows". Status bar already had the window count. |
| UX-15 | "Critical path" toggle in the Gantt toolbar (built-in layout: criticality colours, longest path, driving links); the MC button is renamed "Risk criticality (MC)"; palette aliases critical / longest path / jalur kritis. |
| UX-16 | Selection mini-toolbar is clamped inside the Gantt pane (never over the agent panel). |
| UX-20 | `workspace/logic/paletteAliases.js`: alias table (EN + ID) ranked just below a label word hit. |
| UX-22 | Activity and WBS names carry a `title`. |
| UX-23 | Status-bar items keep their own padding and divider (CSS over the inline border resets). |
| FEAT-26 | The right-pane chooser lists only views with a window; Combined / POAP / Map stay in `RIGHT_VIEWS` (PRD list) and reappear once given a window id. |

## Left / plan

- UX-12 (partial): one primary nav still needs an owner call. Done here: Fuse strip opt-in. Not done: folding the ribbon MENUS cluster into one "☰ Menus" button and the left-rail-as-only-switcher. Question: *keep the 11 classic menus visible in the ribbon (Spider muscle memory) or collapse them into one button?*
- UX-13 (partial): windows are tucked to the tray, not docked as tabs in one well; Ctrl+Shift+W is Spider's autofit-all key, so "Close all" is palette-only.
- UX-20: zero-result palette queries are not logged yet (needs a decision on where to store them: local only, or the server audit log).
- UX-22: auto-fit of the Activity column to the longest name and per-layout widths not done (column widths already persist via `gtSet`).
- FEAT-26: building the Map view (F72 2D-plan zones coloured by the activity running on the selected date, linked to GNT-018 selection) is effort M, not started.

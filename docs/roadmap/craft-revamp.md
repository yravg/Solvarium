# Craft-style UI revamp (roadmap)

Goal: Solvarium looks and behaves like a professional desktop application (the Craft references at
https://uiux.yraveragehub.io/references/index.html, mainly GridCraft, CADCraft and FilmCraft) and is ready to ship on Windows,
macOS and Linux. Every existing feature stays. This is a change of presentation, not of function.

Design: https://claude.ai/artifact/AmXz7g3yiR7yF9LxJw2L6k (directions A Workbench Light, B Graphite, C Studio; Foundations
board for tokens and shell metrics; window frames per OS). Live state: `docs/handoff/craft-revamp.md`.
Component source: `app/vendor/yravg-ui/` (all 170 registry items, not bundled until imported).

## Gap (measured 2026-10-31)

- Chrome height: 234 px above the work area at 1600 x 900 (header, tabs, fuse strip, ribbon, toolbar chip row, view bar).
  Target: 134 px with the ribbon open, including title row, tabs and ribbon, plus the 30 px view bar inside the document.
- Colour: 3,817 hard-coded hex values in 217 `.jsx` files and 1,050 in `.css`, only a small chrome token set in
  `styles.css`. Ten test scripts name cream palette values.
- Dark theme is a root CSS filter (`invert` + `hue-rotate`, `workspace/logic/a11y.js`), not real dark tokens.
- Fonts: Space Grotesk and IBM Plex Mono as UI fonts; 9-13 px mix; rounded pills (9 px and more) on dense controls.
- Menus: the classic menus sit inside one Menus dropdown (`logic/ribbonMenus.js`).
- Right side: Properties and Agent sit side by side and take 560 px.
- Colourful per-button ribbon hues (`Ribbon.jsx` HUES).
- Desktop: native title bar only; `tauri.conf.json` targets are nsis, msi, dmg; `desktop.yml` builds Windows and macOS.
  There is no Linux package and no Linux CI run.

## Steps

Each step keeps every `data-testid`, command id, shortcut and feature descriptor. Run the area suites after each step.

1. Tokens. Semantic CSS tokens from the Foundations board, one `data-theme` on `<html>`. Acceptance: chrome tokens switch
   the shell between themes with no filter; `test:a11y` contrast rows pass in each theme.
2. Title and menu row (32 px). Promote the Menus dropdown to a real menu bar from the same `menusDropdown` data; search,
   role, Share, account in the row; Tauri drag region. Acceptance: every menu item runs the same `act`; Ctrl+K unchanged.
3. Compact ribbon. Fold the fuse strip and Toolbars chip into the ribbon, one neutral icon colour, KPIs on the tab row, Level
   and Optimize at the ribbon end, collapse kept. Acceptance: chrome height at most 134 px; all ribbon commands reachable.
4. Panels. Left, bottom and right docks get 28 px tabs and flat headers. Right dock: Properties, Agent and Why as tabs in one
   288 px dock, with the side-by-side layout still available through the Panes menu. Acceptance: layout presets still load.
5. Floating windows and dialogs. Neutral title bars, 4 px radius, new elevation token. Acceptance: `test:workspace` green.
6. Content colours. Replace hard-coded hex in the views, area by area, starting with Gantt and tables; schedule semantic
   colours (critical, normal, summary) become tokens. Acceptance: each area renders in all shipped themes; `test:timeline` green.
7. Desktop. Per-OS window frames (Platforms board); macOS native menu; Linux `deb` and `AppImage` targets and an ubuntu job in
   `desktop.yml`. Acceptance: three installers from CI; window opens, drags, resizes and quits on each OS.
8. Release QA. Feature walk against the registry, keyboard walk, screen sizes 1024 x 640 to 2560 x 1440, full gate.

Order: 1, 2, 3, 4, then 5 and 6 in parallel, then 7, then 8.

## Open questions

- Owner: pick direction A, B or C. Recommendation: A as default, B as the shipped dark theme, replacing the invert filter.
- Owner: keep the cream look as a selectable Classic theme? Recommendation: no, it doubles the test matrix.
- Owner: signing certificates remain open for Windows and macOS (see STATE.md); Linux needs none.
- Tests that pin the mock font sizes or palette move with the step that changes them.

## Owner decisions 2026-10-31

- Direction A layout, in template B1 of yravg UI (`?tpl=B1`, Clean family), Neutral greys, Solvarium teal accent. Font Inter.
- Ribbon follows the Milestone ribbon (`E:/devSchedule/yraverageMilstoneV2/app/src/editor/ribbon/`): File, tabs, quick access column, three-row groups of big and small buttons, group labels, contextual tab, fold and peek, key tips, rich tooltips.
- An All toolbars mode keeps the Primavera P6 way: every button visible, toolbars draggable.
- Design before code: the interactive prototype on the canvas is approved first. Token work waits on branch `ui/b1-tokens-wip` (ec6cad3dd).
- Token rule: existing variable names stay the semantic layer (themes.js derives them); `src/design/b1.css` only binds components to tokens.

## Owner decisions 2026-10-31 (after the prototype)

- Prototype approved. KPIs (Dur, Cost, Overload, Finish) leave the top and sit in a Primavera-style status bar.
- The Fuse tab becomes Assure: five steps in the ribbon, Fuse names in tooltips and search.
- Add-ins tab: the app is the central place to plug in and vibe code add-ins and plugins, in the spirit of zzTakeoff. It surfaces the existing Extensions and Community work (`docs/plans/extensions-community.prd.md`); no new engine.

# Solvarium design rules (template B1)

Look: yravg UI template B1, Clean family, Neutral palette, teal accent `#0A7473`, Inter. Reference: https://uiux.yraveragehub.io/references/index.html.

## Where a look change goes

| Change | Edit | Do not edit |
|---|---|---|
| A colour, radius, height, duration | the token in `src/styles.css` `:root` | component CSS |
| Which token a component uses | `src/design/b1.css` (shell), `src/design/b1-screens.css` (screens under the shell) | the component's JSX |
| A built-in theme | `workspace/logic/themes.js` | `styles.css` |
| Gantt bar colours | `PALETTE_DEFAULT` in `workspace/logic/ganttPanes.js` | the bar renderer |

`b1.css` holds no raw colour, only `var(--token)` and the neutral hover `rgba(0,0,0,.055)`. Its rules are nested under `html {}` so they outrank the shell stylesheets, which load later in lazy chunks.

## Shell layout

Top to bottom: title row, tab row (File, the groups, the contextual Activity tab), ribbon row (quick access column, then the ribbon), the screen, the status bar.

- Ribbon mode: the first command of a group is big, the others are small with labels in three rows, the group name sits under them. A group that does not fit goes behind More.
- All toolbars mode (`.ribbon.icons`): every button of every group, wrapped, with grips to drag and dock, as Primavera P6.
- Status bar: segmented cells as Primavera P6; the schedule readouts (`kpi-chips`), the project start and the calculation chip (`hdr-meta`) live here. The bell and the calculation light never shrink; lower-value cells drop below 1700 and 1500 px.
- Assure: five workflow steps open the ribbon; the Fuse names stay in tooltips and search.
- Right dock: open panes are tabs in one 288 px column, the icon rail fronts or opens them. Panes > Side by side brings the older row of panes, which is where fold belongs.
- Activity: the contextual tab shows only while activities are selected; it is not one of the `GROUPS`, so it takes no slot or Alt+Shift number.
- Key tips: Alt alone shows them, a tab letter then a command code. F10 is not used, it runs the favourite script.
- Floating windows: 4 px radius, `--shadow-win` and `--shadow-win-focus`. Docks: 28 px flat headers.
- Desktop frame: Windows drops the native frame and the title row draws the caption buttons (`WinControls.jsx`); macOS keeps the traffic lights over the row (Overlay); Linux keeps its window manager's frame. `capabilities/shell.json` gives the local page only the five window permissions this needs.
- Add-ins: one tab for the store, building your own, community and company rules. It holds no screen, so the open screen stays.

## Screens

- Projects home follows the yravg UI Files and Folder screens: quick strips, shelf tabs with counts, search and sort, cards with a schematic preview by source type. The preview never shows schedule data. No dark cards.
- Projects home is a page: Navigator, right dock and bottom pane do not show on it, their stored state stays.
- An analysis screen with nothing selected drops the empty Properties column (the icon column stays) and folds the bottom pane to its tabs. A selection or another tab brings the body back.
- Sub-screens are flat underlined tabs. Black is not a state: an active segment is a raised neutral, an emphasised button is the accent.
- Status bar: a cell shows whole or not at all; duplicates are hidden and the least useful cells drop first. The bell and the calculation light always show.

## Guard

`npm run test:design-tokens` fails when a legacy cream colour count rises or a raw colour enters `b1.css`. Colours in Canvas, SVG export, Excel and PDF code stay hex because CSS variables do not reach them.

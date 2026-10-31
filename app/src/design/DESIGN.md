# Solvarium design rules (template B1)

Look: yravg UI template B1, Clean family, Neutral palette, teal accent `#0A7473`, Inter. Reference: https://uiux.yraveragehub.io/references/index.html.

## Where a look change goes

| Change | Edit | Do not edit |
|---|---|---|
| A colour, radius, height, duration | the token in `src/styles.css` `:root` | component CSS |
| Which token a component uses | `src/design/b1.css` | the component's JSX |
| A built-in theme | `workspace/logic/themes.js` | `styles.css` |
| Gantt bar colours | `PALETTE_DEFAULT` in `workspace/logic/ganttPanes.js` | the bar renderer |

`b1.css` holds no raw colour, only `var(--token)` and the neutral hover `rgba(0,0,0,.055)`. Its rules are nested under `html {}` so they outrank the shell stylesheets, which load later in lazy chunks.

## Shell layout

Top to bottom: title row, tab row (File, then the groups), ribbon row (quick access column, then the ribbon), the screen, the status bar.

- Ribbon mode: the first command of a group is big, the others are small with labels in three rows, the group name sits under them. A group that does not fit goes behind More.
- All toolbars mode (`.ribbon.icons`): every button of every group, wrapped, with grips to drag and dock, as Primavera P6.
- Status bar: segmented cells as Primavera P6; the schedule readouts (`kpi-chips`) live here.
- Assure: five workflow steps open the ribbon; the Fuse names stay in tooltips and search.
- Add-ins: one tab for the store, building your own, community and company rules. It holds no screen, so the open screen stays.

## Guard

`npm run test:design-tokens` fails when a legacy cream colour count rises or a raw colour enters `b1.css`. Colours in Canvas, SVG export, Excel and PDF code stay hex because CSS variables do not reach them.

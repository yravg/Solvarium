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
- All toolbars mode (`.ribbon.icons`): every button of every group, wrapped, with grips to drag and dock, as Classic Layout.
- Status bar: segmented cells as Classic Layout; the schedule readouts (`kpi-chips`), the project start and the calculation chip (`hdr-meta`) live here. The bell and the calculation light never shrink; lower-value cells drop below 1700 and 1500 px.
- Assure: five workflow steps open the ribbon; the Fuse names stay in tooltips and search.
- Right dock: open panes are tabs in one 288 px column, the icon rail fronts or opens them. Panes > Side by side brings the older row of panes, which is where fold belongs.
- Activity: the contextual tab shows only while activities are selected; it is not one of the `GROUPS`, so it takes no slot or Alt+Shift number.
- Key tips: Alt alone shows them, a tab letter then a command code. F10 is not used, it runs the favourite script.
- Floating windows: 4 px radius, `--shadow-win` and `--shadow-win-focus`. Docks: 28 px flat headers.
- Desktop frame: Windows drops the native frame and the title row draws the caption buttons (`WinControls.jsx`); macOS keeps the traffic lights over the row (Overlay); Linux keeps its window manager's frame. `capabilities/shell.json` gives the local page only the five window permissions this needs.
- Add-ins: one tab for the store, building your own, community and company rules. It holds no screen, so the open screen stays.

## Screens

- Projects home is the uiux Files screen, A1 (owner's choice over B1): vendored pieces in `app/vendor/yravg-a1` (see its README), real data in `projects/ProjectsHome.jsx`, aligned with the app only through the token overrides in `projects-home.css`. List is the default view: projects, demos and launchers are table rows, grid turns them into cards; templates also sit in the small start row on All. The preview never shows schedule data. No dark cards. Exception, Home only (owner answer Q2, HOM-031): the Recent schedules cards draw a small thumbnail from the schedule's own CPM dates or first WBS rows; demos that fill a short list show an empty thumbnail.
- Projects home is a page: Navigator, right dock and bottom pane do not show on it, their stored state stays.
- An analysis screen with nothing selected drops the empty Properties column (the icon column stays) and folds the bottom pane to its tabs. A selection or another tab brings the body back.
- Sub-screens are flat underlined tabs. Black is not a state: an active segment is a raised neutral, an emphasised button is the accent.
- Status bar: a cell shows whole or not at all; duplicates are hidden and the least useful cells drop first. The bell and the calculation light always show.

## Shared pieces

Page content uses `src/design/ui`, one way for each pattern: `import { Select, Tabs, Table, Th } from '../design/ui';` (fix the `../` to the page's depth). Look in `ui/ui.css`, tokens only. Text comes in through props via `tr()`; a piece has no strings of its own. `data-testid` is `testid`, or `data-testid` on `Select` and `Input`, which pass every native prop through.

| Need | Use | Main props |
|---|---|---|
| Choice from a list | `Select`, a styled native select | `options` (strings or `{ value, label, disabled }`) or `<option>` children, `quiet` for a cell, native `value`, `onChange`, `disabled`; needs `aria-label` or a `Field` |
| Text, number, date | `Input` | `invalid`, native props |
| Label around a control | `Field` | `label`, `hint`, `error` |
| Sub-screens | `Tabs`; the page renders the panel | `label`, `items` (`value`, `label`, `count`, `disabled`, `title`, `testid`), `value`, `onChange` |
| Two to five modes | `Segmented` | as `Tabs`, plus `disabled` for the group |
| Filters that toggle | `FilterChips` | `label`, `items`, `selected` (array), `onToggle` |
| Rows | `Table` holding the page's own `<thead>`, `<tbody>`, `<colgroup>`; `Th` for a header that sorts or holds a number | `Table`: `label`, `dense` (22 px), `sheet` (cells hold inputs). `Th`: `num`, `sort` (`asc`, `desc`), `onSort`. A number cell is `<td className="num">` |
| Row with detail | `ExpandRow` inside `<tbody>`; add an empty `<th>` for its fold column | `open`, `onToggle`, `label`, `cols`, `panel`, `testid`, the row's `<td>`s as children |
| Figures | `KpiBand` around `KpiTile` | Band: `cols`, `label`. Tile: `label`, `value`, `unit`, `note`, `tone`, `hero`, `signal`, `onClick`, `title`, `testid` |
| A state | `StatusPill` | `tone` (`ok`, `warn`, `bad`), `dot`, `title` |
| Share of a whole | `Meter` | `value`, `max`, `label`, `tone` |
| A block of the page | `Section`: rules, no box | `title`, `meta`, `actions`, `pad` |
| A rail block that folds | `Fold`: the body stays mounted | `title`, `meta`, `actions`, `defaultOpen`, or `open` with `onToggle` |
| Nothing to show | `EmptyState`; `workspace/EmptyState.jsx` adds the preset kinds | `title`, `body`, `testid`, actions as children |
| Where numbers come from | `SourceNote` | `title`, the text as children |
| Loading | `Skeleton` | `lines`, `label` |
| Section list | `SideNav` | `label`, `items` (add `icon`, or `{ heading }` for a group), `value`, `onChange` |
| Workflow steps | `Stepper` | `label`, `steps`, `value`, `onChange` |

Kept as they are, no piece: buttons are `.btn` (`.primary`, `.ghost`, `.on`); a neutral label or chip is `.tag`; a small label is `.cap`; a tooltip is `title` or `data-tip` (the app's TipLayer shows both); a help link is `help/HelpDot.jsx`. A definitions table is a `Table`. An approval card is a `Section` with `StatusPill` and `.btn`.

Inside, these are real B1 code from `app/vendor/yravg-b1`, nothing re-created (its README lists the sources; commit `a86681b5`).

- Imported: `Segmented` and `Tabs` are `SegmentedControl` (`ui/segmented.jsx`), `EmptyState` is the app-shell piece inside today's element (`ui/empty.jsx`). The control is 5 KB gzip, so it loads through `ui/segmented.lazy.js` on idle; the single file uses its eager twin. Its per-control `<style>` is dropped in `segmented.jsx`, because on React 18 each one recalculates the page; the same sheet loads once as the generated `vendor/yravg-b1/segmented.css`. Its inline option widths are neutralised in `ui.css` for the same reason.
- CSS on our class names: `.btn`, `Select`, `Input`, `Field`, `FilterChips`, `Table`, `Th` (hover), `StatusPill`, `Meter`, `Section`, `Fold` (chevron), `KpiTile`, `KpiBand`, `SideNav`, `Stepper` (hover). `vendor/yravg-b1/atoms.css` is generated by `scripts/gen-b1-atoms.mjs`, at `html X`, the weight the old rules had, so page sheets win where they won. Import is refused here for a reason: `.btn` sits on 42 non-buttons, a native `Select` and cell inputs must stay, and `DataTable` is closed.
- App sizes: heights, padding, type size and most radii in `ui.css` are the app's, not B1's, for dense editors and the 1024 rule. What is B1 at app density is paint, shadow, hover and focus. The bridge at the top of `ui.css` points B1's variables at app tokens; data colours never move. The ruled band stays: no KPI cards.
- No source, kept: `ExpandRow`, `SourceNote`, `Skeleton`, `nextItem`.
- Page sizes for `Tabs`: set `--tab-h`, `--tab-px`, `--tab-fs` on `.ui-tabs`. For `Segmented`: `--ui-seg-h`, `--ui-seg-px`, `--ui-seg-fs` on `.seg.ui-seg`. Tabs that do not fit scroll sideways with soft edges; they no longer wrap.

`Table` is `table-layout: fixed`: give widths in a `<colgroup>`. Long text ends in an ellipsis, so put the full text in `title`. Sticky first columns are the Data page's own rule; move them here when a second page needs them.

## Guard

`npm run test:design-tokens` fails when a legacy cream colour count rises or a raw colour enters `b1.css`, `b1-screens.css` or `ui/ui.css`. Colours in Canvas, SVG export, Excel and PDF code stay hex because CSS variables do not reach them.

`npm run test:b1-atoms` fails when `atoms.css` is not the generator's output, or a declaration in it is not verbatim in the B1 rule its comment names, or a source file is unknown.

`npm run test:design-ui` renders every shared piece and fails when the count of raw `<select>` in `src/views` rises above `MAX_RAW_SELECTS`. Lower the number in the same commit when a page moves to `Select`.

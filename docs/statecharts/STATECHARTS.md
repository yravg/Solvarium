# Statecharts

Four small TLA+ models of behaviour a planner can see. TLC checked each one. The chart is the state graph. A red state breaks a rule. The path under the chart is the shortest path TLC found.

The models describe the behaviour that was in the code when they were checked. The fixes are in the same pull request. Re-running a model still shows the break, because the model is the old behaviour, not the patched code.

Regenerate one chart with a new output folder. TLC is `tla2tools.jar` (TLA+ 1.7.4). Java 21 is enough.

```sh
TLA2TOOLS=/path/to/tla2tools.jar JAVA=java \
  statechart docs/statecharts/<flow>/<Spec>.tla \
  --view docs/statecharts/<flow>/view.mjs \
  --out /tmp/sc-<flow>-rerun
```

`statechart` is `scripts/statechart` from the statechart skill. The first run needs that jar on `TLA2TOOLS` when mise is not installed.

Each model hides the step that stays on a finished check and changes nothing. The chart does not draw a step that stays in one label. The start of every chart is still the only start, and every state you can see is reached by an arrow.

## Out-of-sequence view and Health

Files: `oos-health/`.

The Out-of-sequence view lists every link whose successor progressed before the link allows. Health metric PR4 counts successors from a narrower check. That check only sees a start while an FS predecessor is still unfinished, or an SS predecessor is still unstarted. A successor that started early against a predecessor that has already finished is missing from Health.

Rule. Health says 0 only when the view lists no links.

Path. Not checked. Successors started before the predecessor finished. View lists 9 links, Health says 0.

The model leaves out calendars, lags, FF and SF links, levels of effort, and the data date. It also leaves out that Health counts activities and the view counts links. The 9 is the count reproduced on a nine-link schedule whose predecessor is already complete.

The code fix gives Health that same list. A recorded date after the data date is not progress. Status counts only when that date was never recorded.

## Levelling an ALAP activity

Files: `alap-level/`.

Calculate parks an ALAP activity on its late start. Level on the day grid then places it at the earliest precedence start. On the fixture that late start is day 9 and the levelled start is day 0. The late day is free.

Rule. Levelling does not start an ALAP activity before its CPM late start when that day is free.

Path. Not scheduled. You calculate. ALAP sits on its late start. You level, and the late day is free. ALAP moved earlier.

The model leaves out calendars, resource contention, Spider RSC, and a late window that is already busy. The engine test covers the busy day. The activity must move later then, not earlier.

## Paste an activity into another phase

Files: `paste-wbs/`.

Cut keeps a snapshot. Paste inserts that snapshot after the anchor row and leaves the WBS field as it was on the snapshot. The row moves in the list. The phase does not.

Rule. After you paste onto a row, the activity's WBS is that row's WBS.

Path. Cut, still in the source phase. You paste after a row in the other phase. Pasted, WBS still the source phase.

The model leaves out copy that is not a move, recode, and the Gantt paste that already asks for the anchor phase. It is the shell paste (`selectionOps.pasteRows`).

## Fill Down on the Edit menu

Files: `fill-down/`.

The menu mask recorded for Fill Down is six dashes. That mask is off in every window. A ready Gantt cell does not turn the row on.

Rule. Fill Down is enabled when a Gantt cell is ready.

Path. No cell. You click a Gantt cell. Cell ready, Fill Down off.

The model leaves out the ribbon, which already follows the ready-cell flag, and the Ctrl+E clash with the export pin. It is only the Edit menu row.

## Not modelled

Cost components do not keep a loading flag. The window draws the table once the open schedule has CPM dates, or it says there is no schedule. A hang on the word Loading was not reproduced.

Schedule recalculate, undo with autosave, the XER round trip, and the free-plan project limit were not modelled. No failing path in those flows was pinned to a single state in this pass.

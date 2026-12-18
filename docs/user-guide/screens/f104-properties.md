# F104 — Object Properties

## What it is for

Inspect and edit the full property sheet for any selected schedule object—including fields, references, custom attributes, and linked sub-windows—with a one-click **`Revert`** option.

## When a planner uses it

- Reviewing or editing detailed metadata on an activity, WBS node, resource, or link that is not shown as a column in the main Gantt table.
- Adding or removing list-based reference entries on an object.
- Jumping directly to related windows (calendars, resources, links) from the object's reference links.

## Step-by-step

1. Select an activity or object in the Gantt or Table, then open **`Properties (F104)`** via **`Ctrl+K` → `F104`**.
2. Review the grouped property fields and edit any unlocked values inline.
3. Add or remove structured list rows using the row add/delete buttons where applicable.
4. Save your changes to commit them to the schedule, or click **`Revert`** to discard unsaved edits.
5. Click any linked feature shortcut inside the sheet to inspect related calendars, assignments, or costs.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Activity Details (Bottom Pane — General / Status / Codes / UDFs)** |
| MS Project | **Task Information / Resource Information Dialog (`Shift+F2`)** |
| Spider Project | **Object Properties Dialog (Double-Click Row)** |

## Common problems

- **Some fields are marked "not used" or read-only.** Calculated CPM fields (Early/Late dates, Total Float) cannot be typed directly—edit duration, logic, or constraints and run **`F9`**.
- **Changes did not persist after closing.** Make sure you committed the edits and did not click **`Revert`**.

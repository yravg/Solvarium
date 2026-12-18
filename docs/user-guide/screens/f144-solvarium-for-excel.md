# F144 — Solvarium for Excel (Embedded Ribbon & Task Pane)

## What it is for

Run Solvarium's Excel-style ribbon workspace—complete with quick-access **Save / Undo / Redo**, **`Link`**, **`Export`**, sheet/cell views, and undockable Solvarium task panes—designed for planners who live inside Excel vessel/Gantt workbooks.

## When a planner uses it

- Working in a familiar Excel ribbon layout while leveraging Solvarium's Rust CPM engine, linking, and write-back tools.
- Undocking a side task pane into its own floating Solvarium window (**`Undock`**) for multi-monitor reviews.
- Linking, inspecting, saving, and exporting Excel-backed schedules from one unified surface.

## Step-by-step

1. Open **`Solvarium for Excel (F144)`** via **`Ctrl+K` → `F144`**.
2. Use the top quick-access bar (**`Save`**, **`Undo`**, **`Redo`**) and ribbon tabs to switch between spreadsheet and Solvarium commands.
3. Click **`Link`** to connect a vessel/project workbook (or **`Export`** to save out a fresh workbook).
4. Adjust the side task-pane width or click **`Undock`** to pop any Solvarium tool pane out into a full floating window.
5. Close dialogs when done and confirm cell/sheet counts in the status bar.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **P6 Excel Add-In / Integration Ribbon** |
| MS Project | **Excel-to-Project Add-In Workspace** |
| Spider Project | **Excel Bridge Ribbon** |

## Common problems

- **No workbook loaded yet.** Click **`Link`** in the ribbon (or open **`F147 Link a workbook`**) to attach your `.xlsx` / `.xlsm` schedule workbook.
- **Side pane feels narrow.** Use the pane width toggle or click **`Undock`** to open the tool in a full resizable floating window.

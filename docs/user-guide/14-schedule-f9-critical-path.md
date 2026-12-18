# Schedule (F9) and Read the Critical Path & Float

## Goal

Run the Critical Path Method (CPM) calculation with `F9`, inspect the critical path and Total Float on the Gantt chart, diagnose why an activity is driven to a specific date, and check resource overloads.

<img src="images/guide-05-schedule-f9-critical-path.webp" alt="Gantt chart after pressing F9 showing critical path bars, WBS rows, and calculation status stamp">

## Step-by-step

1. Press **`F9`** anywhere in the workspace (or click **`▶ Schedule (F9)`** in Simple Mode, or **`Menus → Calculation → Schedule (F9)`**).
2. Check the bottom status bar stamp (for example, `Calculation: Solvarium day grid`): clicking the stamp re-runs CPM at any time.
3. Read the **Critical Path** on the Gantt chart (`F07`):
   - **Red bars** mark critical activities (`Total Float <= 0` or matching your critical threshold in **`F110 Calculation options`**).
   - **Blue/teal bars** mark non-critical activities with positive float.
   - In Simple Mode, click the **`Critical (N)`** pill in the filter bar to isolate only critical-path activities.
4. Read **Total Float** and **Free Float** columns in the activity grid, or open **`F06 Float, drag`** to inspect float consumption and Critical Path Drag (how many days each critical activity is adding to the project finish).
5. To trace *why* a specific activity starts or finishes on its calculated date, select the activity and open **`F53 'Why?' trace panel`** (shows the exact driving predecessor, calendar, or constraint chain).
6. Open **`F10 Calculation report`** (`Calculation → Calculation report`) to review the full scheduling log: Data Date, project finish, open ends, out-of-sequence activities, and constraint warnings.
7. If resources are overloaded, click **`Level now`** in the header (or open **`F18 Resource-constrained scheduling options`** / **`F208 Now vs Levelled`**) to compare unlevelled CPM dates against resource-levelled dates.

## Common problems

- **Everything turned red (negative float).** Check whether a Project Must Finish By date or a Late Finish constraint is set earlier than the forward-pass finish date in **`F23 Project properties dialog`** or **`F01 Activity properties`**.
- **Pressing `F9` did not move an activity I expected to move.** Open **`F53 'Why?' trace panel`** on that activity — it usually has an Actual Start, a Mandatory/Start-On constraint, or a non-working calendar block.
- **Total Float differs from Primavera P6 by 1 day.** Check **`F110 Calculation options`** to confirm whether calendars use minute-level P6 precision vs day-grid mode, and verify the **Finish Float = Late Finish − Early Finish** setting.

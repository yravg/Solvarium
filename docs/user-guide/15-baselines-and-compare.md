# Set and Compare Baselines

## Goal

Freeze an approved Baseline snapshot (Initial, Current, Primary, Secondary, or Tertiary), assign it for Gantt variance bars and Earned Value (EVM), and run a full diff against a baseline or previous schedule version.

<img src="images/guide-06-baselines-and-compare.webp" alt="Baselines Manager (F209) with Add Baseline, Convert Project, Assign, and Update Baseline Diff controls">

## Step-by-step

1. Open **`Baselines Manager (F209)`** via **`Menus → Project → Baselines Manager`** or **`Ctrl+K` → `F209`** (in Simple Mode, click **`Baseline ▾`** in the toolbar).
2. On the **`Maintain & Assign`** tab:
   - Enter a **Baseline name** (for example, `BL-00 Contract Baseline`) and pick the **Baseline type** (e.g., `Initial Planning`, `Customer Sign-Off`, `Current`).
   - Click **`+ Add Baseline`** to snapshot the current schedule as a baseline, or click **`Convert Project`** to attach another open project as a baseline.
   - Assign your baseline to **Project Baseline**, **Primary**, **Secondary**, or **Tertiary** slots, and choose the **EVM baseline target**.
3. To update an existing baseline with selective changes from the current schedule (for example, approved Variation Orders only), click **`Update Baseline...`** and review the **`Update Baseline Diff`** tab before committing.
4. To restore a baseline into a standalone editable project, select it and click **`Restore`**. You can also export a baseline directly via **`Export .slv`**, **`Export XER`**, **`Export XML`**, or **`Export JSON`**.
5. To inspect every added, deleted, and changed activity, relationship, date, cost, or resource between your current schedule and the baseline, open **`Comparison (F36)`** (`Menus → Comparison → Baseline` or **`Ctrl+K` → `F36`**):
   - Choose **`Baseline`**, **`Another project`**, or **`Previous version`**.
   - Filter by **`All`**, **`Added`**, **`Deleted`**, or **`Changed`**, or toggle categories (`Activities`, `Relationships`, `Calendars`, `Inputs`, `Outputs`, `Costs`, `Materials`).
   - Click **`Keep result`** to store the variance snapshot, or **`Re-create variance trends`** to plot finish-date slippage over time.

## Common problems

- **Baseline bars are not visible on the Gantt chart.** Ensure a baseline is assigned to the **Primary** slot in **`F209 Baselines Manager`**, then enable baseline bar display in the Gantt view options.
- **I accidentally overwrote my working schedule when testing.** Baselines are immutable snapshots; click **`Restore`** in **`F209`** to recover the baseline as a separate project, or use **`F05 Storage, Save-as`** to roll back to an earlier version.
- **Comparison (`F36`) shows zero differences right after creating a baseline.** That is expected — the baseline matches the current schedule until you edit durations, logic, or progress and press **`F9`**.

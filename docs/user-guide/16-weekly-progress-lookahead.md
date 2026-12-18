# Weekly Progress Update and Look-Ahead

## Goal

Advance the Data Date for a weekly or bi-weekly reporting cycle, enter actual start/finish dates, remaining durations, and % complete, catch out-of-sequence progress, and produce a clean 2-week, 3-week, or 6-week Field Look-Ahead ready for Excel.

<img src="images/guide-07-weekly-progress-lookahead.webp" alt="Simple Workflows & Progress Update (F218) with Data Date controls, inline statusing table, and Field Look-Ahead tab">

## Step-by-step

1. Open **`Simple Workflows & Progress Update (F218)`** via **`Ctrl+K` → `F218`**, or in Simple Mode click **`Workflows ▾` → Progress Update** (or click **`+7d DD`** in the Simple Mode toolbar).
2. On the **`Progress Update`** tab, advance the **Target Data Date**:
   - Click **`+7d Next Week`** for a standard weekly update, **`+14d`** for a two-week cycle, or pick an exact custom date in the **Target Data Date** input.
3. Status every activity that was in progress or due to start before the new Data Date:
   - Edit **`Actual Start`**, **`Actual Finish`**, **`Rem Dur`** (Remaining Duration), and **`% Comp`** directly inline in the table.
   - For activities progressing exactly as planned, click **`Mark On-Track`** to auto-fill actuals up to the Data Date.
4. Click **`Recalculate Slip (F9)`** to run the Rust CPM engine against the new Data Date.
   - Review the **Slipped Critical Drivers** summary to see which activities pushed the project finish date.
   - Review any **Out-of-Sequence Progress** warnings (or open **`F111 Out-of-sequence progress`** for detailed Retained Logic vs Progress Override inspection).
5. Switch to the **`Field Look-Ahead`** tab inside **`F218`**:
   - Choose a **2W**, **3W**, or **6W** rolling look-ahead window.
   - Filter by WBS, trade/crew, or critical-only, then click **Copy for Excel** (or export XLSX) to hand directly to site supervisors and subcontractors.

## Common problems

- **An activity is 100% complete but still shows Remaining Duration > 0.** Enter an **Actual Finish** date or set **`Rem Dur`** to `0` and click **`Recalculate Slip (F9)`**.
- **Out-of-sequence warning appeared on an activity.** This happens when work starts before its predecessor finishes. Decide with the construction team whether to keep **Retained Logic** (predecessor still governs finish) or switch to **Progress Override** in **`F110 Calculation options`**, or update the logic link in **`F01`**.
- **I need a full monthly formal control cycle with Change Requests.** For formal monthly cut-offs and baseline revisions, use **`F54 Monthly control cycle, change requests, new baseline`** alongside **`F34 Performance Input`**.

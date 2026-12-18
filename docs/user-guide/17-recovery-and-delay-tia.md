# Recovery and Delay Analysis (TIA)

## Goal

Test schedule recovery options (crashing, fast-tracking, extended calendars, crew levelling) in a safe sandbox without mutating your live schedule, and run Time Impact Analysis (TIA) to quantify the exact critical-path delay of a Change Order or Delay Event.

<img src="images/guide-08-recovery-and-delay-tia.webp" alt="What-If Recovery & Delay Impact (F219) showing Recovery Lab and Delay Impact (TIA) tabs with Discard and Apply to Schedule">

## Step-by-step

### Part A — Fast Schedule Recovery (`F219 Recovery Lab`)

1. Open **`What-If Recovery & Delay Impact (F219)`** via **`Ctrl+K` → `F219`** (or **`Workflows ▾` → What-If Recovery** in Simple Mode).
2. Stay on the **`Recovery Lab`** tab. All changes run inside an isolated Rust/WASM CPM sandbox — your real schedule stays untouched until you apply.
3. Toggle any combination of the four recovery levers and watch the live finish-date delta and cost impact update immediately:
   - **Crash critical activities:** shorten remaining durations on selected critical tasks (with crash-cost impact).
   - **Fast-track logic:** overlap sequential critical activities (`FS` → `SS` with lead/lag).
   - **Calendar shift:** move critical tasks to a 6-day (`Mon-Sat 10 h`) or `24 h x 7` calendar.
   - **Level crew:** run resource levelling to eliminate crew overloads while minimising finish slip.
4. Click **`Apply to Schedule`** to commit the winning recovery scenario (with full Undo support), or click **`Discard`** to throw away the sandbox test.

### Part B — Delay Impact / Time Impact Analysis (`F219` & `F113`)

1. Inside **`F219`**, switch to the **`Delay Impact (TIA)`** tab for a quick Change Order / Variation Order impact check:
   - Name the delay event (e.g., `VO-04 Late Equipment Delivery`), set its duration and impacted successor activity, and measure the exact unimpacted vs impacted milestone variance.
2. For formal forensic EOT claims (SCL Protocol / AACE 29R-03 windows analysis), open **`TIA wizard (F113)`** (`Ctrl+K` → `F113` or **`Menus → Comparison → TIA wizard`**):
   - Click **`Build or edit a fragnet`** to insert the multi-activity delay fragnet and tie it into the contemporaneous schedule before the delay occurred.
   - Click **`Run TIA`** to compute impacted dates, critical-path shift, and net Extension of Time (EOT) per milestone.
3. Use **`F112 As-planned vs as-built`** to compare planned, impacted, and actual windows side by side.

## Common problems

- **My delay event shows 0 days of project finish impact.** The delayed activity has enough Total Float to absorb the delay without pushing the contract completion milestone. Check the impacted activity's **Total Float** before and after running TIA.
- **I want to compare multiple recovery scenarios side by side.** Open **`F80 Scenarios`** or **`F153 Scenario compare`** to keep several what-if variants saved at once.
- **I applied a recovery scenario and want to revert it.** Press **`Ctrl+Z`** (Undo) or restore your pre-recovery snapshot from **`F05 Storage, Save-as`**.

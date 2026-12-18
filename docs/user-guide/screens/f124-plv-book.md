# F124 — PLV Book (Pipelay Vessel)

## What it is for

Track Pipelay Vessel (PLV) daily progress by kilometre post (**`KP from`** → **`KP to`**), **`Joints`** laid, **`Actual KP`** vs **`Baseline KP`**, laying rate scenarios, and shift **`Post`** with mandatory standby codes for zero-joint shifts.

## When a planner uses it

- Posting daily pipelay shift production (`Joints`, `Metres`, `Actual KP`) and seeing the updated **`End of lay`** forecast immediately.
- Enforcing valid standby codes whenever a zero-joint shift occurs (e.g., weather, equipment repair, or vessel move).
- Comparing **`Actual KP`** against **`Baseline KP`** across multiple pipelines.

## Step-by-step

1. Open **`PLV book (F124)`** via **`Ctrl+K` → `F124`**.
2. Load your active PLV book (or click **`Load sample book`** to test).
3. Review the pipeline table (`Phase`, `KP from`, `KP to`, `km`, `Joints`, `Actual KP`, `Baseline KP`, `Rate`, `End of lay`).
4. Click **`Edit KP`** to adjust KP bounds where needed, and enter daily shift joints (selecting a standby code if joints = `0`).
5. Click **`Post`** to record the shift, or **`Reset edits`** to discard unsaved entries.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **External Pipelay DPR & KP Progress Tracker** |
| MS Project | **External Linear Pipelay Progress Workbook** |
| Spider Project | **Linear / Volume Progress Book** |

## Common problems

- **"A zero-joint shift needs a standby code."** Select one of the listed standby codes before clicking **`Post`** on any shift with `0` joints laid.
- **"KP to must be after KP from."** Enter non-negative numeric KP values where `KP to` is strictly greater than `KP from`.

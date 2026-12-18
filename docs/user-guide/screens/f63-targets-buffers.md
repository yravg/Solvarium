# F63 — Targets, Buffers and Trends

## What it is for

Fix probabilistic target dates (for example, P70 or P80 completion targets), manage project and feeding buffers, and track how buffer consumption changes across schedule updates.

## When a planner uses it

- Setting realistic management or contract target dates from optimistic/most-likely schedules rather than deterministic dates alone.
- Protecting key milestones with explicit project or feeding buffers (Critical Chain / Spider buffer method).
- Monitoring buffer burn rate across weekly or monthly reporting cycles.

## Step-by-step

1. Open **`Targets, buffers and trends (F63)`** via **`Menus → Risk → Targets, buffers and trends`** or **`Ctrl+K` → `F63`**.
2. On the **`Critical schedule`** tab, review the target finish and probability settings.
3. Click **`Fix targets`** to lock current target dates as your reference benchmark, or click **`Apply target finish dates`** to write them into the schedule.
4. Open the **`Buffers`** and **`Buffer table`** tabs to inspect project and feeding buffers and see which chains are consuming buffer fastest.
5. Check the **`Trends`** tab to review buffer/target movement across versions, or use **`Copy as new project`** / **`Export`** to share a target-protected copy.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Primary Constraints / Target Finish Dates + Risk Analysis (PRA)** |
| MS Project | **Deadlines + Buffer Tasks (Critical Chain add-ins)** |
| Spider Project | **Target Dates & Buffers (Success Probability Trends)** |

## Common problems

- **Screen shows "No targets fixed yet."** Click **`Fix targets`** after running a baseline or risk calculation (`F43`) to establish the first target set.
- **Buffer table is empty.** Run risk analysis (`F43`) or define optimistic/most-likely scenarios (`F60`) so Solvarium has probability data to size buffers.

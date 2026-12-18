# F69 — Interruptions

## What it is for

Control whether the resource-levelling engine may split (interrupt) an activity into multiple work segments when crews are overloaded, or must keep the activity contiguous from start to finish.

## When a planner uses it

- Protecting continuous operations (concrete pours, critical lifts, shutdown welds) so levelling never splits them mid-task.
- Allowing non-critical or divisible work (trenching, cable pulling, painting) to pause and resume around peak resource demand.
- Splitting an activity into explicit named stages with minimum segment rules.

## Step-by-step

1. Open **`Interruptions (F69)`** via **`Ctrl+K` → `F69`** (or from the Links / Interruptions view).
2. Choose the project-level interruption policy: **`Disabled`** (no splits), **`Allowed (Split)`**, or **`Restricted to`** specific activities.
3. For individual activities, toggle **`Y · may be interrupted`** or **`N · contiguous placement`** to protect continuous tasks.
4. To break a task into explicit stages, click **`+ Stage`** (or **`Remove stages`** to merge them back).
5. Click **`Apply`** and re-run resource levelling so the solver respects your interruption rules.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Activity Details → General → Interruptible / Resource Leveling Split** |
| MS Project | **Leveling Options → Leveling can create splits in remaining work** |
| Spider Project | **Work Interruptions / Activity Interruptible Flag** |

## Common problems

- **Activities still schedule in one piece after enabling splits.** The standard CPM day grid places tasks contiguously until you run resource levelling (`F18` / `F208`); stages and flags are preserved for levelling.
- **A continuous pour got split during levelling.** Set that activity to **`N · contiguous placement`**, click **`Apply`**, and re-level.

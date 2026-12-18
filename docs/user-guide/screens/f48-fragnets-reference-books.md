# F48 — Fragnets & Reference Books

## What it is for

Store reusable schedule sub-networks (fragnets) and productivity/cost norm tables (reference books) so planners can stamp standard work packages into any project in seconds.

## When a planner uses it

- Building repetitive construction, turnaround, or offshore T&I schedules from standardized fragnets (e.g., foundation pour, pipe spool test, module lift).
- Inserting a standard delay fragnet during a Time Impact Analysis (`F113`).
- Applying corporate productivity norms (man-hours per m³, tonnes/day) consistently across bids and baselines.

## Step-by-step

1. Open **`Fragnets & reference books (F48)`** via **`Ctrl+K` → `F48`**.
2. On the **`Fragnets`** tab, pick a **`Phase (WBS)`** and enter a **`Name`**, then click **`Copy phase`** to save that WBS branch into your fragnet library (or **`Copy phase as new project`** to spin it out standalone).
3. Use **`Export library`** and **`Import library`** to share your standard fragnet catalog with teammates or across projects.
4. Switch to the **`Reference books`** tab to inspect or maintain standard resource, cost, and productivity norm tables.
5. Open the **`Norm application`** tab to apply reference-book rates and durations to matching activities.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **WBS Copy/Paste Templates & Project Templates** |
| MS Project | **Organizer / Global.mpt Templates** |
| Spider Project | **Fragment Library & Reference Books (Corporate Norms)** |

## Common problems

- **`Copy phase (0 items)` shows zero items.** Ensure the project has a WBS phase (`F21`) with activities assigned before copying it as a fragnet.
- **Fragnet library is empty on a new machine.** Click **`Import library`** to load your exported JSON library file.

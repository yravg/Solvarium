# F194 — Schedule Generator

## What it is for

Generate a complete, logic-linked schedule automatically from your **`BoQ to zones`** (**`F186`**), **`Methodology`**, **`Zone sets`**, **`Scope sets`**, and **`Generator options`** using a guided 4-step wizard (**`Input` → `Levels` → `Options` → `Preview`**).

## When a planner uses it

- Rapidly generating a first-pass WBS and activity network from an estimator's BoQ and standard construction methodology.
- Testing alternative WBS level hierarchies (Zone first vs Discipline/Methodology first) by reordering **`Levels`** rules (`↑` / `↓`).
- Reviewing generated task counts and logic in **`Preview`** before committing to the active schedule.

## Step-by-step

1. Open **`Schedule generator (F194)`** via **`Model`** or **`Ctrl+K` → `F194`**.
2. Confirm your BoQ scope is loaded (or click **`Open BoQ to zones`** to import one in **`F186`**).
3. Define or select a **`Methodology`** on the **`Methodology`** tab, then create or pick a **`Template`** (`New template`) on **`Generate from template`**.
4. Step through **`Input` → `Levels` → `Options` → `Preview`** using **`Back`** / **`Next`**, adding or reordering grouping rules (`Zone set`, `Methodology level 1`, `Methodology items`) with `↑` / `↓`.
5. Inspect the **`Preview`** step and generate the schedule into your project.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Primavera Methodology Management / Template Builder** |
| MS Project | **Template-Based Schedule Generation** |
| Spider Project | **Fragment / Volume-Driven Schedule Generator** |

## Common problems

- **"Make a methodology first" warning.** Open the **`Methodology`** tab and create a methodology (e.g., from cost items) before building a generator template.
- **"No BoQ saved yet."** Click **`Open BoQ to zones`** to import and map a BoQ in **`F186`** first.

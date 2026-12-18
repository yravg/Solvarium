# F190 — New Schedule

## What it is for

Create a clean, fully calculated and health-checked schedule from scratch through a guided 11-step setup wizard—or drop an existing `.xer`, `.xml`, `.sprj`, `.slv`, or `.xlsx` file at any step.

## When a planner uses it

- Starting a new project with proper calendars, WBS depth, Activity ID rules, crews, costs, contract milestones, and baseline settings from day one.
- Onboarding a new planner who wants smart industry defaults rather than configuring 10 separate setup dialogs.
- Quickly seeding a tender or feasibility schedule using an industry pack.

## Step-by-step

1. Open **`New schedule (F190)`** via **`Menus → File → New schedule`** or **`Ctrl+K` → `F190`**.
2. On Step **`1 Name the project and pick the industry pack`**, enter your project name and select the matching industry pack (or click **`Drop a file`** at any step to import an existing schedule).
3. Step through Questions **`2`** to **`11`** using **`Next`** / **`Back`** (scope, start/data/finish dates, working week, holidays/calendars, units, WBS/ID rule, resources/crews, materials/cost, contract dates, quality bar & baseline).
4. Skip any question where the default fits—every step has a safe default.
5. Complete the final step to generate a calculated, checked schedule ready for editing in Gantt (`F24`) and Activities (`F20`).

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Create a New Project Wizard (File → New)** |
| MS Project | **New Project from Template + Project Information Dialog** |
| Spider Project | **New Project Wizard & Template Setup** |

## Common problems

- **Not sure what to enter for WBS depth, costs, or contract dates.** Leave the defaults and click **`Next`**—you can refine calendars (`F03`), WBS (`F21`), resources (`F17`), and baselines (`F209`) at any time later.
- **Already have a P6 XER or MS Project XML file.** Click **`Drop a file`** right inside `F190` (or open **`F16 SolvaImport`**) instead of rebuilding manually.

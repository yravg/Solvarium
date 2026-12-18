# F59 — Materials, Sets and Consumption / Supply Entries

## What it is for

Track project materials (concrete, rebar, pipe spools, cables), material sets (BoQ kits), delivery schedules, and activity-level consumption or supply balances.

## When a planner uses it

- Linking schedule activities to material deliveries so material shortages show up before site mobilization.
- Grouping recurring material lists into reusable **Sets** (e.g., standard foundation kit) for fast assignment.
- Checking cumulative material demand and balance curves against planned deliveries.

## Step-by-step

1. Open **`Materials (F59)`** via **`Ctrl+K` → `F59`**.
2. On the **`Materials`** tab, click **`+ Material`** to add a material with its unit, type, and unit cost (or click **`Import CSV`** / **`Load Riverside example`** to populate sample data).
3. Use **`Centres`** to group materials by cost/material centre and **`Sets`** to bundle recurring material kits.
4. Enter scheduled deliveries on **`Periods and deliveries`**, then assign consumption to activities via **`Assignments`** or **`On activities`**.
5. Inspect **`Totals`**, **`Resource peak`**, or **`Balance and Material Gantt`** to spot material stockouts, or click **`CSV`** to export the register.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Material Resources (Units/Time & Material Cost)** |
| MS Project | **Material Resources & Assignment Units** |
| Spider Project | **Materials, Material Sets & Supply/Consumption Balance** |

## Common problems

- **Material list is empty on a new project.** Click **`+ Material`**, **`Import CSV`**, or **`Load Riverside example`** to explore a working dataset.
- **Columns are hidden in the materials table.** Click **`Columns 12/12`** to toggle visible fields such as planned consumption, supply, and price periods.

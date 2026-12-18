# F185 — Recipes (Construction & Work Recipes)

## What it is for

Define reusable, rule-based construction **`Recipes`**—sequences of operations, precedence links, crew min/max bounds, duration formulas, and spatial **`Adjacency`** rules—and save them to a reusable **`Library`**.

## When a planner uses it

- Standardizing repetitive construction sequences (e.g., formwork → rebar → pour → cure) across building zones or offshore modules.
- Importing an existing Recipe Matrix or loading **`Open the sample recipes`** to customize productivity formulas.
- Saving validated recipes to the **`Library`** so the Schedule Generator (**`F194`**) can generate schedules automatically from a BoQ or BIM model.

## Step-by-step

1. Open **`Recipes (F185)`** via **`Ctrl+K` → `F185`**.
2. Click **`Open a Recipe Matrix`** to import your own matrix, or **`Open the sample recipes`** to start from the built-in example.
3. On the **`Recipes`** tab, select a recipe to edit its **`Operation`**, **`Precedence`**, **`Crew`**, **`Min crews`**, **`Max crews`**, **`Duration formula (hours)`**, and **`Calendar`**, and inspect the **`Recipe graph`**.
4. Use **`Copy`** or **`Delete`** to manage variants, and configure spatial rules on the **`Adjacency`** tab.
5. Click **`Save to library`** so the recipe is available on the **`Library`** tab for future projects.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Methodology Management / Activity Templates (Fragnets)** |
| MS Project | **Reusable Task Templates** |
| Spider Project | **Typical Fragments (Fragnets) & Reference Books** |

## Common problems

- **Recipe status shows "Incomplete" or warnings.** Check that every operation has a valid duration formula, crew assignment, and valid predecessor index without circular references.
- **Adjacency group edits did not save.** Click the save button on the **`Adjacency`** tab to commit updated adjacency groups.

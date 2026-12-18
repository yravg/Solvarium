# F49 — User Fields and Formulas

## What it is for

Create custom User-Defined Fields (UDFs)—text, numbers, dates, flags, or calculated formulas—saved with every project version and usable in tables, filters, cost formulas, and reports.

## When a planner uses it

- Adding project-specific attributes (Area, Discipline, Contractor, Drawing Number, Weld Count, Weight in Tonnes) not built into standard columns.
- Computing custom KPIs automatically with formulas (for example, `Productivity = Quantity / Actual Hours` or `Float Status`).
- Bulk-updating table values by formula or inspecting stakeholder and 2D-modelling matrices.

## Step-by-step

1. Open **`User fields and formulas (F49)`** via **`Menus → View → User fields`** or **`Ctrl+K` → `F49`**.
2. On the **`User fields`** tab, click **`+ New field`** and enter the field **`CODE`**, **`NAME`**, and **`TYPE`** (text, number, date, boolean). Use **`Duplicate`** or **`Delete`** to manage existing fields.
3. Switch to **`Formula editor`** (or click **`Formulas`**) to write calculated expressions referencing standard fields or other user fields.
4. Use **`User fields by formula`** or **`Change values in tables`** to evaluate formulas and batch-populate values across activities.
5. Click **`Open the table`** to jump straight to the activity table with your new columns ready to display.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **User Defined Fields (UDFs) + Global Change** |
| MS Project | **Custom Fields & Graphical Indicators (Text1–30, Number1–20, Formula)** |
| Spider Project | **User-Defined Fields (UDFs) & Formula Engine** |

## Common problems

- **New user field does not appear in the Activity Table automatically.** Open **`F09 Table`** → **`Select fields...`** (or the Gantt column picker) and turn on the new field code.
- **Formula fails to reference another custom field.** Verify the exact field **`CODE`** on the **`User fields`** tab and check field names on the **`Standard fields`** tab.

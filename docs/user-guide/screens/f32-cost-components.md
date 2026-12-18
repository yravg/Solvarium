# F32 — Cost Components, Entries and Calculation

## What it is for

Define project cost components (labour, equipment, subcontract, fixed fees, or negative-cost revenue items), enter activity cost entries, and calculate time-phased cost profiles.

## When a planner uses it

- Setting up the project cost structure (unit costs, formulas, discounts, capitalisation) before pricing a schedule.
- Migrating fixed activity costs into structured cost components that roll up into Earned Value (`F46`) and cash flow (`F64`).
- Inspecting period-by-period planned and actual expenditure profiles.

## Step-by-step

1. Open **`Cost components (F32)`** via **`Ctrl+K` → `F32`**.
2. On the **`Components`** tab, click **`+ Component`** to define a cost element (use negative unit cost for income/revenue), or click **`House A example`** to explore a sample setup.
3. Select a component and click **`Properties...`** to configure formulas, discounts, or risk flags, or click **`Migrate fixed costs from Time-Cost setup`** to bring over legacy fixed costs.
4. Switch to **`Entries`** and **`Periods`** to assign costs to activities and view period allocations.
5. Open **`Calculation`** and **`Time-phased profile`** to verify total and periodic cost curves, and use **`Options (F8)`** to tune cost calculation rules.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Expenses + Resource Price/Unit + Cost Accounts** |
| MS Project | **Fixed Cost + Resource Cost Rate Tables** |
| Spider Project | **Cost Components, Cost Entries & Cost Calculation** |

## Common problems

- **Total cost shows zero after adding a component.** Defining a component on **`Components`** creates the rate; assign it to activities on **`Entries`** (or link via resources) and recalculate.
- **Want to reference custom numbers in a cost formula.** Add numeric fields in **`F49 User fields and formulas`** and reference them as `UserField:name`.

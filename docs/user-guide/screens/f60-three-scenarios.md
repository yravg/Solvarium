# F60 — Three Scenarios

## What it is for

Build, synchronize, and compare Optimistic (`SCN_opt`), Expected, and Pessimistic versions of your schedule—either from percentage factors, reference books, or linked project versions—to drive risk analysis (`F43`).

## When a planner uses it

- Setting up three-point schedule uncertainty quickly across hundreds of activities without hand-typing every optimistic/pessimistic duration.
- Keeping Optimistic, Expected, and Pessimistic scenario versions synchronized with the latest actual progress after a Data Date update.
- Reviewing side-by-side finish dates and total costs across all three scenarios in one summary table.

## Step-by-step

1. Open **`Three scenarios (F60)`** via **`Menus → Risk → Three scenarios`** or **`Ctrl+K` → `F60`**.
2. On the **`Settings`** tab, link existing scenario versions or use **`Generate from factors`** / **`Generate from books`** and click **`Generate three versions`** (or **`Generate`**).
3. Switch to **`Edit values`** to fine-tune optimistic, expected, and pessimistic durations or costs on specific activities.
4. After updating actuals on the working schedule, click **`Synchronize`** so all three scenario versions inherit the same Data Date and actuals.
5. Open **`Results`** to compare finish dates and costs, or click **`Save as scenario`** to store a snapshot, then jump to **`Risk menu`** (`F43`) to compute P-level targets.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Primavera Risk Analysis — Three-Point Duration Estimates (Min / Most Likely / Max)** |
| MS Project | **PERT Analysis (Optimistic / Expected / Pessimistic durations)** |
| Spider Project | **Three Scenarios (Optimistic / Expected / Pessimistic Versions)** |

## Common problems

- **Scenarios show `None` under Version.** Click **`Generate three versions`** (or **`Generate`** under **`Generate from factors`**) to create the linked scenario copies.
- **Actual progress is out of date in Optimistic/Pessimistic scenarios.** Click **`Synchronize`** on the **`Settings`** tab after each weekly progress update.

# F15 — Links Table

## What it is for

Inspect, filter, add, and audit every predecessor-successor relationship (`FS`, `SS`, `FF`, `SF`), lag value, lag calendar, and driving status across the entire schedule in one flat table.

## When a planner uses it

- Auditing schedule logic for driving relationships, redundant (double) links, or unused links before a client submittal.
- Checking or adjusting lags, lag units, and lag calendars without clicking through activities one by one.
- Exporting the complete relationship register to CSV for external logic review or DCMA checks.

## Step-by-step

1. Open **`Links (F15)`** via **`Menus → View → Links`** or **`Ctrl+K` → `F15`**.
2. Use the filter pills (**`All`**, **`Driving`**, **`Not used`**, **`Double`**, **`Volume`**) to isolate the relationships you want to inspect.
3. Click **`Columns ▾`** to show or hide fields such as `LAG`, `LAG CAL`, `DRIVING`, and `STRICT`.
4. To add a relationship directly, select the link type (**`FS`**, **`SS`**, **`FF`**, or **`SF`**), pick predecessor and successor, and click **`Add`**.
5. Switch to **`Work interruptions`** to review interruption-related links, or click **`CSV`** to export the filtered link register.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Relationships View / Activity Details → Relationships** |
| MS Project | **Predecessors / Successors columns (Relationship Diagram)** |
| Spider Project | **Links Table (Gantt / Tables → Links)** |

## Common problems

- **Driving column is empty or out of date.** Press **`F9`** to recalculate CPM so driving flags refresh.
- **Duplicate links between the same pair of activities.** Click the **`Double`** filter pill to surface and remove redundant relationships.
- **Need to exclude started work from a logic audit.** Toggle **`Except in-progress`** in the toolbar to focus only on remaining unstarted relationships.

# F145 — Sequence (Platform & Bar Sequence Rules)

## What it is for

Define and validate platform-by-platform **`Rule chain per platform`** logic, bar-to-bar links with integer day lags, and exceptions—catching sequence breaks and resolving them cleanly across a vessel Gantt workbook.

## When a planner uses it

- Enforcing standard offshore installation sequences per platform (e.g., jacket → topsides → hook-up → commissioning) across dozens of vessel bars.
- Reviewing and resolving sequence rule breaks after pushing a vessel bar in **`F114 Excel sync`**.
- Adding explicit platform exceptions with a documented lag instead of breaking the global rule chain.

## Step-by-step

1. Open **`Sequence (F145)`** via **`Ctrl+K` → `F145`** or the Resolve button in **`F114 Excel sync`**.
2. Review the **`Rule chain per platform`** and inspect any highlighted sequence breaks.
3. Add or edit links by picking two bars and entering a whole-number day lag (or apply a rule to **`Every bar`**).
4. Add platform-specific exceptions where required, or click **`Reset`** to restore default rules.
5. Save your **`Sequence rules`** and step through remaining breaks until all sequence checks are clear.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Activity Relationships & Repeating Logic Templates** |
| MS Project | **Task Dependency Rules** |
| Spider Project | **Typical Sequence Rules & Logic Constraints** |

## Common problems

- **"The lag must be a whole number of days."** Enter integer days only (e.g., `0`, `2`, `-1`), without decimals or text units.
- **"Unknown platform code."** Verify the platform code matches one defined in your linked workbook's platform/coordinates list.

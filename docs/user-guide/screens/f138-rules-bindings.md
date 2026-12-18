# F138 — Rules & Bindings

## What it is for

View and edit the numeric rules, valid ranges, contract **`Clause / source`** references, and workbook bindings inside a reporting standard—automatically verifying every edit against built-in test vectors.

## When a planner uses it

- Adjusting a contract threshold, notice period, or calculation rule and proving with test vectors that the new value does not break existing formulas.
- Checking which rules are **`confirmed`**, **`draft`**, or **`out of range`** before applying a standard to a live project.
- Tracing every numeric rule back to its exact contract **`Clause / source`**.

## Step-by-step

1. Open **`Rules and bindings (F138)`** via **`Ctrl+K` → `F138`**.
2. Check the summary banner showing total rules, **`confirmed`**, **`draft`**, and **`out of range`** counts.
3. Browse the table (**`ID`**, **`Rule`**, **`Value`**, **`Unit`**, **`Range`**, **`Clause / source`**, **`State`**) and filter by section.
4. Edit a rule value inline—Solvarium runs the rule's test vectors immediately and confirms whether all test vectors pass or flags the edit as a draft.
5. Once all rules are confirmed, open **`F139 Apply a standard`** to stamp the standard onto your project.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Schedule Check Rules / Global Calculation Settings** |
| MS Project | **Custom Formula Rules & Validation Tables** |
| Spider Project | **Project Rules & Calculation Parameters** |

## Common problems

- **Edit saved as "draft" with a failing test vector.** Your new numeric value violated one of the standard's validation vectors or valid **`Range`** bounds—adjust the value or update the rule specification.
- **"The value must be a number."** Enter plain numeric digits without unit suffixes (units are displayed separately in the **`Unit`** column).

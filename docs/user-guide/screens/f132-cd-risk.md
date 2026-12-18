# F132 — CD Risk (LD Deterministic vs P80)

## What it is for

Quantify contractual Liquidated Damages (**`LD`**) exposure for late Completion Dates—comparing **`LD deterministic`** against **`LD at P80`**, percentage **`of the cap`**, **`LD cap`**, and **`LD rate`** (`per day`)—with draft-clause warnings where contract citations are still pending.

## When a planner uses it

- Presenting deterministic vs probabilistic (`P80`) LD financial exposure to executive leadership or project directors.
- Checking how close current slippage is to the contract's **`LD cap`**.
- Identifying which LD rates are still inherited drafts needing contract-clause confirmation.

## Step-by-step

1. Open **`CD risk (F132)`** via **`Ctrl+K` → `F132`**.
2. Confirm the active **`Driver`** schedule (or click **`Open schedule`** to inspect it).
3. Review the KPI cards: **`LD deterministic`**, **`LD at P80`**, **`LD cap`** (`% of the cap`), and **`LD rate`** (`per day`).
4. Check any flagged draft-clause indicators (inherited values still awaiting contract clause confirmation) and update them in **`F189 Contract`** / **`F138 Rules and bindings`**.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Primavera Risk Analysis (PRA) + External LD Exposure Sheet** |
| MS Project | **External Risk & Liquidated Damages Model** |
| Spider Project | **Probabilistic Risk & Penalty Exposure Analysis** |

## Common problems

- **Values show a draft/inherited badge.** Add the verified contract exhibit and clause citation so the LD rate moves from draft to confirmed.
- **Seeing synthetic demo contract (PFCC).** Configure your project's contract model in **`F189`** / **`F130`** to compute exposure on your own schedule.

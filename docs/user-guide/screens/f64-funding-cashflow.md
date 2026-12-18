# F64 — Funding, Financing, Cost of Money and Currencies

## What it is for

Model project cash inflow (funding milestones and payment receipts) against schedule expenses, calculate net cash flow and financing cost (cost of money), manage currencies, and optionally run funding-constrained scheduling.

## When a planner uses it

- Checking whether contractor cash flow dips negative between progress payment milestones.
- Generating funding milestones (`NET` payment dates) directly inside the schedule.
- Managing multi-currency EPCI contracts or testing cost-constrained scheduling when monthly budget caps apply.

## Step-by-step

1. Open **`Funding & cash flow (F64)`** via **`Ctrl+K` → `F64`**.
2. On the **`Funding vs expense`** tab, click **`+ Funding`** to enter payment receipts or budget tranches, or click **`Create milestones in the schedule`** to link negative-cost funding milestones to project dates.
3. Toggle **`weekly`** or **`monthly`** and click **`Generate`** to compute period-by-period inflows and outflows.
4. Switch to **`Cash flow`** to inspect cumulative and per-period net cash position (`funding - expense`), and **`Cost of money`** to model financing charges.
5. Open **`Currencies`** to manage exchange rates, or **`Constrained scheduling`** to enable budget-capped scheduling (off by default).

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Project Funding Sources + Cash Flow (Primavera Unifier / P6 Resource Usage)** |
| MS Project | **Cash Flow Report (no built-in funding-constrained scheduling)** |
| Spider Project | **Funding, Financing, Cost of Money & Cost-Constrained Scheduling** |

## Common problems

- **Cash flow shows only expenses and no inflows.** Add at least one funding entry via **`+ Funding`** (or click **`House A example`** to see a working cash-flow curve).
- **Schedule ignores monthly budget caps.** Cost-constrained scheduling is off by default; enable it on the **`Constrained scheduling`** tab and recalculate.

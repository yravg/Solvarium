# F58 — Cost Centres and Derived Centres

## What it is for

Organize cost components into Cost Centres (Cost Breakdown Structure / CBS accounts) and derived roll-up centres so management can see spend by budget bucket.

## When a planner uses it

- Mapping schedule costs to corporate accounting codes, capex/opex buckets, or contract BOQ sections.
- Creating derived centres (such as Total Direct Cost = Labour + Equipment + Materials) for executive reporting.
- Checking how resource costs roll up across centres before exporting to finance.

## Step-by-step

1. Open **`Cost centres (F58)`** via **`Ctrl+K` → `F58`**.
2. On the **`Centres`** tab, click **`+ Centre`** to create a cost centre (code, name, short label), or click **`Suggest from resources`** to auto-generate centres from your resource list.
3. Click **`+ Derived`** to build a calculated centre that combines or nets multiple base centres.
4. Switch to the **`Roll-up`** tab to inspect aggregated planned and actual amounts per centre.
5. Open the **`Structure`** tab to review the hierarchical CBS tree, or click **`House A example`** to inspect a pre-built cost centre hierarchy.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Cost Accounts (Enterprise → Cost Accounts)** |
| MS Project | **Cost Custom Fields / CBS Outline Codes** |
| Spider Project | **Cost Centres & Derived Cost Centres** |

## Common problems

- **`0 centres` listed even though cost components exist.** Click **`Suggest from resources`** or **`+ Centre`** to create centres and assign your cost components (`F32`) to them.
- **Programme-level cost centre report (`F78`) is empty.** Ensure centres are defined here in **`F58`** on each project in the portfolio.

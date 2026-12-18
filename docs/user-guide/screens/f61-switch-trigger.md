# F61 — Switch & Trigger

## What it is for

Model conditional branching in a schedule—such as weather-window go/no-go gates, permit approvals, or equipment inspection pass/fail outcomes—using zero-duration Switch and Trigger nodes.

## When a planner uses it

- Planning contingency branches (for example, "if seabed survey finds boulders, run dredging branch; otherwise proceed directly to trenching").
- Testing how different branch outcomes affect the critical path and completion date without maintaining separate project files.
- Evaluating probabilistic branching during risk analysis.

## Step-by-step

1. Open **`Switch & Trigger (F61)`** via **`Menus → Risk → Switch & Trigger`** or **`Ctrl+K` → `F61`**.
2. Select an activity from the **`Activity…`** selector.
3. Click **`Make switch`** (to turn it into a branching decision point) or **`Make trigger`** (to activate a downstream branch conditionally).
4. Choose the evaluation mode—**`Probability threshold`** or **`Most likely branch`**—and set the branch probabilities or trigger rule.
5. Click **`Run`** to evaluate the active branch and see how many activities are `scheduled` vs. `cancelled`.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Primavera Risk Analysis — Probabilistic Branching (not in core P6)** |
| MS Project | **No native equivalent (manual alternative schedules)** |
| Spider Project | **Switches & Triggers (Conditional Branching)** |

## Common problems

- **Screen says "The project has no switch or trigger yet."** Pick a decision milestone in the **`Activity…`** dropdown and click **`Make switch`** or **`Make trigger`** first.
- **Cancelled branch still shows on the Gantt.** Click **`Run`** in **`F61`** to evaluate branches and update scheduled vs. cancelled activity counts.

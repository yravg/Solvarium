# F43 — SolvaRisk · Analyze Risks

## What it is for

Run quantitative schedule and cost risk analysis (QSRA) to calculate finish-date and total-cost probabilities (`P50`, `P70`, `P75`, `P80`, `P90`) and fix probabilistic project targets.

## When a planner uses it

- Estimating the probability of meeting a contract completion date or budget cap before bid sign-off or FID.
- Converting a deterministic finish date into a confidence-level target (`P80`) for management contingency.
- Checking what probability corresponds to a specific client deadline using `Value to %`.

## Step-by-step

1. Open **`SolvaRisk · Analyze risks (F43)`** via **`Menus → Risk → Analyze risks`** or **`Ctrl+K` → `F43`**.
2. On the **`Targets`** tab, choose your **Required probability %** using the preset buttons (**`P50`**, **`P70`**, **`P75`**, **`P80`**, **`P90`**) or enter a custom value.
3. Click **`Analyze risks`** to run the calibrated risk simulation across your optimistic, most-likely, and pessimistic scenarios.
4. Inspect the **`Value to %`** tab to test the confidence level of any specific date or cost, and **`Curve model`** to review the S-curve distribution.
5. Click **`Fix targets`** to lock the resulting P-level targets into **`F63 Targets, buffers and trends`**, or open **`Export`** to save the risk report.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Primavera Risk Analysis (PRA / Pertmaster) — Run Risk Analysis** |
| MS Project | **Third-party Monte Carlo add-ins (e.g., @RISK, Acumen Risk)** |
| Spider Project | **Risk Analysis (Three-Scenario & Monte Carlo Calibration)** |

## Common problems

- **All P-levels return the same deterministic date.** Define optimistic/most-likely/pessimistic ranges first in **`F60 Three scenarios`** or activity risk parameters (`F66`) so the model has uncertainty to sample.
- **Need to track probability movement over time.** Click **`Fix targets`** after each reporting update and view **`Probability trend`** in **`F62`**.

# F25 — Performance, Capacity and Determinism

## What it is for

Benchmark Solvarium's local Rust/WASM scheduling engines (10,000- and 100,000-activity CPM, single-edit recalc, AIRL levelling, Monte Carlo) directly in your browser, measure UI responsiveness on your open project, and verify deterministic recalculation.

## When a planner uses it

- Checking whether a workstation or browser can comfortably handle a mega-project (10k–100k activities) before importing it.
- Verifying that CPM and levelling produce bit-for-bit identical dates across repeated runs (`Run determinism checks`) for contract audit defensibility.
- Inspecting browser storage usage and capacity limits when working offline with many stored versions.

## Step-by-step

1. Open **`Performance, capacity and determinism (F25)`** via **`Menus → Help → Performance`** or **`Ctrl+K` → `F25`**.
2. Click **`Run quick set`** (fast check) or **`Run all`** to benchmark CPM, single-edit recalculation, and levelling against built-in time budgets.
3. Click **`Measure`** under **`UI responsiveness (open project)`** to test interaction speed on your currently loaded schedule.
4. Click **`Run determinism checks`** to confirm identical outputs across repeated engine runs, or **`Open a synthetic 10,000-activity project`** to stress-test scrolling and editing.
5. Click **`Export CSV`** to save the benchmark metrics for IT or QA documentation.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **No built-in engine benchmark / determinism harness** |
| MS Project | **No built-in engine benchmark** |
| Spider Project | **Calculation Diagnostics & Performance Timing** |

## Common problems

- **Benchmarks show `not run`.** Click **`Run quick set`** or **`Run all`**—benchmarks run on demand in your local browser so they never slow down startup.
- **Browser storage looks nearly full.** Review **`Browser storage`** in `F25`, then archive or export older snapshots (`F05` / `F12`) as `.slv` files.

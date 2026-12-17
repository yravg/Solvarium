# 2. First Project & Workspace Modes

When Solvarium opens in your browser, you can either start from a built-in **clean-room demo** or import an existing schedule file.

## Opening a Built-in Clean-Room Demo

Every demo bundled with Solvarium is 100% Solvarium-authored synthetic data — safe to experiment with, share, and benchmark:

1. Open the **Demos & templates** tab on the Home screen (or navigate directly to `?r=F75` for the Portfolio & Projects window).
2. Pick a demo such as:
   - **Riverside Depot — new build** (`DEMO-RIV` — multi-discipline construction schedule with calendars, resources, costs, and baseline)
   - **Solvarium Bridge Demo #1 / #2** (`SP-ROAD-1` / `SP-ROAD-2` — infrastructure schedules with critical path, lags, and resource limits)
   - **Tutorial · Solvarium Bridge #5 walkthrough** (`TUT-ROAD5` — guided walkthrough project)
   - **PSPLIB & Industry Demo Suites** (synthetic offshore, plant turnaround, road, and civil multi-period schedules)
3. Press **`F9`** at any time to recalculate the Critical Path Method (CPM) schedule in Rust WebAssembly.

<p align="center"><img src="../brand/readme/hero-workspace.webp" width="880" alt="Solvarium Gantt and Activity Table workspace on a clean-room demo"></p>

---

## Workspace Modes & Home Density

Solvarium adapts its interface to how you work without changing your underlying schedule data. Use the **Simple / Full** toggle on the Home screen to switch Home density, and the workspace **Mode** switcher (**Mode: Solvarium**, **Simple**, **Classic P6**) in the top bar:

| Mode | Best for | What changes |
|---|---|---|
| **Simple** (`Simple / Full` toggle) | Project managers, owners, and quick reviews | Clean high-level Home view, Pipeline (`F207`), Now vs Levelled comparison (`F208`), and guided actions without dense scheduling ribbons |
| **Solvarium** (`Mode: Solvarium` / Full) | Day-to-day planners & project controls engineers | Full Activity Table + interactive Gantt, floating/dockable permanent windows (`F01`–`F214`), favourites bar, and right-hand Inspector |
| **Classic P6** | Primavera P6 planners who want familiar ergonomics | Classic P6 ribbon, bottom Activity Details tabs (`P6BP`: Trace Logic, Usage Profile, Usage Spreadsheet), P6 column presets, and `F9` / `Shift+F9` shortcuts |

<p align="center"><img src="../brand/readme/modes-p6-modern-simple.webp" width="880" alt="Solvarium workspace modes"></p>

### Permanent Window Numbers & Deep Links

Every tool screen in Solvarium has a permanent screen ID (such as `F01` Activity Properties, `F66` Monte Carlo Risk, `F85` DCMA 14-Point Health, `F209` Baselines Manager, `F212` Benchmark).

- Open any screen as a docked tab or floating window (drag, resize, minimize, maximize).
- Star your favourite screens so they stay one click away.
- Share or bookmark `?r=F212` (or any screen ID) to reopen directly on that window.

# 2. First Project & Workspace Modes

When Solvarium opens in your browser, you can either start from a built-in **clean-room demo** or import an existing schedule file.

## Opening a Built-in Clean-Room Demo

Every demo bundled with Solvarium is either 100% Solvarium-authored clean-room synthetic data or Enrico's own `MeuPredio` training building — safe to experiment with, share, and benchmark:

1. Open the **Demos & templates** tab on the Home screen (or navigate directly to `?r=F75` for the Portfolio & Projects window).
2. Pick a demo such as:
   - **FPSO Atlantico Sul — Deepwater Pre-Salt EPCIC (180k bopd)** (`DEMO-FPSO` — complete 6-update beginning-to-end FPSO lifecycle from FID Baseline 0% through hull drydock, 10 topside modules 20,000 t, quayside heavy-lift integration, manned wet tow, 16-line spread mooring, SURF riser hook-up, offshore commissioning, First Oil, 72 h test, and Final PAC 100%, with 14 materials `F59`, 5 cost centres `F58`, 8 milestone tranches `F64`, 10 UDFs `F49`, Time x Location `F72`, MIP 3.4/3.7 Forensics, IBTrACS Monte Carlo, `.slv`/`.xer`/`.yrm`, and Skedy Daily/Weekly/Monthly cadences)
   - **MeuPredio 2022 — multi-storey building** (`DEMO-MEUPREDIO` — Enrico's own Spider Project training building with 94 activities across `PAV_1..PAV_5`, 14 materials `F59`, 5 cost centres `F58`, 8 financing tranches `F64`, UDFs `F49`, Time x Location `F72`, plus lossless `.sprj`, `.json`, and `.slv` copies)
   - **Riverside Depot — new build** (`DEMO-RIV` — multi-discipline construction schedule with multi-calendar exceptions, crews, crash costs, materials `F59`, cost centres `F32`/`F58`, funding tranches `F64`, Time x Location `F72`, 3-point risk, and TIA fragnet)
   - **Solvarium Bridge Demo #1–#5** (`SP-ROAD-1`–`SP-ROAD-5` — 5-update synthetic infrastructure series with critical path, lags, variable resource loads, material stock supply, financing tranches, EVA, Monte Carlo, and `.slv` export)
   - **Tutorial · Solvarium Bridge #5 walkthrough** (`TUT-ROAD5` — guided walkthrough project)
   - **Industry & Sample Suites + P6 `.xer` Demos** (8 multi-period industry suites, 8 enriched sample projects, 5 clean-room P6 `.xer` schedules, and PSPLIB RCPSP benchmarks)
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

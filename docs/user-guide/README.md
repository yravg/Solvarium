# Solvarium User Guide

Welcome to **Solvarium** — a fast, local-first enterprise project scheduling and project controls workbench powered by **Rust + WebAssembly** and running right in your browser.

No Docker, no Node.js, no Rust toolchain, and no cloud account are required to use Solvarium.

```mermaid
flowchart LR
    A["1. Start Solvarium<br/>(/demo or 1-click installer)"] --> B["2. Open a Project<br/>(Clean-room Demo or Import)"]
    B --> C["3. Pick Your Mode<br/>(Simple · Modern · Classic P6)"]
    C --> D["4. Schedule & Level<br/>(F9 CPM · SolvaLevel · SolvaOpt)"]
    D --> E["5. Check Quality & Risk<br/>(DCMA 14 · Monte Carlo · TIA)"]
    E --> F["6. Export Anywhere<br/>(.slv · .xer · .sprj · .xlsx · PDF)"]
```

## Chapters

1. **[Install & Start](01-install-and-start.md)** — Try instantly at `/demo`, install on Windows 10/11 (`Solvarium-Setup.exe`, portable ZIP, or PowerShell), macOS (`Solvarium-Mac.dmg`), Linux (`install.sh`), or optional Docker.
2. **[First Project & Workspace Modes](02-first-project-and-modes.md)** — Launch built-in clean-room demos (*Riverside Depot*, *Solvarium Bridge #5*) and switch between **Simple Mode**, **Modern**, and **Classic P6**.
3. **[File Formats: `.slv`, P6, Spider & MS Project](03-formats-slv-p6-spider-msp.md)** — Import and export `.slv`, Primavera P6 `.xer` / XML, Spider Project `.sprj`, MS Project XML, and Excel workbooks without losing source fidelity.
4. **[Scheduling, Leveling, Baselines & Analysis](04-scheduling-leveling-analysis.md)** — Run F9 CPM, level resources with SolvaLevel & SolvaOpt, manage Baselines (`F209`), check DCMA 14-point health (`F85`), run Monte Carlo risk (`F66`), and perform forensic TIA.
5. **[Benchmarks, CLI & Automation](05-benchmarks-and-cli.md)** — Run live `1k` / `10k` / `35k` schedule benchmarks (`F212`) and automate workflows with 156 `solv.*` CLI/MCP tools (`F173`).
6. **[FAQ & Privacy](06-faq.md)** — How the browser-launcher works, where your data lives, licensing (Apache-2.0 + `LICENSE-BRAND.md`), and clean-room demo boundaries.
7. **[Solver Plugins & Python Benchmarks](07-solver-plugins-python-benchmarks.md)** — Inject custom Python, HTTP, or Browser JS/WASM solvers (`solvarium.solver.v1`), verify feasibility with Solvarium's Rust verifier, and benchmark head-to-head in `F212`.

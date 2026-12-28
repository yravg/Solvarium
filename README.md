<p align="center"><img src="app/public/favicon.svg" width="88" alt="Solvarium logo"></p>

<h1 align="center">Solvarium</h1>

<h3 align="center">See what changed in the schedule and whether handover is still on track.</h3>

<p align="center">Open a project in your browser, trace the critical path, test a different crew plan and share a look-ahead with the site team. <a href="docs/user-guide/08-evaluate-solvarium.md">Try a two-day delay on a demo project</a> before using a client schedule.</p>

<p align="center">
  <a href="https://solvarium.yraveragehub.io/demo"><img src="https://img.shields.io/badge/Try_in_Browser-0EA5A4?style=for-the-badge&logo=googlechrome&logoColor=white" height="36" alt="Try in Browser"></a>
  &nbsp;
  <a href="https://github.com/yravg/Solvarium/releases/latest/download/Solvarium-Setup.exe"><img src="https://img.shields.io/badge/Download_for_Windows-0078D4?style=for-the-badge&logo=data:image/svg%2Bxml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0iI2ZmZiI%2BPHBhdGggZD0iTTIgMmg5LjJ2OS4ySDJ6bTEwLjggMEgyMnY5LjJoLTkuMnpNMiAxMi44aDkuMlYyMkgyem0xMC44IDBIMjJWMjJoLTkuMnoiLz48L3N2Zz4=" height="36" alt="Download for Windows"></a>
  &nbsp;
  <a href="https://github.com/yravg/Solvarium/releases/latest/download/Solvarium-Mac.dmg"><img src="https://img.shields.io/badge/Download_for_Mac-333333?style=for-the-badge&logo=apple&logoColor=white" height="36" alt="Download for Mac"></a>
</p>

<p align="center">
  <a href="https://solvarium.yraveragehub.io/"><b>Website</b></a>
  &nbsp;·&nbsp;
  <a href="https://solvarium.yraveragehub.io/demo">Live Demo</a>
  &nbsp;·&nbsp;
  <a href="https://solvarium.yraveragehub.io/docs/">Docs</a>
  &nbsp;·&nbsp;
  <a href="#features">Features</a>
  &nbsp;·&nbsp;
  <a href="#install">Install</a>
  &nbsp;·&nbsp;
  <a href="#user-guide">User Guide</a>
  &nbsp;·&nbsp;
  <a href="docs/user-guide/06-faq.md">FAQ</a>
</p>

<p align="center">
  <a href="https://github.com/yravg/Solvarium/releases/latest"><img src="https://img.shields.io/github/v/release/yravg/Solvarium?label=latest&color=0EA5A4" height="20" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-555555" height="20" alt="Apache-2.0 license"></a>
  <img src="https://img.shields.io/badge/engine-Rust_%2B_WASM-4F46E5?logo=rust&logoColor=white" height="20" alt="Built with Rust and WebAssembly">
  <img src="https://img.shields.io/badge/platforms-Windows_10%2F11_%C2%B7_macOS_%C2%B7_Linux-555555" height="20" alt="Windows 10/11, macOS, Linux">
</p>

<p align="center"><img src="docs/brand/readme/hero-workspace.webp" width="880" alt="Solvarium Gantt chart and Activity Table workspace running a clean-room demo schedule"></p>

<p align="center"><sub>Free and open source &nbsp;·&nbsp; Windows 10 &amp; 11 · macOS · Linux &nbsp;·&nbsp; Zero Docker · Zero Node.js · No account needed</sub></p>

---

## Features

### Built for planners: Classic P6, Modern & Simple Mode

Use **Classic P6** to trace logic and inspect activity details, **Modern** to dock related views side by side, or **Simple** to show a manager how resource limits affect the finish. Switching views keeps the same schedule. Switch between **Old UI** and **New UI** in Settings to try the redesigned core planner screens (`S01` Gantt toolbar & docked selection bar, `S02` dense Data table with P6/PERT presets, `S03` 5-section Activity Inspector, `S04` shared Data Date / Finish / Critical status strip, `S05` two-column Reports with `Recent exports`, and the 7-stage Planner Workflow Bar).

<p align="center"><img src="docs/brand/readme/modes-p6-modern-simple.webp" width="880" alt="Solvarium workspace modes for planners and project managers"></p>

### Blueprint Workflows, What-If Lab & Reproducible Gantt Reports

- **Warp-style Blueprint Workflows (Simple Mode):** Orchestrate recurring weekly cycles, clash-resolution loops, and controls reviews on an interactive Blueprint canvas with nested stage containers, forward/skip/rework transitions, Human Gates (Approve / Rework), inline Edit & YAML (`</>`) views, Run Timeline, and Skedy stage handoff.
- **What-If Lab & Marine Sequencing:** Drop a ZIP archive of Primavera P6 `.xer` schedules straight into the What-If Lab to keep each XER as a separate schedule input with verified scenario-pack replay; sequence offshore diving work around lift releases, check lift readiness against cargo returns and dated handovers, and track survey evidence.
- **Reproducible Presentation Themes & Dense Planner Gantt Reports:** Export paginated, print-ready A3/A4 dense Gantt packs and offline slide-only presentations across reproducible presentation themes with hatched Gantt durations and full comparison overlays.
- **Accessible Desktop-Grade Polish:** Every confirmation and prompt across the app uses accessible, keyboard-friendly app-owned modals (zero native browser `confirm`/`prompt` popups), with responsive desktop/mobile header layouts tested at `1440×900` and `390×844`.

### Check a contractor’s file before you issue an update

Keep the original schedule and save a working copy in Solvarium’s native `.slv` format. Review [format support](docs/user-guide/03-formats-slv-p6-spider-msp.md) for P6, Spider Project, Microsoft Project and Excel. Preserving source records does not guarantee that every field or calculated date will match after conversion.

<p align="center"><img src="docs/brand/readme/formats-import-export.webp" width="880" alt="Solvarium Projects gallery, clean-room demos, and multi-format import/export"></p>

### How fast will your team get an answer?

Open **Benchmark (F212)** to test schedules with 1,000, 10,000 and 35,000 activities on your own hardware. Compare calculation and resource levelling times separately. Then repeat with a representative project: a dense network of dependencies can behave differently from a demo with the same activity count.

<p align="center"><img src="docs/brand/readme/benchmark-f212.webp" width="880" alt="Solvarium F212 Benchmark tab showing live Rust WebAssembly schedule timings"></p>

### DCMA 14-point health, Monte Carlo risk & forensic delay analysis

Use **SolvaHealth (F85)** to investigate missing logic before relying on a forecast. Run a Monte Carlo simulation in **SolvaRisk (F66)** to see how uncertainty affects completion. For the weekly review, [compare the approved date with the current forecast](docs/user-guide/15-baselines-and-compare.md) and [test a possible delay separately](docs/user-guide/17-recovery-and-delay-tia.md).

<p align="center"><img src="docs/brand/readme/analysis-dcma-montecarlo.webp" width="880" alt="Solvarium DCMA 14-point schedule health analysis"></p>

### How the local launcher works

The hosted demo uses a different setup. [Review data storage and optional connections](docs/user-guide/06-faq.md) before using confidential files.

```mermaid
flowchart LR
    U["You double-click the local launcher"] --> L["Native Rust Launcher<br/>127.0.0.1:33033"]
    L --> B["Your Browser<br/>React UI + Rust WASM Engine"]
    B --> I["Import / Export<br/>.slv · .xer · Spider tables · XML · .xlsx"]
    B --> D["Local User Data<br/>Local project storage"]
```

<table>
<tr>
<td align="center" width="25%"><h3>Zero Docker</h3>Native Rust binary + WASM, no runtime to install</td>
<td align="center" width="25%"><h3>Local option</h3>Run the launcher on your computer</td>
<td align="center" width="25%"><h3>Automation</h3><code>solv.*</code> CLI &amp; MCP bridge across 18 domains</td>
<td align="center" width="25%"><h3>Apache-2.0</h3>Free and open-source scheduling engine</td>
</tr>
</table>

---

## Install

Want to try Solvarium without installing anything? Open **[solvarium.yraveragehub.io/demo](https://solvarium.yraveragehub.io/demo)** — zero-install quick-start walkthrough (Modern Mode → `F9` Rust WASM schedule → Classic P6 → Simple Mode → `F212` Benchmark):

<p align="center"><img src="docs/brand/readme/quickstart-demo.gif" width="820" alt="Solvarium browser quick-start walkthrough on clean-room Riverside Depot demo"></p>

### Windows 10 and 11 (Zero Docker, Zero Admin Rights)

- **Native Desktop App (Standalone Window):** Download **[Solvarium-Desktop-Setup.exe](https://github.com/yravg/Solvarium/releases/latest/download/Solvarium-Desktop-Setup.exe)** (NSIS installer) or **[Solvarium-Desktop.msi](https://github.com/yravg/Solvarium/releases/latest/download/Solvarium-Desktop.msi)** (MSI) to run Solvarium in its own native desktop window.
- **Browser-Launcher Setup Wizard (Recommended):** Download **[Solvarium-Setup.exe](https://github.com/yravg/Solvarium/releases/latest/download/Solvarium-Setup.exe)** and run it. Installs per-user to `%LOCALAPPDATA%\Solvarium` with Start Menu & optional Desktop shortcuts, adds `solvarium` to your PATH, and opens Solvarium in your browser.
- **Portable ZIP (No Installer):** Download **[Solvarium-Windows-Portable.zip](https://github.com/yravg/Solvarium/releases/latest/download/Solvarium-Windows-Portable.zip)**, unzip anywhere, and double-click **`Start Solvarium.bat`** (use **`Stop Solvarium.bat`** to stop).
- **PowerShell One-Liner:**
  ```powershell
  irm https://raw.githubusercontent.com/yravg/Solvarium/main/install.ps1 | iex
  ```

<p align="center"><img src="docs/brand/readme/install-windows.gif" width="880" alt="Solvarium Windows 10/11 PowerShell install to browser launch and F9 schedule walkthrough"></p>

> **First-run Windows SmartScreen note:** Community releases are currently unsigned. If SmartScreen appears, click **More info → Run anyway** (you can verify the file hash against `SHA256SUMS.txt` or `SHA256SUMS-desktop.txt` on the [Releases page](https://github.com/yravg/Solvarium/releases/latest)).

### macOS (Apple Silicon)

- **Native Desktop App (`Solvarium.app` — Recommended Standalone Window):** Download **[Solvarium-Desktop-Mac.dmg](https://github.com/yravg/Solvarium/releases/latest/download/Solvarium-Desktop-Mac.dmg)** and drag **Solvarium.app** to **Applications**. Launches a dedicated Tauri 2 desktop window backed by the bundled native Rust `solvarium-server` sidecar, WebAssembly engine, and offline `/docs/` user guide — no browser tab or manual terminal server required.
  > **First-run Gatekeeper note:** Community builds are ad-hoc signed rather than Apple-notarized. Right-click **Solvarium.app → Open → Open** once (or verify against `SHA256SUMS-desktop.txt`).
- **Build & Install `Solvarium.app` from Source (Developers):**
  ```sh
  bash installer/mac/build-desktop-app.sh --install
  node installer/mac/test-desktop-app.mjs --app /Applications/Solvarium.app
  ```
- **Browser-Launcher DMG:** Download **[Solvarium-Mac.dmg](https://github.com/yravg/Solvarium/releases/latest/download/Solvarium-Mac.dmg)**, drag **Solvarium.app** to **Applications**, and launch in your default browser.
- **Terminal One-Liner:**
  ```sh
  curl -fsSL https://raw.githubusercontent.com/yravg/Solvarium/main/install.sh | sh
  ```

<p align="center"><img src="docs/brand/readme/install-mac.gif" width="880" alt="Solvarium macOS install to local server launch and F9 schedule walkthrough"></p>

### Linux (x86_64)

- **Native Desktop App (Standalone Window):** Download **[Solvarium-Desktop-x86_64.AppImage](https://github.com/yravg/Solvarium/releases/latest/download/Solvarium-Desktop-x86_64.AppImage)** (`chmod +x` and run) or **[Solvarium-Desktop-amd64.deb](https://github.com/yravg/Solvarium/releases/latest/download/Solvarium-Desktop-amd64.deb)** (`sudo apt install ./Solvarium-Desktop-amd64.deb`).
- **Browser-Launcher AppImage:** Download **[Solvarium-x86_64.AppImage](https://github.com/yravg/Solvarium/releases/latest/download/Solvarium-x86_64.AppImage)** (`chmod +x Solvarium-x86_64.AppImage && ./Solvarium-x86_64.AppImage`).
- **Terminal One-Liner / Archive:**
  ```sh
  curl -fsSL https://raw.githubusercontent.com/yravg/Solvarium/main/install.sh | sh
  ```
  Or download **[Solvarium-Linux-x86_64.tar.gz](https://github.com/yravg/Solvarium/releases/latest/download/Solvarium-Linux-x86_64.tar.gz)** directly. Manage the local server anytime with `solvarium start | stop | status | update | uninstall`.

### Optional: Docker (For Server Self-Hosters)

End users do **not** need Docker. For team servers or homelabs:

```sh
docker run -d --name solvarium -p 33033:33033 ghcr.io/yravg/solvarium:latest
```

---

## User Guide

Read the full step-by-step **[Solvarium User Guide](docs/user-guide/README.md)**:

1. [Install & Start](docs/user-guide/01-install-and-start.md) — `/demo`, Windows 10/11, macOS, Linux, and optional Docker
2. [First Project & Workspace Modes](docs/user-guide/02-first-project-and-modes.md) — Built-in clean-room demos, Simple Mode, Modern, and Classic P6
3. [File Formats: `.slv`, P6, Spider & MS Project](docs/user-guide/03-formats-slv-p6-spider-msp.md) — Format limits and exchange checks
4. [Scheduling, Leveling, Baselines & Analysis](docs/user-guide/04-scheduling-leveling-analysis.md) — F9 CPM, SolvaLevel/SolvaOpt, Baselines, DCMA 14, Monte Carlo, TIA
5. [Benchmarks, CLI & Automation](docs/user-guide/05-benchmarks-and-cli.md) — F212 live benchmarks and `solv.*` CLI/MCP tools
6. [FAQ & Privacy](docs/user-guide/06-faq.md): storage, backups and optional connections
7. [Solver plugins](docs/user-guide/07-solver-plugins-python-benchmarks.md): compare your solver with the built-in engine
8. [Evaluate Solvarium](docs/user-guide/08-evaluate-solvarium.md): a planner, site lead and IT reviewer’s pilot checklist

---

## Core Capabilities & Supported Formats

| Area | Details |
|---|---|
| **Universal Native Format** | `.slv` (`SLV1` model with a `SourceEnvelope` for retained source records) |
| **Primavera P6** | `.xer` and P6 XML import/export, minute-level P6 CPM & leveling, Baselines Manager (`F209`), Curves & Financial Periods (`F210`), Global Change (`F211`), Enterprise Shared Dictionaries (`F213`), EPS & Multi-Project Workspace (`F214`), Classic P6 & Modern UI modes |
| **Spider Project** | `.sprj` reader, Spider JSON & relational TSV import/export, resource-constrained scheduling (RSC), crews/skills/materials/cost centers |
| **MS Project & Interchange** | MS Project XML, Excel Gantt workbooks (`.xlsx` / `.xlsm`), Milestonium (`.yrm`), JSON, and CSV |
| **Scheduling & Optimization** | CPM (FS/SS/FF/SF + lags + multi-calendar), Critical Path Drag, **SolvaLevel** (AIRL), **SolvaOpt** (metaheuristic RCPSP), and `1k`/`10k`/`35k` activity benchmarks (`F212`) |
| **Risk, Health & Forensics** | Monte Carlo duration/cost simulation (`F66`), DCMA 14-point schedule quality checks (`F85`), forensic period diff & Time Impact Analysis (TIA), Earned Value Analysis (EVA) |
| **Automation & Desktop** | `solv.*` CLI/MCP bridge tools (`F173`), local-first Projects workspace with folders & safe local upload, Warp-style Blueprint Workflows, zero-Docker native Rust server (`solvarium-server`), and dedicated Tauri 2 desktop apps (`Solvarium.app`, Windows NSIS/MSI, Linux AppImage/deb) |

---

## Demo Projects & Private Data Policy

This public repository (`yravg/Solvarium`) follows a strict **clean-room demo-only** policy:

- **Included in `yravg/Solvarium`**:
  - Solvarium-authored synthetic schedules (such as **FPSO Atlantico Sul — Deepwater Pre-Salt EPCIC (`DEMO-FPSO`, 6 beginning-to-end updates)**, **Riverside Depot**, **Solvarium Bridge**, the 5-update **Corridor** series, 8 multi-period **Industry Demo** suites, and 6 clean-room Primavera P6 `.xer` files generated by `app/scripts/gen-clean-demos.mjs`), upgraded with full Spider-Project and P6 depth (multi-calendars, materials/stock `F59`, cost centers `F32`/`F58`, funding tranches `F64`, Time x Location `F72`, 3-point risk, TIA, and native `.slv`).
  - **MeuPredio (`DEMO-MEUPREDIO`)** — the author's own open training building schedule (`app/public/uploads/solvarium-demo/meupredio/MeuPredio2022-07.1000.sprj`, plus its lossless `meupredio.json` and 10-domain `meupredio.slv` exports), explicitly allowlisted as a showcase of real `.sprj` parsing with 5 floors, materials, cost centers, and financing tranches.
  - Public academic PSPLIB RCPSP instances.
- **Excluded from `yravg/Solvarium`**: Real/client project schedules, private data, and official third-party enterprise demo/sample files (such as Oracle Primavera P6 or Spider Project installation demos).
- **Automated Enforcement**: `npm run test:clean-room-demos` (plus `npm run test:demo-feature-coverage` and `npm run test:fpso-lifecycle-skedy`) verifies that zero forbidden real-project markers or third-party official demo files are tracked in git, while only the single author-owned `MeuPredio2022-07.1000.sprj` is allowlisted.

Real projects and archived official third-party sample corpora live in the companion **private** repository (`yravg/Solvarium-project`) and are mounted locally via environment variables when running private parity or corpus regression suites:

```bash
export SOLVARIUM_PROJECT_DIR=/path/to/Solvarium-project
export SCHEDMATE_LIBRARY_DIR=/path/to/Solvarium-project/projects
```

When these environment variables are unset (for example in public CI or a fresh clone), optional private-corpus assertions skip cleanly while all public unit, engine, and clean-room demo suites run and pass.

---

## License

The Solvarium source code is licensed under the [Apache License 2.0](LICENSE). You may use, modify and redistribute it, including commercially, under that licence.

Some Solvarium-specific brand assets are deliberately excluded so that the project can be reused without implying official sponsorship or allowing the Solvarium identity to be copied as a separate product. The name, logos, application icons, mascot and marketing assets are covered by the separate [Solvarium Brand Assets License](LICENSE-BRAND.md).

Third-party software, fonts, provider marks and reference material keep their own licences and notices. See [Third-party notices](THIRD-PARTY-NOTICES.md). Hosted-service and product-specific terms do not reduce the rights granted by the Apache License 2.0 to the source code in this repository.

---

## Build from Source (Developers)

### Prerequisites

- **Node.js 24** (pinned in `.nvmrc`)
- **Rust 1.99+** (pinned in `engine-rs/Cargo.toml`) and `wasm-bindgen-cli` (`0.2.130`) for WASM builds

### Clone & Run Locally

```bash
git clone https://github.com/yravg/Solvarium.git
cd Solvarium/app
nvm use
npm ci
npm run dev      # http://localhost:33033
```

### Build & Verify

```bash
# Build Rust WASM + production frontend (outputs to app/dist/)
cd app
node scripts/build-engine-wasm.mjs
npm run build

# Rules, typecheck, design tokens, and clean-room demo verification
npm run test:rules
npm run typecheck
npm run test:design-tokens
npm run test:clean-room-demos
npm run test:demo-files

# Fast parallel test runner & Rust workspace tests
npm run test:fast
cd ../engine-rs
cargo test --release
cargo clippy --release --all-targets -- -D warnings
```

### Reproducible Benchmarks & Developer Docs

```bash
cd app
npm run test:engine          # CPM, AIRL, and RCPSP engine verification
npm run test:industry-demos  # 8 synthetic multi-period industry demo suites (160 schedules)
```

- [CONTRIBUTING.md](CONTRIBUTING.md) — development setup, clean-room policy, and PR checklist
- [SECURITY.md](SECURITY.md) — vulnerability reporting and data-privacy safeguards
- [CHANGELOG.md](CHANGELOG.md) — release history and notable changes
- [NOTICE-ai-capabilities.md](NOTICE-ai-capabilities.md) — AI assistant capabilities and boundaries
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — engine, agent, I/O, and store architecture
- [docs/TESTS.md](docs/TESTS.md) — full test suite catalog and runner options
- [docs/RELEASE.md](docs/RELEASE.md) — production build and release checklist

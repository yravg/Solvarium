# Solvarium

**High-performance enterprise project scheduling, CPM/RCPSP optimization, and project controls workbench built with Rust, WebAssembly, and React.**

Live application: [solvarium.yraveragehub.io](https://solvarium.yraveragehub.io)

Solvarium combines a native **Rust + WebAssembly** scheduling engine (`engine-rs/`) with a **Vite + React 18** workspace (`app/`) for construction, offshore, infrastructure, and industrial planning. It supports minute-level Critical Path Method (CPM), resource-constrained scheduling and leveling (**SolvaLevel / AIRL** and **SolvaOpt**), Monte Carlo risk analysis, DCMA 14-point schedule health checks, forensic delay analysis, Classic P6 & Modern workspace modes, Simple Mode, and a CLI/MCP automation bridge.

## Core Capabilities & Supported Formats

| Area | Details |
|---|---|
| **Universal Native Format** | `.slv` (`SLV1` Spider-superset 10-domain model with lossless `SourceEnvelope` preservation) |
| **Primavera P6** | Lossless `.xer` and P6 XML import/export, minute-level P6 CPM & leveling, Baselines Manager (`F209`), Curves & Financial Periods (`F210`), Global Change (`F211`), Enterprise Shared Dictionaries (`F213`), EPS & Multi-Project Workspace (`F214`), Classic P6 & Modern UI modes |
| **Spider Project** | `.sprj` binary layout parser/writer, Spider JSON & relational TSV import/export, resource-constrained scheduling (RSC), crews/skills/materials/cost centers |
| **MS Project & Interchange** | MS Project XML/MPP import, Excel Gantt workbooks (`.xlsx` / `.xlsm`), Milestonium (`.yrm`), JSON, and CSV |
| **Scheduling & Optimization** | CPM (FS/SS/FF/SF + lags + multi-calendar), Critical Path Drag, **SolvaLevel** (AIRL), **SolvaOpt** (metaheuristic RCPSP), and `1k`/`10k`/`35k` activity benchmarks (`F212`) |
| **Risk, Health & Forensics** | Monte Carlo duration/cost simulation, DCMA 14-point schedule quality checks, forensic period diff & Time Impact Analysis (TIA), Earned Value Analysis (EVA) |
| **Automation & Desktop** | 156 `solv.*` CLI/MCP bridge tools (`F173`), local-first Projects workspace, Rust server (`solvarium-server`), and Tauri 2 desktop shell (`solvarium-desktop`) |

## Architecture

| Directory | Purpose |
|---|---|
| `engine-rs/` | Rust workspace (17 core crates + `solvarium-desktop`): `solvarium-core`, `solvarium-cpm`, `solvarium-p6-cpm`, `solvarium-xer`, `solvarium-sprj`, `solvarium-airl`, `solvarium-rcpsp`, `solvarium-opt`, `solvarium-fields`, `solvarium-fuse`, `solvarium-xlg`, `solvarium-field`, `solvarium-rule-priority`, `solvarium-wasm`, `solvarium-cli`, `solvarium-cli-pty`, `solvarium-server` |
| `app/` | Vite + React 18 frontend, JavaScript engine reference & WASM bridge (`engineApi`), I/O parsers, analysis modules, and test suites (`app/scripts/`) |
| `server/` | Server bridge, MCP/CLI handlers, and runtime helpers |
| `deploy/` | Docker, Caddy, and VPS deployment templates (see [docs/ops/DEPLOY.md](docs/ops/DEPLOY.md)) |
| `docs/` | Architecture, test map, requirements, design specifications, and release guides |

## Quick Start

### Prerequisites

- **Node.js 24** (pinned in `.nvmrc`)
- **Rust 1.99+** (pinned in `engine-rs/Cargo.toml`, required for Rust/WASM engine builds and tests)

### Clone & Run Locally

```bash
git clone https://github.com/yravg/Solvarium.git
cd Solvarium/app
nvm use
npm ci
npm run dev      # http://localhost:33033
```

Windows users can also double-click `start.bat` (and `stop.bat` to stop the local server).

### Build & Verify

```bash
# Production frontend build (outputs to app/dist/)
cd app
npm run build

# Rules, typecheck, design tokens, and clean-room demo verification
npm run test:rules
npm run typecheck
npm run test:design-tokens
npm run test:clean-room-demos
npm run test:demo-files

# Fast parallel test runner (engine, agent, io, workspace, server, analysis)
npm run test:fast
npm run test:g:engine

# Rust engine workspace tests & clippy
cd ../engine-rs
cargo test --release
cargo clippy --release --all-targets -- -D warnings
```

### Reproducible Benchmarks

```bash
cd app
npm run test:engine          # CPM, AIRL, and RCPSP engine verification
npm run test:industry-demos  # 8 synthetic multi-period industry demo suites (160 schedules)
```

In the running app, open **Projects → Demos** to launch any built-in synthetic demo (such as **Riverside Depot — new build** or **Solvarium Bridge #5**) or open the **F212 Benchmark** view for live `1k` / `10k` / `35k` schedule benchmarks.

## Demo Projects & Private Data Policy

This public repository (`yravg/Solvarium`) follows a strict **clean-room demo-only** policy:

- **Included in `yravg/Solvarium`**: Only Solvarium-authored synthetic schedules, clean-room industry demo generators (`app/src/demos/industry/`, `app/scripts/gen-clean-demos.mjs`), synthetic tutorial files, and public academic PSPLIB RCPSP instances.
- **Excluded from `yravg/Solvarium`**: Real/client project schedules, private data, and official third-party enterprise demo/sample files (such as Oracle Primavera P6 or Spider Project installation demos).
- **Automated Enforcement**: `npm run test:clean-room-demos` (and `npm run test:no-client-codes` when private corpora are mounted) verifies that zero forbidden real-project markers or third-party official demo files are tracked in git.

Real projects and archived official third-party sample corpora live in the companion **private** repository (`yravg/Solvarium-project`) and are mounted locally via environment variables when running private parity or corpus regression suites:

```bash
export SOLVARIUM_PROJECT_DIR=/path/to/Solvarium-project
export SCHEDMATE_LIBRARY_DIR=/path/to/Solvarium-project/projects
```

When these environment variables are unset (for example in public CI or a fresh clone), optional private-corpus assertions skip cleanly while all public unit, engine, and clean-room demo suites run and pass.

## Documentation

- [CONTRIBUTING.md](CONTRIBUTING.md) — development setup, clean-room policy, and PR checklist
- [SECURITY.md](SECURITY.md) — vulnerability reporting and data-privacy safeguards
- [CHANGELOG.md](CHANGELOG.md) — release history and notable changes
- [NOTICE-ai-capabilities.md](NOTICE-ai-capabilities.md) — AI assistant capabilities and boundaries
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — engine, agent, I/O, and store architecture
- [docs/TESTS.md](docs/TESTS.md) — full test suite catalog and runner options
- [docs/RELEASE.md](docs/RELEASE.md) — production build and release checklist

## License

The Solvarium source code is licensed under the [Apache License 2.0](LICENSE). You may use, modify and redistribute it, including commercially, under that licence.

Some Solvarium-specific brand assets are deliberately excluded so that the project can be reused without implying official sponsorship or allowing the Solvarium identity to be copied as a separate product. The name, logos, application icons, mascot and marketing assets are covered by the separate [Solvarium Brand Assets License](LICENSE-BRAND.md).

Third-party software, fonts, provider marks and reference material keep their own licences and notices. See [Third-party notices](THIRD-PARTY-NOTICES.md). Hosted-service and product-specific terms do not reduce the rights granted by the Apache License 2.0 to the source code in this repository.

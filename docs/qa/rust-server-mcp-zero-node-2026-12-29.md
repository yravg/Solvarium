# Rust `solvarium-server` & `solvarium-mcp` Zero-Node Runtime Audit & Verification (2026-12-29)

**Swarm:** Parity Swarm #55 — Stage 2 Wave 4  
**Branch:** `yravg/parity-rust-zero-node-server-mcp` (branched from `origin/main` `9faf3a5d6`, includes PR #278)

## 1. Full Audit of Process Spawns & Node/JS Shell-Outs

### `engine-rs/crates/solvarium-mcp/`
- **Internal Node/JS shell-outs found:** **0**
- `solvarium-mcp` is already 100% pure Rust (`solvarium-core` + `solvarium-analysis`). Only `std::process::id()` is used for temporary snapshot/audit path naming.

### `engine-rs/crates/solvarium-server/`
#### Internal Node/JS Shell-Outs Audited & Eliminated (8 / 8 Replaced with Native Rust)

| # | File | Previous Node/JS Shell-Out | Pure-Rust Replacement |
|---|------|---------------------------|----------------------|
| 1 | `src/routes/engine.rs` | `Command::new(&node_bin)` importing `engine.js`, `store.ts`, `engineJob.js` (broken after PR #278 `.ts` rename), `validate.ts` | Direct in-process `solvarium_cpm::solve_cpm` + `solvarium_airl::airl` + `make_order` with `normalize_project_for_cpm` and topological/reverse-topological `JsValue` key ordering |
| 2 | `src/routes/spider.rs` | `Command::new(&node_bin)` importing `server/spiderDispatch.mjs` | Direct in-process Spider network builder & CPM/floats/drag/cost/duration/analysis/rsc/level/optimise/parity engine backed by `solvarium_p6_cpm::calendar::WorkCalendar` and `solvarium_analysis::parity_spider_project` |
| 3 | `src/routes/mcp.rs` | `Command::new(&node_bin)` importing `app/src/plugins/mcp.ts` (`createMcp`, `mcpCaller`) + `testKit.ts` | Embedded 40-tool catalog (`data/mcp-tools.json`, 28 read-only T0 + 12 T1), native JSON-RPC 2.0 handler (`initialize`, `ping`, `tools/list`, `tools/call`), and in-process `solvarium_cpm::solve_cpm` + `jiff::civil::Date` schedule execution |
| 4 | `src/routes/scripts.rs` | `Command::new(&node_bin)` importing `hostedApi.js` (broken after PR #278 `.ts` rename) | Native Spider-command script parser & hosted session runner (`run_hosted_native`) with role/archived/read-only refusals (`402`/`403`), in-memory FS path guard, and in-process `solvarium_cpm::solve_cpm` |
| 5 | `src/routes/pdf.rs` | `Command::new("node")` importing `server/pdf.mjs` (Playwright wrapper) | Direct headless Chromium discovery (`SCHEDMATE_CHROMIUM`, Playwright browser caches, system paths) + HTML script stripping + strict offline CSP (`default-src 'none'`) + `@page { size: landscape; }` + direct `--headless --print-to-pdf` invocation (501 `pdf-unavailable` if no browser exists) |
| 6 | `src/connectors.rs` | `Command::new(&node_bin)` importing `server/sandbox.mjs` (`node --permission` IPC child) | Bounded pure-Rust async JS-subset interpreter (`sx_lex` / `SxParser` / `SxVm`) with `MAX_SANDBOX_STEPS = 10_000`, wall-clock `RUN_MS` timeout, zero OS/FS/network ambient authority, and direct async `api.context()` / `api.log()` / `api.connector()` hooks |
| 7 | `src/bridge.rs` | `NodeWorker` (`Command::new(&node_bin)`) running `server/bridge/{core,index,mcp,http}.mjs` | In-process `NativeBridgeWorker` backed by `solvarium_bridge::catalog::committed_manifest()` (160 tools, 51 toolsets) + `solvarium_cpm::solve_cpm` for both Streamable HTTP `/mcp` and stdio MCP |
| 8 | `src/bin/solvarium-bridge.rs` | `Command::new(&node_bin)` forwarding CLI subcommands to `server/bridge/solv.mjs` | Native Rust CLI subcommand dispatch (`tools`, `manifest`, `help`, `key`, `serve`, `mcp`) via `solvarium_bridge::catalog::committed_manifest()` |

- **Additional pre-existing parity fix:** `src/challenge.rs` `row_json` field order aligned (`rank` first, matching Node `server/challenge.mjs` byte-for-byte across all 5 challenge parity assertions in `test-server-rs.mjs`).
- **Workspace crate dependencies added to `solvarium-server/Cargo.toml` (0 new external crates):** `solvarium-analysis`, `solvarium-bridge`, `solvarium-io`, `solvarium-p6-cpm`, `solvarium-sprj`, `solvarium-xer`.

#### Remaining Non-Node / External User-Supplied Subprocesses (Documented & Expected)
1. `src/solver_plugins.rs:492` — `Command::new(cmd)`: user-configured external stdio solver plugins.
2. `src/routes/ai.rs:1888` — `scrubbed_cli_command(bin)`: user-installed external AI CLIs (`claude`, `codex`, `gemini`, `hermes`, etc.) during local CLI discovery/invocation.
3. `src/routes/pdf.rs` — direct headless Chromium binary invocation (`--headless --print-to-pdf`), zero Node/Playwright runtime.
4. `src/config.rs:203` — optional `Command::new("git")` commit-hash lookup (graceful fallback if `git` is absent).
5. `src/desktop_update.rs:1039,1047` — Windows `msiexec` / installer launcher for desktop self-update.

Verification grep across `engine-rs/crates/solvarium-server/src/` and `engine-rs/crates/solvarium-mcp/src/`:
`git grep -nE 'SCHEDMATE_NODE_BIN|Command::new\(&node_bin\)|Command::new\("node"\)|--input-type=module'` -> **0 matches**.

## 2. Zero-Node Runtime Proof & Measured Latencies

Test script: `app/scripts/test-parity-rust-zero-node-runtime.mjs`  
Child environment strips every directory containing `node` from `PATH` (`spawnSync('node', ['-v'])` confirmed `ENOENT`) and sets `SCHEDMATE_NODE_BIN=/nonexistent/zero-node-guard/node`.

- **Result:** **19/19 PASS, 0 FAIL**

| Endpoint / Binary Operation (Zero-Node `PATH`) | Measured Latency |
|------------------------------------------------|------------------|
| `GET /health` | 1.85 ms |
| `GET /api/openapi.json` | 0.80 ms |
| `POST /api/orgs/:org/engine/run` (`cpm`, 30 acts) | 1.29 ms |
| `POST /api/orgs/:org/engine/run` (`level`, `LST`) | 0.59 ms |
| `POST /api/orgs/:org/spider/run` (`cpm`) | 0.52 ms |
| `POST /api/orgs/:org/spider/run` (`drag`) | 0.35 ms |
| `POST /api/orgs/:org/mcp` (`tools/call` `sol_cpm_current`) | 0.52 ms |
| `POST /api/orgs/:org/scripts/run` | 0.33 ms |
| `POST /api/orgs/:org/extensions/:key/runs/ping` (Rust sandbox) | 0.56 ms |
| `POST /api/orgs/:org/reports/pdf` (direct Chromium, 14.6 KB `%PDF-`) | 171.62 ms |
| `solvarium-bridge` HTTP `/mcp` `initialize` | 0.42 ms |
| `solvarium-bridge` stdio MCP (4 RPCs, 160 tools) | 8.31 ms |
| `solvarium-mcp` stdio JSON-RPC (8 RPCs, 7 tools) | 85.05 ms |

## 3. Full Verification Gates

- `cd engine-rs && cargo clippy --release --all-targets -- -D warnings`: **PASS (0 warnings, 0 errors)**
- `cd engine-rs && cargo test --release`: **PASS (0 failed across all 22 workspace crates)**
- `node app/scripts/test-parity-rust-zero-node-runtime.mjs`: **19/19 PASS**
- `node app/scripts/test-parity-rust-bridge.mjs`: **68/68 PASS**
- `node app/scripts/test-server-rs.mjs`: **1,518/1,518 steps, 233/233 routes, 0 GAP, 0 failed**
- Aside.app Playwright E2E against compiled zero-Node `solvarium-server --dist app/dist`:
  - `1440×900` (desktop): `scrollWidth=1440 <= innerWidth=1440`, `overflow=false`, `bodyLen=4738`, `btnCount=55`, `overlaps=0`, `pageErrors=0`, `consoleErrors=0`
  - `390×844` (mobile): `scrollWidth=390 <= innerWidth=390`, `overflow=false`, `bodyLen=4135`, `btnCount=5`, `overlaps=0`, `pageErrors=0`, `consoleErrors=0`

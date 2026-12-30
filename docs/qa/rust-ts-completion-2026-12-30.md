# Solvarium Rust & TypeScript Parity Completion Report (2026-12-30)

- **Date:** 2026-12-30
- **Branch:** `yravg/parity-final-verification-report` (branched from `origin/main` @ `6037a756e`, including PR `#290`)
- **Runtime:** Node `v24.24.0`, Rust workspace (`23` crates), `solvarium-wasm` (`19,441,662 B`), 100% Zero-Node pure-Rust `solvarium-server` + `solvarium-mcp`
- **Browser E2E:** Aside.app (`1440×900` & `390×844`)

---

## 1. Final Production Codebase Breakdown

Measured directly on the working tree (excluding `node_modules/`, `dist/`, `target/`, `vendor/`, `app/src/engine/wasm/pkg/`, and `app/scripts/test-*.mjs`):

| Category | Scope | Files | Lines | Bytes | Share of `app/src/` Code | Share of Total Prod Code (Bytes / Lines) |
|---|---|---:|---:|---:|---:|---:|
| **Rust (production)** | `engine-rs/crates/**/*.rs` (excl. `tests/`, `examples/`, `benches/`) across **23 crates** | **507** | **258,624** | **8,703,874** | — | **23.91% B / 38.16% L** |
| **TypeScript / TSX** | `app/src/**/*.{ts,tsx}` | **2,303** | **384,485** | **25,147,748** | **92.83% F / 90.77% B / 91.75% L** | **69.07% B / 56.74% L** |
| **Plain JS / JSX (remaining)** | `app/src/**/*.{js,jsx}` | **178** | **34,559** | **2,558,333** | **7.17% F / 9.23% B / 8.25% L** | **7.03% B / 5.10% L** |
| **Total Production Code** | Rust (prod) + TS/TSX + JS/JSX | **2,988** | **677,668** | **36,409,955** | `2,481` files (`27,706,081 B`) | **100.00% / 100.00%** |
| **Static JSON Data** | `app/src/**/*.json` (`249` files, `8,443,127 B`) + `engine-rs/crates/**/*.json` (`9` files, `612,848 B`) | **258** | **142,600** | **9,055,975** | — | Data assets |
| **Stylesheets (CSS)** | `app/src/**/*.css` | **152** | **23,408** | **1,423,103** | — | UI styling |

*Note:* Including crate integration tests, examples, and benchmarks, `engine-rs/crates/**/*.rs` totals **564 files / 280,611 lines / 9,487,796 bytes** across all **23 workspace crates** (`solvarium-airl`, `solvarium-analysis`, `solvarium-bridge`, `solvarium-cli`, `solvarium-cli-pty`, `solvarium-core`, `solvarium-cpm`, `solvarium-desktop`, `solvarium-field`, `solvarium-fields`, `solvarium-fuse`, `solvarium-io`, `solvarium-mcp`, `solvarium-opt`, `solvarium-p6-cpm`, `solvarium-rcpsp`, `solvarium-rule-priority`, `solvarium-schedgen`, `solvarium-server`, `solvarium-sprj`, `solvarium-wasm`, `solvarium-xer`, `solvarium-xlg`).

### 1.1 Categorized Breakdown of Remaining Plain JS/JSX (`178` files)

| Category | Count | Explanation |
|---|---:|---|
| `SPIDER_CLAIMED_OR_FROZEN` | **20** | Actively claimed by Spider Gantt Item 214 (`yravg/fix-gantt-spider-view`) or frozen (`App.jsx`, `state/projects.js`, `state/io.js`, `views/GanttTab.jsx`, `views/gantt/*`, `views/simple/SimpleGanttTab*`, etc.) |
| `ACU24_CLAIMED` | **1** | Claimed by `acu24` (`app/src/views/analysis/quality/FuseMetrics.jsx`) |
| `BLOCKED_BY_CLAIMED_IMPORTER` | **151** | Plain JS/JSX modules imported via explicit `.js`/`.jsx` specifiers from Spider/`acu24`-claimed files (cannot be renamed until those branches merge) |
| `PERMANENT_EXCEPTION` | **6** | Permanent JS/WASM door or entry-point exceptions (`engineApi.js`, `engine.js`, etc.) |
| `SAFE_UNCLAIMED_REMAINING` | **0** | **100% of safe unclaimed modules migrated** (Phase 47 ratchet `248 -> 178`, `92.83%` TS/TSX, `0` `@ts-ignore` / `@ts-expect-error`) |
| **Total** | **178** | Matches `npm run test:ts-ratchet` (`178 <= 178`) |

---

## 2. Stage 1 & Stage 2 Achievements Summary

| Workstream | Modules Ported & Retired | JS Compute Retired | Parity & Golden Lock Evidence |
|---|---:|---:|---|
| **Stage 1: Analysis & Schedgen Engines** | **164 / 164** | `-3,198 L / -182,035 B` | `162/162` F212 golden hashes, `golden_waves_lock` **15/15 PASS**, `test-engine-wasm` **867/867 PASS** |
| **Stage 2A: Pure-IO Modules** | **68 / 68** | `-2,451 L / -146,083 B` | `golden_io_lock` **30/30 PASS**, `test-parity-rust-io-wasm` **32/32 PASS** |
| **Stage 2B: Agent / Plugins / State / Engine Compute** | **73 / 73** | `-2,287 L / -212,758 B` | `golden_agent_engine_lock` **80/80 PASS**, `test-parity-rust-agent-wasm` **19/19 PASS** |
| **Zero-Node Pure-Rust Runtime** | `0` Node shell-outs in `solvarium-server` & `solvarium-mcp` | Native `solvarium-bridge` + `solvarium-mcp` | `server-rs` **1518/1518 PASS**, `bridge-rs` **35/35 PASS**, `parity-rust-bridge` **68/68 PASS**, `test-parity-rust-zero-node-runtime` **19/19 PASS** |
| **TypeScript Migration (Phases 1–47)** | **2,303** `.ts`/`.tsx` files (`92.83%` of `app/src/`) | `0` safe unclaimed `.js`/`.jsx` left | `npm run typecheck` **0 errors**, `test:ts-ratchet` **178 <= 178**, `0` `@ts-ignore` / `@ts-expect-error` |

---

## 3. Parity Swarm #64 — Final Regression Fixes Verified

| # | Suite(s) | Root Cause | Fix Applied | Proof |
|---|---|---|---|---|
| 1 | `pl3-risk` (`RSK-002`) | `solvarium-core/src/agent_doc_risks.rs` compared `serde_json::Value` directly (`PosInt(35) != Float(35.0)`), causing re-read register rows to emit spurious `patch` diffs. | Added `json_num_eq` numeric comparison in `agent_doc_risks.rs` + unit test. | `test-pl3-risk.mjs` **all passed**; `golden_agent_engine_lock` **80/80** |
| 2 | `ws-c07` & `xer` (`p6xml` round-trip) | `solvarium-xer/src/xer_export.rs::parse_hm_pair` jumped past `)` even on nested calendar parentheses `(0\|\|2()((0\|\|0(s\|08:00\|f\|16:00)())))`, dropping all `<WorkTime>` shifts and making every day non-working (`CPM 129 -> 328`). | Only advance past `)` on matched shift pairs in `parse_hm_pair` + unit test. | `test-ws-c07.mjs` **399/399**, `test-xer.mjs` **168/168**, `test-xer-export.mjs` **OK**, `golden_io_lock` **30/30**, `test-parity-rust-io-wasm.mjs` **32/32** |
| 3 | `planner-checks` | `solvarium-core/src/agent_planner_checks.rs::is_mob` looped `0..=b.len().saturating_sub(nb.len())`, causing an out-of-bounds slice panic (`slice_index_fail`) in WASM on short activity names (`len < 7`). | Guarded `if b.len() < nb.len() { continue; }`. | `test-planner-checks.mjs` **all pass** |
| 4 | `claims-chat` | `solvarium-core/src/agent_claims.rs` parsed `"7 d"` / `"5 d"` with `.parse::<f64>()` (failing on trailing `" d"` -> `0.0`), misclassifying shortened durations as `"duration lengthened"`. | Added leading-number float parser matching JS `parseFloat`. | `test-claims-chat.mjs` **PASS** |
| 5 | `ws-c03` | `solvarium-core/src/agent_core.rs::next_activity_id` initialized `max_n = 0` instead of `acts.len() as u64`, returning `A1` instead of `A3` for `['A', 'B']`. | Initialized `max_n = acts.len() as u64`. | `test-ws-c03.mjs` **PASS** |
| 6 | `cpm-incremental` | `app/src/engine/validate.ts::sanitizeValidateProject` serialized entire `project.calendars` lookup arrays and the entire 5,001-activity `cpm` object to WASM JSON on every edit (`614.9 ms` > `150 ms` gate). | Slimmed payload to the exact fields `validate.rs` reads (`workList` non-empty flag, `cpm: { ok, makespan }`, minimal activity/resource fields). | `test-cpm-incremental.mjs` **PASS** (within `150 ms` PRD gate) |
| 7 | `system-one` | `app/src/agent/systemOne.ts` `choiceQ` & `systemOneRequest` returned `serde_json` alphabetical `BTreeMap` keys, reordering `none_of_these` out of first position. | Preserved input `criteria` and `questions` key order after WASM validation. | `test-system-one.mjs` **all passed** |
| 8 | `plg-schema` | 9 stale `.js` module paths in `app/src/plugins/schema.json` after Phase 47 TS migration (`valueFunction.js`, `projectProps.js`, `reportsMenu.js`, `agent.js`). | Updated all 9 paths to `.ts`. | `test-plg-schema.mjs` **516/517** (sole remaining failure is Spider-claimed `state/ganttLayouts.ts`) |
| 9 | 12 unclaimed `app/scripts/test-*.mjs` suites | Stale `.js` regexes from Phase 47 (`generative`, `pl2-wire`, `pl2-optim`, `whatsnew`, `parse-gate`), `agentWasmBridge` import check (`agent-crew`), WASM key-order/clone equality (`solvamods`, `pl2-reports`), SSR WASM init (`whatif-value-studio`), and retired-JS `engineApi.flag = false` checks (`rcpsp-rl`, `solve-auto`, `rust-analysis-parity`, `parity-msp-progress`). | Updated all 12 test scripts cleanly without weakening assertions. | **12 / 12 PASS** |

---

## 4. Full 846-Suite `npm run test:fast` Results

Executed `node app/scripts/run-tests.mjs -j 6 --json` under Node `v24.24.0` after fresh `build-engine-wasm.mjs`, `npm run build`, and `cargo build --release -p solvarium-server -p solvarium-mcp`:

- **Total suites:** `846`
- **Passed:** **`834 / 846` (98.58%)**
- **Unclaimed / non-Spider / non-frozen pass rate:** **`834 / 834` (100.00%)**
- **Wall time:** `178.6 s` (`-j 6`)
- **Remaining `12` failures (100% Spider-claimed or frozen — untouched per exclusion rules):**
  1. `projects`, `xlg-demos`, `aside-write` (3) — Spider-claimed `app/src/state/projects.js` imports stale `../projects/store.js`
  2. `p3-defects-129`, `plg-engine-app`, `plg-handcalc`, `msp-fields` (4) — Spider-claimed `app/src/state/io.js` imports stale `../projects/role.js`
  3. `plg-schema` (1) — `516/517` pass; sole remaining failure is Spider-claimed `app/src/state/ganttLayouts.ts` importing `../projects/account.js`
  4. `dashboard-panes` (1) — Excluded/frozen `app/scripts/test-dashboard-panes.mjs` (+ `state/ganttLayouts.ts`)
  5. `deploy` (1) — Spider-claimed `app/scripts/test-deploy.mjs` (`lady214deploy`)
  6. `plan-ui` (1) — Spider-claimed `app/scripts/test-plan-ui.mjs` (`lady214limits`)
  7. `shell` (1) — Frozen `app/src/App.tsx` (`838` lines > `800`-line structural cap)

---

## 5. Pre-v1.5.0 Zero-Node Readiness & Aside.app E2E (`test-v150-readiness-e2e.mjs`)

| Check | Result | Measured Evidence |
|---|---|---|
| Static installer / Tauri / updater configs | **PASS** | All checks across `install.sh`, `install.ps1`, `solvarium-ctl.sh`, `solvarium.iss`, `build-dmg.sh`, `release-web.yml`, `desktop.yml`, `tauri.conf.json` passed |
| Staged pure-Rust `solvarium-server` (`/healthz`, `/demo`, `.wasm`) | **PASS** | `/healthz=200`, `/demo=200`, `/assets/solvarium_wasm_bg-HI2gFH74.wasm=200` (`19,441,662 B`) |
| Offline `/docs/` | **PASS** | **128 / 128** HTML pages HTTP `200` |
| Staged `solvarium-mcp` stdio JSON-RPC | **PASS** | `solvarium-mcp 0.1.0`, `protocolVersion: "2024-11-05"`, `toolCount: 7`, `get_schedule_health` (`DCMA-14`), `list_activities` (`2`) |
| Aside.app E2E `1440×900` (`/demo#tab=gantt` + F9) | **PASS** | `wasmLoaded=true`, `f9Triggered=true`, `rootChars=4565`, `svgCount=185`, `scrollW=1440/innerW=1440` (`0` overflow), `0` overlaps (`36` controls), `0` console/page errors |
| Aside.app E2E `390×844` (`/demo#tab=gantt` + F9) | **PASS** | `wasmLoaded=true`, `f9Triggered=true`, `rootChars=3071`, `svgCount=191`, `scrollW=390/innerW=390` (`0` overflow), `0` overlaps (`23` controls), `0` console/page errors |
| Clean `SIGTERM` shutdown | **PASS** | `exit={code:0, signal:null}`, `orphan=false`, temp bundle removed |

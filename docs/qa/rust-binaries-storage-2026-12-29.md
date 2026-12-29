# Track 18 QA · Rust binaries, browser and Storage

Verified on 29 December 2026, Asia/Jakarta. Tests used synthetic schedules and temporary local databases. The build ran on arm64 macOS with Node 24.24.0.

| Check | Result |
| --- | --- |
| Release build | Compiled `solvarium-server`, `solvarium-mcp`, `solvarium-bridge` and `solvarium-bridge-cli`. Generated browser WASM using the matching wasm-bindgen version. |
| Native Rust gates | Formatting and release Clippy passed. Release tests returned 418 passed and zero failed. Both opt-in measurement benchmarks also passed in an explicit `--ignored` run. |
| Strict Node/Rust server parity | 1,518/1,518 compared steps across 233 routes, zero GAP and zero failures. |
| Static-server parity | 63/63. |
| MCP desktop and updater | 29/29 MCP checks and 50/50 updater checks. Stdio initialized as `solvarium-mcp`. Read-only blocked propose and apply. Propose-only returned a dry-run diff and preserved duration 6. Apply changed it to 9 and saved a pre-edit backup with duration 6. |
| Bridge E2E | 35/35, including seven identical Node/Rust stdio JSON-RPC lines. |
| WASM suite | 867/867 including 68 CPM golden cases, 16 fuzz schedules and 33,255 search steps. Two optional owner-export subsets had no configured private fixtures. |
| Public landing E2E | 59/59 in Aside. Two returns to `/demo` preserved a clean start, with a Restore affordance and no leaked calculation or layout state. |
| Direct Rust-server smoke | Across 1440×900 and 390×844, `/healthz` and `/docs/` returned 200. Riverside F9 reported `P6 minute CPM [wasm]` and downloaded WASM as `application/wasm`. At each viewport, 33 measured demo and calculation controls had zero overlap. Document horizontal overflow, console errors and page errors were zero. F46 exposed the tooltip and saved the primary baseline slot across reload. |
| Storage and persistence | 9/9 named suites, including 299 C08 and 26 journal checks. Session keys reappeared only in the same tab, no hosted secret entered browser storage, the oldest inactive tab was evicted, and saved project/source content survived reload. Five built-app recovery journeys passed at both viewports. |
| PostgreSQL 16.16 | 22 Node suites, 1,380 checks, plus all 9 Rust/Node parity comparisons. Both PostgreSQL entry points received a disposable database URL and real PostgreSQL client tools. |
| Build and frontend gates | Vite build, typecheck, TS ratchet, design tokens, rules and dead-code checks passed on the branch rebased on `3f06f847d`. The ratchet found zero `@ts-ignore` directives. Vite retained mixed-import and chunk-size warnings. |

## Repairs and measured recovery

- The F46 Baseline Slot control lacked the localized tip used by the window host. The English and Indonesian entries restored the C08 check. The Aside regression creates a baseline, assigns its primary slot, checks the rendered `title` and `data-tip`, and verifies persistence after a real save and reload.
- The compiled WASM parity test compared snapshots that had different dates. It now obtains the current snapshots from the same project snapshot API used for baselines. Its date, action and value assertions pass with real WASM loaded.
- The hosted route catalog omitted the persisted client-link revocation endpoint. The catalog now documents the route, the existing planner access requirement and the already implemented response codes. Routes match the registered endpoints on SQLite and PostgreSQL.
- Multiple gates referenced files that had moved from JavaScript to TypeScript. Updated the contract agreement, project setup, agent, reporting, scheduling, NFR, plugin schema, C04, C09, XLG and shell-map checks to use the current source paths and source shapes.
- The DSV workbook suite hung in V8 shutdown after printing 34 passed assertions. It now sets the exit code and finishes naturally. Four concurrent reruns exited successfully.

## Full fast gate

The initial full run on `7950c1370` completed at **786/820 suites passed**. The intermediate full run on the branch rebased on `cd94aac0c` completed at **797/820**, including a DSV result recorded as failed after terminating its hung Node process. The release-candidate run at `d4e094210` completed at **803/820**, with **17 failed**. All named binary-dependent suites completed with exit code zero. Both PostgreSQL entry points ran against the disposable database during the final fast run. Platform- and fixture-dependent cases still reported skips, including the Windows installer test and private scheduling corpora.

| Remaining failures | Observed blocking condition |
| --- | --- |
| `engine-rs` | Seven checked-in goldens differ from the current JS oracle. |
| `analysis-i18n`, `help-i18n` | Glossary drift in `learn.l3.s1.body` across ten draft locales after the planner-help merge. |
| `contract`, `pl4-io-server`, `security`, `surface`, `ws-planlab`, `safe`, `did-update` | Source guards and evidence paths disagree with the current modules. For example, the contract guard counts risk-register helpers as EoT writers, and the security suite references a migrated `charts.js` path. |
| `jsx-literals`, `css-raw-ratchet` | UI guard baselines disagree with the current source. |
| `grid-undo-modal`, `plg-sandbox`, `delay-events`, `claims-chat`, `ops-pack4` | Remaining browser or workflow assertion failures. Preserve their assertions and reproduce each against its owning workflow. |

The initial golden comparison flagged seven files across Fuse and XLG. A scratch regeneration showed semantic differences, including XLG values and typed fields. The committed golden files remain the verification baseline until JS and Rust outputs are reconciled. Toolchain symbol stripping also reported a missing LLVM dynamic library. The release build produced runnable binaries.

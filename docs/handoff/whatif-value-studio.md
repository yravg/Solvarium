# Handoff: What-If Value Studio & MCP (`feat/whatif-value-studio`)

- **Date**: 2026-12-19
- **Worktree**: `/Users/ricodmarlon/orca/workspaces/yravgSolvarium/sdpm-whatif-mcp`
- **Base commit**: `1e3285399` (no commits, pushes, rebases, or dependency installs performed, per brief)
- **Boundary check**: `app/src/analysis/value/valueFunction.js`, `app/src/workspace/windows/F222Window.jsx`, sibling worktrees (`sdpm-rl`, `sdpm-rl-engine`), and the main checkout were not edited.

## Per-SDV Status

| Requirement | Status | Files Changed | Summary & Evidence |
|---|---|---|---|
| **SDV-15** Multi-scenario Value Comparison & 6-Bar Additive Waterfall | **passed** | `app/src/workspace/windows/F80Window.jsx`, `app/src/views/simple/SimpleCompare.jsx`, `app/src/i18n/ws/pls.json`, `app/src/i18n/ws/simple.json` | In **F80 Scenarios** (`data-testid="f80-value-studio"`, `f80-value-table`, and `f80-compare`) and **F208 Now-vs-Levelled** (`SimpleCompare.jsx`, `data-testid="f208-value-studio"`, `f208-value-table`), when 2+ plans exist, renders `E[V]`, `ΔV`, `P(target)` and `Buffer %` columns anchored to fixed baseline/target plus the expandable 6-bar additive value waterfall (`f80-waterfall-toggle` / `f80-value-waterfall`, `f208-waterfall-toggle` / `f208-value-waterfall`) via `diffProjectValue`. Single-plan state (`f80-none`, `simple-compare-none`) continues to render cleanly. |
| **SDV-16** F192 Optimize Value/SDPM Axes, Colour Selector & Pareto Frontier | **passed** | `app/src/analysis/optimize/solutionSet.js`, `app/src/analysis/optimize/solutionMetrics.js`, `app/src/workspace/windows/F192Window.jsx`, `app/src/workspace/windows/F192Chart.jsx`, `app/src/workspace/windows/F192.css`, `app/src/i18n/ws/optimize.js`, `app/scripts/test-optimize-screen.mjs` | Added `Expected Project Value E[V] ($)` (`expectedValue`), `SDPM Success Probability (%)` (`sdpmSuccessProb`), and `Total pDRAG (d)` (`totalPDrag`) as selectable X, Y, and Colour (`f192-ax-color`) axes. Added `axisDirection` and `paretoOptimal(recs, xKey, yKey)` to mark Pareto-optimal dots (`data-pareto="1"`, `.opt-pareto-ring`), draw the dashed Pareto frontier (`f192-pareto-line`), display `f192-pareto-chip`, and surface Pareto badge (`f192-pop-pareto`) + VBP KPIs in `Popover`. CSS uses house tokens only (`test:css-raw-ratchet` green). |
| **SDV-17** `Why ΔV?` Branch Attribution View | **passed** | `app/src/workspace/windows/F80Window.jsx`, `app/src/views/simple/SimpleCompare.jsx`, `app/src/i18n/ws/pls.json`, `app/src/i18n/ws/simple.json` | Added `Why ΔV?` top-5 value driver attribution (`attributeValueDelta`) with `ΔDRAG`, `ΔCI`, `ΔpDRAG`, and `ΔV` columns between any two branches in F80 (`f80-why-base`, `f80-why-alt`, `f80-why-dv`) and between `Now` and `Levelled` in F208 (`f208-why-toggle`, `f208-why-dv`). |
| **SDV-19** U04 Right-Inspector Quick VBP Card (+ `ValuePDrag.jsx` cleanup) | **passed** | `app/src/workspace/shell/InspectorDock.jsx`, `app/src/workspace/shell/InspectorBody.jsx`, `app/src/workspace/p6bp/ValuePDrag.jsx`, `app/src/i18n/ws/dock.json`, `app/src/i18n/ws/p6bp4.json` | Added `QuickVbpBody` (`data-testid="u04-vbp-card"`, `data-feature="SDV19"`) across docked classic U04 (`DockProps`), New UI S03 Inspector (`NewUiInspectorProps`), and floating `U04Window` (`Props`), displaying `ΔV = pDRAG × Vd` (`u04-vbp-dv`), `CI` (`u04-vbp-ci`), activity buffer in hours (`u04-vbp-buf`), and 1-click non-mutating `Propose -1d Acceleration` preview (`u04-propose-accel` -> `u04-accel-preview`). Also localized all 8 hardcoded JSX literals in `ValuePDrag.jsx` (`0` remaining) and converted its buffer display to hours. |
| **SDV-23** Deterministic MCP/CLI Value & SDPM Tools | **passed** | `server/bridge/value.mjs`, `server/bridge/index.mjs`, `server/bridge/core.mjs`, `bridge.manifest.json`, `app/src/plugins/schema.js`, `app/src/plugins/host.js`, `app/scripts/test-bridge.mjs`, `app/scripts/test-mcp-readonly.mjs` | Implemented deterministic bridge/CLI/MCP tools `solv.value.evaluate`, `solv.value.pdrag`, `solv.value.whatif_rank`, and `solv.sdpm.fever_status` with strict JSON Schema input/output validation, seeded PRNG repeatability, Stage 1 `SOLAR_VBP_GOLDEN` ($1.75M vs $0.25M) parity, and propose-only / `--dry-run` enforcement (`dryRun: true` default; source project never mutated). Also wired in-app plugin/MCP methods `sol.value.evaluate`, `sol.value.pdrag`, `sol.value.whatifRank`, and `sol.sdpm.feverStatus` (`sol_value_*`, `sol_sdpm_feverStatus`). Updated `bridge.manifest.json` via `node server/bridge/solv.mjs manifest --write`. |

## Commands Run & Results

All commands executed under Node `v24.24.0`:

1. `node app/scripts/test-whatif-value-studio.mjs` -> **PASS** (`47 passed, 0 failed` — failed `40/47` in TDD red phase prior to implementation)
2. `npm --prefix app run test:optimize-screen` -> **PASS** (`all passed`)
3. `npm --prefix app run test:ws-pls` -> **PASS** (`OK 86 checks`)
4. `npm --prefix app run test:p6bp-4` -> **PASS** (`test-p6bp-4: 37 checks`)
5. `npm --prefix app run test:plg-schema` -> **PASS** (`512 passed, 0 failed`)
6. `npm --prefix app run test:mcp-readonly` -> **PASS** (`19 passed, 0 failed` — workspace hash unchanged across all read-only tools including `solv.value.evaluate`, `solv.value.pdrag`, `solv.sdpm.fever_status`)
7. `npm --prefix app run test:mcp-confirm` -> **PASS** (`29 passed, 0 failed`)
8. `npm --prefix app run test:bridge-catalog` -> **PASS** (`60 passed, 0 failed`)
9. `npm --prefix app run test:mcp` -> **PASS** (`84 pass, 0 fail`)
10. `npm --prefix app run test:bridge` -> **PASS** (`95 passed, 0 failed`)
11. `node app/scripts/test-value-function.mjs` -> **PASS** (`Solar VBP Golden ($1.75M/$250k), exact 6-bar waterfall, deterministic MC, rcpsp-rl opt, and 6-stage SDPM verified`)
12. `npm --prefix app run test:rules` -> **PASS** (`25365 <= 26091` comment lines, `44 <= 44` analysis clocks, `0` engine clocks, `engine.js` diff check clean)
13. `npm --prefix app run test:css-raw-ratchet` -> **PASS** (`all passed`)
14. `npm --prefix app run test:safe` -> **PASS** (`all passed`, `178/178` empty catch, `24/24` `.catch(() => {})`)
15. `npm --prefix app run test:locale-parity` -> **PASS** (`81 passed, 0 failed`)
16. `node app/scripts/test-i18n-parity-rows.mjs` -> **PASS** (`25 passed, 0 failed`)
17. `npm --prefix app run test:fid-lock` -> **PASS** (`199 F numbers locked, highest F222 — fid lock: all passed`)
18. `npm --prefix app run test:jsx-literals` -> **0 new JSX literals in all owned files** (`ValuePDrag.jsx` reduced from 8 fresh literals to `0`; `0` stale baseline entries; the only remaining fresh literals in the worktree are in `workspace/windows/F222Window.jsx`, owned by the sibling lane)
19. `npm --prefix app run build` -> **PASS** (`exit 0`, Vite production bundle built in `16.34s` + `postbuild` 126 docs pages)

## Notes for Merge Lead & Anything Not Done

1. **`app/src/analysis/value/valueFunction.js` observations (not edited per brief)**:
   - **Line 62 (`hydrateValueSpec`)**: still reads `project.ext.F215` (collision noted in review item 1). Every caller added in this lane passes `(project?.ext?.F222) || {}` through `specOverrides` so `F222` configuration takes effect immediately; once the `F222` owner updates line 62 from `F215` to `F222`, both paths will align.
   - **Line 318 (`attributeValueDelta(project, basePlan, altPlan, specOverrides)`)**: takes a single `project` parameter and computes `computeDragTable(project, { mode: 'cpm' })` once on `project`. When two branches differ in resource-levelled float (`TF`), `ΔCI` / `ΔpDRAG` / `ΔV` reflect the float shift accurately; if a forked scenario edits activity durations directly, supporting an optional `altProject` parameter in `attributeValueDelta` would also capture raw duration-driven `ΔDRAG` shifts.
2. **Sibling-owned `F222Window.jsx` JSX literals**:
   - `npm --prefix app run test:jsx-literals` still flags `workspace/windows/F222Window.jsx` (owned by the sibling lane, untouched here). Every `.jsx` file owned or touched in this lane (`F80Window.jsx`, `SimpleCompare.jsx`, `F192Window.jsx`, `F192Chart.jsx`, `F192Compare.jsx`, `U04Window.jsx`, `InspectorDock.jsx`, `InspectorBody.jsx`, `ValuePDrag.jsx`) has `0` fresh JSX literals and `0` stale baseline entries.
3. **Browser UI smoke (`Playwright`)**:
   - Headless Chromium binary is not installed in the worker cache and installing binaries/packages is disallowed by the brief; UI rendering across all new states (1-plan vs 2+-plan F80/F208, F192 VBP axes/colour/Pareto, U04 quick VBP card & `-1d` non-mutating preview, `ValuePDrag`) is covered via `esbuild` + `react-dom/server` (`renderToStaticMarkup`) in `app/scripts/test-whatif-value-studio.mjs`.

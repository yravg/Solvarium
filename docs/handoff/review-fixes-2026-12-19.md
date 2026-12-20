# Review Fixes Proof: `sdpm-rl` (`F222` Value-Based Planning & SDPM, 2026-12-19)

- **Worktree:** `/Users/ricodmarlon/orca/workspaces/yravgSolvarium/sdpm-rl` (`feat/rcpsp-rl-value-sdpm`)
- **Dispatch Brief:** `docs/handoff/dispatch-brief-sdpm-rl.md`
- **Review Addressed:** `docs/handoff/review-2026-12-19-f222-sdpm-rl.md`
- **Node Runtime:** `v24.24.0` (`/Users/ricodmarlon/.nvm/versions/node/v24.24.0/bin/node`)
- **Isolation Check:** Only allowed files inside `/Users/ricodmarlon/orca/workspaces/yravgSolvarium/sdpm-rl` were modified or created. Sibling worktrees (`sdpm-rl-engine`, `sdpm-whatif-mcp`) and the main checkout (`/Users/ricodmarlon/Developer/github/yravg/Solvarium`) were never touched. No `git commit`, `push`, `rebase`, deletion, or package installation was executed.

---

## 1. Ordered Items (`A`..`N`) Status

| Item | Status | Summary of Fix & Files |
|---|---|---|
| **A. Ext key (`ext.F222` only + `.slv` round-trip)** | **done** | `app/src/analysis/value/valueFunction.js` reads `project.ext.F222` (and `project.extensions.F222`) exclusively (`0` `F215` references). Added `ext.F222` hydration and lossless `.slv` (`SLV1` via `exportSlv` / `importSlv`) round-trip assertions in `app/scripts/test-value-function.mjs`. |
| **B. Grounded economics (`F73` / `F189` / `dayCost` / assumption flags)** | **done** | Removed all silent invented dollar defaults (`$12.5M`, `cost * 1.18`, `$250k`, `$18k`, `$35k`, `$8.2M`, `$6.9M`, `baseline * 1.15` default `targetWd`). `hydrateValueSpec` hydrates from `ext.F222`, `F73`, `F189`, `F63.fixed`, `project.dayCost`, `project.penaltyPerDay`, activity/resource direct costs, and user `valuePerDay`, defaulting unconfigured economics to `0` and flagging `isAssumed: true` + `assumptions` + `sources` (rendered as an explicit assumption banner in `F222Window.jsx`). |
| **C. Real CI & DRAG (`computeDragTable` + `mc.js` `simulate`)** | **done** | Deleted fake fallback DRAG (`Math.min(dur, makespan)`) and heuristic CI (`0.85` / `Math.exp(...)`). DRAG comes strictly from `computeDragTable` (`0` when absent); CI comes from `mc.js` `simulate` (`mcRes.crit`, fed by `risk`/`F24`/`F31`/`F60` or activity 3-point inputs) when available, else deterministic CPM criticality (`1` / `0`) marked `ciEstimated: true`. Added un-injected golden DAG test without `dragMap`/`ciMap`. |
| **D. `optimizeValue` (`auditSchedule`, no fake `B3_SecondShift` or `$12k`)** | **done** | `optimizeValue` calls `auditSchedule` on every branch (`solveFeasiblePlan`) and sets `audit.ok` strictly from `0` precedence/capacity violations. Deleted fabricated `B3_SecondShift` and hardcoded `extraDirectCost: 12000` (`0` on `B2_RcpspRl`/`B3_Airl_LFT`, derived `crashCostPerDay * maxCut` on `B1_CrashTopPDrag`). |
| **E. Fever chart from real update history (5-point Corridor test)** | **done** | Removed hardcoded `BL`/`U1`/`U2`/`U3` multipliers. `buildFeverPoints` evaluates real update periods (`versions` / `updateHistory` / `F63.trends` / `F222.history`, plus cutoff loader in `F222Window.jsx`) and falls back to 1 current point when no history exists. Added 5-point `Corridor 5-Update Series` (`corridor_1..5.json`) test (`dataDate = 0, 58, 115, 171, 221`, `makespanWd = 303, 307, 318, 327, 333`) + 1-point no-history test. |
| **F. Stage 2 Lock (`fixTargets` / `criticalSchedule` / `F63` / `F209` / `F189` / Undo)** | **done** | Implemented `lockSdpmTargets` in `valueFunction.js` and wired `F222Window.jsx` Stage 2 Lock through `api.commit(..., 'Lock SDPM Targets & Vd')` so locking runs `fixTargets`, backward `criticalSchedule`, `addBaselineCopy` + `assignBaselineSlot` (`F209`), `F63` `fixed`/`trends` sync, `F189` milestone/LD binding, stamps `provenance`, and supports 1-step `api.undo()`. |
| **G. `SDV-21` Fork as What-If (`F80` scenario + `whatif_branch` Apply)** | **done** | Created `app/src/views/simple/simpleProposalOps.js` (`forkProposalToF80Scenario` + `applySpecialProposalPlan`) and wired `SimpleWorkbench.jsx`. Forking creates a real named `F80` scenario (`scenarioMeta` + `app.saveScenarios()`) with identical dates and `E[V]` while leaving `app.project` untouched; `handleApplyProposal` handles `whatif_branch` and `sdpm_targets` with 1-step Undo. |
| **H. `SDV-20` Proposal-own 4-metric value strip + handover routing** | **done** | Added `computeProposalValueMeta` computing each proposal's own `deltaFinishWd`, `deltaEV`, `deltaPTarget`, and `deltaBufferPct` in `simplePlaybooks.js` and rendered all four in `SimpleChatPane.jsx` (`simpleLabels.js`). Also moved `handover|closeout|entitlement|dossier` ahead of `npv|value|sdpm` in `answerOfflineQuestion`. |
| **I. `SDV-12` Milestone click drill-down + tightened regex** | **done** | Tightened `MILESTONE_NAME_RE` (word-bounded, dropping bare `mc`) and added interactive milestone selection in `F222Window.jsx` Stage 5 displaying driving `pDRAG` predecessors, buffer hours, and dollar exposure (`valueAtStake + ldExposure`). |
| **J. `SDV-14` Stage rail persistence (`api.prefs`) + `F160` log + dynamic badges** | **done** | Persisted active stage per project via `api.prefs('F222')` (`stage:<projKey>`), logged stage changes to `F160` via `createAuditLog().append({ action: 'edit', ... })`, and replaced hardcoded `'ok'` badges on Stages 1 and 6 with dynamic gate logic. |
| **K. `zTarget` `0.95 -> 1.645` (`invNorm`) + `A20` golden + `resolvePlan`** | **done** | Implemented Acklam rational inverse-normal `invNorm` (`round3(invNorm(0.95)) === 1.645`), verified `A20` at `q=70%` reproduces `23.05 wd` target and `4.05 wd` reserve, and fixed `resolvePlan` to return `ok: false` when `solveCPM` fails. |
| **L. Memoize `F222Window` so `solveRcpspRlJs` does not re-run per render** | **done** | Stabilized `savedExt` via `extKey = JSON.stringify(rawExt)` and memoized `rlOut = useMemo(..., [project])` separately so projection/stage/input renders reuse `rlOut` without re-solving 96 RL schedules. |
| **M. Move all 40 new JSX literals into EN + ID i18n keys** | **done** | Added 82 paired `ws.vbp.*` keys in `app/src/i18n/en.js` and `app/src/i18n/id.js`, localized `F222Window.jsx`, and replaced only hard-coded strings with `tr('ws.vbp.*')` in `app/src/workspace/p6bp/ValuePDrag.jsx` (behaviour untouched). `test:jsx-literals` passes with `0` new literals. |
| **N. Update PRD + handoff honestly (`F222` + `SDV-01..24` status table)** | **done** | Updated `docs/requirements/sdpm-value-planning.prd.md` and `docs/handoff/sdpm-value-planning.md` (`0` `F215` references) with an honest per-`SDV-01..24` status table (**17 passed · 4 partial · 3 missing**, keeping sibling-owned `SDV-15`, `SDV-16`, `SDV-19`, `SDV-23` as `partial`/`missing`). |

---

## 2. Files Touched (All Within Brief Allowlist)

- `app/src/analysis/value/valueFunction.js` (`797` lines)
- `app/src/workspace/windows/F222Window.jsx` (`623` lines)
- `app/src/workspace/p6bp/ValuePDrag.jsx` (`95` lines — i18n string replacements only)
- `app/src/i18n/en.js` (`101` lines)
- `app/src/i18n/id.js` (`101` lines)
- `app/src/agent/simplePlaybooks.js` (`334` lines)
- `app/src/views/simple/simpleProposalOps.js` (`174` lines, new file under `app/src/views/simple/*`)
- `app/src/views/simple/SimpleChatPane.jsx` (`150` lines)
- `app/src/views/simple/SimpleWorkbench.jsx` (`885` lines)
- `app/src/views/simple/simpleLabels.js` (`301` lines)
- `app/scripts/test-value-function.mjs` (`507` lines, `153` assertions)
- `docs/requirements/sdpm-value-planning.prd.md`
- `docs/handoff/sdpm-value-planning.md`
- `docs/handoff/review-fixes-2026-12-19.md` (this file)

---

## 3. Exact Command Output Proof

### 3.1 `node app/scripts/test-value-function.mjs`
```text
PASS test-value-function.mjs: all 153 assertions passed (ext.F222 + SLV1, grounded F73/F189, real DRAG & mc.js CI, auditSchedule optimizeValue, 5-point Corridor fever, Stage 2 lock + Undo, SDV-20/21 F80 fork, SDV-12/14, invNorm 1.645 & A20 23.05/4.05).
```

### 3.2 `npm --prefix app run test:jsx-literals`
```text
> airl-scheduling-engine@1.3.0 test:jsx-literals
> node scripts/test-jsx-literals.mjs

PASS  every .jsx file parses
PASS  no new hard-coded JSX text (686 known literals in the baseline)
PASS  baseline has no entry that was fixed or removed (run --update to drop 0)

3 passed, 0 failed
```

### 3.3 `npm --prefix app run test:rules`
```text
> airl-scheduling-engine@1.3.0 test:rules
> node scripts/rules/run-rules.mjs

rules (structural)
  ok  the comment counter sees one added comment line
  ok  the clock counter sees Date.now
  ok  a clock call inside a comment does not count
  ok  comment-lines: commentLines 25403 <= 26091
  ok  analysis-clocks: analysisClocks 44 <= 44
  ok  engine-clocks: Math.random or Date.now in src/engine (0)
  ok  engine-no-react: no react/react-dom import in src/engine
  ok  analysis-no-react: no react/react-dom import in src/analysis
  ok  whatsnew decide rejects a feat with no New tab entry
  ok  Evidence is required only on main
  ok  commit-msg still runs the client-code check
  ok  commit-msg still runs the New tab check
  ok  commit-msg requires Evidence on main
  ok  feature map is current
  ok  engine.js has no unsanctioned diff against HEAD
  ok  model-dates exit 0
  skip guard-dead (suite guard, run with --all; the fast gate also runs it on its own)
  skip guard-ids (suite guard, run with --all; the fast gate also runs it on its own)
  skip guard-agent-ratchet (suite guard, run with --all; the fast gate also runs it on its own)
  ok  features-registry: docs/registry/features.json exists
  ok  commit-msg-hook: tools/hooks/commit-msg exists

rules passed (25403 comment lines, 44 analysis clocks)
```

### 3.4 `npm --prefix app run test:locale-parity`
```text
> airl-scheduling-engine@1.3.0 test:locale-parity
> node scripts/test-locale-parity.mjs

PASS  twelve locales (en id zh-CN ja hi es ar fr bn pt ru ur)
...
PASS  every locale reads back its own formatted number

81 passed, 0 failed
```

### 3.5 `npm --prefix app run test:fid-lock`
```text
> airl-scheduling-engine@1.3.0 test:fid-lock
> node scripts/test-fid-lock.mjs

PASS  no locked F number disappeared
PASS  no locked F number names a different screen
PASS  no new F number fills a gap below F222
PASS  every F number in use is locked
PASS  F204 is the Feedback inbox
199 F numbers locked, highest F222
fid lock: all passed
```

### 3.6 `npm --prefix app run test:simple-mode`
```text
> airl-scheduling-engine@1.3.0 test:simple-mode
> node scripts/test-simple-mode.mjs

...
all 53 passed
```

### 3.7 `npm --prefix app run test:simple-workbench` vs `node app/scripts/test-simple-workbench.mjs`
`app/package.json` has no `"test:simple-workbench"` entry in `"scripts"`, and `app/package.json` is outside the brief's allowed file list, so `npm --prefix app run test:simple-workbench` reports `Missing script: "test:simple-workbench"`. Running the script directly via `node app/scripts/test-simple-workbench.mjs` passes 20/20:
```text
PASS  EPCI demo registered in SIMPLE_DEMOS
PASS  EPCI demo has >= 40 activities (42)
PASS  EPCI demo solves cleanly with CPM
PASS  EPCI demo has real resource overloads (15)
PASS  KPIs compute live activity & critical counts
PASS  KPIs compute live baseline finish & BAC
PASS  3W lookahead returns upcoming activities (4)
PASS  Executive Brief HTML renders live project title
PASS  Lookahead HTML renders
PASS  CSV export contains all activity rows
PASS  XER export emits valid Primavera tables
PASS  6 daily planning playbooks defined
PASS  Offline playbook pb-logic executes deterministically
PASS  Offline playbook pb-level executes deterministically
PASS  Offline playbook pb-prog executes deterministically
PASS  Offline playbook pb-tia executes deterministically
PASS  Offline playbook pb-brief executes deterministically
PASS  Offline playbook pb-bl executes deterministically
PASS  TIA playbook produces structured +10d applyPlan
PASS  Free-text offline Q&A resolves deterministically
simple-workbench: 20 passed, 0 failed
```

### 3.8 `npm --prefix app run build` & Sandbox Symlink Note
In the worker sandbox, `app/node_modules/@yravg/extensions` is a symlink to `/Users/ricodmarlon/Developer/github/yravg/yravg-extensions` (outside the 3 connected folders), so bare `npm --prefix app run build` transforms all `1,845` modules (`✓ 1845 modules transformed`) and stops when `F205Window.jsx` (untouched) resolves `@yravg/extensions/ui/people-access`. Running Vite's production `build()` against `app/vite.config.js` to `/tmp/solv-sdpm-rl-dist` with `@yravg/extensions` externalized succeeds with `0` errors:
```text
vite v5.4.21 building for production...
transforming...
✓ 1845 modules transformed.
...
../../../../../../../tmp/solv-sdpm-rl-dist/assets/WindowHost-B5wftAGX.js   148.57 kB │ gzip:    39.20 kB
../../../../../../../tmp/solv-sdpm-rl-dist/assets/BottomBody-BBjw9CQP.js   160.72 kB │ gzip:    43.36 kB
../../../../../../../tmp/solv-sdpm-rl-dist/assets/SimpleReal-BW5SW33m.js   161.83 kB │ gzip:    46.70 kB
../../../../../../../tmp/solv-sdpm-rl-dist/assets/id-BKPfguZE.js           269.60 kB │ gzip:    82.52 kB
../../../../../../../tmp/solv-sdpm-rl-dist/assets/index-B_i6yDT1.js      4,860.64 kB │ gzip: 1,628.53 kB
✓ built in 15.24s
VITE_PROGRAMMATIC_BUILD_OK
```

### 3.9 Supplementary Repository Gates
```text
test:safe            -> all passed (empty catch blocks: 178/178, .catch(() => {}): 24/24)
test:css-raw-ratchet -> all passed (no file raw-hex or font-size px count rose)
test:registry        -> registry-check: 486 records OK {"partial":274,"done":192,"missing":20}
test:airl-clash      -> airl-clash OK: 1461 instances x 5 rules + 37 searched + 3 datasets identical (4.2 s)
AGT-001 (simplePlaybooks.js) -> 0 violations
```

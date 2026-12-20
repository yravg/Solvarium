# Review: Solvarium live desk + F222 Value & SDPM / rcpsp-rl branch (2026-12-19)

- **Reviewer:** Aside (Spekin Mode lead), review-and-ship playbook.
- **Diff base:** `origin/main` = `c162279d0` (live desk `~/.local/share/solvarium/desk`, served at https://solvarium.tail314bf8.ts.net).
- **Branch under review:** `feat/rcpsp-rl-value-sdpm` = `1e3285399` (52 files, +10239), not pushed, not merged, **not deployed**.
- **Spec:** `docs/requirements/sdpm-value-planning.prd.md` (`SDV-01`..`SDV-24`, `S01`..`S04`, `F222`), canvas `docs/design/sdpm-value-planning-canvas/`, handoff `docs/handoff/sdpm-value-planning.md`.
- **Local dirty main** (`1aa3c80b4`, 49 behind `origin/main`) still carries an **old uncommitted copy** of the same work under the retired F215 name: `app/src/analysis/value/`, `F215Window.jsx`, `F215.js`, `ValuePDrag.jsx`, `rcpspRl.js`, `rl.rs`, `tools/rl/`, `docs/handoff/sdpm-value-planning.md`. It is a stale duplicate of branch `1e3285399` (F222). Do not commit it; do not delete it without the owner.

## Verdict (one line each)

- **Standards review:** FAIL. 1 new ratchet regression (`test:jsx-literals`: 40 new JSX literals; `origin/main` baseline passes). All other branch gates pass (`cargo test`, `test:rules`, `test:css-raw-ratchet`, `test:safe`, `test:locale-parity`, `test:fid-lock`, `test:simple-mode`, `test:simple-workbench`, `test:registry`, `test:airl-clash`, `build`).
- **Spec review:** PARTIAL, with several **faked / ungrounded** implementations. 24 requirements: 9 implemented, 6 partial, 6 missing, 3 faked.
- **Live review:** live desk = `origin/main` (`c162279d0`). Gantt (DEMO-RIV, 30 activities) renders fine. `#tab=gantt&r=F222` on the live desk produces an empty `F222 F222` tab (feature unknown in the deployed bundle). None of the SDPM/RL work is live.

## 1. Spec review (`SDV-01`..`SDV-24`)

Evidence key: **P** passed · **X** failed/missing · **F** faked/ungrounded · **U** untested.

| ID | State | Evidence (branch `1e3285399`) |
|---|---|---|
| SDV-01 `valueFunction.js` | P | Module exists (570 lines, 0 clocks, 0 React). `test-value-function.mjs` PASS. But see F2/F3/F4 below: the golden test passes `dragMap`/`ciMap` directly and never exercises the production heuristics. |
| SDV-02 hydration + `.slv` round trip | F | `valueFunction.js:62` reads `project.ext.F215` — the **retired** F215 ID, which on `origin/main` is the *AI & Agents Hub* feature. `F222Window.jsx:82` writes `api.ext('F222')`. The ext key read and the ext key written do not match, and F215 is another feature's namespace. No `.slv` (`SLV1`) round-trip test. `hydrateValueSpec` invents `baseRevenueNpv`, `contractorContractPrice = cost * 1.18` from defaults when F73/F189 data is absent. |
| SDV-03 distribution `E[V]`, P50/P80 | F | `valueFunction.js:296-340`: the Monte Carlo is a normal skew (`z * 1.15 / z * 0.75`) built from a heuristic sigma, not the MC `mc.js`/`riskTargets.js` draws. `zTarget` at `:310` is a 4-step table: q = 0.95 maps to 1.28 (should be 1.645) → `recommendedReserveWd` is wrong for the top slider step (50-95 in 5% steps). |
| SDV-04 `pDRAG x Vd` table | F | DRAG comes from `computeDragTable` (real). **CI is invented**: `valueFunction.js:254` `ci = tf<=0 ? 0.85 : exp(-tf/(makespan*0.12))`. Fallback DRAG `:247` `tf<=0 ? Math.min(dur, makespan) : 0` — that is duration, not DRAG (DRAG is the finish shift on removal). Golden vector verified only via injected `ciMap`/`dragMap`. |
| SDV-05 value optimizer + `auditSchedule` | F | `optimizeValue` never calls `auditSchedule` in JS; `audit.ok = branches.every(b => b.verified)` where `verified` is only `plan.ok`. `rcpspRl.js` does call `auditSchedule` (`rcpspRl.js:281-289`). Branch B2 hardcodes `extraDirectCost: 12000` (`valueFunction.js:464,472`). Branch B3 "Second Shift" (`:479-480`) fabricates its finish (`finish * 0.94`) and spend (`dailyIndirectCost * 3.5`) with no engine solve and fabricated drivers. |
| SDV-06 projection switcher | P | Client / Contractor / Joint buttons update KPIs from one solve. |
| SDV-07 permanent screen `F222` | P | `features/F222.js`, `F222Window.jsx` (`data-screen="S01"`), catalog + fid-lock updated; `test:fid-lock`, `test:registry`, `test:simple-mode` pass. |
| SDV-08 Tender VBP bid | P (partial) | 3-scenario + confidence slider + reserve present. Acceptance "A20 at q=70% → 23.05 wd target / 4.05 wd reserve" is **not tested**. |
| SDV-09 Lock SDPM Targets | F | `F222Window.jsx:113-127` only calls `api.setExt('F222', …)` and shows a banner. No `fixTargets`, no F189 binding, no backward `criticalSchedule`, no baseline provenance, no 1-step Undo, no F63/F209 sync. |
| SDV-10 Fever chart + NPV curve | F | `valueFunction.js:533-536`: the four fever points BL/U1/U2/U3 are hardcoded multipliers (`expectedV * 1.02 / 1.01 / 0.995`) and hardcoded scope 0/22/45. Acceptance says `Corridor 5-Update Series` must plot its 5 real data-date points. No history read. |
| SDV-11 recovery branches | P (partial) | Three branches render. Their values inherit the F3/F4/F5 problems; `B1` crash does not check resource feasibility. |
| SDV-12 COD/RFSU gate | X | Table renders milestone rows (name regex `/cod\|rfsu\|handover\|mc\|completion\|commission/i` is unanchored; `mc` matches many names) but no milestone selection, no driving-predecessor list, no buffer hours. |
| SDV-13 cited Handover Dossier | P (partial) | 5 citations exist. Source key is `pDrag`, PRD lists `bl`. No export artifact (`handoverDraft`), screen-only table. |
| SDV-14 stage rail persistence + F160 log | X | `F222Window.jsx:89` `useState(props.stage || 's1_tender')` — not persisted to prefs, no F160 audit log. Badges for stage 1 and 6 are hardcoded `'ok'` (`valueFunction.js:551,556`). |
| SDV-15 F80 / F208 ΔV columns + waterfall | X | Not implemented. No F80 / F192 / F208 file is touched by the branch. `F222Window` only renders `<Btn onClick={api.open('F80')}>` and `<Btn onClick={api.open('F192')}>` with `data-feature="SDV15"` / `"SDV16"`. |
| SDV-16 F192 Optimize Pareto axes | X | Not implemented (same as above). |
| SDV-17 Why ΔV? attribution | P (partial) | `attributeValueDelta` exists (top 5). It appears in branch `drivers`, but F80/F215 compare has no UI for it. |
| SDV-18 P6BP Value & pDRAG tab | P | `p6bp/tabs.js` + `BottomBody.jsx` + `ValuePDrag.jsx` (85 lines, `data-screen="S03"`). Shows DRAG/CI/pDRAG/Vd/ΔV. |
| SDV-19 U04 Right-Inspector VBP card | X | Not implemented. The `data-feature="SDV19"` marker is put on the P6BP `Propose -1d Acceleration` button (`ValuePDrag.jsx:51`) instead. |
| SDV-20 Skedy value strip | F | `SimpleChatPane.jsx:68-73` shows only `deltaV`, `topPDrag`, `zone`. Missing ΔFinish (wd), ΔE[V], ΔP(target), ΔBuffer %. `deltaV` is `best.diff.deltaV` — the optimizer's best branch delta, **not** the proposal's own effect (`simplePlaybooks.js:189`). |
| SDV-21 Fork as What-If | F | `SimpleWorkbench.jsx:681` `onForkWhatIf={(msgId, prop) => { handleSaveSnapshot(); showToast(...) }}` — saves a snapshot and toasts; it does **not** create an F80 scenario. Also `handleApplyProposal` (`SimpleWorkbench.jsx:524`) has no `whatif_branch` case, so the `vbp-whatif` playbook's Apply button (`applyPlan: {kind:'whatif_branch'}`) is a no-op. |
| SDV-22 SDPM_VALUE_PLAYBOOKS | P | 6 playbooks exported, `SIMPLE_PLAYBOOKS.length === 6`, `test:simple-workbench` 20/20. Routing order bug: `/npv\|value\|sdpm\|.../` is checked before `/handover\|.../`. |
| SDV-23 `solv.value.*` MCP tools | X | Zero `solv.value` / `solv.sdpm` references in `app/`, `server/`, `engine-rs/`. No server/bridge change in the branch. |
| SDV-24 ratchets | X | `test:jsx-literals` FAIL: 40 new hardcoded JSX literals (`ValuePDrag.jsx`, `F222Window.jsx`). Baseline `origin/main` passes 3/3. |

Counts: **P** 9 (SDV-01,06,07,08,11,13,18,22 and partial-passes counted once) · **F** 8 (02,03,04,05,09,10,20,21) · **X** 6 (12,14,15,16,19,23) · partial/unqualified where noted.

## 2. Standards review (gates, branch `1e3285399`, Node v24.24.0)

| Gate | Result | Evidence |
|---|---|---|
| `cargo test -p solvarium-rcpsp -p solvarium-wasm` | PASS | 15 tests ok (6 + 5 + 3 + 1), 0 failed |
| `node app/scripts/test-value-function.mjs` | PASS | Solar VBP Golden $1.75M/$250k, 6-bar reconcile, deterministic MC |
| `npm run test:rules` | PASS | 25,403 comment lines (cap 26,091), 44 analysis clocks |
| `npm run test:css-raw-ratchet` | PASS | no raw hex/px count rose |
| `npm run test:safe` | PASS | `.catch(() => {})` 24 (max 24) |
| `npm run test:locale-parity` | PASS | 81/81 |
| `npm run test:fid-lock` / `test:registry` / `test:simple-mode` / `test:simple-workbench` | PASS | 486 records; 53; 20 |
| `npm run test:airl-clash` | PASS | 1461 instances identical; ADR 0003 respected |
| `npm run test:no-client-codes` | PASS (skip) | no owner dirs reachable |
| `npm run build` | PASS with warning | `(!) Some chunks are larger than 800 kB` |
| `npm run test:jsx-literals` | **FAIL** | 40 new literals (baseline origin/main: 0) |
| `npm run test:shell` | FAIL (pre-existing) | 3 fail on origin/main baseline too (App.jsx 831 lines, 2 Import-menu checks) |
| `tools/rl/rlvr_grpo_trainer.py --dry-run` | UNTESTED | `ModuleNotFoundError: numpy` (no numpy, no mlx, no mlx-lm in this Python) |

Sizes: `valueFunction.js` 570, `F222Window.jsx` 337, `rcpspRl.js` 420, `rl.rs` 1001 lines (`test:shell` limit only covers `App.jsx` + `src/state`).

## 3. Findings to fix (ordered)

1. **[High, spec] Ext key collision.** `valueFunction.js:62` reads `project.ext.F215`; the screen writes `ext.F222`. On `origin/main` F215 = AI & Agents Hub. Fix: read `ext.F222` only; add an `.slv` round-trip + hydration test from F73/F189.
2. **[High, spec/money] Ungrounded economics.** `hydrateValueSpec` invents defaults for revenue (`$12.5M`), contract price (`cost * 1.18`), LD, bonus, risk lambda. Every dollar on the screen must trace to F73 / F189 / `dayCost` / `penaltyPerDay` / user input `Vd`, or be labelled as a scenario assumption.
3. **[High, spec/engine] Heuristic CI and fake fallback DRAG.** `valueFunction.js:247,254`. Replace with real Monte Carlo criticality (`mc.js` / `riskTargets.js`) and real DRAG from `computeDragTable`; delete the `Math.min(dur, makespan)` fallback.
4. **[High, spec/engine] Fake optimizer branches + fake audit.** `valueFunction.js:464,472,479-480`; `optimizeValue` must run `auditSchedule` on every branch and drop branches B2/B3 unless a real engine produced them (B3 is fabricated).
5. **[High, spec] Fever chart uses hardcoded history.** `valueFunction.js:533-536` must read real update periods (e.g. `Corridor 5-Update Series`), not multipliers. Add a test with 5 real points.
6. **[High, spec] Stage 2 Lock is a stub.** `F222Window.jsx:113-127` must call `fixTargets`, bind F189, build the backward critical schedule, stamp provenance, sync F63/F209, support 1-step Undo.
7. **[High, spec] Missing SDV-15, 16, 19, 23.** No F80/F208 ΔV columns + waterfall, no F192 Pareto axes, no U04 inspector card, no `solv.value.*` MCP tools. Either implement them or mark them `partial` in the PRD/handoff with honest status (Spekin: "honest status").
8. **[High, spec] SDV-21 Fork as What-If is a toast.** `SimpleWorkbench.jsx:681` must create a real named F80 scenario with identical dates and E[V] and leave the project untouched. Add `whatif_branch` to `handleApplyProposal` (`SimpleWorkbench.jsx:524`) or stop emitting an Apply button for it.
9. **[High, spec] SDV-20 strip shows the wrong number.** `simplePlaybooks.js:189` sets `deltaV` from the best optimizer branch, not from the proposal. Show ΔFinish, ΔE[V], ΔP(target), ΔBuffer %, and compute them for the proposal itself.
10. **[High, standards] 40 new JSX literals.** Move every string in `ValuePDrag.jsx` and `F222Window.jsx` into `simpleLabels`/i18n keys (EN + ID), then `npm run test:jsx-literals` must pass.
11. **[Medium, spec] SDV-12 milestone gate** needs per-milestone click → driving pDRAG predecessors, buffer hours, dollar exposure; tighten the name regex.
12. **[Medium, spec] SDV-14** stage rail must persist per project (`api.prefs`) and log to F160; remove hardcoded `'ok'` badges (`valueFunction.js:551,556`).
13. **[Medium, spec] SDV-03** `zTarget` 0.95 → 1.645 (use a real inverse normal), and fix `evaluateProjectValue` default target `baseline * 1.15`.
14. **[Medium, perf] F222 re-solves RL every render.** `F222Window.jsx:97` `useMemo` deps include `savedExt = api.ext('F222') || {}` (new object each render) and `computeSdpmLifecycleState` runs `solveRcpspRlJs` (96 schedules) — memoize on stable keys.
15. **[Medium, docs] PRD/handoff still say `F215`, `.ext.F215`, "14/24 done".** Update `docs/requirements/sdpm-value-planning.prd.md`, `docs/handoff/sdpm-value-planning.md` to F222 and to the honest status table.
16. **[Low, standards] build chunk warning** >800 kB — note or split; **Low:** `answerOfflineQuestion` routing order (`handover` after `value`); `resolvePlan` returns `ok: true` with makespan 0 on fallback.

## 4. RL / scheduling / planning continuation (what "next" means)

From the prior Gemini session "Solvarium Model Reinforcement Learning":

- **Pillar 2 (rcpsp-rl):** the Rust `solve_rl` + WASM hook is built and cargo tests pass; JS fallback reaches proven optimal 43d on `PSPLIB j301_1`. Open: expose `engine: "rcpsp-rl"` as a user-facing option in Level/Optimize (option-gated), benchmark vs AIRL on committed fixtures (`level-60`, `level-200`), record results in `docs/handoff/rcpsp-sota.md`.
- **Pillar 3 (RLVR):** 144-task dataset exists (`tools/rl/rlvr_dataset.jsonl` = 144 lines) but the trainer has never actually run. Needs `numpy` + `mlx-lm` in a venv (owner approval for the dependency) to run Dr. GRPO + DAPO on Qwen; the dry-run cannot run today (`numpy` missing).
- **Planning / Value-Based Planning:** finish the SDPM slices above with real engine data (F73/F189 hydration, MC CI, real update history), then F80/F192/F208 What-If Value Studio and `solv.value.*` MCP.

## 5. Not read / not run

- `tools/rl/*.py` (except README + line counts) — RLVR dry-run untested (no numpy).
- `rcpspRl.js` and `rl.rs` internals — only outlined (exports, auditSchedule call, doc header).
- Live browser walkthrough of F222 (cannot: not deployed).
- `test:shell` failures are pre-existing on `origin/main` (verified on a clean baseline archive).

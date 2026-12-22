# Handoff: Value-Based Planning (`One Project Value Function`) & Full-Lifecycle SDPM (`F222`, `S01`–`S04`, `SDV-01`–`SDV-24`)

- **Date:** 2026-12-21
- **Repository / Branch:** `/Users/ricodmarlon/Developer/github/yravg/Solvarium` (`main`)
- **Stage:** All 24 PRD Requirements Complete on `main` (**24 passed · 0 partial · 0 missing**) + 12-Locale `ws.vbp.*` & `ws.p6bp4.vbp_*` Parity
- **PRD:** `docs/requirements/sdpm-value-planning.prd.md`
- **Sibling Merge Proof:** `docs/handoff/whatif-value-studio.md` (`SDV-15`..`SDV-17`, `SDV-19`, `SDV-23`) + `docs/handoff/review-fixes-2026-12-19.md`
- **Design Canvas:** `docs/design/sdpm-value-planning-canvas/project/Main.dc.html` · `canvas-states.json` · `sdpm-value-planning-offline.html`

## 1. Final Wave Closed on `main` (2026-12-21)

1. **`SDV-13` — Stage 6 Lifecycle Value Attribution & `F112`/`F113` Excusable vs Non-Excusable Delay Split**:
   - Added pure deterministic close-out module `app/src/analysis/value/handoverDelay.js` (`0` comment lines, `0` wall-clock calls, `0` React/DOM imports) wired into `computeSdpmLifecycleState` (`valueFunction.js`, `< 800` lines).
   - Grounds forensic delay attribution in `F112` (`asPlannedAsBuilt`, `AACE 29R-03 MIP 3.1 / 3.2`), `F113` (`tiaRun` / `validateFragnet`, `MIP 3.6 / 3.7`), `MIP 3.3` (`concurrency`), and `F18` (`registerTotals`, `MIP 3.7`), reconciling `excusableWd + nonExcusableWd === grossDelayWd` exactly and computing EoT-adjusted target (`targetWd + excusableWd`), net LD exposure, LD relief, and prolongation cost recovery.
   - Upgraded `F222Window.jsx` Stage 6 (`s6_handover`) to hydrate `tia-event` and `contract-milestone` records from multi-cutoff projects (`DEMO-FPSO`) and local registries, render the 3-stage Lifecycle Value Bridge (`Tender E[V0]` -> `Locked Baseline (+EoT)` -> `Handover Realized V`), render the reconciled `F112`/`F113` Delay Split & TIA event tables with `Open F112` / `Open F113` navigation, and emit 6 cited close-out records (`[1]` `cpm`, `[2]` `valueFunction`, `[3]` `riskTargets`, `[4]` `bl`, `[5]` `contract`, `[6]` `forensics`) into `.md` `handoverDraft`.
2. **`SDV-20` & `SDV-21` — Full-Mode `AgentTab` Deterministic Value Strip & 1-Click `Fork as What-If`**:
   - Created `app/src/views/ProposalValueStrip.jsx` (`data-testid="agent-value-strip"`, `data-feature="SDV20"`) and wired `computeFullProposalValueMeta` + `forkAgentProposalWhatIf` into `app/src/state/scenarios.js`, `app/src/state/agentChat.js`, `app/src/views/AgentTab.jsx`, and `app/src/views/DockAgent.jsx`.
   - Every Full-Mode schedule-edit `T1` proposal card (on `#tab=agent`, `AgentDrawer`, and `DockAgent`) now displays engine-computed `dFinish`, `dE[V]`, `dP(Target)`, `dBuffer`, `Top pDRAG`, Value Creation/Destruction zone badge, and 1-click `Fork as What-If` (`data-testid="agent-fork-whatif"`, `data-feature="SDV21"`) creating a non-mutating `F80` scenario with `valueEval` while preserving 1-step `Undo` on `Accept`.
3. **12-Locale `ws.vbp.*` (`146` keys) & `ws.p6bp4.vbp_*` (`13` keys) Complete Parity**:
   - Shipped `app/src/i18n/ws/vbp.json` bundled in `ws/first.js` (deduplicating `en.js` and `id.js`) and merged all `146` `ws.vbp.*` + `13` `ws.p6bp4.vbp_*` translations across all 12 locales (`en`, `id`, `zh-CN`, `ja`, `hi`, `es`, `ar`, `fr`, `bn`, `pt`, `ru`, `ur`) with 100% `{slot}` and `GLOSSARY` compliance enforced in `test-help-i18n.mjs` and `test-analysis-i18n.mjs`.

## 2. Per-Requirement Status (`SDV-01`..`SDV-24`)

Summary: **24 passed · 0 partial · 0 missing**.

| ID | Slice | Surface | Status | Verification Evidence |
|---|---|---|---|---|
| `SDV-01` | VS-1 | `valueFunction.js` | `passed` | Pure $V(\pi)$, Client/Contractor/Joint projections, 6-bar additive `diffProjectValue` (`0` clocks, `0` React). |
| `SDV-02` | VS-1 | `ext.F222` / `SLV1` | `passed` | Reads `ext.F222` only; hydrates `F73`/`F189`/`F63`/`dayCost`/`penaltyPerDay`; flags assumptions; `.slv` round-trip tested. |
| `SDV-03` | VS-1 | `mc.js` / `F43` | `passed` | Seeded `mc.js` + `targetRows` 3-scenarios + rational `invNorm` (`0.95 -> 1.645`). |
| `SDV-04` | VS-1 | `engine.js` / `mc.js` | `passed` | Real `computeDragTable` DRAG (`0` if absent) + real `mc.js` CI (or `ciEstimated: true` CPM fallback). |
| `SDV-05` | VS-4 | `optimizeValue` | `passed` | `auditSchedule` checked on every branch; `test:airl-clash` bit-identical. |
| `SDV-06` | VS-1 | `F222Window.jsx` | `passed` | Client / Contractor / Joint projection switcher + live $V_d$ & confidence controls. |
| `SDV-07` | VS-2 | `F222` | `passed` | Registered in `catalog.js`, `fid-lock.json`, `F222.js`, `F222Window.jsx` (`data-screen="S01"`), `simpleMode.js`. |
| `SDV-08` | VS-2 | `F222` Stage 1 | `passed` | `A20` at $q=70\%$ reproduces `23.05 wd` target and `4.05 wd` time reserve. |
| `SDV-09` | VS-2 | `F222` Stage 2 | `passed` | `lockSdpmTargets` runs `fixTargets`, `criticalSchedule`, `F209` baseline sync, `F63` trends, `F189` bind, provenance, 1-step Undo. |
| `SDV-10` | VS-3 | `F222` Stage 3 | `passed` | Real multi-period Fever Chart (`Corridor 5-Update Series` 5 points verified; 1 current point when no history). |
| `SDV-11` | VS-4 | `F222` Stage 4 | `passed` | Audited recovery branches (`B0_Baseline`, `B1_CrashTopPDrag`, `B2_RcpspRl`, `B3_Airl_LFT`) ranked by $\Delta V$. |
| `SDV-12` | VS-5 | `F222` Stage 5 | `passed` | Tightened `MILESTONE_NAME_RE` + clickable milestone drill-down with driving `pDRAG` predecessors, buffer hours, dollar exposure. |
| `SDV-13` | VS-5 | `F222` Stage 6 | `passed` | Lifecycle Value Attribution bridge + `F112`/`F113`/`F18` Excusable vs Non-Excusable delay split + 6 cited records + `.md` export. |
| `SDV-14` | VS-2 | `F222` Rail / `F160` | `passed` | Persisted per project in `api.prefs('F222')`, localized in 12 languages, logged to `F160` via `createAuditLog()`, dynamic badges. |
| `SDV-15` | VS-4 | `F80` / `F208` | `passed` | Multi-scenario `E[V]`, $\Delta V$, $P(\text{target})$, `Buffer %`, and 6-bar waterfall (`test-whatif-value-studio.mjs`). |
| `SDV-16` | VS-4 | `F192` | `passed` | `E[V]`, `SDPM Success Prob (%)`, `Total pDRAG` X/Y/Colour axes & Pareto frontier (`test-optimize-screen.mjs`). |
| `SDV-17` | VS-4 | `F222` / `F80` / `F208` | `passed` | `attributeValueDelta` (with optional `altProject`) powers `Why ΔV?` top-5 causal drivers across `F222`, `F80`, and `F208`. |
| `SDV-18` | VS-6 | `P6BP` | `passed` | `ValuePDrag.jsx` closed by default, live Gantt selection sync, 12-locale i18n (`0` new JSX literals). |
| `SDV-19` | VS-6 | `U04` Inspector | `passed` | `QuickVbpBody` (`u04-vbp-card`) + `ValuePDrag.jsx` non-mutating `-1d` acceleration preview. |
| `SDV-20` | VS-7 | `SimpleChatPane` + `AgentTab` | `passed` | Engine-computed 4-metric + `Top pDRAG` Value Impact Preview Strip across Simple Mode and Full Mode (`ProposalValueStrip.jsx`). |
| `SDV-21` | VS-7 | `SimpleWorkbench` + `AgentTab` / `F80` | `passed` | One-click `Fork as What-If` in both Simple Mode and Full Mode creates real non-mutating `F80` scenarios with `valueEval`. |
| `SDV-22` | VS-7 | `simplePlaybooks.js` | `passed` | 6 `SDPM_VALUE_PLAYBOOKS`, `SIMPLE_PLAYBOOKS.length === 6`, offline `handover` routing precedence verified. |
| `SDV-23` | VS-7 | `F173` / MCP | `passed` | `solv.value.evaluate`, `solv.value.pdrag`, `solv.value.whatif_rank`, `solv.sdpm.fever_status` (`test:mcp`, `test:bridge`). |
| `SDV-24` | VS-7 | CI / Ratchets | `passed` | All repo ratchets (`test:rules`, `test:jsx-literals`, `test:safe`, `test:shell`, `test:pl5-worker`, `test:layering`, 12-locale i18n, `build`) green. |

## 3. Verification Commands

```bash
node app/scripts/test-value-function.mjs
node app/scripts/test-whatif-value-studio.mjs
node app/scripts/test-help-i18n.mjs
node app/scripts/test-analysis-i18n.mjs
npm --prefix app run test:locale-parity
npm --prefix app run test:jsx-literals
npm --prefix app run test:safe
npm --prefix app run test:shell
npm --prefix app run test:pl5-worker
npm --prefix app run test:layering
npm --prefix app run test:rules
npm --prefix app run build
```

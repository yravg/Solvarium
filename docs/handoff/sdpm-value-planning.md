# Handoff: Value-Based Planning (`One Project Value Function`) & Full-Lifecycle SDPM (`F222`, `S01`–`S04`, `SDV-01`–`SDV-24`)

- **Date:** 2026-12-19
- **Worktree / Branch:** `/Users/ricodmarlon/orca/workspaces/yravgSolvarium/sdpm-rl` (`feat/rcpsp-rl-value-sdpm`)
- **Stage:** Stage 3 Core, `F222` Lifecycle Workbench, Simple Mode Value Copilot & Review Fixes (`A`–`N`) Complete (**17 passed · 4 partial · 3 missing**; sibling-owned `SDV-15`, `SDV-16`, `SDV-19`, `SDV-23` tracked honestly below)
- **PRD:** `docs/requirements/sdpm-value-planning.prd.md`
- **Review & Fix Proof:** `docs/handoff/review-2026-12-19-f222-sdpm-rl.md` -> `docs/handoff/review-fixes-2026-12-19.md`
- **Design Canvas:** `docs/design/sdpm-value-planning-canvas/project/Main.dc.html` · `canvas-states.json` · `sdpm-value-planning-offline.html`

## 1. Built & Verified in `sdpm-rl` (`F222`)

1. **Deterministic VBP & SDPM Engine (`VS-1`, `SDV-01`–`SDV-06`, `SDV-08`–`SDV-14`, `SDV-17`)**:
   - `app/src/analysis/value/valueFunction.js` (`0` comment lines, `0` wall-clock calls, `0` React imports, `<800` lines, persisted strictly under `project.ext.F222` and `.slv` `SLV1`).
   - Grounded `hydrateValueSpec` pulling economics from `F73`, `F189`, `F63`, `project.dayCost`, `penaltyPerDay`, activity/resource direct costs, and user `valuePerDay` (`0` silent invented dollar defaults; explicit `isAssumed`, `assumptions`, and `sources` metadata).
   - Real `computeDragTable` DRAG (`0` when absent), real `mc.js` `simulate` Criticality Index (`ciEstimated: true` fallback on deterministic CPM), rational inverse-normal `invNorm` (`0.95 -> 1.645`), `A20` 3-scenario `targetRows` (`q=70% -> 23.05 wd` target / `4.05 wd` reserve), `auditSchedule`-verified `optimizeValue` branches (no fabricated `B3_SecondShift` or hardcoded `$12,000` spend), real multi-period Fever Chart (`Corridor 5-Update Series` 5 points, 1-point fallback without history), and `lockSdpmTargets` (`fixTargets`, `criticalSchedule`, `F209` baseline copy/slot, `F63` trends, `F189` milestone/LD binding, and `provenance`).
2. **Permanent Screen `F222` (`VS-2`–`VS-5`, `SDV-07`–`SDV-14`)**:
   - `app/src/workspace/features/F222.js` and `app/src/workspace/windows/F222Window.jsx` (`data-screen="S01"`), registered in `app/src/workspace/catalog.js` and locked in `app/scripts/fid-lock.json`.
   - Memoized `extKey` + `rlOut` (preventing `solveRcpspRlJs` re-execution on UI re-renders), `api.prefs('F222')` per-project stage persistence, `F160` `createAuditLog()` stage transitions, dynamic gate badges on all 6 stages, assumption disclosure banner, 1-step Undo target lock via `api.commit`, clickable Stage 5 milestone drill-down (driving `pDRAG` predecessors, buffer hours, dollar exposure), downloadable Stage 6 Markdown `handoverDraft`, and 100% EN + ID `ws.vbp.*` i18n coverage (`0` hardcoded JSX literals).
3. **Docked P6BP `Value & pDRAG` Tab (`VS-6`, `SDV-18`, partial `SDV-19`)**:
   - `app/src/workspace/p6bp/ValuePDrag.jsx` (`data-screen="S03"`), closed by default in `app/src/workspace/p6bp/tabs.js`, localized via EN + ID `ws.vbp.*` keys.
4. **Skedy Value Copilot, `F80` Fork & `SDPM_VALUE_PLAYBOOKS` (`VS-7`, `SDV-20`–`SDV-22`)**:
   - `app/src/agent/simplePlaybooks.js`: proposal-specific 4-metric `valueMeta` (`deltaFinishWd`, `deltaEV`, `deltaPTarget`, `deltaBufferPct`) via `computeProposalValueMeta`, 6 `SDPM_VALUE_PLAYBOOKS` (`SIMPLE_PLAYBOOKS.length === 6` preserved), and corrected `handover` offline question routing.
   - `app/src/views/simple/simpleProposalOps.js`, `SimpleChatPane.jsx`, `SimpleWorkbench.jsx`, `simpleLabels.js`: 4-metric value strip, real `F80` scenario creation (`scenarioMeta` + `app.saveScenarios()`, leaving `app.project` untouched), and `whatif_branch` / `sdpm_targets` `Apply` with 1-step Undo.

## 2. Honest Per-Requirement Status (`SDV-01`..`SDV-24`)

Summary: **17 passed · 4 partial · 3 missing**.

| ID | Slice | Surface | Status | Honest Notes & Ownership |
|---|---|---|---|---|
| `SDV-01` | VS-1 | `valueFunction.js` | `passed` | Pure $V(\pi)$, Client/Contractor/Joint projections, 6-bar additive `diffProjectValue` (`0` clocks, `0` React). |
| `SDV-02` | VS-1 | `ext.F222` / `SLV1` | `passed` | Reads `ext.F222` only; hydrates `F73`/`F189`/`F63`/`dayCost`/`penaltyPerDay`; flags assumptions; `.slv` round-trip tested. |
| `SDV-03` | VS-1 | `mc.js` / `F43` | `passed` | Seeded `mc.js` + `targetRows` 3-scenarios + rational `invNorm` (`0.95 -> 1.645`). |
| `SDV-04` | VS-1 | `engine.js` / `mc.js` | `passed` | Real `computeDragTable` DRAG (`0` if absent) + real `mc.js` CI (or `ciEstimated: true` CPM fallback); un-injected golden test added. |
| `SDV-05` | VS-4 | `optimizeValue` | `passed` | `auditSchedule` checked on every branch; fabricated `B3_SecondShift` & `$12k` cost removed; `test:airl-clash` green. |
| `SDV-06` | VS-1 | `F222Window.jsx` | `passed` | Client / Contractor / Joint projection switcher + live $V_d$ & confidence controls. |
| `SDV-07` | VS-2 | `F222` | `passed` | Registered in `catalog.js`, `fid-lock.json`, `F222.js`, `F222Window.jsx` (`data-screen="S01"`), `simpleMode.js`. |
| `SDV-08` | VS-2 | `F222` Stage 1 | `passed` | `A20` at $q=70\%$ reproduces `23.05 wd` target and `4.05 wd` time reserve. |
| `SDV-09` | VS-2 | `F222` Stage 2 | `passed` | `lockSdpmTargets` runs `fixTargets`, `criticalSchedule`, `F209` baseline sync, `F63` trends, `F189` bind, provenance, 1-step Undo. |
| `SDV-10` | VS-3 | `F222` Stage 3 | `passed` | Real multi-period Fever Chart (`Corridor 5-Update Series` 5 points verified; 1 current point when no history). |
| `SDV-11` | VS-4 | `F222` Stage 4 | `passed` | Audited recovery branches (`B0_Baseline`, `B1_CrashTopPDrag`, `B2_RcpspRl`, `B3_Airl_LFT`) ranked by $\Delta V$. |
| `SDV-12` | VS-5 | `F222` Stage 5 | `passed` | Tightened `MILESTONE_NAME_RE` + clickable milestone drill-down with driving `pDRAG` predecessors, buffer hours, dollar exposure. |
| `SDV-13` | VS-5 | `F222` Stage 6 | `partial` | 5 cited records (`cpm`, `valueFunction`, `riskTargets`, `bl`, `contract`) + `.md` `handoverDraft` export; `F112`/`F113` delay split pending. |
| `SDV-14` | VS-2 | `F222` Rail / `F160` | `passed` | Persisted per project in `api.prefs('F222')`, logged to `F160` via `createAuditLog()`, dynamic badges on all 6 stages. |
| `SDV-15` | VS-4 | `F80` / `F208` | `missing` | Belongs to sibling session (`F80`/`F208` $\Delta V$ columns & inline waterfall not in `sdpm-rl` scope). |
| `SDV-16` | VS-4 | `F192` | `missing` | Belongs to sibling session (`F192` Pareto axes `E[V]`, `SDPM Success Prob`, `Total pDRAG` not in `sdpm-rl` scope). |
| `SDV-17` | VS-4 | `F222` / `F80` | `partial` | `attributeValueDelta` top-5 causal drivers built and rendered in `F222` Stage 4; `F80` compare UI awaits `SDV-15`. |
| `SDV-18` | VS-6 | `P6BP` | `passed` | `ValuePDrag.jsx` closed by default, live Gantt selection sync, EN + ID i18n (`0` new JSX literals). |
| `SDV-19` | VS-6 | `U04` Inspector | `partial` | `Propose -1d Acceleration` preview in `P6BP` `ValuePDrag.jsx`; `U04` Right-Inspector card belongs to sibling session. |
| `SDV-20` | VS-7 | `SimpleChatPane` / `AgentTab` | `partial` | Proposal-own $\Delta\text{Finish}$, $\Delta E[V]$, $\Delta P(\text{target})$, $\Delta\text{Buffer \%}$ rendered in `SimpleChatPane.jsx`; full-mode `AgentTab` outside `sdpm-rl` scope. |
| `SDV-21` | VS-7 | `SimpleWorkbench` / `F80` | `passed` | Creates real named `F80` scenario with identical dates & $E[V]$ (`app.project` untouched) + `whatif_branch` Apply & 1-step Undo. |
| `SDV-22` | VS-7 | `simplePlaybooks.js` | `passed` | 6 `SDPM_VALUE_PLAYBOOKS`, `SIMPLE_PLAYBOOKS.length === 6`, offline `handover` routing precedence fixed. |
| `SDV-23` | VS-7 | `F173` / MCP | `missing` | Belongs to sibling `sdpm-whatif-mcp` session (`solv.value.*` / `solv.sdpm.*` MCP tools). |
| `SDV-24` | VS-7 | CI / Ratchets | `passed` | `test:jsx-literals` (`0` new), `test:rules`, `test:locale-parity`, `test:fid-lock`, `test:simple-mode`, `test-simple-workbench.mjs`, `build` all pass. |

## 3. Verification Commands

```bash
export PATH="$HOME/.nvm/versions/node/v24.24.0/bin:$PATH"
node app/scripts/test-value-function.mjs
npm --prefix app run test:jsx-literals
npm --prefix app run test:rules
npm --prefix app run test:locale-parity
npm --prefix app run test:fid-lock
npm --prefix app run test:simple-mode
node app/scripts/test-simple-workbench.mjs
npm --prefix app run build
```

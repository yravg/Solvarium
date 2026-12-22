# PRD: Value-Based Planning (`One Project Value Function`), Full-Lifecycle SDPM & Counterfactual What-If AI UX (`SDV-01`..`SDV-24`)

- **Stage:** Spekin Stage 1 Approved → Stage 2 `/spec-to-canvas` Complete (`docs/design/sdpm-value-planning-canvas/`, `canvas-states.json`)
- **Date:** 2026-12-18
- **Design Canvas:** [../design/sdpm-value-planning-canvas/project/Main.dc.html](../design/sdpm-value-planning-canvas/project/Main.dc.html) · Offline Interactive Copy: [../design/sdpm-value-planning-canvas/sdpm-value-planning-offline.html](../design/sdpm-value-planning-canvas/sdpm-value-planning-offline.html)
- **Permanent Screen Allocation:** **`F222`** (`Value & SDPM Lifecycle`, short: `Value & SDPM`, next free ID after `F214` in `app/src/workspace/catalog.js` and `app/scripts/fid-lock.json`) + extensions to `F80` / `F192` / `F208` (What-If Split & Value Pareto), `P6BP` / `U04` (Docked `pDRAG × V_d` & Buffer Strip, closed by default), and `SimpleWorkbench` / `AgentTab` / `F173` (`Skedy` Value-Delta Proposal Cards, `SDPM_VALUE_PLAYBOOKS`, and `solv.value.*` MCP tools)
- **Standing Decisions Honored:**
  - `0003` (`docs/decisions/0003-airl-reference-engine-option-gated.md`): Default `AIRL` (`engine.js`, `spider*.js`) outputs remain bit-identical; `rcpsp-rl` and Value-Based optimization are strictly additive and option-gated.
  - `0004` (`docs/decisions/0004-llm-never-edits.md`): Models never compute dates/value or edit the schedule directly; deterministic engines compute all DRAG, Criticality Index, `pDRAG`, buffers, and $V(\pi)$ figures, and Skedy proposes (`T1`) for explicit user `Accept` / `Undo` (`T2`).
  - `0008` (`docs/decisions/0008-client-data-stays-local.md`): 100% clean-room public demos (`Riverside Depot`, `Solar VBP Golden`, `Corridor 5-Update Series`, `A20`, `DEMO-MEUPREDIO`); zero private client codes or personal names.

> **ID Convention (`ids-travel-end-to-end`):** Requirements carry stable IDs `SDV-01`..`SDV-24` (compact `SDV01`..`SDV24` in `data-feature`, `.sid`, `.newtag`, and `.parttag` to satisfy `lint_boards.mjs` regex `^[A-Z]{1,4}\d{2,4}$`). Canvas boards and app screen roots carry `data-screen="S01"`..`data-screen="S04"`.

---

## 1. Core Thesis: One Project, One Value Function, Full SDPM Lifecycle

*"The problem is not that multiple views of the project exist... the problem is that the schedule does not oblige them to be reconciled in a single, quantifiable reality."*

Traditional scheduling stops at *"When will it finish?"* (deterministic logic and longest time path). Risk analysis adds *"What can happen?"* ($P_{50}/P_{80}$ Monte Carlo / 3-Scenario distributions). **Value-Based Planning (VBP)**—synthesizing **Vladimir Liberzon's SDPM & NPV economics** with **Stephen Devaux's Critical Path DRAG**—answers the question decision-makers actually face: **"How much value do we gain or lose if this activity changes, and how much value is at risk?"**

Solvarium reconciles **Schedule + Risk & Uncertainty + Financial Impact** into a single deterministic **Project Value Function** $V(\pi) = f(\text{time}, \text{cost}, \text{risk}, \text{benefits})$ with **three aligned stakeholder projections** across all **6 phases of the SDPM project lifecycle** (Tendering → Baseline Target Lock → Execution Fever Control → Counterfactual What-If & RL Recovery → Commissioning/COD/RFSU → Handover & Entitlement).

---

## 2. Mathematical Model (Engine-Grounded, Zero Duplicate Math)

### 2.1 Project Value Function $V(\pi)$ & Stakeholder Projections ("One Value Function, Many Projections")

For any feasible schedule realization $\pi$ (activity dates $S(\pi), F(\pi)$ and resource usage $U(\pi)$):

$$V(\pi) = \text{NPV}_{\text{cash}}(\pi) - C_{\text{indirect}}(\pi) - C_{\text{idle}}(\pi) - C_{\text{accel}}(\pi) + \sum_{m \in \mathcal{M}} \Phi_m\bigl(F_m(\pi)\bigr) - \lambda_{\text{risk}} \cdot \text{TailLoss}(\pi; q)$$

Over the **same** underlying model, `valueFunction.js` projects three reconciled views:
1. **Client (Owner / Investor) Projection:** Early Commercial Operation Date (COD) / in-service revenue inflow, Project $\text{NPV}$ & $\text{IRR}$ (`F73`), CAPEX control, and $P_{50}/P_{75}/P_{80}$ NPV certainty.
2. **Contractor (Builder) Projection:** Gross/Net Margin, cash-flow curve, indirect + crew/vessel idle burn (`computeCosts`), crash/acceleration cost, capped LD exposure (`F189` `exposureFor`), and claim/entitlement defensibility (`F112`/`F113`).
3. **Joint Convergence Projection:** Combined economic value surplus, Value Creation vs. Value Destruction needle, and shared risk-adjusted $E[V(\pi)]$.

### 2.2 Five-Step Activity Value Impact Pipeline ($\Delta V_i = \text{pDRAG}_i \times V_d$)

Every activity $i$ is quantified through the exact 5-step VBP chain:
1. **Deterministic DRAG ($\text{DRAG}_i$, days):** Project duration impact of activity $i$ (`computeDragTable` in `app/src/engine/engine.js:1141` & `solvarium-opt::drag_table`).
2. **Criticality Index ($\text{CI}_i \in [0, 1]$):** Probability that activity $i$ lies on the critical path across Monte Carlo (`mc.js` / `analysis_risk`) or SDPM 3-Scenario (`Opt`/`ML`/`Pes`) runs.
3. **Probabilistic DRAG ($\text{pDRAG}_i$, days):**
   $$\text{pDRAG}_i = \text{CI}_i \times \text{DRAG}_i$$
4. **Value per Day of Delay ($V_d$, $\$/\text{day}$):** Economic value at stake per day of project/COD shift (derived from daily COD revenue + NPV discount shift in Client view, or `dayCost` + active milestone LD/bonus slope `ratePerWd` in Contractor view, or user-specified $V_d$).
5. **Expected Activity Value Impact ($\Delta V_i$, $\$$):**
   $$\Delta V_i = \text{pDRAG}_i \times V_d = \text{CI}_i \times \text{DRAG}_i \times V_d$$

**Golden Verification Vector (`Solar VBP Golden`):** With $V_d = \$250{,}000/\text{day}$:
- `Activity A`: $\text{DRAG}_A = 10\text{ d}$, $\text{CI}_A = 0.70 \implies \text{pDRAG}_A = 7.0\text{ d} \implies \Delta V_A = \$1{,}750{,}000$.
- `Activity B`: $\text{DRAG}_B = 5\text{ d}$, $\text{CI}_B = 0.20 \implies \text{pDRAG}_B = 1.0\text{ d} \implies \Delta V_B = \$250{,}000$.
- The **Critical Value Path** prioritizes activities by $\Delta V_i$ (and net acceleration ROI $\Delta V_i - C_{\text{crash}, i}$) rather than deterministic duration alone.

### 2.3 Value Creation vs. Value Destruction Decomposition

Every schedule change, update, What-If branch, or Skedy proposal decomposes $\Delta V = V(\pi) - V(\pi_0)$ into:
- **Value Creation (+):** (a) *Earlier Revenue / COD* ($+\Delta \text{NPV}_{\text{rev}} + \Delta \text{Bonus}$), (b) *Cost Avoidance* ($-\Delta C_{\text{direct/indirect/idle}}$), (c) *Risk Reduction* ($+\Delta P(\text{target})$, lower tail exposure).
- **No Impact (0):** Changes absorbed by non-driving float with zero cost or risk shift.
- **Value Destruction (−):** (a) *Delay to COD* (lost revenue, LD penalties, financing drag), (b) *Cost Increase* (CAPEX overrun, crash spend exceeding $V_d$ gain, idle crews), (c) *Risk Increase* (SDPM buffer erosion, higher variance).

---

## 3. Screen & Board Coverage Matrix (`S01`..`S04` ↔ `SDV-01`..`SDV-24`)

| Board ID | Permanent Screen / Surface | Canvas Mode | Board Title & Purpose | States (max 6) | Requirements Covered |
|---|---|---|---|---|---|
| `S01` | **`F222`** (Full window + Simple extra tab) | After-only (6 lifecycle states) | **Value & SDPM Lifecycle Workbench (`F222`)**: Client/Contractor/Joint Value Function projections, $P_{50}/P_{80}$ Project Value NPV curve, Value Creation/Destruction needle, `pDRAG × V_d` ranking, and 6-phase SDPM rail (`Tender` → `Baseline Lock` → `Fever & NPV` → `What-If & RL` → `COD / RFSU` → `Handover`) | 6 states (`s1_tender`, `s2_baseline`, `s3_fever`, `s4_recovery`, `s5_rfsu`, `s6_handover`) | `SDV-01`..`SDV-14` (14 rows) |
| `S02` | `F80` / `F192` / `F208` | Before & After (4 states) | **Counterfactual What-If Value Studio**: Multi-branch What-If matrix, 6-bar Value Creation/Destruction waterfall, `E[V]` vs `P(Success)` Pareto scatter, and option-gated `rcpsp-rl` Value Optimizer | 4 states (`before`, `after`, `pareto`, `rl_opt`) | `SDV-15`..`SDV-17` (3 rows) |
| `S03` | `P6BP` / `U04` Right Inspector | Before & After (3 states) | **Docked `pDRAG × V_d` & SDPM Buffer Strip**: Closed-by-default bottom `P6BP` Value tab + `U04` Right-Inspector card showing `DRAG`, `CI`, `pDRAG`, `V_d`, `ΔV_i`, and activity buffer hours synced to Gantt selection | 3 states (`before`, `after`, `inspector`) | `SDV-18`..`SDV-19` (2 rows) |
| `S04` | `AgentTab` / `SimpleWorkbench` / `F173` | Before & After (4 states) | **Skedy Value Copilot, Playbooks & MCP**: Deterministic $\Delta E[V]$ + $\text{pDRAG}$ impact strip on every `T1` proposal card, `Fork as What-If`, 6 `SDPM_VALUE_PLAYBOOKS`, and `solv.value.*` MCP tools | 4 states (`before`, `after`, `playbooks`, `mcp`) | `SDV-20`..`SDV-24` (5 rows) |

*Orphan check:* 24/24 `SDV` requirements map to `S01`..`S04`; 4/4 boards map to registered Solvarium surfaces (`0` orphan features, `0` orphan boards).

---

## 4. Detailed Requirements (`SDV-01`..`SDV-24`)

### Domain 1 — One Project Value Function & `pDRAG × V_d` Core (`SDV-01`..`SDV-06`)

| ID | Slice | Screen | Board | Requirement | Acceptance |
|---|---|---|---|---|---|
| `SDV-01` | VS-1 | Engine / `F222` | `S01` | Pure deterministic Value Function module `app/src/analysis/value/valueFunction.js` computing `evaluateProjectValue(project, plan, valueSpec)` across `Client`, `Contractor`, and `Joint` projections plus exact additive Value Creation / Destruction decomposition (`diffProjectValue`) with `0` wall-clock or unseeded RNG calls. | Hand-computed unit tests in `test-value-function.mjs` verify $V(\pi)$, Client/Contractor/Joint projections, and exact additive $\Delta V$ decomposition (`sum(terms) === deltaV` within `1e-6`). |
| `SDV-02` | VS-1 | Engine / `F73` / `F189` | `S01` | Automatic hydration of `valueSpec` and $V_d$ (`$/day`) from existing project domains (`F32`/`F73` discount rate & payment milestones, `project.dayCost` & `penaltyPerDay`, `F189` LD milestones/caps, `F43`/`F63` fixed SDPM targets), persisted in `project.ext.F222` and `.slv` (`SLV1`). | Opening a project with `F73` or `F189` data populates $V_d$ and `valueSpec` automatically; saving and re-opening `.slv` round-trips `ext.F222` losslessly. |
| `SDV-03` | VS-1 | Engine / `F43` | `S01` | Project Value Probability Distribution & Risk-Adjusted $E[V(\pi)]$: evaluates $V(\pi)$ across SDPM Three Scenarios (`Opt`, `Most Likely`, `Pes`) and seeded Monte Carlo (`mc.js`), producing $E[V]$, $P_{50}[V]$, $P_{80}[V]$, $P(T \le T^*)$, $P(C \le C^*)$, and Value Creation/Destruction needle state. | On `A20` and `Corridor 5-Update Series`, $E[V]$, $P_{50}[V]$, and $P_{80}[V]$ are deterministic for fixed seed and match `riskTargets.js` probability curves. |
| `SDV-04` | VS-1 | Engine | `S01` / `S03` | Five-Step Activity Value Impact table (`computeActivityValueImpact`): computes per-activity $\text{DRAG}_i$ (`wd`), Criticality Index $\text{CI}_i \in [0,1]$, Probabilistic Drag $\text{pDRAG}_i = \text{CI}_i \times \text{DRAG}_i$, daily value $V_d$, and $\Delta V_i = \text{pDRAG}_i \times V_d$, highlighting the **Critical Value Path**. | Passes `Solar VBP Golden` vector (`Vd=250000`: Act A `10d * 0.70 = 7d -> $1,750,000`; Act B `5d * 0.20 = 1d -> $250,000`) and ranks `Riverside Depot` activities deterministically. |
| `SDV-05` | VS-4 | `engine-rs` / `F192` | `S02` | Option-gated Value-Driven Optimizer (`optimizeValue` + `rcpsp-rl` value-reward mode): searches priority orders and optional crash cuts maximizing $E[V(\pi)]$ subject to `auditSchedule` strict feasibility (`0` precedence/capacity violations), keeping default `AIRL` bit-identical (ADR `0003`). | On `Riverside Depot` and `level-60`, `optimizeValue` returns `audit.ok === true` with $E[V(\pi_{\text{opt}})] \ge E[V(\pi_{\text{AIRL}})]$ while `test:airl-clash` stays 100% green. |
| `SDV-06` | VS-1 | `F222` | `S01` | Stakeholder Projection Switcher (`Client: NPV / COD / CAPEX` · `Contractor: Margin / Cash / LD / Entitlement` · `Joint Convergence`) + Value Preset Profiles with live $V_d$ sensitivity tornado. | Switching between `Client`, `Contractor`, and `Joint` projections updates KPIs and waterfall lens in `< 50 ms` from one shared engine solve. |

### Domain 2 — Full 6-Phase SDPM Lifecycle Workbench (`F222`, Board `S01`, `SDV-07`..`SDV-14`)

| ID | Slice | Screen | Board | Requirement | Acceptance |
|---|---|---|---|---|---|
| `SDV-07` | VS-2 | `F222` | `S01` | Register permanent screen `F222` (`Value & SDPM Lifecycle`, short: `Value & SDPM`) in `app/src/workspace/catalog.js`, `app/scripts/fid-lock.json`, `app/src/workspace/features/F222.js`, and `app/src/workspace/windows/F222Window.jsx`, plus optional Simple Mode extra tab in `simpleMode.js` (keeping `DEFAULT_TABS = ['gantt', 'res', 'reports']`). | `node scripts/test-fid-lock.mjs`, `npm run test:registry`, and `node scripts/test-simple-mode.mjs` pass; `?r=F222` mounts `F222Window` with `data-screen="S01"`. |
| `SDV-08` | VS-2 | `F222` | `S01` | **Stage 1 — Tendering & VBP Bid**: 3-scenario (`Opt`/`ML`/`Pes`) uncertainty builder, target confidence slider ($q = 50\text{--}95\%$), automatic Time & Cost Contingency Reserve (`target - probable`), and Client NPV vs Contractor Bid Margin convergence card. | `A20` at `q=70%` reproduces `23.05 wd` target and `4.05 wd` time reserve; bid $E[V]$ updates deterministically across $q$. |
| `SDV-09` | VS-2 | `F222` / `F63` | `S01` | **Stage 2 — Contract Baseline & SDPM Target Lock**: One-click `Lock SDPM Targets & V_d` capturing fixed project & WBS targets (`fixTargets`), binding `F189` COD/LD milestones & $V_d$, generating the backward Critical Schedule (`criticalSchedule`), and stamping baseline provenance. | Locking baseline freezes `fixed.targets` at `dataDate`, syncs `F63` & `F209`, and supports 1-step Undo. |
| `SDV-10` | VS-3 | `F222` / `F63` | `S01` | **Stage 3 — Execution Fever Chart, Value Needle & NPV Distribution**: SVG **SDPM Fever Chart** (`% Scope Done` vs `% Buffer Consumed`, Green `<50%`, Watch `50–100%`, Over `>=100%`), **Project Value (NPV) Probability Curve** ($P_{50}/P_{80}$), and **Value Creation/Destruction Gauge** across update periods. | Loading `Corridor 5-Update Series` plots all 5 data-date points on the Fever Chart and $E[V]$ trend with exact `trendPoint` probabilities. |
| `SDV-11` | VS-4 | `F222` / `F80` | `S01` | **Stage 4 — `pDRAG × V_d` Recovery & RL What-If Generator**: Generates top deterministic recovery branches (`Accelerate Top pDRAG Activity`, `Re-level via rcpsp-rl`, `Re-sequence Soft Logic`, `Second Shift Bottleneck`) ranked by net $\Delta E[V]$ and buffer restored. | Clicking `Generate Value Recovery` produces audited feasible branches ranked by $\Delta E[V]$ without mutating the live project until accepted. |
| `SDV-12` | VS-5 | `F222` / `F131` | `S01` | **Stage 5 — Commissioning, COD & RFSU Gate**: Subsystem turnover readiness matrix, driving `pDRAG` blockers to Mechanical Completion / COD / RFSU, live COD value-at-stake ($V_d \times \text{days at risk}$), capped LD exposure, and RFSU Gate status (`Ready` / `Watch` / `Blocked`). | Selecting any COD/RFSU milestone lists exact driving `pDRAG` predecessors, buffer hours, dollar exposure, and gate verdict. |
| `SDV-13` | VS-5 | `F222` / `F198` | `S01` | **Stage 6 — Handover & Entitlement Close-Out Dossier**: Full lifecycle value attribution (Tender $E[V_0]$ → Locked Baseline $V_{\text{BL}}$ → Final $V_{\text{final}}$), Contractor entitlement / Excusable vs Non-Excusable delay split (`F112`/`F113`), and cited Handover Dossier export (`handoverDraft`). | Every figure in the exported Handover Dossier carries a `[n]` source citation (`cpm`, `bl`, `riskTargets`, `valueFunction`, `contract`) with `0` uncited numbers. |
| `SDV-14` | VS-2 | `F222` | `S01` | 6-Stage Lifecycle Gate Rail & Audit Log: Interactive stage rail (`1..6`) at top of `F222` with live gate badges (`ok` / `watch` / `over` / `locked`) persisted per project in `api.prefs('F222')` and logged to `F160`. | Clicking any stage button `1..6` transitions state via real DOM click and persists across window close/reopen. |

### Domain 3 — Counterfactual What-If Studio & Docked `pDRAG` Strip (`S02` & `S03`, `SDV-15`..`SDV-19`)

| ID | Slice | Screen | Board | Requirement | Acceptance |
|---|---|---|---|---|---|
| `SDV-15` | VS-4 | `F80` / `F208` | `S02` | Value-Based What-If Comparison Columns & 6-Bar Value Creation/Destruction Waterfall inside `F80` Scenarios and `F208` Now-vs-Levelled / Simple Compare: shows $E[V]$, $\Delta V$, $P(\text{target})$, and Buffer % alongside Finish and Cost. | Opening `F80` or `F208` with 2+ scenarios renders $\Delta V$ and $P(\text{target})$ columns plus the expandable 6-bar additive waterfall. |
| `SDV-16` | VS-4 | `F192` | `S02` | Add `Expected Project Value E[V] ($)`, `SDPM Success Probability (%)`, and `Total pDRAG (d)` as selectable X/Y/Color axes in `F192` Optimize scatter to reveal the Value-Confidence Pareto frontier. | Selecting `X = SDPM Success Prob (%)` and `Y = Expected Project Value ($)` in `F192` highlights Pareto-optimal plans with `0` page errors. |
| `SDV-17` | VS-4 | `F80` / `F222` | `S02` | Counterfactual Activity Attribution (`Why ΔV?`): ranks the top 5 activities explaining $\Delta V$ between any two branches (`ΔDRAG`, `ΔCI`, `ΔpDRAG`, `ΔV_i`, and crash/idle delta). | Comparing any What-If branch vs Baseline lists exact activity-level causal drivers summing to the branch's schedule value delta. |
| `SDV-18` | VS-6 | `P6BP` | `S03` | Optional `Value & pDRAG` tab inside `P6BP` bottom panel (closed by default per `panes-closed-by-default.md`) displaying project $E[V]$, Fever badge, and the selected activity's `DRAG`, `CI`, `pDRAG`, `V_d`, `ΔV_i`, and SDPM buffer share. | Default boot keeps bottom pane closed; clicking `P6BP > Value & pDRAG` updates metrics live on Gantt activity click. |
| `SDV-19` | VS-6 | `U04` | `S03` | Right-Inspector (`U04`) quick VBP card on selected activity showing `ΔV_i = pDRAG_i × V_d`, Criticality Index, Activity Buffer (h), and 1-click `Propose -1d Acceleration` preview. | Clicking `Propose -1d Acceleration` stages a non-mutating What-If preview card with exact net payoff `V_d * pDRAG_gain - crashCost`. |

### Domain 4 — SOTA AI UX: Skedy Value Copilot, Playbooks & MCP (`S04`, `SDV-20`..`SDV-24`)

| ID | Slice | Screen | Board | Requirement | Acceptance |
|---|---|---|---|---|---|
| `SDV-20` | VS-7 | `AgentTab` / `SimpleChatPane` | `S04` | Deterministic **Value Impact Preview Strip** on every Skedy `T1` proposal card: displays engine-computed $\Delta \text{Finish}$, $\Delta E[V]$, $\Delta P(\text{target})$, $\Delta \text{Buffer \%}$, and Value Creation/Destruction badge before `Accept`. | Every Skedy proposal card renders engine-computed $\Delta E[V]$ and $\Delta P(\text{target})$ (never LLM-guessed prose numbers) with 1-step `Undo` on `Accept`. |
| `SDV-21` | VS-7 | `AgentTab` / `SimpleChatPane` | `S04` | One-click `Fork as What-If` button on every Skedy proposal card alongside `Accept` and `Reject`, saving the proposal as an `F80` / `F222` scenario branch without mutating the active schedule. | Clicking `Fork as What-If` creates a named `F80` scenario with identical dates and $E[V]$ while leaving `api.project()` untouched. |
| `SDV-22` | VS-7 | `SimpleWorkbench` / `AgentTab` | `S04` | Export `SDPM_VALUE_PLAYBOOKS` (6 lifecycle playbooks: `Tender VBP Bid`, `Lock SDPM Targets`, `Fever & Value Audit`, `Rank Top pDRAG × V_d Risks`, `Maximize Value What-If`, `Cited Handover Dossier`) in `simplePlaybooks.js` keeping `SIMPLE_PLAYBOOKS.length === 6`. | `node scripts/test-simple-workbench.mjs` passes (`SIMPLE_PLAYBOOKS.length === 6`) and all 6 `SDPM_VALUE_PLAYBOOKS` run deterministically offline. |
| `SDV-23` | VS-7 | `F173` / MCP | `S04` | Expose deterministic MCP & CLI tools (`solv.value.evaluate`, `solv.value.pdrag`, `solv.value.whatif_rank`, `solv.sdpm.fever_status`) in `server/bridge` / `F173` with `--dry-run` proposal enforcement. | `test:mcp` and `test:bridge` verify all 4 tools return exact `valueFunction.js` / `riskTargets.js` JSON payloads. |
| `SDV-24` | VS-7 | CI / Ratchets | `S01`–`S04` | Full Solvarium ratchet compliance: `0` new JSX English literals (`test:jsx-literals`), `0` new raw CSS hex/px (`test:css-raw-ratchet`), `0` comment-line growth (`test:rules` `<= 26091`), `0` bare `catch {}` (`test:safe`), `<= 800` lines/file (`test:shell`), EN + ID i18n parity (`test:locale-parity`), and `0` client codes (`test:no-client-codes`). | All repository gates pass with `0` new failures and Spekin dual review (`Spec` + `Standards`) reports clean verdicts. |

---

## 5. Tracer-Bullet Vertical-Slice Tickets (`VS-1`..`VS-7`)

1. **`VS-1` — VBP Engine (`V(π)`, Client/Contractor/Joint Projections & `ΔV_i = pDRAG_i × V_d`) (`SDV-01`..`SDV-04`, `SDV-06`)** — `app/src/analysis/value/valueFunction.js` + failing-first `app/scripts/test-value-function.mjs` (including `Solar VBP Golden`, `A20`, and `Riverside Depot`).
2. **`VS-2` — Permanent Screen `F222` Shell + Stages 1 (Tender VBP Bid) & 2 (Baseline & Target Lock) (`SDV-07`..`SDV-09`, `SDV-14`)** — `F222.js`, `F222Window.jsx`, `catalog.js`, `fid-lock.json`, `simpleMode.js`.
3. **`VS-3` — Stage 3 SDPM Fever Chart, NPV Probability Curve & Value Creation/Destruction Gauge (`SDV-10`)** — SVG charts in `F222` tested on `Corridor 5-Update Series`.
4. **`VS-4` — Stage 4 Counterfactual What-If Studio, `optimizeValue` (`rcpsp-rl`) & `F80`/`F192`/`F208` (`SDV-05`, `SDV-11`, `SDV-15`..`SDV-17`)** — Multi-branch value waterfall, `Why ΔV?` attribution, and Pareto axes.
5. **`VS-5` — Stage 5 COD/RFSU Readiness Gate & Stage 6 Cited Handover/Entitlement Dossier (`SDV-12`..`SDV-13`)** — Subsystem turnover blockers + cited `handoverDraft` integration.
6. **`VS-6` — Docked `P6BP` Value & `pDRAG` Tab + `U04` Inspector Card (`SDV-18`..`SDV-19`)** — Closed by default, live Gantt selection sync.
7. **`VS-7` — Skedy Value-Delta Proposal Cards, `Fork as What-If`, `SDPM_VALUE_PLAYBOOKS` & `solv.value.*` MCP (`SDV-20`..`SDV-24`)** — Full ratchet & dual-review gate.

---

## 6. Mainline Implementation Status (`main`, 2026-12-21)

Summary: **24 passed · 0 partial · 0 missing** (zero `F215` references; all extension data persisted in `project.ext.F222`, and all 146 `ws.vbp.*` + 13 `ws.p6bp4.vbp_*` keys translated across all 12 shipped locales).

| ID | Status | Implementation Evidence (`main`) |
|---|---|---|
| `SDV-01` | `passed` | `app/src/analysis/value/valueFunction.js` (`< 800` lines, `0` clocks, `0` React imports): `evaluateProjectValue` across `client`, `contractor`, `joint` projections and exact 6-bar additive `diffProjectValue` (`reconciled: true`). |
| `SDV-02` | `passed` | `hydrateValueSpec` reads `project.ext.F222` only and hydrates from `F73`, `F189`, `F63`, `project.dayCost`, `penaltyPerDay`, and user `valuePerDay`; unconfigured monetary fields default to `0` with explicit `isAssumed: true`, `assumptions`, and `sources` (no invented defaults). `.slv` (`SLV1`) round-trip verified in `test-value-function.mjs`. |
| `SDV-03` | `passed` | `evaluateValueDistribution` pairs `riskTargets.js` (`targetRows` 3-scenario `Opt`/`ML`/`Pes`) and seeded `mc.js` (`simulate`) draws with rational inverse-normal `invNorm` (`invNorm(0.95) = 1.645`). |
| `SDV-04` | `passed` | `computeActivityValueImpact` takes DRAG strictly from `computeDragTable` (`0` when absent) and CI from `mc.js` `simulate` (`mcRes.crit`) when uncertainty inputs exist, else deterministic CPM criticality (`1`/`0`) flagged `ciEstimated: true`. Verified on `Solar VBP Golden`, un-injected parallel DAG, and `Riverside Depot`. |
| `SDV-05` | `passed` | `optimizeValue` runs `auditSchedule` on every branch (`audit.ok` requires `0` precedence/capacity violations), removes fabricated `B3_SecondShift` and hardcoded `$12,000` spend, and keeps `test:airl-clash` bit-identical. |
| `SDV-06` | `passed` | `F222Window.jsx` switches `Client`, `Contractor`, and `Joint` projections plus live `valuePerDay` and `targetConfidence` controls from shared memoized engine state. |
| `SDV-07` | `passed` | Permanent screen `F222` registered in `catalog.js`, `fid-lock.json`, `F222.js`, `F222Window.jsx` (`data-screen="S01"`), and `simpleMode.js`; `test:fid-lock`, `test:registry`, and `test:simple-mode` pass. |
| `SDV-08` | `passed` | Stage 1 Tender & VBP Bid computes 3-scenario / MC contingency reserve across $q = 50\text{--}95\%$; `A20` at $q=70\%$ reproduces `23.05 wd` target and `4.05 wd` reserve in `test-value-function.mjs`. |
| `SDV-09` | `passed` | Stage 2 `lockSdpmTargets` invokes `fixTargets`, backward `criticalSchedule`, `addBaselineCopy` + `assignBaselineSlot` (`F209`), `F63` fixed/trends sync, `F189` milestone/LD binding, `provenance` stamp, and `api.commit` 1-step Undo. |
| `SDV-10` | `passed` | Stage 3 Fever Chart & NPV curve plot real update periods (`versions` / `F63.trends` / `corridor_1..5.json` 5 real data-date points) and fall back to 1 current point when no history exists (no hardcoded multipliers). |
| `SDV-11` | `passed` | Stage 4 generates `auditSchedule`-verified recovery branches (`B0_Baseline`, `B1_CrashTopPDrag`, `B2_RcpspRl`, optional `B3_Airl_LFT`) ranked by Joint $V(\pi)$ without mutating live project state until committed. |
| `SDV-12` | `passed` | Stage 5 tightens `MILESTONE_NAME_RE` (word-bounded, dropping bare `mc`) and adds per-milestone selection listing driving `pDRAG` predecessors, buffer hours, and dollar exposure (`valueAtStake + ldExposure`). |
| `SDV-13` | `passed` | Stage 6 Handover & Entitlement Dossier (`handoverDelay.js` + `F222Window.jsx`) computes full lifecycle value attribution (`Tender E[V0]` -> `Locked Baseline (+EoT)` -> `Handover Realized V`) and `F112` (`asPlannedAsBuilt`, `MIP 3.1/3.2`) + `F113` (`tiaRun` / `concurrency`, `MIP 3.6/3.7` & `MIP 3.3`) + `F18` (`registerTotals`) Excusable (Compensable vs Non-Compensable/Concurrent) vs Non-Excusable delay split, LD relief, prolongation recovery, and 6 cited records (`cpm`, `valueFunction`, `riskTargets`, `bl`, `contract`, `forensics`) in `.md` `handoverDraft`. |
| `SDV-14` | `passed` | 6-stage rail persists per project via `api.prefs('F222')` (`stage:<projKey>`), localizes all 6 stage tabs and badges across 12 locales, logs stage transitions to `F160` (`createAuditLog().append`), and computes dynamic gate badges across all 6 stages. |
| `SDV-15` | `passed` | `F80Window.jsx` and `SimpleCompare.jsx` (`F208`) render `E[V]`, $\Delta V$, $P(\text{target})$, `Buffer %`, and the expandable 6-bar additive value waterfall (`test-whatif-value-studio.mjs`). |
| `SDV-16` | `passed` | `F192Window.jsx` / `F192Chart.jsx` add `Expected Project Value E[V] ($)`, `SDPM Success Probability (%)`, and `Total pDRAG (d)` X/Y/Colour axes plus Pareto frontier highlighting (`test-optimize-screen.mjs`, `test-whatif-value-studio.mjs`). |
| `SDV-17` | `passed` | `attributeValueDelta` (supporting optional `altProject` for duration-driven $\Delta\text{DRAG}$ shifts) powers `Why ΔV?` top-5 causal attribution across `F222` Stage 4, `F80Window.jsx`, and `SimpleCompare.jsx`. |
| `SDV-18` | `passed` | `P6BP` `Value & pDRAG` tab (`ValuePDrag.jsx`, `data-screen="S03"`) is closed by default, updates live on Gantt selection, and is localized across all 12 shipped locales (`0` hardcoded JSX literals). |
| `SDV-19` | `passed` | `QuickVbpBody` (`u04-vbp-card`, `data-feature="SDV19"`) in `InspectorBody.jsx` / `InspectorDock.jsx` / `U04Window` and `ValuePDrag.jsx` render live `ΔV = pDRAG × Vd`, `CI`, buffer hours, and non-mutating `-1d` acceleration preview. |
| `SDV-20` | `passed` | `computeProposalValueMeta` renders deterministic engine-computed $\Delta\text{Finish}$, $\Delta E[V]$, $\Delta P(\text{target})$, $\Delta\text{Buffer \%}$, `Top pDRAG`, and Value Creation/Destruction zone on both Simple Mode (`SimpleChatPane.jsx`) and Full Mode (`ProposalValueStrip.jsx` inside `AgentTab.jsx` / `AgentDrawer` / `DockAgent.jsx` via `scenarios.js` `attachProposalImpact`) with 1-step Undo on `Accept`. |
| `SDV-21` | `passed` | One-click `Fork as What-If` (`forkProposalToF80Scenario` in Simple Mode and `forkAgentProposalWhatIf` + `data-testid="agent-fork-whatif"` in Full Mode `ProposalValueStrip.jsx`) creates a real named `F80` scenario with identical dates and $E[V]$ while leaving `app.project` untouched. |
| `SDV-22` | `passed` | `SDPM_VALUE_PLAYBOOKS` (6 playbooks) and `SIMPLE_PLAYBOOKS.length === 6` run deterministically offline; `answerOfflineQuestion` checks `handover` before `npv|value|sdpm`. |
| `SDV-23` | `passed` | `server/bridge/value.mjs` and in-app plugin host expose `solv.value.evaluate`, `solv.value.pdrag`, `solv.value.whatif_rank`, and `solv.sdpm.fever_status` with `--dry-run` enforcement (`test:mcp`, `test:bridge`). |
| `SDV-24` | `passed` | All repository ratchets pass: `test:jsx-literals` (`0` new literals), `test:rules` (`<= 26091` comments, `44` clocks), `test:safe` (`0` new bare catches), `test:shell` (`<= 800` lines), `test:pl5-worker`, `test:layering`, 12-locale `test-help-i18n.mjs` & `test-analysis-i18n.mjs` parity, `test:fid-lock`, and `npm --prefix app run build`. |

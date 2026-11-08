# Roadmap: Skedy works like a principal planner (offshore benchmark, then any industry)

Owner request 2026-11-08: test the Skedy workflow by recreating several scenarios of an offshore platform-reuse T&I campaign, so the model shows how a senior / principal planning engineer works; later a `/skedy` plugin (built with `superpowers:writing-skills` and `yra-sk-likepstack`) usable inside Solvarium for any industry, the way ALICE Technologies claims "any industry", covering each industry's standards, scope of work and contract types. Live state: [../handoff/skedy-principal-planner.md](../handoff/skedy-principal-planner.md). Related: [skedy-accuracy.md](skedy-accuracy.md) (eval sets, ratchet, builder benchmark S5), [skedy-agentic.md](skedy-agentic.md) (A2 plan-and-execute on branch `ag/skedy`, not merged), [intelligent-scheduling.md](intelligent-scheduling.md).

Client data rule: the scenarios are synthetic. They follow how such campaigns are planned (work packages, vessel campaigns, mobilisation milestones, 24/7 marine calendar), never a client's names, codes, dates or numbers. A real project schedule may be used only as a local, gitignored fixture (the `AIRL_P6_DIR` / `fixtures.local.json` pattern) that skips in CI.

## How a principal planner works (the workflow under test)

| Stage | What the planner does | What Skedy must do | Measured by |
|---|---|---|---|
| scope | Read the scope of work and contract type (EPCI lump sum, day-rate spread, reimbursable), fix key and contractual dates, list exclusions | Ask the builder questions; keep exclusions out | builder answers |
| build | WBS by work package and campaign; activities sized for the method; logic incl. SS / FF with lags; offshore 24/7 calendar beside a 5-day engineering calendar; vessels as resources | Produce a schedule a principal planner would sign | `plannerChecks.js` + `builderScore.js` |
| review | Open ends, DCMA, mob / demob per vessel, zero-duration milestones, one HLV in one place, just-in-time mobilisation, donor kept producing (shut-in late) | Health answers that explain, not just flag | planner checks, DCMA |
| event | A vessel slips, weather loss (WOW), a change order, in planner shorthand ("HLV mob slips 10 days") | Turn the sentence into the right edit on the right scope | scenario turns |
| impact | Finish movement = delay minus float on the path; new critical path | Answer with numbers from CPM | runner impact check |
| recover | Crash, parallel work, resequence, with cost (spread day rates) | Crash advice ranked, proposals only | runner recover check |

## Gap list (measured 2026-11-08 on the three references in `app/src/agent/samples/offshoreScenarios.js`)

| # | Gap | Evidence |
|---|---|---|
| G1 | Builder without a model returns the warehouse sample for every brief; no offshore (or any other industry) template | `scheduleBuilder.js` `mockSpec` |
| G2 | Planner shorthand misses: "HLV mob slips 10 days", "heavy lift vessel arrives one week late", "Allow 2 days WOW on the topside lift" give no edit | probe 2026-11-08 |
| G3 | Scope by plain words over-matches: "Pile installation will be 25% slower" hits pile fabrication, pile cutting, transit and load-out; "Pipelay will take 3 days longer" hits the mob and demob rows | probe 2026-11-08 |
| G4 | DCMA #12 critical path test fails on a clean schedule whose critical activity drives its successor through an SS link (it extends the finish of E10, the chain runs from its start) | `dcma.js` CP1 on reuse-total: "delay 10 wd at E10 → finish ±0" |
| G5 | Critical-density and high-float thresholds are construction defaults; a linear marine campaign is 50 %+ critical and early engineering / long-lead procurement carry high float by design | reuse-total 21 / 39 critical, reuse-topside high-float FAIL |
| G6 | One calendar per project: no 5-day engineering calendar beside the 24/7 marine calendar; durations are whole days, the real practice is hours | `checkSpec` `workdays` |
| G7 | CPM critical path ignores a one-unit vessel: two platforms sharing one HLV show both as critical in parallel unless the planner hard-links them | two-platforms before the vessel link |
| G8 | No industry standards, scope-of-work or contract-type knowledge beyond the generic packs | `knowledge/packs.js` |

## Phase A — offshore principal-planner benchmark (now)

| # | Step | Observable acceptance |
|---|---|---|
| P1 | Scenario pack: three synthetic references (total reuse relocation, topside reuse on a new jacket, two platforms one HLV), planner expectations by name concept, planner turns | `offshoreScenarios.js`; each reference builds with no problem, one start, one finish (done, this commit) |
| P2 | Principal-planner checks `src/agent/plannerChecks.js` (pure) + `test:planner-checks` | every reference scores 100; each targeted mutation drops exactly its own check; the warehouse sample scores low on every offshore scenario |
| P3 | Workflow runner `test:skedy-offshore`: build, review, event, impact, recover stages per scenario; failing turns enter as `pending` with a reason; floors only rise | suite prints a stage table; impact = max(0, delay − float) on CPM; a lost pass is red; in CI |
| P4 | Live-model probe (local, not CI) `scripts/probe-skedy-offshore-model.mjs`: the builder through the connected model (Claude login) on the three briefs, scored by P2 + `scoreBuild` | table of scores per brief; skips with a message when no model is connected |
| P5 | Fix the measured gaps one per commit, failing case first: G2 shorthand (vessel words, WOW, slips), G3 scope ranking (name head-word match over loose tokens), G4 CP test drives the start when the activity's start is driving, G1 offshore T&I sample template | pending count down, no case lost, `test:agent` and `test:dcma-strict` green |
| P6 | Report: HTML artifact with the stage scorecard and the gap table | link in the handoff |

## Phase B — `/skedy` industry skill plugin (after the owner confirms the shape)

Goal: one manager skill `skedy-mode` (principles, playbooks, autonomy limits), leaf skills per industry and per planner job, a help skill and a delegate agent, built with `superpowers:writing-skills` (tested skills: failing pressure scenario first) and `yra-sk-likepstack` (pstack shape). Each industry pack carries:

- Scope-of-work template: WBS levels by work package / work unit / campaign or area, typical activities and duration norms, key milestones.
- Standards the planner applies: AACE (29R-03 forensic, 49R-06 critical path, 57R-09 SRA), DCMA 14 with industry thresholds, GAO schedule guide, ISO 21500 / 19650, plus the industry's own (offshore: DNV-ST-N001 marine operations, weather windows and alpha factors, API RP 2A, ISO 19901-6; buildings: local codes, sequence by floor cycle; rail / road: possessions; power: outage windows; mining: shutdowns; process: turnaround SIMOPS).
- Contract types and what they change in the schedule: EPCI lump sum, reimbursable, day-rate marine spread (weather standby), FIDIC Red / Yellow / Silver (programme clause 8.3, EoT 8.5), NEC4 Options A–F (accepted programme, clause 31 / 32, compensation events), JCT, LOGIC (UK offshore), alliance / IPD.
- Planner playbooks: build from SOW, review, update, delay (TIA, windows), recovery, risk (QSRA, weather), claim support.

Industries in order: offshore oil and gas (from Phase A), buildings, civil infrastructure (road, rail, bridge), power and renewables (incl. offshore wind), process plant and turnarounds, mining. The "inside Solvarium" part: the packs feed the builder template, the planner checks profile (G5 thresholds per industry) and Skedy grounding.

## Open questions (owner)

1. Phase B shape: a Claude Code plugin (`/skedy` in Claude Code sessions, like gzsmgo) or an in-app Skedy skill pack (Skill Lab / SolvaMods inside Solvarium), or both from one source?
2. May the real offshore T&I schedule on this machine be used as a local gitignored fixture for a "real reference" score (never committed)?
3. Industry order for Phase B after offshore.

## Rules every step keeps

Failing test first; suites of the area; fast gate; CHANGELOG; What's new for a user-visible change; handoff row. No client data in any file or commit message. The model never edits: every edit passes `normalizeArgs` and `agent.resolveEditIntent` and the planner's Accept. `agent.js`, `steps.js`, `models.js` are claimed by `ag-skedy` (stale): P5 rule fixes that touch them wait for, or take over, that claim with a note to the holder.

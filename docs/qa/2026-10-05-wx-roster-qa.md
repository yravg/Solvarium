# Recorded QA: weather-risk Monte Carlo what-if and agent roster (2026-10-05)

Base: main 2dc90e7e (T-04-08 mc_what_if, T-04-06 roster / @ mentions). Build served with `vite preview` on :33150, Chromium 1500x900, Riverside Depot demo, no model connected (rules mode).
Suite: `app/scripts/test-e2e-wx-roster-ui.mjs`. Run: `PW_QA_SNAPSHOTS=0 PW_QA_OUT=<dir> PW_QA_SUITE=wx-roster SHOT_DIR=<dir>/shots UI_URL=http://localhost:33150 node --import ./scripts/qa-record-preload.mjs scripts/test-e2e-wx-roster-ui.mjs`

Result: 11 / 11 checks passed (run 2). Run 1 had 1 failure, a stale locator in the new test (`getByText('Show criticality')` matched the hint sentence before the chip button); the product was fine. Fixed with getByRole.

| # | Check | Result |
|---|---|---|
| 1 | Owner sentence gives P50 / P80 / P90 table | pass |
| 2 | Deterministic baseline stated | pass |
| 3 | "nothing to Accept", live schedule unchanged | pass |
| 4 | Assumptions: triangular, seed 42 | pass |
| 5 | No Accept button on a risk run | pass |
| 6 | Show criticality chip turns Gantt Risk criticality (MC) on | pass |
| 7 | "30% monsoon downtime on the HLV" is NOT a Monte Carlo run | pass |
| 8 | Models tab Agents card lists 13 agents | pass |
| 9 | Memory section: pack, version, what it does not remember | pass |
| 10 | @plan-schedule-bot reply labelled "memory: knowledge pack v1" | pass |
| 11 | No page errors | pass |

Riverside Depot, 10 % on 30 of 30 activities: baseline 20/11/2024, P50 03/12 (+13 d), P80 05/12 (+15 d), P90 05/12 (+15 d), 0 % chance of finishing by baseline.

Observations (not defects, for the owner):
- P80 equals P90 on this schedule: the table shows no tail spread.
- Model-connected `@agent` path is not covered here (no provider connected); only unit-tested with a stub.

Artifacts (local, not committed): `docs/qa/2026-10-05-wx-roster/` 7 screenshots + `wx-roster.webm`; Playwright trace `E:/orca/tmp/merge/qa2/trace/wx-roster.zip` (53 MB).

## Run 3: live model (Claude login, opus), `app/scripts/test-e2e-live-agent-ui.mjs`
Against the owner's dev server :33033, base 366c7b26. 6 / 6 checks passed.
- Chat default is Claude (login): pass.
- With a model on, the owner sentence still returns the rule-engine P50 / P80 / P90 table, no Accept button: pass (the model never answers `mc_what_if`).
- `@plan-schedule-bot` question is answered by the model, labelled "Plan & Schedule Bot · memory: knowledge pack v1", not the no-model pack quote: pass. The answer compared the Monte Carlo duration-spread option with the SolvaGen resource-downtime option, critiqued the earlier run (28 of 28 activities hit; weather affects exposed work only) and asked for real O / ML / P ranges.
- No edit proposal for a question, no page errors.
Evidence: `docs/qa/2026-10-05-wx-roster/11-13*.png`, `live-agent.webm` (local, untracked).
Hub: T-04-06 and T-04-08 were already at stage done.

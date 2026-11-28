# Solvarium development roadmap (repo copy)

Text extract of the roadmap canvas, taken 2026-11-28 from artifact version 1795879909-45a3 (board text "Draft 10 Oct 2026").
Owner view: https://claude.ai/artifact/DeTvLBHAU8RfP7d5NRk6sa (Claude sign-in only). This file is the copy every agent reads.
To refresh it: a Claude session reads the five boards (`project/Main.dc.html`, `Timeline`, `Sprint1`, `Cadence`, `Risks`) with the
Artifact tool and rewrites this file; any other agent asks the owner. Dates are the owner's proposals; requirement status lives in
`docs/requirements/planlabai.prd.md`, not here.

## Overview (as of the draft, 10 Oct 2026)

224 of 264 requirements done (35 partial, 5 missing). Goal: a v1 release candidate on 1 January 2027.
Twelve weeks, six two-week sprints, four gates.

| Sprint | Dates |
|---|---|
| Sprint 1 | 12-23 Oct |
| Sprint 2 | 26 Oct-6 Nov |
| Sprint 3 | 9-20 Nov |
| Sprint 4 | 23 Nov-4 Dec |
| Sprint 5 | 7-18 Dec |
| Sprint 6 | 21 Dec-1 Jan (holiday weeks: release work only) |

| Gate | Date | Exit criteria |
|---|---|---|
| G1 Gate clean | 23 Oct | Every must-stay-green suite passes |
| G2 MVP exit | 20 Nov | XER round trip on 20 real schedules; bulk edit, scenario and assurance demos reproduce |
| G3 v1 exit | 18 Dec | Optimiser, alerts, TL chart and QSRA part 1 criteria met |
| G4 Release candidate | 1 Jan | Single-file regenerated, QA run recorded |

## Now (12 Oct-6 Nov, committed)

- Green gate: fix the 3 red checks left on main
- Team and trial follow-ups: server seats, trial gate on the other org write routes, password reset
- Spider solver gap: 36 field mismatches on clean fixtures
- Tooltip and right-click audit, four-panel layout review
- UI-003 and WS-003, once the owner supplies the source text
- Activity properties (F01) gap list: 11 of 14 pages thin against Spider; part A (Data, Resources, Switch) from week 2

## Next (9 Nov-4 Dec, likely)

- MVP exit: XER round trip on 20 real schedules
- Compare overlay (REC-034) and accept flow for alerts
- Optimize normal and strict modes (OPT-001)
- Pricing screen to server checkout, cancel and resume, real mail sender
- Performance from 2,000 activities (NFR-003 remainder)
- Activity properties part B: Production, Costs, Materials, Material sets, Performance

## Later (7 Dec-1 Jan, exploratory)

- v1 exit: optimiser beats P6 on j120, alerts demo with 10 or more recommendations, TL chart on the 361-activity viaduct
- QSRA part 1 flow
- Spider window gaps (58 across 33 windows): import of 55 parked tables, F57 availability in the leveller, backward / ALAP scheduling; owner ranks the top 15
- Activity properties part C: Calculated data, Links, Additional, References
- Live checks: Xendit, Paddle, PostgreSQL on a real server
- Release candidate: single-file rebuild, size budget, QA run
- v2 backlog: TIA pack, connectors, enterprise security

## Streams (timeline board; start sprint-week and length in weeks)

| Stream | Item | Start wk | Weeks | Owner |
|---|---|---|---|---|
| Quality and release | Fix 3 red checks on main | 0 | 2 | Claude |
| Quality and release | Nightly UI suites, CI health | 2 | 3 | Claude |
| Quality and release | Single-file rebuild, QA run | 10 | 2 | Claude |
| Engine and parity | Spider solver gap (36 left) | 0 | 5 | Hermes Zedd |
| Engine and parity | Levelled P6 XER re-export | 2 | 2 | Owner |
| Engine and parity | OPT-001 normal and strict | 4 | 3 | Hermes Zedd |
| Engine and parity | Optimiser vs P6 on j120 | 7 | 3 | Hermes Zedd |
| Workspace and UI | Tooltip and right-click audit | 0 | 3 | Claude |
| Workspace and UI | UI-003 split view | 2 | 3 | Hermes UI |
| Workspace and UI | WS-003 project page columns | 4 | 2 | Hermes UI |
| Workspace and UI | UI-004 tab set per tenant | 7 | 2 | Hermes UI |
| Workspace and UI | F01 parity A: Data, Resources, Switch | 2 | 3 | Claude |
| Workspace and UI | F01 parity B: Costs, Materials, Performance | 5 | 3 | Claude |
| Workspace and UI | F01 parity C: Calculated, Links, Additional | 8 | 2 | Claude |
| Agent and generative | Gen-014 follow-ups | 0 | 3 | Hermes Zedd |
| Agent and generative | REC-034 compare overlay | 4 | 3 | Hermes UI |
| Agent and generative | Alerts demo, 10+ recommendations | 6 | 4 | Hermes UI |
| Agent and generative | QSRA part 1 flow | 8 | 3 | Hermes Zedd |
| Spider windows gap | W-59 to W-68: limits, hotkeys, users, workflows | 0 | 1 | Claude |
| Spider windows gap | W-69 portfolio levelling, W-61/62, W-71 | 1 | 2 | Claude |
| Spider windows gap | GRP-002 distribution, areas screen, stakeholder matrix | 3 | 3 | Claude |
| Spider windows gap | Sample-dataset import (APP-012) | 5 | 3 | Claude |
| Platform and business | Team and trial follow-ups | 0 | 4 | Claude |
| Platform and business | Pricing to server checkout | 4 | 4 | Claude |
| Platform and business | NFR-003 performance from 2,000 | 6 | 4 | Claude |
| Platform and business | Xendit, Paddle, PostgreSQL live | 9 | 2 | Owner |

## Cadence

| When | Length | What | Output |
|---|---|---|---|
| Daily, async | 5 min | `coord.mjs status` before editing; claim files | No file collisions |
| Monday | 45 min | Sprint kickoff: pick cards, assign a lane, batch owner questions | Sprint list, owner questions with due dates |
| Wednesday | 15 min | Risk check: manager reports red gates, blocked and slipped items | Flagged items, one decision or re-plan |
| Friday | 30 min | Demo what merged; status brief (`docs/roadmap/friday-brief.md`); HANDOFF.md section | Brief, STATE.md replaced |
| Every 2nd Friday | 30 min | Retro and re-baseline Now / Next / Later against the gates | Updated roadmap, gate go / no-go |
| At each gate | 60 min | Full gate and QA run; owner signs the exit criteria | Gate record in docs/qa |

Rules: commit to Now only; planning and release are separate (the owner decides the release); owner answers in 2 working days,
then the written default applies; flag early with a number; never leave work unrecorded; one writer per area.

## Owner decisions (defaults apply when unanswered by the date)

| # | Decision | By | Blocks | Default |
|---|---|---|---|---|
| 1 | UI-003 split view and WS-003 columns: source text | 16 Oct | both rows | Keep current layouts |
| 2 | The 12 sharedKey features that keep a Spider key | 16 Oct | key clean-up | Keep the Spider keys |
| 3 | Netlify preview redeploy | 16 Oct | preview refresh | No redeploy |
| 4 | F01 engine-side fields (split, continuous work, adjustable duration, relative priority) | 6 Nov | F01 part A | Read-only |
| 5 | Q-OPT-1: meaning of "Strict" optimisation | 6 Nov | OPT-001 | Normal only |
| 6 | Q-ALR-1/2/3: compare overlay, Open / Accept, cost and days definitions | 6 Nov | REC-034, alerts demo | Use alerts/recommend.js |
| 7 | Q-QSR-1: default Monte Carlo iteration cap | 20 Nov | QSRA part 1 | 1,000 |
| 8 | Q-INT-1: first connector after XER | 4 Dec | connector work | Defer to v2 |
| 9 | Q-TIA-1: time-impact analysis methods | 4 Dec | TIA pack | Keep methods built |
| 10 | Where AIRL_SPIDER_DIR and the fixtures.local.json keys live | 16 Oct | real-export Spider gates | Keep skipping |

The owner's picks are stored only in the owner's browser (the Risks board); they are not in this copy.

## Risks

| Level | Risk | Fix |
|---|---|---|
| HIGH | Spider solver gap: 36 mismatches left, plus 165 in fixtures 17 to 19 with no explaining link | Time-box to two sprints; keep scoreActive false; ask for the P6 log evidence |
| HIGH | P6 XERs hold the unlevelled plan, so the P6 bar is not measurable | Owner re-exports after Level Resources in P6; the j120 gate depends on it |
| MED | New Spider options rest on hand-computed tests; DirTime as unix seconds and the PBS shape are assumptions | Check against real exports once the gate paths are set |
| MED | F01 parity edits styles.css and Header-area files another session claimed | Keep F01 work to its own files; claim first |
| MED | Several editors write the same repo at once | coord.mjs claims, one writer per area, stage only your own files |
| MED | Live services unverified: Xendit, Paddle, PostgreSQL, identity provider | Book live checks in Sprint 5 with the owner present |
| MED | Heavy UI suites run out of memory and are not in CI | One browser script at a time; nightly local run |
| LOW | Single-file build size headroom | test:singlefile-size prints the size (no byte limit since 2026-11-01) |
| LOW | Sprint 6 falls in the holiday weeks | Release work only |

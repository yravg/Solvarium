# Solvarium owner review answers, 2026-10-05 (from schedmate-review.review.json)

Source: `docs/plans/canvas-alignment/schedmate-review.review.json` (saved from `schedmate-review.html`). Hub project `schedmate-airlschedulingengine`.

## Standing rules from this review (apply to EVERY track)
1. **SolvaLevel (AIRL) levelling is the reference engine. Do not change its results.** It is already correct / close to planlab.ai. Any engine feature (F18, F57, anything touching `engine.js`, `analysis/parity/spider*.js`, AIRL levelling) must be **option-gated, default off**, and proven with a before/after **PSPLIB clash check** (same instances, same makespans with the option off; report effect with it on). A failing check = do not land.
2. **Benchmarks are a must** (OPT-020): AIRL vs PSPLIB (j30 / j120 etc.), vs Spider Project (use the results already stored in imported Spider `.json` / `.sprj` files), vs Primavera P6 (results stored in exported `.xer`). Reference: https://www.planlab.ai/blog/resource-scheduling-benchmarks (PlanLab claims vs P6 +21 %, MSP +26 %, Spider +9 % longer schedules). Goal: AIRL equal or better, shown with numbers.
3. **PlanLab buyer checklist is a must-have audit** of what we built: https://www.planlab.ai/blog/how-to-evaluate-ai-project-scheduling-software (10 criteria, 5/5 scale: 1 execute-not-describe, 2 complex real schedules, 3 P6/OPC/MSP round trip with no loss, 4 security/compliance, 5 customisation/extensibility, 6 grounding in project data with visible sources, 7 auditability + rationale per change, 8 collaboration + read-only client, 9 scalability/portfolio, 10 implementation/support).
4. Commit named paths only (never `git add -A`; main checkout has other people's WIP). Body ends `PRD: T-xx-yy` (Hub card code). Use a worktree `E:/devSchedule/wt-<track>` off origin/main, own port, no push from the worktree; coordinator merges.
5. Plain foreground terminal calls only. Build/dev: `node node_modules/vite/bin/vite.js ...`. `NODE_ENV=development npm ci --include=dev` only when no one else is running.

## A. Spider-canvas decisions
| ID | Answer | Note |
|---|---|---|
| F18a priority model | **Yes** | Behind an option, default off. Treat it like Spider Project does it. |
| F18b previous-version scheduling | **Yes** (after F18a) | Treat it like Spider Project does it. |
| F19 backward / ALAP / adjust durations | Later | parked |
| F57 per-day availability in levelling | **Yes** | BUT main levelling engine is AIRL: run PSPLIB clash check first; owner fears changing the engine that is already correct. Option-gated, default off. |
| F11 minimise parallel | No | drop |
| F66 per-field distributions | Later | parked |
| F51 named crew in chat agent | **Yes** | build |
| F45 IFC 4D | Later | parked |
| F37a Academic tier | No | drop |
| F37b sign-in-free viewer | Later | parked |
| F67 FTP/SFTP/cloud | Later | parked |
| F04/F69 hammock min qty, river scenes | No | drop |
| U10 grouped nav default | **Yes** | confirm, close the register (README text is stale) |

## B/C. Remaining PRD rows the owner marked "Build next"
UI-001 (finish all the remaining), UI-003, UI-004, ENG-004, WS-001, WS-002, WS-003, IMP-001 (**must have**: read every piece of information like Spider Project importing a P6 .xer), IMP-003, IMP-004, IMP-007, GEN-001, SCN-001, OPT-001, OPT-020 (**must**, see rule 2), TLC-006, HCK-007, ENG-013, SEC-001, SEC-006, SEC-007, NFR-003, OPT-004, DRG-004, REC-034.
"Need info": IMP-005. Unanswered (leave as is, ask later): the other 12 partial and 4 missing rows.

Items that need an outside service, account or the owner's own hands (P6 manual load, certificates, SLA, trigger host) are built up to the line and the remainder is listed in the track's report. Say so honestly; do not fake it.

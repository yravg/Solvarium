# Handoff archive

Long memory of the project, split from the old single HANDOFF.md (409 KB) on 2026-10-16. Text is unchanged and sections keep their original order.
Rule: a new session appends a dated `## YYYY-MM-DD, <topic>` section to the **newest** file; when it passes about 150 KB start the next file (`2026-10-w4.md`, then `2026-11.md`).
Source code comments that say "HANDOFF.md, '<section>'" mean the section of that name below.

| File | Covers |
|---|---|
| [2026-09.md](2026-09.md) | first handoff (2026-07-12), what exists, decisions, bugs, analysis suite (to 2026-09-29) |
| [2026-10-w1.md](2026-10-w1.md) | 1-5 Oct: PRD gap closure, Spider minute CPM / golden / floats / RSC, workspace programme, PlanLab waves |
| [2026-10-w2.md](2026-10-w2.md) | 6-12 Oct |
| [2026-10-w3.md](2026-10-w3.md) | 13-14 Oct: parity waves, final6, final7, wave 8 (newest) |

Feature handoffs: [clausarium-week-port.md](clausarium-week-port.md) (Clausarium week port, wave 1 done + wave 2 list), [feedback-inbox.md](feedback-inbox.md) (F204 Feedback button and inbox), [cpa.md](cpa.md) (Community plugins and agent doors MVP), [extensions-community.md](extensions-community.md) (Extensions, Community channels, zzTakeOff parity), [review-2026-11-03.md](review-2026-11-03.md) (3 Nov review fixes, F58 risk), [alice-parity.md](alice-parity.md), [intelligent-scheduling.md](intelligent-scheduling.md) (BEXEL-style generator).

## Section index

| File | Section |
|---|---|
| 2026-09 | What exists and where |
| 2026-09 | Decisions made (and why) |
| 2026-09 | Bugs hit in this session (avoid regressing) |
| 2026-09 | Since the first handoff (to 2026-09-24) |
| 2026-09 | Analysis suite (2026-09-29) |
| 2026-10-w1 | PRD v1.3.3 gap closure (1 Oct 2026) |
| 2026-10-w1 | Engine float on non-continuous calendars (fixed 2 Oct 2026) |
| 2026-10-w1 | Spider minute CPM (roadmap steps 1 and 2, 2 Oct 2026) |
| 2026-10-w1 | Spider golden gate and drag (roadmap steps 4 and 5, 2 Oct 2026) |
| 2026-10-w1 | Spider float set (roadmap step 3, 2 Oct 2026) |
| 2026-10-w1 | Spider resource-constrained scheduling (roadmap step 6, 2 Oct 2026) |
| 2026-10-w1 | Spider engine in the app (3 Oct 2026) |
| 2026-10-w1 | Spider in the app, second pass (3 Oct 2026) |
| 2026-10-w1 | Workspace programme: 87 screens (F01-F75 + U01-U12), state 3 Oct 2026 |
| 2026-10-w1 | Verification status (all green at handoff) |
| 2026-10-w1 | Continuing locally |
| 2026-10-w1 | Sensible next steps |
| 2026-10-w1 | 2026-10-03 Wave 2 merged into PR 6 (w2, c10, c11, c12) |
| 2026-10-w1 | 2026-10-03 w3 merged into PR 6 (F28 U06 U07 U08 U09 U12 + universal tooltips and right-click help) |
| 2026-10-w1 | 2026-10-03 PR 6 reconciled with main (PR 7, 8, 9, 10 merged) |
| 2026-10-w1 | 2026-10-03 canvas alignment merged on top of PR 6 (branch `claude/canvas-alignment-b`) |
| 2026-10-w1 | 2026-10-04 Option A ribbon complete, narrow reflow, parity B (local main, not pushed after 9c3eda5) |
| 2026-10-w1 | 2026-10-04 In-progress parity gap, autoresearch loop (local main, not pushed) |
| 2026-10-w1 | 2026-10-04 parity autoresearch, second pass (local main, not pushed) |
| 2026-10-w1 | 2026-10-04 PlanLab missing-requirements wave (local main, not pushed) |
| 2026-10-w1 | 2026-10-04 PlanLab wave 2: remaining PRD rows (local main, not pushed) |
| 2026-10-w1 | 2026-10-04 PlanLab wave 3: open PRD rows and the top panel (local main, not pushed) |
| 2026-10-w1 | 2026-10-04 Acumen Fuse tab strip under the ribbon (local main, not pushed) |
| 2026-10-w1 | 2026-10-04 PlanLab wave 4: the rows still buildable, and the F80 scenario book (local main, not pushed) |
| 2026-10-w1 | 2026-10-04 PlanLab wave 5: five more rows closed (local main, not pushed) |
| 2026-10-w1 | 2026-10-04 Session c4: P6 WBS names through the Agent chat (local main, not pushed) |
| 2026-10-w1 | 2026-10-04 Session c4, part 2: ENG-013 probe (no code change) and the full gate |
| 2026-10-w1 | 2026-10-04 Session c4, part 3: push rule, AGT-003 chat modes |
| 2026-10-w1 | 2026-10-04 Session c4, part 4: GEN-001 CSV |
| 2026-10-w1 | 2026-10-05 PlanLab wave 6 close (delivery manager, night mandate) |
| 2026-10-w1 | 2026-10-05 IMP-007 findings 2-3 (pl8-scale2b) |
| 2026-10-w1 | 2026-10-05 Session c4: scenarios on a levelled plan, Impact summary in the scenario book |
| 2026-10-w1 | 2026-10-05 Session c4: RFD date and standby in the Impact summary (owner: yes to both) |
| 2026-10-w1 | 2026-10-05 Session c4: HCK-006 model-written flag explanations |
| 2026-10-w1 | 2026-10-05 Session c4: Claude (login) provider, Models tab as Connections, header model readout |
| 2026-10-w1 | 2026-10-05 Session c4: header model picker shows names; blank page and "not available" on the running dev serv |
| 2026-10-w1 | 2026-10-05 Session c4: chat through the Claude login measured and fixed; Models tab detail; compact header rea |
| 2026-10-w1 | 2026-10-05 /continue session (coordinator claude-coord-1): WS-001 subdomains, HCK-006 batches, small findings, |
| 2026-10-w1 | 2026-10-05 Session c4: single-file budget 2,000,000 -> 2,050,000 bytes (owner decision) |
| 2026-10-w1 | 2026-10-05 Session c4: single-file budget 3,000,000 bytes, ceiling 4 MiB (owner decision) |
| 2026-10-w1 | 2026-10-05 Session c4: open items closed |
| 2026-10-w1 | 2026-10-05 Session coord (claude-fable-5-1): NFR-003 three slices, four subagents dispatched |
| 2026-10-w1 | 2026-10-05 Session autoresearch (claude-fable-5-1, worktree feat/autoresearch, Hub T-04-07) |
| 2026-10-w1 | 2026-10-05 Session plan-schedule-bot (claude-fable-5-1): SCN-001 Impact summary = the owner's case impact samp |
| 2026-10-w1 | 2026-10-05 Session generative (subagent, worktree feat/generative-whatif): generative what-if intents and stra |
| 2026-10-w1 | 2026-10-05 Session agt003 (claude-fable-5-1, worktree feat/agt-003, Hub AGT-003): Agent auto-apply, switchable |
| 2026-10-w1 | 2026-10-05 Session: order-only strategy generation (T-04-09, PRD GEN-014) |
| 2026-10-w1 | 2026-10-05 NFR-003 remainder (subagent) |
| 2026-10-w1 | 2026-10-05 Session bench (claude-fable-5-1, worktree feat/bench-p6-spider): engine benchmark vs P6 and Spider  |
| 2026-10-w1 | 2026-10-05 Session: scenario chain on real files (T-04-09 order-only, T-70-09 SCN-001 WBS names) |
| 2026-10-w1 | 2026-10-05 Session spider-opt (claude-fable-5-1, worktree feat/spider-optplus): Spider Optimization pass and n |
| 2026-10-w2 | 2026-10-06 UI-001 combined schedule menu (Hub T-62-01) |
| 2026-10-w2 | 2026-10-06 — F72 Locations: Generate by AI |
| 2026-10-w2 | 2026-10-10 Spider engine parity with SP exports (claude-main + 2 subagents) |
| 2026-10-w2 | 2026-10-10 Native .sprj importer (claude-sprj) |
| 2026-10-w2 | 2026-10-10 F01 Activity properties gap list (claude-f01-audit) |
| 2026-10-w2 | 2026-10-10 P6 engine gate on the version folders (p6-engine-gate, worktree branch) |
| 2026-10-w2 | 2026-10-10 F01 Activity properties, Part A (f01-part-a) |
| 2026-10-w2 | 2026-10-10 spider-import: Spider tables reach the window models |
| 2026-10-w2 | 2026-10-10 - Spider RSC enforces F57 availability periods (gap W-04) |
| 2026-10-w2 | 2026-10-10 spider-import-2: Spider import follow-ups |
| 2026-10-w2 | 2026-10-10 - F01 Part B (agent f01-part-b) |
| 2026-10-w2 | 2026-10-10 - F57 Save wiring and F01 Part C (agent f01-part-c) |
| 2026-10-w2 | 2026-10-10 - .sprj decoder gaps (agent sprj-gaps) |
| 2026-10-w2 | 2026-10-10 - Spider CPM: restore broken links (LNK-005), backward scheduling and ALAP placement (SCH-002) (age |
| 2026-10-w2 | 2026-10-10 eng-rsc: Spider RSC options (engine level, all opt-in, absent = byte for byte) |
| 2026-10-w2 | 2026-10-10 fix-spider: .sprj actuals, stale export, empty calendar, levelled float gate, gate map (agent fix-s |
| 2026-10-w2 | 2026-10-10 - P6 profile wiring (agent fix-wiring) |
| 2026-10-w2 | 2026-10-10 - P6 CPM defects P1-P4 and option gaps (agent fix-p6) |
| 2026-10-w2 | 2026-10-10 fix-airl D1-D6: AIRL engine guards (agent fix-airl, 3dec266e..0d6dc7c0) |
| 2026-10-w2 | 2026-10-10 RCS-015 funding / material limits inside the Spider RSC leveller (eng-funding) |
| 2026-10-w2 | 2026-10-12 W-66 / W-67 F74 users fields and notice triggers (agent fix-w66-w67) |
| 2026-10-w2 | 2026-10-12 STATE.md archived before shortening |
| 2026-10-w2 | 2026-10-12 Top panel parity gaps 1-5 (T-02-10, 42cb0bd2) |
| 2026-10-w2 | 2026-10-12 FinMat import (T-spider-finmat) |
| 2026-10-w2 | 2026-10-12 GRP-002 distribution / consolidation preview and F74 areas screen (T-spider-grp002) |
| 2026-10-w2 | 2026-10-12, fix-w69-w71: W-69, W-61, W-62, W-71 (spider-windows-gap) |
| 2026-10-w2 | 2026-10-12, fix-tam-datasets: TAM matrix screen and F42 sample datasets (T-spider-tam, W-63, APP-012) |
| 2026-10-w2 | 2026-10-12 Dock Agent pane: chat History and Suggestions / sync (UI-AGENT-DOCK, claude-agent-dock) |
| 2026-10-w2 | 2026-10-12 - F19 adjust durations and most likely (SCH-012, MC-002) (agent parity-adjmlk, branch parity/adjmlk |
| 2026-10-w2 | 2026-10-12 parity-interrupt: interruptible activities on the day grid (P1, SCH-011; branch parity/interrupt, l |
| 2026-10-w3 | 2026-10-13, parity-portnfr: W-69 second slice, reserves and shared materials / financing in activity mode |
| 2026-10-w3 | 2026-10-13 Undo and Save in the top strip, autosave ring, Settings "Undo and saving" (UI-SAVE-UNDO, claude-und |
| 2026-10-w3 | 2026-10-13 PlanLab parity tab (Stream C, claude-planlab-tab; recorded by solvarium-manager) |
| 2026-10-w3 | 2026-10-13 Agent: Jev route, agent memory, planner-job templates and samples (claude-jev, planlab-templates) |
| 2026-10-w3 | 2026-10-13, parity/funding: funding schedule, cash-flow report, funding limit for the Spider leveller (RCS-004 |
| 2026-10-w3 | 2026-10-13, parity/levA: W-04 availability periods in the Spider leveller |
| 2026-10-w3 | 2026-10-13, parity/levA: materials, funding and cost limits inside the Spider leveller (RCS-004, RCS-015, FIN- |
| 2026-10-w3 | 2026-10-13, parity/levA: Previous version method and Advanced on the day grid (RCS-009) |
| 2026-10-w3 | 2026-10-13, parity/levB RCS-013: minimize parallel scoped to variable assignments |
| 2026-10-w3 | 2026-10-13, parity/levB RCS-012: hammock minimum quantity / workload under levelling |
| 2026-10-w3 | 2026-10-13, parity/levB SCH-011 / W-30: interruptions inside the Spider minute leveller |
| 2026-10-w3 | 2026-10-13, parity/levB ACT-005: satellite hammocks |
| 2026-10-w3 | 2026-10-13, parity/final: waves 1, 2 and 3 merged (agent parity-final, local, not pushed) |
| 2026-10-w3 | 2026-10-13, parity/fix-uiwire: engine features reach the windows |
| 2026-10-w3 | 2026-10-13, parity/final2: round 2 merged (agent parity-final2, local, not pushed) |
| 2026-10-w3 | 2026-10-13, parity/final3: round 3 merged (agent parity-final3, local, not pushed) |
| 2026-10-w3 | 2026-10-13 Session parity-w4-resord (branch parity/w4-resord on parity/final3): resource-order late dates and  |
| 2026-10-w3 | 2026-10-13, parity/final4: wave 4 merged (agent parity-final4, local, not pushed) |
| 2026-10-w3 | 2026-10-13, parity/ui-S: scripts console boards S-01..S-06 (agent ui-S, local, not pushed) |
| 2026-10-w3 | 2026-10-13, parity/ui-E: structures and editions UI (agent ui-E, branch parity/ui-E on parity/final4 fa030fdb, |
| 2026-10-w3 | 2026-10-13/14, build-5 |
| 2026-10-w3 | 2026-10-13/14, build-2 |
| 2026-10-w3 | 2026-10-13/14, build-1 |
| 2026-10-w3 | 2026-10-13/14, build-3 |
| 2026-10-w3 | 2026-10-13/14, build-4 |
| 2026-10-w3 | 2026-10-14 parity/final5b gate close-out |
| 2026-10-w3 | 2026-10-14, fin-lev (branch parity/fin-lev, finish wave: L-07, L-13, L-04) |
| 2026-10-w3 | 2026-10-14, fin-fin |
| 2026-10-w3 | 2026-10-14, fin-rep (branch parity/fin-rep) |
| 2026-10-w3 | 2026-10-14, fin-tbl (T-01 raw views editable) |
| 2026-10-w3 | 2026-10-14, fin-acc (E-05, I-06, G-15, E-02) |
| 2026-10-w3 | 2026-10-14, fin-bim |
| 2026-10-w3 | 2026-10-14, fin-gnt (branch parity/fin-gnt) |
| 2026-10-w3 | 2026-10-14, fin-a11y (branch parity/fin-a11y, base parity/final5b, nothing pushed) |
| 2026-10-w3 | 2026-10-14, fin-engvar (branch parity/fin-engvar, base parity/final6, nothing pushed) |
| 2026-10-w3 | 2026-10-14, fin-xfer |
| 2026-10-w3 | 2026-10-14 finish wave |
| 2026-10-w3 | 2026-10-14, l01layout |
| 2026-10-w3 | 2026-10-14, mock-e |
| 2026-10-w3 | 2026-10-14, mock-t |
| 2026-10-w3 | 2026-10-14, mock-g |
| 2026-10-w3 | 2026-10-14, mock-s |
| 2026-10-w3 | 2026-10-14, mock-af |
| 2026-10-w3 | 2026-10-14, mock-i |
| 2026-10-w3 | 2026-10-14, mock-l |
| 2026-10-w3 | 2026-10-14, verify6 |
| 2026-10-w3 | 2026-10-14, push to main |
| 2026-10-w3 | 2026-10-14, w7-tree |
| 2026-10-w3 | 2026-10-14, w7-demo |
| 2026-10-w3 | 2026-10-14, w7-resmat |
| 2026-10-w3 | 2026-10-14, w7-actgantt |
| 2026-10-w3 | 2026-10-14, w7-tour |
| 2026-10-w3 | 2026-10-14, w7-back |
| 2026-10-w3 | 2026-10-14, w7-panes |
| 2026-10-w3 | 2026-10-14, final7 (merge of the wave-7 branches into main) |
| 2026-10-w3 | 2026-10-14, w8-back |
| 2026-10-w3 | 2026-10-14, w8-login |
| 2026-10-w3 | 2026-10-14, w8-bcws |
| 2026-10-w3 | 2026-10-14, w8-demoinputs |
| 2026-10-w3 | 2026-10-17, engine-rs slice 1 |
| 2026-10-w3 | 2026-10-18, accuracy and proof wave |
| 2026-10-w3 | 2026-10-18, audit v2 |
| 2026-10-w3 | 2026-10-24, Solvarium for Excel add-in host |
| 2026-10-w3 | 2026-10-25, Extensions and Community QA wave |

Original preamble: written 2026-07-12 at the end of a Claude Code cloud session so work could continue locally; updated 2026-09-24 for the v1.1.0 release (see "Since the first handoff" in 2026-09.md and CHANGELOG.md).

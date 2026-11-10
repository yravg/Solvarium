# Handoff: real-user workflows (WF)

PRD: [docs/requirements/workflows-100.prd.md](../requirements/workflows-100.prd.md) (100 workflows ranked, tickets WF-T01..T10; detail per cluster in docs/requirements/workflows-100/). Report page for the owner: https://claude.ai/artifact/KCuFDieKossa7BqpActPxu

Trigger (owner, 2026-11-09): a real attempt failed - drop a P6 .xer and a revision reconciliation workbook on Home, ask "Analyze this schedule": the question went to the blank project, the workbook was refused, one file at a time. Owner: "it should act just like claude code session on claude desktop / chat".

| Ticket | State | Evidence |
|---|---|---|
| WF-T01 drop + ask, every file a chip, second schedule compared | done | drop session 7f44393f7 + lead integration d843c0de0; walk at 1440 / 1024 / keyboard on pushed code |
| WF-T02 non-schedule files read as context | done | context modules (agent/fileRole.js, contextRead.js, contextAnswer.js, docsBlock.js), test:context-files 100 |
| WF-T03 answer, do not point | done | agent/answers.js ANSWER_ROUTES + answersApp.js, 37 eval cases in test:agent; "open / where / how do I" skips answer routes (test:catalogue) |
| WF-T04 version chain runs forwards | done | b36935be4, test:projects, test:e2e-versions (needs a dev server on localhost:33033) |
| WF-T05 grounded server / Compare turns | done | contract v1.1 context, app/src/chat/digest.js, test:chat-grounding 51 |
| WF-T06 hand-in drafts | done | Drafts F198, agent/draftChat.js route, test:drafts 840 |
| WF-T07 truthful state on Home | done | chips name the open schedule and its data date; Accept / Reject never covered |
| WF-T08 cost report becomes actual cost | done | agent/costActuals.js, costChat.js, test:cost-actuals 45 |
| WF-T09 activity list becomes a schedule | done | io/activityList.js, test:activity-list 41, samples public/samples/activity-list-*.csv |
| WF-T10 delay events from paperwork | done | agent/delayEvents.js, histSide undo for the event log, test:delay-events 55 |

Gate at e14947f2a: fast gate 628 / 636; the 8 red (analysis-reports, analysis-i18n, pl3-tia, help, ws-c11-server, ws-c10, ws-c01, ribbon-menus) fail identically on a clean origin/main checkout (checked 2026-11-09). test-home-tab-ui 158/159 and test-home-thread-ui 47/50 fail the same on origin/main.

Known, not fixed (found by the agents):
- Closing milestone printed one day after the status-bar finish in the existing "when does X finish" answer, the TIA module and the activity table (util/finishDay.js convention).
- The existing fragnet answer on the construction demo can land a finish on a Saturday (07/11/2024 -> 09/11/2024); correct on synthetic XERs.
- contextRead.js textRows turns 20,000-80,000 numbers into dates when the header says "actual" or "date"; chatRefs.js refFromText splits quoted CSV commas.
- costChat.js keeps its own copy of the "which baseline" helper from answersApp.js (export it and reuse).
- PDF text layer joins a subject line into the next sentence.
- agent-desktop (vdesk) could not drive Chrome here: popup windows cover the main window ("covered") and there is no system file dialog; the end-to-end checks ran through Playwright on the pushed code instead.
- Projects saved before WF-T04 keep their wrong first-version date (no migration).

Next: the 51-100 tier of the ranking (top of it: CLAIMS-04 notice / time-bar watch, CONTROL-02 monthly progress report, CONTROL-19 owner's rep review, UPDATE-11 progress from daily reports beyond the proposal).

## Wave 2 (2026-11-09/10): ranks 21-100 and the wave-1 defects

Owner: "go ahead with the next tier, push to main ... fix and resolve what was found and not fixed yet in parallel ... keep continue until all tier all resolve". Ten build agents in two rounds (six, then four), each in its own worktree from origin/main; the lead merged, resolved conflicts, applied each agent's patch for files another agent held, added What's new entries (release `workflows-2`) and pushed after the suites of every merge were green.

| Ticket | Workflows | Suite | State |
|---|---|---|---|
| WF-T21 wave-1 defects | finish +1 day / Saturday fragnet (util/finishDay.js actFinishDay, ~25 call sites), amounts read as dates, quoted CSV commas (util/csv.js), duplicate baseline helper, PDF subject line, one-time re-date of pre-T04 first versions | test:finish-date, test:projects, test:context-files | done (server-store projects are not re-dated) |
| WF-T11 notices and claims | CLAIMS-04, PLAN-17, CLAIMS-20, CLAIMS-09, CLAIMS-13, CLAIMS-08, CLAIMS-11 | test:claims-chat 75 | done; no reminder before a notice deadline, scanned PDFs need OCR, prolongation uses one flat rate |
| WF-T12 MPR and owner review | CONTROL-02, CONTROL-19, UPDATE-10, UPDATE-15, PLAN-19, PLAN-15, CONTROL-20 | test:review-update 216 | done; the report PDF's claimed figures are not checked against the computed ones; no change-order register |
| WF-T13 site progress | UPDATE-11, UPDATE-12, UPDATE-17, UPDATE-14, CONTROL-12, UPDATE-06, UPDATE-09, UPDATE-18 | test:progress-sources 89 | done; no vision for photos, evidence shows in chat only, progress rounds store not used |
| WF-T14 cost and change | CONTROL-05, CONTROL-13, CONTROL-07, CONTROL-14, CONTROL-17, CONTROL-11, CONTROL-08, PLAN-14 | test:cost-control 61 | done; PO-to-activity linking and cash-flow xlsx not built |
| WF-T15 KPIs, trends, slides | UPDATE-20, CONTROL-04, UPDATE-13, CONTROL-18, WORK-08, CONTROL-16, CONTROL-03, CONTROL-15, CONTROL-10, CONTROL-09 | test:control-kpis 272 | done; decks carry tables, not charts; no actual manpower import |
| WF-T16 + WF-T19 risk and forensic | CLAIMS-15, CLAIMS-14, CLAIMS-16, CLAIMS-18, CLAIMS-06, CLAIMS-07, CLAIMS-10, CLAIMS-19, CLAIMS-12, CLAIMS-17 | test:forensic-chat 72 | done; collapsed as-built MIP 3.8 only, weather limits not proposed per activity type |
| WF-T17 build and check | PLAN-02, PLAN-06, PLAN-12, PLAN-05, PLAN-08, PLAN-07, PLAN-09, PLAN-10, PLAN-11, PLAN-13 | test:plan-chat 63 | done; PDF text layer only, no team template library, no single-cap levelling |
| WF-T18 files in and out | UPDATE-16, WORK-09, PLAN-20, PLAN-04, UPDATE-19, PLAN-18, WORK-11, WORK-10 | test:files-chat 62 | done; .mpp has no parser (chat gives Save As XML), one merge per file |
| WF-T20 people | WORK-19, WORK-14, WORK-20, WORK-12, WORK-17, WORK-16, WORK-15, WORK-13, WORK-18; pins WORK-06, UPDATE-07, WORK-05 | test:wf-people 311 | done; approvals cannot be sent to another person (chats live in the browser), F74 comments need the team server, Home at 390 px is clipped (App minWidth 1024; phone path is #tab=mobile) |

Routing order in agent/answers.js ANSWER_ROUTES: FILE_ROUTES, draft (with review drafts), CLAIM_ROUTES, tia, export, saveversion, baseline, PROGRESS_ROUTES, ..., PLAN_ROUTES last. state/agentChat.js turn hooks: costControlTurn, forensicTurn, then attached files, controlTurn (which also carries the WF-T20 people answers) before the plain answers; agentChat.js is 786 lines (cap 800).

Found, not fixed:
- agentDecide rebuilds calendars from this.project.calendars on Accept, so an Accept that changes a calendar through the rule path is dropped (WF-T17 commits calendars through wsCommit instead).
- Plain answer replies can start with "Earlier on similar projects: N edits" (agentChat.js memory line); control, forensic and people turns clear turn.mem.
- notices.js NEC4: the seed stores 8 weeks as 56 days but periodsFor keeps the unit 'week' (56 x 7 days).
- forensicApp.js carries its own copies of revisionsOf / baselineRev; costControlChat.js its own basisOf: both can import answersApp.js baselineRev now.
- analysisLive.js progress preview prints progDate as a raw day number.
- The NS-09 New schedule wizard door in agentChat.js sits after a // comment (dead); the WF-T17 newsched route covers it.
- Draft text in the chat shows "##" headings as plain text.

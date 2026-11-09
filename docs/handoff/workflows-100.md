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

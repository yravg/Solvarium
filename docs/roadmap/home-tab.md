# Home tab: a simpler front door to Skedy and import

Goal: a dedicated first tab where a planner drops a schedule or asks Skedy one question, in a simpler form than Assist, in the Solvarium look.

PRD: [../requirements/home-tab.prd.md](../requirements/home-tab.prd.md). Canvas: https://claude.ai/artifact/2inNPz1osskDWQDcGsmsuA (boards HM01 to HM07). Live state: [../handoff/home-tab.md](../handoff/home-tab.md).

Structure reference: the Milestone home, board H01 of https://claude.ai/artifact/Q8NZ4y32ekLTcRXiRGrEuc, and the running page on :55105.

## Gap at the start (2026-11-02)

- Home does not exist. `HOME` in `workspace/logic/headerNav.js` means Projects, so the new tab needs its own id.
- The drop path exists: `onDragOver`, `onDrop`, `importFile` in `state/io.js`. It takes the first file and drops the rest with no message.
- The check exists as a modal: `state.importPreview`, `views/ImportPreview.jsx`.
- A failed import shows a toast and small text in the ribbon. The guard messages are good and stay.
- `.sprj` is read by `readSchedule` but is missing from the file picker `accept` lists.
- The overlay string in `App.jsx` has no translation.
- Level, optimize and commit progress can change the schedule from chat without Accept (`state/agent.js`, `agent/analysisLive.js`).

## Steps, in order

Each step is one commit, failing test first. Global checks at the end of each visible step: 1024 px, long strings, keyboard, no project open.

1. Owner answers Q1 to Q7 and approves the boards. Accept: answers written in the PRD.
2. Tab and page shell (HOM-001 to 005). Accept: `#tab=home` shows an empty page, ribbon and panes hide and return, `test:ws-w2` and `test:surface` pass.
3. Composer and Send (HOM-010 to 014). Accept: a question sent on Home appears in the Assist thread with the same reply.
4. Start from and Recent (HOM-030, 031). Accept: each start works, rows match Projects.
5. Drop and import (HOM-020 to 026). Accept: every format opens from Home, Cancel leaves the project unchanged.
6. Errors (HOM-060 to 063). Accept: one synthetic file per guard shows its message.
7. No project (HOM-040 to 043). Accept: board HM06 matches.
8. Answer and links (HOM-050 to 055). Accept: Open in Assist lands on the message, a proposal has no Accept on Home.
9. Accessibility, width, language (HOM-070 to 082). Accept: suites pass, board HM07 matches, Arabic checked.
10. Landing: What's new entry, registry records, Hub cards, HOM-091 side-by-side check.

## Order and dependencies

Step 3 needs no change to Assist. Step 8 needs a way to open Assist at one message; check `yravg/chat-tab` first when it lands, because it touches `agentChat.js` and `AgentTab.jsx`. That branch is not a dependency of steps 2 to 7.

## Open questions

Q1 to Q7 in the PRD. Each has a default, so the build can start from the defaults if the owner approves that.

# Home tab: a simpler front door to Skedy and import, Assist as the lab

Goal: a dedicated first tab where a planner drops a schedule or asks Skedy one question, in a simpler form than Assist, in the Solvarium look. Assist becomes the lab for agentic work and memory, and shows the uiux B1 components on real data.

PRD: [../requirements/home-tab.prd.md](../requirements/home-tab.prd.md). Canvas: https://claude.ai/artifact/2inNPz1osskDWQDcGsmsuA (boards HM01 to HM14). Live state: [../handoff/home-tab.md](../handoff/home-tab.md).

Structure reference: the Milestone home, board H01 of https://claude.ai/artifact/Q8NZ4y32ekLTcRXiRGrEuc, and the running page on :55105.

## Gap at the start (2026-11-02)

- Home does not exist. `HOME` in `workspace/logic/headerNav.js` means Projects, so the new tab needs its own id.
- The drop path exists: `onDragOver`, `onDrop`, `importFile` in `state/io.js`. It takes the first file and drops the rest with no message.
- The check exists as a modal: `state.importPreview`, `views/ImportPreview.jsx`.
- A failed import shows a toast and small text in the ribbon. The guard messages are good and stay.
- `.sprj` is read by `readSchedule` but is missing from the file picker `accept` lists.
- The overlay string in `App.jsx` has no translation.
- Level, optimize and commit progress can change the schedule from chat without Accept (`state/agent.js`, `agent/analysisLive.js`).
- No B1 component of the agent set is in the app. `app/vendor/yravg-b1` has the vendoring README. The source targets React 19, the app runs React 18.3.1.
- No multi-agent run exists (`roster.js`) and no run log records steps, timing or cost. Team and most of Runs need it.

## Steps, in order

Each step is one commit, failing test first. Global checks at the end of each visible step: 1024 px, long strings, keyboard, no project open.

1. Owner approves the boards. Q1 to Q8 are answered. Boards HM15, HM12, HM13 and HM08 are added or updated first (PRD "Needs a board before build"). Accept: the owner approves canvas version 4.
2. Tab, page shell and menu bar (HOM-001 to 009). Accept: `#tab=home` shows the greeting, the menu bar and the side menu, ribbon and panes hide and return, `test:ws-w2` and `test:surface` pass.
3. Composer and Send (HOM-010 to 014). Accept: a question sent on Home appears in the Assist thread with the same reply.
4. Start from and Recent cards (HOM-030, 031). Accept: each start works, cards and table match Projects, Go to Plan opens Plan.
5. Vendor Dropzone, drop and import (HOM-020 to 027). Accept: every format opens from Home, Cancel leaves the project unchanged, Dropzone works on React 18.
6. Errors (HOM-060 to 063). Accept: one synthetic file per guard shows its message.
7. No project (HOM-040 to 043). Accept: board HM06 matches.
8. Answer, links, Accept on Home (HOM-050 to 055). Accept: Open in Assist lands on the message, a decision on Home shows on Assist, Level sent on Home waits for Accept.
9. Accessibility, width, language (HOM-070 to 082). Accept: suites pass, board HM07 matches, Arabic checked.
10. Run log (HOM-113). Accept: a logged run replays with real timing.
11. Assist sub-screens and vendoring (HOM-110 to 112, 114). Accept: Thread keeps every control, Review, Knowledge and the real part of Runs show real data, Team and the rest of Runs show a logged run or a labelled sample.
12. Landing: What's new entry, registry records, Hub cards, HOM-091 side-by-side check.

## Order and dependencies

Step 3 needs no change to Assist. Steps 8 and 11 touch `agentChat.js` and `AgentTab.jsx`, which `yravg/chat-tab` also touches: check that branch first when it lands. It is not a dependency of steps 2 to 7. Step 11 needs step 5 for the vendoring pattern and step 10 for the log.

## Open questions

None. The owner confirms the menu bar reading on board HM15.
